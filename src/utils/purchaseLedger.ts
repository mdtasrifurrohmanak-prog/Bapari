import type {
  CustomerOrder,
  Invoice,
  MainCategory,
  Product,
  PurchaseBatchItem,
  PurchaseRecord,
  PurchaseReturnRecord,
} from '../types/business';
import { getCategoryMeta, inferMainCategory, isValidMainCategory } from './categories';
import { fromPaisa, roundMoney, toPaisa } from './money';

export interface PurchaseDateGroup {
  date: string;
  mainCategory: MainCategory;
  batches: PurchaseRecord[];
  productCost: number;
  parcelCost: number;
  otherCost: number; // transport + food + other
  transportCost: number;
  foodCost: number;
  miscOtherCost: number;
  totalCost: number;
  documentCount: number;
}

export interface BatchItemMetric {
  key: string; // `${purchaseId}::${itemId}`
  purchaseId: string;
  purchaseDate: string;
  itemId: string;
  productId?: string;
  productCode?: string;
  productName: string;
  isCustom?: boolean;
  unitCost: number;
  purchasedQty: number;
  soldQty: number;
  returnedQty: number;
  damagedQty: number;
  remainingQty: number;
}

export interface AllocatedSaleDetail {
  allocationId: string;
  saleKey: string;
  sourceType: 'order' | 'invoice';
  referenceCode: string; // orderNumber or invoiceNumber
  saleDate: string;
  productName: string;
  productCode: string;
  purchaseId: string;
  purchaseDate: string;
  quantity: number;
  unitCost: number;
  allocatedCogs: number;
  grossSaleAmount: number;
  refundAdjustment: number;
  returnExpense: number;
  netSaleAmount: number;
  netProfit: number;
  statusTag: 'delivered' | 'partial_refund' | 'returned_resellable' | 'returned_damaged';
}

export interface PurchaseDateMetrics {
  key: string; // `${mainCategory}::${date}`
  mainCategory: MainCategory;
  date: string;
  totalPurchasedQty: number;
  totalSoldQty: number;
  totalRemainingQty: number;
  totalReturnedQty: number;
  totalDamagedQty: number;
  productMetrics: BatchItemMetric[];
  soldCogs: number;
  grossSales: number;
  refundTotal: number;
  returnExpenseTotal: number;
  netSales: number;
  netProfit: number;
  matchedSales: AllocatedSaleDetail[];
  matchedReturns: PurchaseReturnRecord[];
}

export interface DamagedStockEntry {
  productKey: string;
  productName: string;
  productCode: string;
  mainCategory: MainCategory;
  quantity: number;
  lastReturnDate: string;
  estimatedLoss: number;
}

export interface PurchaseLedgerSnapshot {
  dateMetricsMap: Map<string, PurchaseDateMetrics>;
  returnsById: Map<string, PurchaseReturnRecord>;
  returnsByOrderId: Map<string, PurchaseReturnRecord[]>;
  damagedStockEntries: DamagedStockEntry[];
  totalDamagedUnits: number;
  pendingOrderReturns: CustomerOrder[];
}

export function resolvePurchaseMainCategory(purchase: {
  mainCategory?: string;
  category?: string;
  supplierName?: string;
  extraCostNote?: string;
}): MainCategory {
  if (isValidMainCategory(purchase.mainCategory)) {
    return purchase.mainCategory;
  }
  const cat = (purchase.category || '').trim().toLowerCase();
  if (cat === 'পাঞ্জাবি' || cat.includes('panjabi') || cat.includes('punjabi') || cat.includes('পাঞ্জাবি')) {
    return 'panjabi';
  }
  if (
    cat === 'থ্রি পিস' ||
    cat.includes('three') ||
    cat.includes('3-piece') ||
    cat.includes('থ্রি') ||
    cat.includes('সালোয়ার')
  ) {
    return 'three-piece';
  }
  if (cat === 'জুতা' || cat.includes('shoe') || cat.includes('জুতা') || cat.includes('sandal')) {
    return 'shoes';
  }
  return inferMainCategory({ category: purchase.category, name: purchase.extraCostNote });
}

