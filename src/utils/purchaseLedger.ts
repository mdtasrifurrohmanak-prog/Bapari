import type {
  CustomerOrder,
  Invoice,
  MainCategory,
  Product,
  ProductCost,
  PurchaseBatchItem,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesProfitLedgerEntry,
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
  batchSupplier: string;
  itemId: string;
  productId?: string;
  productCode?: string;
  productName: string;
  category?: string;
  isCustom?: boolean;
  unitCost: number;
  sellingPrice?: number;
  snapshotStock?: number;
  currentStock?: number;
  supplierName?: string;
  size?: string;
  color?: string;
  costSource?: 'product_cost' | 'last_purchase' | 'manual';
  purchasedQty: number;
  soldQty: number;
  returnedQty: number;
  damagedQty: number;
  remainingQty: number;
}

export type SaleCostSource = 'purchase_batch' | 'sales_ledger' | 'product_cost';

export interface AllocatedSaleDetail {
  allocationId: string;
  saleKey: string;
  sourceType: 'order' | 'invoice';
  referenceCode: string; // orderNumber or invoiceNumber
  saleDate: string;
  mainCategory: MainCategory;
  productName: string;
  productCode: string;
  purchaseId: string;
  purchaseDate: string;
  batchSupplier: string;
  costSource: SaleCostSource;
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

export interface UncostedSaleEntry {
  saleKey: string;
  sourceType: 'order' | 'invoice';
  orderId: string;
  invoiceId: string;
  referenceCode: string;
  saleDate: string;
  mainCategory: MainCategory;
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  netSaleAmount: number;
  refundAdjustment: number;
  returnExpense: number;
  reason: 'no_cost_record';
}

export interface HistoricalCategorySummary {
  count: number;
  units: number;
  soldCogs: number;
  netSales: number;
  refundTotal: number;
  returnExpenseTotal: number;
  netProfit: number;
  sales: AllocatedSaleDetail[];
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

export interface AutoProductInfo {
  productId: string;
  productCode: string;
  productName: string;
  mainCategory: MainCategory;
  category: string;
  unitCost: number;
  costSource: 'product_cost' | 'last_purchase' | 'manual';
  sellingPrice?: number;
  snapshotStock: number;
  supplierName: string;
  size?: string;
  color?: string;
}

export interface PurchaseLedgerSnapshot {
  dateMetricsMap: Map<string, PurchaseDateMetrics>;
  returnsById: Map<string, PurchaseReturnRecord>;
  returnsByOrderId: Map<string, PurchaseReturnRecord[]>;
  damagedStockEntries: DamagedStockEntry[];
  totalDamagedUnits: number;
  pendingOrderReturns: CustomerOrder[];
  historicalCostedSales: AllocatedSaleDetail[];
  historicalSummaryByCategory: Record<MainCategory, HistoricalCategorySummary>;
  uncostedSales: UncostedSaleEntry[];
  uncostedByCategory: Record<MainCategory, UncostedSaleEntry[]>;
  pendingOrdersCountByCategory: Record<MainCategory, number>;
}

function normStr(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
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
        mainCategory: isValidMainCategory(item.mainCategory)
          ? item.mainCategory
          : resolvePurchaseMainCategory(purchase),
        category: item.category || undefined,
        isCustom: Boolean(item.isCustom),
        quantity: qty,
        unitCost,
        lineTotal,
        sellingPrice:
          typeof item.sellingPrice === 'number' && Number.isFinite(item.sellingPrice) && item.sellingPrice >= 0
            ? roundMoney(item.sellingPrice)
            : undefined,
        snapshotStock:
          typeof item.snapshotStock === 'number' && Number.isFinite(item.snapshotStock) && item.snapshotStock >= 0
            ? Math.floor(item.snapshotStock)
            : undefined,
        supplierName: item.supplierName || undefined,
        size: item.size || undefined,
        color: item.color || undefined,
        costSource: item.costSource || undefined,
      };
    });
  }

  // Backward compatibility for existing records saved before batch items[]
  const qty = Math.max(1, Math.floor(Number(purchase.quantity) || 1));
  const productCost = Math.max(0, Number(purchase.productCost) || 0);
  const unitCost = roundMoney(productCost / qty);
  const mc = resolvePurchaseMainCategory(purchase);
  const label = getCategoryMeta(mc).labelBn;
  return [
    {
      itemId: 'legacy_0',
      productName: purchase.supplierName ? `${label} (${purchase.supplierName})` : `${label} ব্যাচ`,
      mainCategory: mc,
      category: purchase.category || label,
      isCustom: true,
      quantity: qty,
      unitCost,
      lineTotal: roundMoney(productCost),
      supplierName: purchase.supplierName || undefined,
    },
  ];
}