export function normalizePurchaseItems(purchase: PurchaseRecord): PurchaseBatchItem[] {
  if (Array.isArray(purchase.items) && purchase.items.length > 0) {
    return purchase.items.map((item, idx) => {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const unitCost = roundMoney(Math.max(0, Number(item.unitCost) || 0));
      const lineTotal = roundMoney(
        Number.isFinite(Number(item.lineTotal)) && Number(item.lineTotal) >= 0
          ? Number(item.lineTotal)
          : qty * unitCost
      );
      return {
        itemId: item.itemId || `legacy_${idx}`,
        productId: item.productId || undefined,
        productCode: item.productCode || undefined,
        productName: item.productName || purchase.supplierName || 'ক্রয়কৃত পণ্য',
        isCustom: Boolean(item.isCustom),
        quantity: qty,
        unitCost,
        lineTotal,
      };
    });
  }

  // Backward compatibility for existing records saved before batch items[]
  const qty = Math.max(1, Math.floor(Number(purchase.quantity) || 1));
  const productCost = Math.max(0, Number(purchase.productCost) || 0);
  const unitCost = roundMoney(productCost / qty);
  const label = getCategoryMeta(resolvePurchaseMainCategory(purchase)).labelBn;
  return [
    {
      itemId: 'legacy_0',
      productName: purchase.supplierName ? `${label} (${purchase.supplierName})` : `${label} ব্যাচ`,
      isCustom: true,
      quantity: qty,
      unitCost,
      lineTotal: roundMoney(productCost),
    },
  ];
}