export function lookupAutoProductInfo(
  prod: Product,
  productCosts: ProductCost[],
  purchases: PurchaseRecord[]
): AutoProductInfo {
  const mc = inferMainCategory(prod);
  const catLabel = prod.category?.trim() || getCategoryMeta(mc).labelBn;

  // 1. Check ProductCost vault first (by productId -> productCode -> productName)
  const prodCodeNorm = normStr(prod.code);
  const prodNameNorm = normStr(prod.name);
  const costMatch =
    productCosts.find((c) => c.productId && c.productId === prod.id) ||
    (prodCodeNorm ? productCosts.find((c) => normStr(c.productCode) === prodCodeNorm) : undefined) ||
    (prodNameNorm ? productCosts.find((c) => normStr(c.productName) === prodNameNorm) : undefined);

  // 2. Also find the most recent PurchaseRecord item for fallback cost / supplier
  const sortedDesc = [...purchases].sort((a, b) => {
    const byDate = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
    if (byDate !== 0) return byDate;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  let latestItemCost = 0;
  let latestSupplier = '';
  for (const p of sortedDesc) {
    if (!Array.isArray(p.items)) continue;
    const hit = p.items.find((it) => {
      if (it.productId && it.productId === prod.id) return true;
      if (prodCodeNorm && normStr(it.productCode) === prodCodeNorm) return true;
      if (prodNameNorm && normStr(it.productName) === prodNameNorm) return true;
      return false;
    });
    if (hit && Number(hit.unitCost) > 0) {
      latestItemCost = roundMoney(Number(hit.unitCost));
      latestSupplier = hit.supplierName || p.supplierName || '';
      break;
    }
  }

  let unitCost = 0;
  let costSource: AutoProductInfo['costSource'] = 'manual';
  if (costMatch && Number(costMatch.purchaseCost) > 0) {
    unitCost = roundMoney(Number(costMatch.purchaseCost));
    costSource = 'product_cost';
  } else if (latestItemCost > 0) {
    unitCost = latestItemCost;
    costSource = 'last_purchase';
  }

  const sellingPrice =
    typeof prod.sellingPrice === 'number' && Number.isFinite(prod.sellingPrice) && prod.sellingPrice >= 0
      ? roundMoney(prod.sellingPrice)
      : undefined;

  return {
    productId: prod.id,
    productCode: prod.code || '',
    productName: prod.name,
    mainCategory: mc,
    category: catLabel,
    unitCost,
    costSource,
    sellingPrice,
    snapshotStock: Math.max(0, Math.floor(Number(prod.stockQuantity) || 0)),
    supplierName: costMatch?.supplierName?.trim() || prod.supplierName?.trim() || latestSupplier || '',
    size: prod.size?.trim() || undefined,
    color: prod.color?.trim() || undefined,
  };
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

function makeEmptyHistoricalSummary(): HistoricalCategorySummary {
  return {
    count: 0,
    units: 0,
    soldCogs: 0,
    netSales: 0,
    refundTotal: 0,
    returnExpenseTotal: 0,
    netProfit: 0,
    sales: [],
  };
}

function findHistoricalUnitCost(params: {
  sale: NormalizedDeliveredSale;
  salesProfitLedger: SalesProfitLedgerEntry[];
  productCosts: ProductCost[];
}): { unitCost: number; source: 'sales_ledger' | 'product_cost' } | null {
  const { sale, salesProfitLedger, productCosts } = params;
  const sCode = normStr(sale.productCode);
  const sName = normStr(sale.productName);

  // Priority A: Exact historical snapshot from salesProfitLedger for this invoice
  if (sale.invoiceId && salesProfitLedger.length > 0) {
    const ledgerMatch = salesProfitLedger.find((entry) => {
      if (entry.status === 'cancelled') return false;
      if (entry.invoiceId !== sale.invoiceId) return false;
      if (Number(entry.purchaseCostPerUnit) <= 0) return false;
      if (sale.productId && entry.productId === sale.productId) return true;
      if (sCode && normStr(entry.productCode) === sCode) return true;
      if (sName && normStr(entry.productName) === sName) return true;
      return false;
    });
    if (ledgerMatch) {
      return {
        unitCost: roundMoney(Number(ledgerMatch.purchaseCostPerUnit)),
        source: 'sales_ledger',
      };
    }
  }

  // Priority B: Reliable stored ProductCost vault entry
  if (productCosts.length > 0) {
    const costMatch =
      (sale.productId ? productCosts.find((c) => c.productId === sale.productId && Number(c.purchaseCost) > 0) : undefined) ||
      (sCode ? productCosts.find((c) => normStr(c.productCode) === sCode && Number(c.purchaseCost) > 0) : undefined) ||
      (sName ? productCosts.find((c) => normStr(c.productName) === sName && Number(c.purchaseCost) > 0) : undefined);

    if (costMatch) {
      return {
        unitCost: roundMoney(Number(costMatch.purchaseCost)),
        source: 'product_cost',
      };
    }
  }

  return null;
}

export function computePurchaseLedgerSnapshot(params: {
  purchases: PurchaseRecord[];
  orders: CustomerOrder[];
  invoices: Invoice[];
  returnRecords: PurchaseReturnRecord[];
  products: Product[];
  productCosts?: ProductCost[];
  salesProfitLedger?: SalesProfitLedgerEntry[];
}): PurchaseLedgerSnapshot {
  const {
    purchases,
    orders,
    invoices,
    returnRecords,
    products,
    productCosts = [],
    salesProfitLedger = [],
  } = params;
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

  for (const p of sortedPurchases) {
    const mc = resolvePurchaseMainCategory(p);
    const items = normalizePurchaseItems(p);
    const dm = getOrCreateDateMetric(mc, p.purchaseDate);

    for (const item of items) {
      const liveProd = item.productId ? productsById.get(item.productId) : undefined;
      const metric: BatchItemMetric & { mainCategory: MainCategory; createdAt: string } = {
        key: `${p.id}::${item.itemId}`,
        purchaseId: p.id,
        purchaseDate: p.purchaseDate,
        batchSupplier: p.supplierName || '',
        itemId: item.itemId,
        productId: item.productId,
        productCode: item.productCode || liveProd?.code,
        productName: item.productName,
        category: item.category || liveProd?.category || getCategoryMeta(mc).labelBn,
        isCustom: item.isCustom,
        unitCost: item.unitCost,
        sellingPrice:
          item.sellingPrice !== undefined
            ? item.sellingPrice
            : liveProd && typeof liveProd.sellingPrice === 'number'
              ? liveProd.sellingPrice
              : undefined,
        snapshotStock: item.snapshotStock,
        currentStock: liveProd ? Math.max(0, Math.floor(Number(liveProd.stockQuantity) || 0)) : undefined,
        supplierName: item.supplierName || p.supplierName || undefined,
        size: item.size || liveProd?.size || undefined,
        color: item.color || liveProd?.color || undefined,
        costSource: item.costSource,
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
  const seenOrderIds = new Set<string>();
  const pendingOrdersCountByCategory: Record<MainCategory, number> = {
    shoes: 0,
    panjabi: 0,
    'three-piece': 0,
  };
  const deliveredSales: NormalizedDeliveredSale[] = [];

  for (const o of orders) {
    if (seenOrderIds.has(o.id)) continue;
    seenOrderIds.add(o.id);

    if (o.invoiceId) {
      orderLinkedInvoiceIds.add(o.invoiceId);
    }

    const prod = o.productId ? productsById.get(o.productId) : undefined;
    const mc = prod
      ? inferMainCategory(prod)
      : inferMainCategory({ code: o.productCode, name: o.productName });

    // STRICTLY count only DELIVERED orders toward completed sales & profit!
    if (o.status !== 'DELIVERED') {
      const isCancelled =
        o.status === 'ADMIN_CANCELLED' || o.status === 'CUSTOMER_CANCELLED';
      if (!isCancelled) {
        pendingOrdersCountByCategory[mc] += 1;
      }
      continue;
    }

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
    // Also skip invoices that carry a non-DELIVERED online orderStatus
    if (inv.orderStatus && inv.orderStatus !== 'DELIVERED') continue;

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

  // Historical costed & uncosted tracking (NEVER guesses unknown costs!)
  const historicalCostedSales: AllocatedSaleDetail[] = [];
  const historicalSummaryByCategory: Record<MainCategory, HistoricalCategorySummary> = {
    shoes: makeEmptyHistoricalSummary(),
    panjabi: makeEmptyHistoricalSummary(),
    'three-piece': makeEmptyHistoricalSummary(),
  };
  const uncostedSales: UncostedSaleEntry[] = [];
  const uncostedByCategory: Record<MainCategory, UncostedSaleEntry[]> = {
    shoes: [],
    panjabi: [],
    'three-piece': [],
  };

  // 4. FIFO Allocation + Historical Cost Fallback + Return/Refund Profit Adjustments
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

    // Prefer same-category FIFO matching batches; fallback to exact productId across categories
    let allMatchingBatches = batchList.filter(
      (b) => b.mainCategory === sale.mainCategory && b.remainingQty > 0 && isBatchMatch(b, sale)
    );
    if (allMatchingBatches.length === 0 && sale.productId) {
      allMatchingBatches = batchList.filter(
        (b) => b.remainingQty > 0 && b.productId && b.productId === sale.productId
      );
    }

    // Temporally accurate FIFO: prefer batches purchased on or before the sale date.
    // Do NOT let a pre-batch historical sale steal stock from a future batch if a reliable
    // historical cost (salesProfitLedger / productCosts) exists!
    const earlierOrSameBatches = sale.saleDate
      ? allMatchingBatches.filter((b) => !b.purchaseDate || b.purchaseDate <= sale.saleDate)
      : allMatchingBatches;

    let candidateBatches = earlierOrSameBatches;
    if (candidateBatches.length === 0 && allMatchingBatches.length > 0) {
      const preBatchHistCost = findHistoricalUnitCost({
        sale,
        salesProfitLedger,
        productCosts,
      });
      if (!preBatchHistCost) {
        candidateBatches = allMatchingBatches;
      }
    }

    let distributedReturnedResellable = returnedResellableQty;
    let distributedReturnedDamaged = returnedDamagedQty;
    let distributedRefund = refundAmount;
    let distributedExpense = returnExpense;

    const totalSaleUnits = sale.quantity;

    // 4a. Allocate against FIFO Purchase Batches first
    for (const batch of candidateBatches) {
      if (remainingToAllocate <= 0) break;
      const takeQty = Math.min(batch.remainingQty, remainingToAllocate);
      if (takeQty <= 0) continue;

      const shareRatio = totalSaleUnits > 0 ? takeQty / totalSaleUnits : 1;
      const sliceResellable = Math.min(takeQty, distributedReturnedResellable);
      distributedReturnedResellable -= sliceResellable;
      const sliceDamaged = Math.min(takeQty - sliceResellable, distributedReturnedDamaged);
      distributedReturnedDamaged -= sliceDamaged;

      const isFinalSlice = remainingToAllocate === takeQty;
      const sliceRefund = isFinalSlice
        ? distributedRefund
        : roundMoney(refundAmount * shareRatio);
      distributedRefund = fromPaisa(Math.max(0, toPaisa(distributedRefund) - toPaisa(sliceRefund)));

      const sliceExpense = isFinalSlice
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
        sliceNetSale = 0;
        effectiveSoldQty = sliceResellable > 0 ? takeQty - sliceResellable : takeQty;
        sliceCogs = sliceResellable >= takeQty ? 0 : roundMoney(batch.unitCost * (takeQty - sliceResellable));
        statusTag = sliceDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
      } else if (sliceResellable > 0 || sliceDamaged > 0) {
        sliceNetSale = roundMoney(Math.max(0, grossSliceSale - sliceRefund));
        effectiveSoldQty = Math.max(0, takeQty - sliceResellable);
        sliceCogs = roundMoney(batch.unitCost * effectiveSoldQty);
        statusTag = sliceDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
      } else if (sliceRefund > 0) {
        sliceNetSale = roundMoney(Math.max(0, grossSliceSale - sliceRefund));
        sliceCogs = roundMoney(batch.unitCost * takeQty);
        statusTag = 'partial_refund';
      } else {
        sliceNetSale = grossSliceSale;
        sliceCogs = roundMoney(batch.unitCost * takeQty);
        statusTag = 'delivered';
      }

      const sliceNetProfit = roundMoney(sliceNetSale - sliceCogs - sliceExpense);

      batch.soldQty += Math.max(0, isFullCustomerReturn && sliceResellable >= takeQty ? 0 : effectiveSoldQty);
      batch.returnedQty += sliceResellable + sliceDamaged;
      batch.damagedQty += sliceDamaged;
      batch.remainingQty = Math.max(0, batch.purchasedQty - batch.soldQty - batch.damagedQty);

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
        mainCategory: batch.mainCategory,
        productName: sale.productName,
        productCode: sale.productCode,
        purchaseId: batch.purchaseId,
        purchaseDate: batch.purchaseDate,
        batchSupplier: batch.batchSupplier,
        costSource: 'purchase_batch',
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

    // 4b. Handle any remaining qty NOT covered by purchase batches (historical / legacy sales)
    if (remainingToAllocate > 0) {
      const remQty = remainingToAllocate;
      const grossRemSale = roundMoney(revPerUnit * remQty);
      const remResellable = Math.min(remQty, distributedReturnedResellable);
      const remDamaged = Math.min(remQty - remResellable, distributedReturnedDamaged);
      const remRefund = distributedRefund;
      const remExpense = distributedExpense;

      const historicalCost = findHistoricalUnitCost({
        sale,
        salesProfitLedger,
        productCosts,
      });

      if (historicalCost) {
        let netRemSale = 0;
        let remCogs = 0;
        let effQty = remQty;
        let statusTag: AllocatedSaleDetail['statusTag'] = 'delivered';

        if (isCourierReturned) {
          netRemSale = 0;
          effQty = remResellable > 0 ? remQty - remResellable : remQty;
          remCogs = remResellable >= remQty ? 0 : roundMoney(historicalCost.unitCost * (remQty - remResellable));
          statusTag = remDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
        } else if (remResellable > 0 || remDamaged > 0) {
          netRemSale = roundMoney(Math.max(0, grossRemSale - remRefund));
          effQty = Math.max(0, remQty - remResellable);
          remCogs = roundMoney(historicalCost.unitCost * effQty);
          statusTag = remDamaged > 0 ? 'returned_damaged' : 'returned_resellable';
        } else if (remRefund > 0) {
          netRemSale = roundMoney(Math.max(0, grossRemSale - remRefund));
          remCogs = roundMoney(historicalCost.unitCost * remQty);
          statusTag = 'partial_refund';
        } else {
          netRemSale = grossRemSale;
          remCogs = roundMoney(historicalCost.unitCost * remQty);
          statusTag = 'delivered';
        }

        const remProfit = roundMoney(netRemSale - remCogs - remExpense);
        const detail: AllocatedSaleDetail = {
          allocationId: `${sale.saleKey}__hist_${historicalCost.source}`,
          saleKey: sale.saleKey,
          sourceType: sale.sourceType,
          referenceCode: sale.referenceCode,
          saleDate: sale.saleDate,
          mainCategory: sale.mainCategory,
          productName: sale.productName,
          productCode: sale.productCode,
          purchaseId: '',
          purchaseDate: '',
          batchSupplier: '',
          costSource: historicalCost.source,
          quantity: remQty,
          unitCost: historicalCost.unitCost,
          allocatedCogs: remCogs,
          grossSaleAmount: grossRemSale,
          refundAdjustment: remRefund,
          returnExpense: remExpense,
          netSaleAmount: netRemSale,
          netProfit: remProfit,
          statusTag,
        };

        historicalCostedSales.push(detail);
        const hs = historicalSummaryByCategory[sale.mainCategory];
        hs.count += 1;
        hs.units += effQty;
        hs.soldCogs = fromPaisa(toPaisa(hs.soldCogs) + toPaisa(remCogs));
        hs.netSales = fromPaisa(toPaisa(hs.netSales) + toPaisa(netRemSale));
        hs.refundTotal = fromPaisa(toPaisa(hs.refundTotal) + toPaisa(remRefund));
        hs.returnExpenseTotal = fromPaisa(toPaisa(hs.returnExpenseTotal) + toPaisa(remExpense));
        hs.netProfit = fromPaisa(
          toPaisa(hs.netSales) - toPaisa(hs.soldCogs) - toPaisa(hs.returnExpenseTotal)
        );
        hs.sales.push(detail);
      } else {
        // ZERO guessing! Mark strictly as uncosted so owner can fill cost later.
        const uncostedEntry: UncostedSaleEntry = {
          saleKey: `${sale.saleKey}__uncosted`,
          sourceType: sale.sourceType,
          orderId: sale.orderId,
          invoiceId: sale.invoiceId,
          referenceCode: sale.referenceCode,
          saleDate: sale.saleDate,
          mainCategory: sale.mainCategory,
          productId: sale.productId,
          productCode: sale.productCode,
          productName: sale.productName,
          quantity: remQty,
          netSaleAmount: roundMoney(Math.max(0, grossRemSale - remRefund)),
          refundAdjustment: remRefund,
          returnExpense: remExpense,
          reason: 'no_cost_record',
        };
        uncostedSales.push(uncostedEntry);
        uncostedByCategory[sale.mainCategory].push(uncostedEntry);

        // If a return record was tied exclusively to this uncosted sale, attach it to target purchase date if specified
        if (activeReturnRecord && candidateBatches.length === 0) {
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
      }
    }
  }

  // 5. Handle any remaining returnRecords NOT yet consumed (e.g., SHIPPED courier returns, manual returns, unlinked returns)
  for (const r of returnRecords) {
    if (consumedReturnIds.has(r.id)) continue;
    consumedReturnIds.add(r.id);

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

  // Sort historical & uncosted newest-first for readable UI
  for (const mc of ['shoes', 'panjabi', 'three-piece'] as MainCategory[]) {
    historicalSummaryByCategory[mc].sales.sort((a, b) =>
      (b.saleDate || '').localeCompare(a.saleDate || '')
    );
    uncostedByCategory[mc].sort((a, b) => (b.saleDate || '').localeCompare(a.saleDate || ''));
  }

  return {
    dateMetricsMap,
    returnsById,
    returnsByOrderId,
    damagedStockEntries: Array.from(damagedMap.values()).sort((a, b) =>
      b.lastReturnDate.localeCompare(a.lastReturnDate)
    ),
    totalDamagedUnits,
    pendingOrderReturns,
    historicalCostedSales,
    historicalSummaryByCategory,
    uncostedSales,
    uncostedByCategory,
    pendingOrdersCountByCategory,
  };
}

export interface PurchaseRecordProfitSummary {
  purchaseId: string;
  mainCategory: MainCategory;
  supplierKey: string;
  supplierName: string;
  linkedProductCount: number;
  linkedTotalUnits: number;
  soldUnits: number;
  remainingUnits: number;
  soldPurchaseCost: number; // মোট ক্রয়মূল্য (বিক্রি হওয়া প্রোডাক্টের)
  soldRevenue: number; // মোট বিক্রয়মূল্য
  netProfit: number; // মোট লাভ (soldRevenue - soldPurchaseCost)
}

export interface SupplierProfitSummary {
  supplierKey: string;
  supplierName: string;
  mainCategory: MainCategory;
  recordCount: number;
  totalPurchaseExpense: number;
  linkedTotalUnits: number;
  soldUnits: number;
  remainingUnits: number;
  soldPurchaseCost: number;
  soldRevenue: number;
  netProfit: number;
}

export interface InvoicePurchaseSummarySnapshot {
  byPurchaseId: Map<string, PurchaseRecordProfitSummary>;
  bySupplierKey: Map<string, SupplierProfitSummary>;
}

/**
 * Computes automated purchase-sales-profit strictly from CONFIRMED (non-cancelled) invoices ONLY.
 * - Un-invoiced orders are NEVER counted.
 * - Cancelled invoices (status === 'cancelled') are NEVER counted.
 * - Duplicate invoice IDs are strictly deduplicated so an invoice is NEVER counted twice.
 * - Same product purchased from multiple shops (e.g., আদি কুটুম, লাইফ ফ্যাশন) uses strict FIFO
 *   chronological allocation so each sale deducts stock and unitCost from the oldest batch first.
 * - Tracks partial sales accurately with remainingUnits on both batch and supplier levels.
 */
export function computeInvoiceConfirmedPurchaseSummary(params: {
  purchases: PurchaseRecord[];
  invoices: Invoice[];
  products: Product[];
}): InvoicePurchaseSummarySnapshot {
  const { purchases, invoices, products } = params;
  const productsById = new Map(products.map((p) => [p.id, p]));

  const byPurchaseId = new Map<string, PurchaseRecordProfitSummary>();
  const bySupplierKey = new Map<string, SupplierProfitSummary>();

  interface FifoSlot {
    purchaseId: string;
    purchaseDate: string;
    mainCategory: MainCategory;
    supplierKey: string;
    productId: string;
    productCode: string;
    productName: string;
    unitCost: number;
    remainingQty: number;
  }

  const slots: FifoSlot[] = [];

  // Sort purchase records chronologically for accurate FIFO stock consumption
  const sortedPurchases = [...purchases].sort((a, b) => {
    const byDate = (a.purchaseDate || '').localeCompare(b.purchaseDate || '');
    if (byDate !== 0) return byDate;
    const byTime = (a.createdAt || '').localeCompare(b.createdAt || '');
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });

  for (const p of sortedPurchases) {
    const mc = resolvePurchaseMainCategory(p);
    const displaySupplier = (p.supplierName || '').trim() || getCategoryMeta(mc).labelBn;
    const supplierKey = `${mc}::${normStr(displaySupplier)}`;

    const realItems = Array.isArray(p.items)
      ? p.items.filter((it) => !it.itemId?.startsWith('legacy_'))
      : [];

    const linkedTotalUnits = realItems.reduce(
      (sum, it) => sum + Math.max(0, Math.floor(Number(it.quantity) || 0)),
      0
    );

    const summary: PurchaseRecordProfitSummary = {
      purchaseId: p.id,
      mainCategory: mc,
      supplierKey,
      supplierName: displaySupplier,
      linkedProductCount: realItems.length,
      linkedTotalUnits,
      soldUnits: 0,
      remainingUnits: linkedTotalUnits,
      soldPurchaseCost: 0,
      soldRevenue: 0,
      netProfit: 0,
    };
    byPurchaseId.set(p.id, summary);

    let sup = bySupplierKey.get(supplierKey);
    if (!sup) {
      sup = {
        supplierKey,
        supplierName: displaySupplier,
        mainCategory: mc,
        recordCount: 0,
        totalPurchaseExpense: 0,
        linkedTotalUnits: 0,
        soldUnits: 0,
        remainingUnits: 0,
        soldPurchaseCost: 0,
        soldRevenue: 0,
        netProfit: 0,
      };
      bySupplierKey.set(supplierKey, sup);
    }
    const otherSum =
      Math.max(0, Number(p.transportCost) || 0) +
      Math.max(0, Number(p.foodCost) || 0) +
      Math.max(0, Number(p.otherCost) || 0);
    const recTotal =
      Math.max(0, Number(p.totalCost) || 0) ||
      Math.max(0, Number(p.productCost) || 0) +
        Math.max(0, Number(p.parcelCost) || 0) +
        otherSum;

    sup.recordCount += 1;
    sup.totalPurchaseExpense = fromPaisa(
      toPaisa(sup.totalPurchaseExpense) + toPaisa(recTotal)
    );
    sup.linkedTotalUnits += linkedTotalUnits;
    sup.remainingUnits = Math.max(0, sup.linkedTotalUnits - sup.soldUnits);

    for (const item of realItems) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      slots.push({
        purchaseId: p.id,
        purchaseDate: p.purchaseDate || '',
        mainCategory: mc,
        supplierKey,
        productId: item.productId || '',
        productCode: item.productCode || '',
        productName: item.productName || '',
        unitCost: roundMoney(Math.max(0, Number(item.unitCost) || 0)),
        remainingQty: qty,
      });
    }
  }

  // Strictly count ONLY confirmed (non-cancelled) invoices, deduplicated by invoice ID!
  const seenInvoiceIds = new Set<string>();
  const confirmedInvoices = [...invoices]
    .filter((inv) => {
      if (!inv || !inv.id) return false;
      if (inv.status === 'cancelled') return false;
      if (seenInvoiceIds.has(inv.id)) return false;
      seenInvoiceIds.add(inv.id);
      return true;
    })
    .sort((a, b) => {
      const byDate = (a.invoiceDate || '').localeCompare(b.invoiceDate || '');
      if (byDate !== 0) return byDate;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

  const matchesSlot = (
    slot: FifoSlot,
    item: { productId?: string; productCode?: string; productName?: string }
  ): boolean => {
    if (slot.productId && item.productId && slot.productId === item.productId) return true;
    const sc = normStr(slot.productCode);
    const ic = normStr(item.productCode);
    if (sc && ic && sc === ic) return true;
    const sn = normStr(slot.productName);
    const inn = normStr(item.productName);
    if (sn && inn && sn === inn) return true;
    return false;
  };

  for (const inv of confirmedInvoices) {
    const items = Array.isArray(inv.items) ? inv.items : [];
    if (items.length === 0) continue;

    const itemsSubtotal = items.reduce(
      (sum, it) =>
        sum + Math.max(0, Number(it.lineTotal) || Number(it.quantity) * Number(it.unitPrice) || 0),
      0
    );
    const invDiscount = Math.max(0, Number(inv.discount) || 0);

    for (const item of items) {
      const rawQty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      const returnedQty = Math.max(0, Math.floor(Number(item.returnedQuantity) || 0));
      const effectiveQty = Math.max(0, rawQty - returnedQty);
      if (effectiveQty <= 0) continue;

      const prod = item.productId ? productsById.get(item.productId) : undefined;
      const mc = isValidMainCategory(item.mainCategory)
        ? item.mainCategory
        : prod
          ? inferMainCategory(prod)
          : inferMainCategory({ code: item.productCode, name: item.description });

      const rawLine = Math.max(
        0,
        Number(item.lineTotal) || rawQty * (Number(item.unitPrice) || 0)
      );
      const proratedDiscount =
        itemsSubtotal > 0 ? (rawLine / itemsSubtotal) * invDiscount : 0;
      const unitSalePrice = rawQty > 0 ? Math.max(0, (rawLine - proratedDiscount) / rawQty) : 0;

      const saleItemKey = {
        productId: item.productId || '',
        productCode: item.productCode || '',
        productName: item.description || '',
      };

      // FIFO match against purchase slots: prefer same category first, then exact productId fallback
      let candidates = slots.filter(
        (s) => s.remainingQty > 0 && s.mainCategory === mc && matchesSlot(s, saleItemKey)
      );
      if (candidates.length === 0 && saleItemKey.productId) {
        candidates = slots.filter(
          (s) => s.remainingQty > 0 && s.productId && s.productId === saleItemKey.productId
        );
      }

      let remaining = effectiveQty;
      for (const slot of candidates) {
        if (remaining <= 0) break;
        const takeQty = Math.min(slot.remainingQty, remaining);
        if (takeQty <= 0) continue;

        const sliceCost = roundMoney(slot.unitCost * takeQty);
        const sliceRevenue = roundMoney(unitSalePrice * takeQty);

        slot.remainingQty -= takeQty;
        remaining -= takeQty;

        const pSum = byPurchaseId.get(slot.purchaseId);
        if (pSum) {
          pSum.soldUnits += takeQty;
          pSum.remainingUnits = Math.max(0, pSum.linkedTotalUnits - pSum.soldUnits);
          pSum.soldPurchaseCost = fromPaisa(toPaisa(pSum.soldPurchaseCost) + toPaisa(sliceCost));
          pSum.soldRevenue = fromPaisa(toPaisa(pSum.soldRevenue) + toPaisa(sliceRevenue));
          pSum.netProfit = fromPaisa(toPaisa(pSum.soldRevenue) - toPaisa(pSum.soldPurchaseCost));
        }

        const sSum = bySupplierKey.get(slot.supplierKey);
        if (sSum) {
          sSum.soldUnits += takeQty;
          sSum.remainingUnits = Math.max(0, sSum.linkedTotalUnits - sSum.soldUnits);
          sSum.soldPurchaseCost = fromPaisa(toPaisa(sSum.soldPurchaseCost) + toPaisa(sliceCost));
          sSum.soldRevenue = fromPaisa(toPaisa(sSum.soldRevenue) + toPaisa(sliceRevenue));
          sSum.netProfit = fromPaisa(toPaisa(sSum.soldRevenue) - toPaisa(sSum.soldPurchaseCost));
        }
      }
    }
  }

  return { byPurchaseId, bySupplierKey };
}