export function groupPurchasesByCategoryAndDate(
  purchases: PurchaseRecord[],
  mainCategory: MainCategory
): PurchaseDateGroup[] {
  const map = new Map<string, PurchaseDateGroup>();

  for (const p of purchases) {
    const mc = resolvePurchaseMainCategory(p);
    if (mc !== mainCategory) continue;
    const date = p.purchaseDate || '';
    if (!date) continue;

    let group = map.get(date);
    if (!group) {
      group = {
        date,
        mainCategory: mc,
        batches: [],
        productCost: 0,
        parcelCost: 0,
        otherCost: 0,
        transportCost: 0,
        foodCost: 0,
        miscOtherCost: 0,
        totalCost: 0,
        documentCount: 0,
      };
      map.set(date, group);
    }

    const transport = Math.max(0, Number(p.transportCost) || 0);
    const food = Math.max(0, Number(p.foodCost) || 0);
    const misc = Math.max(0, Number(p.otherCost) || 0);
    const parcel = Math.max(0, Number(p.parcelCost) || 0);
    const prod = Math.max(0, Number(p.productCost) || 0);
    const total = Math.max(0, Number(p.totalCost) || prod + parcel + transport + food + misc);

    group.batches.push(p);
    group.productCost = fromPaisa(toPaisa(group.productCost) + toPaisa(prod));
    group.parcelCost = fromPaisa(toPaisa(group.parcelCost) + toPaisa(parcel));
    group.transportCost = fromPaisa(toPaisa(group.transportCost) + toPaisa(transport));
    group.foodCost = fromPaisa(toPaisa(group.foodCost) + toPaisa(food));
    group.miscOtherCost = fromPaisa(toPaisa(group.miscOtherCost) + toPaisa(misc));
    group.otherCost = fromPaisa(
      toPaisa(group.transportCost) + toPaisa(group.foodCost) + toPaisa(group.miscOtherCost)
    );
    group.totalCost = fromPaisa(toPaisa(group.totalCost) + toPaisa(total));
    group.documentCount += Math.max(0, Math.floor(Number(p.documentCount) || 0));
  }

  return Array.from(map.values())
    .map((g) => ({
      ...g,
      batches: [...g.batches].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

interface NormalizedDeliveredSale {
  saleKey: string;
  sourceType: 'order' | 'invoice';
  orderId: string;
  invoiceId: string;
  referenceCode: string;
  saleDate: string;
  createdAt: string;
  productId: string;
  productCode: string;
  productName: string;
  mainCategory: MainCategory;
  quantity: number;
  productRevenue: number;
}

function normStr(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isBatchMatch(
  batch: BatchItemMetric,
  sale: { productId?: string; productCode?: string; productName?: string }
): boolean {
  if (batch.productId && sale.productId && batch.productId === sale.productId) {
    return true;
  }
  const bCode = normStr(batch.productCode);
  const sCode = normStr(sale.productCode);
  if (bCode && sCode && bCode === sCode) {
    return true;
  }
  const bName = normStr(batch.productName);
  const sName = normStr(sale.productName);
  if (bName && sName && bName === sName) {
    return true;
  }
  return false;
}

export function computePurchaseLedgerSnapshot(params: {
  purchases: PurchaseRecord[];
  orders: CustomerOrder[];
  invoices: Invoice[];
  returnRecords: PurchaseReturnRecord[];
  products: Product[];
}): PurchaseLedgerSnapshot {
  const { purchases, orders, invoices, returnRecords, products } = params;
  const productsById = new Map(products.map((p) => [p.id, p]));

  // 1. Initialize dateMetricsMap for every category + purchaseDate
  const dateMetricsMap = new Map<string, PurchaseDateMetrics>();
  const batchList: (BatchItemMetric & { mainCategory: MainCategory; createdAt: string })[] = [];

  const getOrCreateDateMetric = (mc: MainCategory, date: string): PurchaseDateMetrics => {
    const key = `${mc}::${date}`;
    let m = dateMetricsMap.get(key);
    if (!m) {
      m = {
        key,
        mainCategory: mc,
        date,
        totalPurchasedQty: 0,
        totalSoldQty: 0,
        totalRemainingQty: 0,
        totalReturnedQty: 0,
        totalDamagedQty: 0,
        productMetrics: [],
        soldCogs: 0,
        grossSales: 0,
        refundTotal: 0,
        returnExpenseTotal: 0,
        netSales: 0,
        netProfit: 0,
        matchedSales: [],
        matchedReturns: [],
      };
      dateMetricsMap.set(key, m);
    }
    return m;
  };

  const sortedPurchases = [...purchases].sort((a, b) => {
    const byDate = (a.purchaseDate || '').localeCompare(b.purchaseDate || '');
    if (byDate !== 0) return byDate;
    const byTime = (a.createdAt || '').localeCompare(b.createdAt || '');
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });

  const batchByPurchaseId = new Map<string, (BatchItemMetric & { mainCategory: MainCategory; createdAt: string })[]>();

  for (const p of sortedPurchases) {
    const mc = resolvePurchaseMainCategory(p);
    const items = normalizePurchaseItems(p);
    const dm = getOrCreateDateMetric(mc, p.purchaseDate);

    for (const item of items) {
      const metric: BatchItemMetric & { mainCategory: MainCategory; createdAt: string } = {
        key: `${p.id}::${item.itemId}`,
        purchaseId: p.id,
        purchaseDate: p.purchaseDate,
        itemId: item.itemId,
        productId: item.productId,
        productCode: item.productCode,
        productName: item.productName,
        isCustom: item.isCustom,
        unitCost: item.unitCost,
        purchasedQty: item.quantity,
        soldQty: 0,
        returnedQty: 0,
        damagedQty: 0,
        remainingQty: item.quantity,
        mainCategory: mc,
        createdAt: p.createdAt || '',
      };
      dm.productMetrics.push(metric);
      dm.totalPurchasedQty += metric.purchasedQty;
      batchList.push(metric);

      const list = batchByPurchaseId.get(p.id) || [];
      list.push(metric);
      batchByPurchaseId.set(p.id, list);
    }
  }

  // 2. Index returnRecords for O(1) lookup and deduplication
  const returnsById = new Map<string, PurchaseReturnRecord>();
  const returnsByOrderId = new Map<string, PurchaseReturnRecord[]>();
  const returnsByInvoiceId = new Map<string, PurchaseReturnRecord[]>();
  const consumedReturnIds = new Set<string>();

  for (const r of returnRecords) {
    returnsById.set(r.id, r);
    if (r.orderId) {
      const list = returnsByOrderId.get(r.orderId) || [];
      list.push(r);
      returnsByOrderId.set(r.orderId, list);
    }
    if (r.invoiceId) {
      const list = returnsByInvoiceId.get(r.invoiceId) || [];
      list.push(r);
      returnsByInvoiceId.set(r.invoiceId, list);
    }
  }

  // 3. Collect ONLY DELIVERED orders & standalone completed POS invoices (NO DOUBLE COUNTING!)
  const orderLinkedInvoiceIds = new Set<string>();
  const deliveredSales: NormalizedDeliveredSale[] = [];

  for (const o of orders) {
    if (o.invoiceId) {
      orderLinkedInvoiceIds.add(o.invoiceId);
    }
    // STRICTLY count only DELIVERED orders toward sales & profit!
    if (o.status !== 'DELIVERED') continue;
    const prod = o.productId ? productsById.get(o.productId) : undefined;
    const mc = prod
      ? inferMainCategory(prod)
      : inferMainCategory({ code: o.productCode, name: o.productName });
    const qty = Math.max(1, Math.floor(Number(o.quantity) || 1));
    const unitSale = Math.max(0, Number(o.adminFinalPrice) || 0);
    const discount = Math.max(0, Number(o.discount) || 0);
    const productRevenue = roundMoney(Math.max(0, unitSale * qty - discount));
    const saleDate = (o.deliveredAt || o.updatedAt || o.createdAt || '').slice(0, 10);

    deliveredSales.push({
      saleKey: `ord_${o.id}`,
      sourceType: 'order',
      orderId: o.id,
      invoiceId: o.invoiceId || '',
      referenceCode: o.orderNumber || o.requestId || o.id,
      saleDate,
      createdAt: o.deliveredAt || o.createdAt || '',
      productId: o.productId || '',
      productCode: o.productCode || '',
      productName: o.productName || 'পণ্য',
      mainCategory: mc,
      quantity: qty,
      productRevenue,
    });
  }

  for (const inv of invoices) {
    // Skip cancelled invoices and invoices already tied to an Order (governed by order delivery status)
    if (inv.status === 'cancelled') continue;
    if (inv.orderId || orderLinkedInvoiceIds.has(inv.id)) continue;

    const items = Array.isArray(inv.items) ? inv.items : [];
    const itemsSubtotal = items.reduce(
      (sum, it) => sum + Math.max(0, Number(it.lineTotal) || Number(it.quantity) * Number(it.unitPrice) || 0),
      0
    );
    const invDiscount = Math.max(0, Number(inv.discount) || 0);

    items.forEach((item, idx) => {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const returnedQty = Math.max(0, Math.floor(Number(item.returnedQuantity) || 0));
      const effectiveQty = Math.max(0, qty - returnedQty);
      if (effectiveQty <= 0) return;

      const prod = item.productId ? productsById.get(item.productId) : undefined;
      const mc = isValidMainCategory(item.mainCategory)
        ? item.mainCategory
        : prod
          ? inferMainCategory(prod)
          : inferMainCategory({ code: item.productCode, name: item.description });

      const rawLine = Math.max(
        0,
        Number(item.lineTotal) || qty * (Number(item.unitPrice) || 0)
      );
      const proratedDiscount =
        itemsSubtotal > 0 ? (rawLine / itemsSubtotal) * invDiscount : 0;
      const netLinePerUnit = Math.max(0, (rawLine - proratedDiscount) / qty);
      const productRevenue = roundMoney(netLinePerUnit * effectiveQty);

      deliveredSales.push({
        saleKey: `inv_${inv.id}_${item.id || idx}`,
        sourceType: 'invoice',
        orderId: '',
        invoiceId: inv.id,
        referenceCode: inv.invoiceNumber || inv.id,
        saleDate: inv.invoiceDate || (inv.createdAt || '').slice(0, 10),
        createdAt: inv.createdAt || '',
        productId: item.productId || '',
        productCode: item.productCode || '',
        productName: item.description || 'পণ্য',
        mainCategory: mc,
        quantity: effectiveQty,
        productRevenue,
      });
    });
  }

  // Sort sales chronologically for accurate FIFO batch allocation
  deliveredSales.sort((a, b) => {
    const byDate = (a.saleDate || '').localeCompare(b.saleDate || '');
    if (byDate !== 0) return byDate;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  // 4. FIFO Allocation + Return/Refund Profit Adjustments (NO double counting!)
  for (const sale of deliveredSales) {
    const linkedReturns = sale.orderId
      ? returnsByOrderId.get(sale.orderId) || []
      : returnsByInvoiceId.get(sale.invoiceId) || [];

    // Aggregate return impact for this sale (deduped by record ID)
    let isCourierReturned = false;
    let isFullCustomerReturn = false;
    let returnedResellableQty = 0;
    let returnedDamagedQty = 0;
    let refundAmount = 0;
    let returnExpense = 0;
    let activeReturnRecord: PurchaseReturnRecord | null = null;

    for (const r of linkedReturns) {
      if (consumedReturnIds.has(r.id)) continue;
      consumedReturnIds.add(r.id);
      activeReturnRecord = r;
      const rQty = Math.max(0, Math.floor(Number(r.returnQuantity) || 0));
      returnExpense = fromPaisa(toPaisa(returnExpense) + toPaisa(r.totalReturnExpense || 0));
      if (r.returnType === 'courier_return') {
        isCourierReturned = true;
        if (r.stockCondition === 'damaged') {
          returnedDamagedQty += Math.min(sale.quantity, rQty || sale.quantity);
        } else {
          returnedResellableQty += Math.min(sale.quantity, rQty || sale.quantity);
        }
      } else {
        // customer_return
        refundAmount = fromPaisa(toPaisa(refundAmount) + toPaisa(r.refundAmount || 0));
        if (r.stockCondition === 'damaged') {
          returnedDamagedQty += Math.min(sale.quantity, rQty || sale.quantity);
          isFullCustomerReturn = rQty >= sale.quantity;
        } else if (r.stockCondition === 'resellable') {
          returnedResellableQty += Math.min(sale.quantity, rQty || sale.quantity);
          isFullCustomerReturn = rQty >= sale.quantity;
        }
      }
    }

    const totalReturnedUnits = Math.min(sale.quantity, returnedResellableQty + returnedDamagedQty);
    const revPerUnit = sale.quantity > 0 ? sale.productRevenue / sale.quantity : 0;
    let remainingToAllocate = sale.quantity;

    // Prefer explicit purchaseId from return record if matching, then FIFO chronological batches
    const candidateBatches = batchList.filter(
      (b) => b.mainCategory === sale.mainCategory && b.remainingQty > 0 && isBatchMatch(b, sale)
    );

    if (candidateBatches.length === 0) {
      // No matching purchase batch with remaining stock; if there's a linked return record, attach it cleanly
      if (activeReturnRecord) {
        const targetPurchase = activeReturnRecord.purchaseId
          ? purchases.find((p) => p.id === activeReturnRecord!.purchaseId)
          : undefined;
        const targetDate = targetPurchase?.purchaseDate || activeReturnRecord.purchaseDate;
        if (targetDate) {
          const dm = getOrCreateDateMetric(sale.mainCategory, targetDate);
          dm.matchedReturns.push(activeReturnRecord);
          dm.refundTotal = fromPaisa(toPaisa(dm.refundTotal) + toPaisa(refundAmount));
          dm.returnExpenseTotal = fromPaisa(toPaisa(dm.returnExpenseTotal) + toPaisa(returnExpense));
          dm.totalReturnedQty += totalReturnedUnits;
          dm.totalDamagedQty += returnedDamagedQty;
          dm.netProfit = fromPaisa(
            toPaisa(dm.netSales) - toPaisa(dm.soldCogs) - toPaisa(dm.returnExpenseTotal)
          );
        }
      }
      continue;
    }

    const totalAllocatedCap = candidateBatches.reduce((sum, b) => sum + b.remainingQty, 0);
    const allocatableTotal = Math.min(remainingToAllocate, totalAllocatedCap);
    let distributedReturnedResellable = returnedResellableQty;
    let distributedReturnedDamaged = returnedDamagedQty;
    let distributedRefund = refundAmount;
    let distributedExpense = returnExpense;

    for (const batch of candidateBatches) {
      if (remainingToAllocate <= 0) break;
      const takeQty = Math.min(batch.remainingQty, remainingToAllocate);
      if (takeQty <= 0) continue;

      const shareRatio = allocatableTotal > 0 ? takeQty / allocatableTotal : 1;
      const sliceResellable = Math.min(takeQty, distributedReturnedResellable);
      distributedReturnedResellable -= sliceResellable;
      const sliceDamaged = Math.min(takeQty - sliceResellable, distributedReturnedDamaged);
      distributedReturnedDamaged -= sliceDamaged;

      const sliceRefund =
        remainingToAllocate === takeQty
          ? distributedRefund
          : roundMoney(refundAmount * shareRatio);
      distributedRefund = fromPaisa(Math.max(0, toPaisa(distributedRefund) - toPaisa(sliceRefund)));

      const sliceExpense =
        remainingToAllocate === takeQty
          ? distributedExpense
          : roundMoney(returnExpense * shareRatio);
      distributedExpense = fromPaisa(Math.max(0, toPaisa(distributedExpense) - toPaisa(sliceExpense)));

      const grossSliceSale = roundMoney(revPerUnit * takeQty);
      const dm = getOrCreateDateMetric(batch.mainCategory, batch.purchaseDate);

      let sliceNetSale = 0;
      let sliceCogs = 0;
      let effectiveSoldQty = takeQty;
      let statusTag: AllocatedSaleDetail['statusTag'] = 'delivered';

      if (isCourierReturned) {
        // Parcel returned by courier before customer accepted -> sale removed from revenue
        sliceNetSale = 0;
        effectiveSoldQty = sliceResellable > 0 ? takeQty - sliceResellable : takeQty;
        // Damaged goods keep their purchase cost as a loss; resellable goods recover stock cost
        sliceCogs = sliceResellable >= takeQty ? 0 : roundMoney(batch.unitCost * (takeQty - sliceResellable));
        statusTag = sliceDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
      } else if (sliceResellable > 0 || sliceDamaged > 0) {
        // Customer post-delivery return + refund
        sliceNetSale = roundMoney(Math.max(0, grossSliceSale - sliceRefund));
        effectiveSoldQty = Math.max(0, takeQty - sliceResellable);
        sliceCogs = roundMoney(batch.unitCost * effectiveSoldQty);
        statusTag = sliceDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
      } else if (sliceRefund > 0) {
        // Partial refund without physical return (customer kept product)
        sliceNetSale = roundMoney(Math.max(0, grossSliceSale - sliceRefund));
        sliceCogs = roundMoney(batch.unitCost * takeQty);
        statusTag = 'partial_refund';
      } else {
        // Normal delivered sale
        sliceNetSale = grossSliceSale;
        sliceCogs = roundMoney(batch.unitCost * takeQty);
        statusTag = 'delivered';
      }

      const sliceNetProfit = roundMoney(sliceNetSale - sliceCogs - sliceExpense);

      // Update batch item counters
      batch.soldQty += Math.max(0, isFullCustomerReturn && sliceResellable >= takeQty ? 0 : effectiveSoldQty);
      batch.returnedQty += sliceResellable + sliceDamaged;
      batch.damagedQty += sliceDamaged;
      // Resellable returned items come back to batch remaining count
      batch.remainingQty = Math.max(0, batch.purchasedQty - batch.soldQty - batch.damagedQty);

      // Update date aggregate metrics
      dm.totalSoldQty += Math.max(0, effectiveSoldQty);
      dm.totalReturnedQty += sliceResellable + sliceDamaged;
      dm.totalDamagedQty += sliceDamaged;
      dm.grossSales = fromPaisa(toPaisa(dm.grossSales) + toPaisa(grossSliceSale));
      dm.refundTotal = fromPaisa(toPaisa(dm.refundTotal) + toPaisa(sliceRefund));
      dm.returnExpenseTotal = fromPaisa(toPaisa(dm.returnExpenseTotal) + toPaisa(sliceExpense));
      dm.netSales = fromPaisa(toPaisa(dm.netSales) + toPaisa(sliceNetSale));
      dm.soldCogs = fromPaisa(toPaisa(dm.soldCogs) + toPaisa(sliceCogs));
      dm.netProfit = fromPaisa(
        toPaisa(dm.netSales) - toPaisa(dm.soldCogs) - toPaisa(dm.returnExpenseTotal)
      );

      dm.matchedSales.push({
        allocationId: `${sale.saleKey}__${batch.key}`,
        saleKey: sale.saleKey,
        sourceType: sale.sourceType,
        referenceCode: sale.referenceCode,
        saleDate: sale.saleDate,
        productName: sale.productName,
        productCode: sale.productCode,
        purchaseId: batch.purchaseId,
        purchaseDate: batch.purchaseDate,
        quantity: takeQty,
        unitCost: batch.unitCost,
        allocatedCogs: sliceCogs,
        grossSaleAmount: grossSliceSale,
        refundAdjustment: sliceRefund,
        returnExpense: sliceExpense,
        netSaleAmount: sliceNetSale,
        netProfit: sliceNetProfit,
        statusTag,
      });

      if (activeReturnRecord && !dm.matchedReturns.some((x) => x.id === activeReturnRecord!.id)) {
        dm.matchedReturns.push(activeReturnRecord);
      }

      remainingToAllocate -= takeQty;
    }
  }

  // 5. Handle any remaining returnRecords NOT yet consumed (e.g., SHIPPED courier returns, manual returns, unlinked returns)
  for (const r of returnRecords) {
    if (consumedReturnIds.has(r.id)) continue;
    consumedReturnIds.add(r.id);

    // Try explicit purchaseId first, then latest matching purchase in that category
    let targetDate = '';
    if (r.purchaseId) {
      const linkedPur = purchases.find((p) => p.id === r.purchaseId);
      if (linkedPur) targetDate = linkedPur.purchaseDate;
    }
    if (!targetDate && r.purchaseDate) {
      targetDate = r.purchaseDate;
    }
    if (!targetDate) {
      const matchingBatch = [...batchList]
        .reverse()
        .find((b) => b.mainCategory === r.mainCategory && isBatchMatch(b, r));
      if (matchingBatch) targetDate = matchingBatch.purchaseDate;
    }
    if (!targetDate) continue;

    const dm = getOrCreateDateMetric(r.mainCategory, targetDate);
    if (!dm.matchedReturns.some((x) => x.id === r.id)) {
      dm.matchedReturns.push(r);
    }
    const expense = Math.max(0, Number(r.totalReturnExpense) || 0);
    const refund = r.returnType === 'customer_return' ? Math.max(0, Number(r.refundAmount) || 0) : 0;
    const qty = Math.max(0, Math.floor(Number(r.returnQuantity) || 0));

    dm.returnExpenseTotal = fromPaisa(toPaisa(dm.returnExpenseTotal) + toPaisa(expense));
    dm.refundTotal = fromPaisa(toPaisa(dm.refundTotal) + toPaisa(refund));
    dm.totalReturnedQty += qty;
    if (r.stockCondition === 'damaged') {
      dm.totalDamagedQty += qty;
    }
    // Deduct standalone return expenses and refunds from profit
    dm.netSales = fromPaisa(Math.max(0, toPaisa(dm.netSales) - toPaisa(refund)));
    dm.netProfit = fromPaisa(
      toPaisa(dm.netSales) - toPaisa(dm.soldCogs) - toPaisa(dm.returnExpenseTotal)
    );
  }

  // 6. Finalize remainingQty on every dateMetric
  for (const dm of dateMetricsMap.values()) {
    dm.totalRemainingQty = dm.productMetrics.reduce((sum, pm) => sum + pm.remainingQty, 0);
  }

  // 7. Build Damaged / Returned Stock Summary (strictly separated from sellable stock!)
  const damagedMap = new Map<string, DamagedStockEntry>();
  let totalDamagedUnits = 0;

  for (const r of returnRecords) {
    if (r.stockCondition !== 'damaged') continue;
    const qty = Math.max(1, Math.floor(Number(r.returnQuantity) || 1));
    totalDamagedUnits += qty;
    const productKey = r.productId || normStr(r.productCode) || normStr(r.productName);
    let entry = damagedMap.get(productKey);
    if (!entry) {
      entry = {
        productKey,
        productName: r.productName,
        productCode: r.productCode,
        mainCategory: r.mainCategory,
        quantity: 0,
        lastReturnDate: r.returnDate,
        estimatedLoss: 0,
      };
      damagedMap.set(productKey, entry);
    }
    entry.quantity += qty;
    if (r.returnDate > entry.lastReturnDate) entry.lastReturnDate = r.returnDate;
    entry.estimatedLoss = fromPaisa(
      toPaisa(entry.estimatedLoss) + toPaisa(r.totalReturnExpense || 0) + toPaisa(r.refundAmount || 0)
    );
  }

  // 8. Identify existing orders with return/refund activity not yet recorded in purchaseReturnRecords
  const pendingOrderReturns = orders.filter((o) => {
    const hasActivity =
      o.returnStatus === 'RECEIVED' ||
      o.returnStatus === 'APPROVED' ||
      o.refundStatus === 'refunded' ||
      o.refundStatus === 'pending';
    if (!hasActivity) return false;
    const recorded = returnsByOrderId.get(o.id);
    return !recorded || recorded.length === 0;
  });

  return {
    dateMetricsMap,
    returnsById,
    returnsByOrderId,
    damagedStockEntries: Array.from(damagedMap.values()).sort((a, b) =>
      b.lastReturnDate.localeCompare(a.lastReturnDate)
    ),
    totalDamagedUnits,
    pendingOrderReturns,
  };
}
