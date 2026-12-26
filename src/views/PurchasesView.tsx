import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Layers,
  PackageCheck,
  Plus,
  Search,
  Settings2,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { PurchaseDocumentsModal } from '../components/PurchaseDocumentsModal';
import {
  deletePurchaseCategory,
  deletePurchaseEntry,
  deletePurchaseExpenseType,
  ensureDefaultPurchaseCatalog,
  savePurchaseCategory,
  savePurchaseEntry,
  savePurchaseExpenseType,
  syncPurchaseLineItemToInventory,
} from '../firebase/purchaseStore';
import type {
  Product,
  ProductCost,
  PurchaseCategory,
  PurchaseDocumentMeta,
  PurchaseEntry,
  PurchaseExpenseItem,
  PurchaseExpenseType,
  PurchaseLineItem,
  PurchaseOverheadAllocationMode,
  UserRoleProfile,
} from '../types/business';
import { formatBanglaDate, getDhakaDateString } from '../utils/dhakaTime';
import { formatBDT, roundMoney } from '../utils/money';
import {
  calculatePurchaseTotals,
  classifyExpenseBucket,
  computeWeightedAverageCost,
  exportPurchasesCsv,
  filterPurchasesByDate,
  type PurchaseDatePreset,
} from '../utils/purchases';
import { generateId } from '../utils/security';

interface PurchasesViewProps {
  purchases: PurchaseEntry[];
  categories: PurchaseCategory[];
  expenseTypes: PurchaseExpenseType[];
  orphanedDocs: PurchaseDocumentMeta[];
  products: Product[];
  productCosts: ProductCost[] | null;
  actor: UserRoleProfile;
  onNotify?: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type PurchasesTab = 'list' | 'reports' | 'manage';

interface DraftLineItem {
  id: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  quantity: string;
  unitLabel: string;
  unitPrice: string;
  manualOverhead: string;
  linkedProductId?: string;
  linkedProductCode?: string;
  linkedStockSynced?: boolean;
  syncedAt?: string;
  syncedQty?: number;
  syncedCostMethod?: 'latest_effective' | 'weighted_average' | 'keep_existing';
}

interface DraftExpenseItem {
  id: string;
  typeId: string;
  typeName: string;
  amount: string;
  note: string;
}

const DATE_PRESETS: Array<{ id: PurchaseDatePreset; label: string }> = [
  { id: 'all', label: 'সব' },
  { id: 'today', label: 'আজ' },
  { id: 'week', label: 'এই সপ্তাহ' },
  { id: 'month', label: 'এই মাস' },
  { id: 'year', label: 'এই বছর' },
  { id: 'custom', label: 'তারিখ অনুযায়ী' },
];

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  categories,
  expenseTypes,
  orphanedDocs,
  products,
  productCosts,
  actor,
  onNotify,
}) => {
  const [tab, setTab] = useState<PurchasesTab>('list');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<PurchaseDatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [search, setSearch] = useState('');

  // Ensure default categories & expense types exist once when Owner enters this module
  useEffect(() => {
    if (actor.role === 'owner' && (categories.length === 0 || expenseTypes.length === 0)) {
      ensureDefaultPurchaseCatalog(actor).catch(() => {});
    }
  }, [actor, categories.length, expenseTypes.length]);

  const costMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of productCosts ?? []) map.set(c.productId, c.purchaseCost);
    return map;
  }, [productCosts]);

  // Modals
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseEntry | null>(null);
  const [detailPurchaseId, setDetailPurchaseId] = useState<string | null>(null);
  const [docsModalPurchase, setDocsModalPurchase] = useState<PurchaseEntry | null>(null);
  const [showOrphanedDocsModal, setShowOrphanedDocsModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseEntry | null>(null);
  const [deleteDocAction, setDeleteDocAction] = useState<'keep' | 'delete_docs'>('keep');
  const [deletingPurchase, setDeletingPurchase] = useState(false);

  // Inventory Sync Modal
  const [syncTarget, setSyncTarget] = useState<{
    purchase: PurchaseEntry;
    lineItem: PurchaseLineItem;
  } | null>(null);
  const [syncProductId, setSyncProductId] = useState('');
  const [syncCostMode, setSyncCostMode] = useState<
    'weighted_average' | 'latest_effective' | 'keep_existing'
  >('weighted_average');
  const [syncingStock, setSyncingStock] = useState(false);
  const [syncError, setSyncError] = useState('');

  // Add/Edit Purchase Form State
  const [formDate, setFormDate] = useState(getDhakaDateString());
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formSupplierName, setFormSupplierName] = useState('');
  const [formSupplierPhone, setFormSupplierPhone] = useState('');
  const [formMemoNumber, setFormMemoNumber] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formAllocationMode, setFormAllocationMode] =
    useState<PurchaseOverheadAllocationMode>('by_quantity');
  const [formItems, setFormItems] = useState<DraftLineItem[]>([]);
  const [formExpenses, setFormExpenses] = useState<DraftExpenseItem[]>([]);
  const [formError, setFormError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  // Category & Expense Type Management State
  const [newCatName, setNewCatName] = useState('');
  const [newCatUnit, setNewCatUnit] = useState('পিস');
  const [editingCat, setEditingCat] = useState<PurchaseCategory | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatUnit, setEditCatUnit] = useState('');

  const [newExpName, setNewExpName] = useState('');
  const [editingExp, setEditingExp] = useState<PurchaseExpenseType | null>(null);
  const [editExpName, setEditExpName] = useState('');

  const detailPurchase = useMemo(
    () => (detailPurchaseId ? purchases.find((p) => p.id === detailPurchaseId) ?? null : null),
    [detailPurchaseId, purchases]
  );

  // Filtered purchases by date (used for Category summary cards & reports)
  const dateFilteredPurchases = useMemo(
    () => filterPurchasesByDate(purchases, datePreset, customFrom, customTo),
    [purchases, datePreset, customFrom, customTo]
  );

  // Filtered purchases by category & search (for list display)
  const visiblePurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dateFilteredPurchases.filter((p) => {
      if (selectedCategoryId !== 'all') {
        const matchesMain = p.categoryId === selectedCategoryId;
        const matchesLine = p.items?.some((it) => it.categoryId === selectedCategoryId);
        if (!matchesMain && !matchesLine) return false;
      }
      if (!q) return true;
      return (
        p.productName.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        (p.memoNumber || '').toLowerCase().includes(q) ||
        (p.supplierPhone || '').toLowerCase().includes(q)
      );
    });
  }, [dateFilteredPurchases, selectedCategoryId, search]);

  // Overall KPIs (respects current date filter & selected category)
  const summaryStats = useMemo(() => {
    let goodsTotal = 0;
    let transportTotal = 0;
    let packagingTotal = 0;
    let otherExpTotal = 0;
    let totalExtra = 0;
    let grandTotal = 0;

    for (const p of visiblePurchases) {
      goodsTotal += Number(p.itemsSubtotal) || 0;
      totalExtra += Number(p.totalExtraExpenses) || 0;
      grandTotal += Number(p.grandTotalCost) || 0;
      for (const ex of p.expenses || []) {
        const b = classifyExpenseBucket(ex.typeId, ex.typeName);
        if (b === 'transport') transportTotal += Number(ex.amount) || 0;
        else if (b === 'packaging') packagingTotal += Number(ex.amount) || 0;
        else otherExpTotal += Number(ex.amount) || 0;
      }
    }

    return {
      count: visiblePurchases.length,
      goodsTotal: roundMoney(goodsTotal),
      transportTotal: roundMoney(transportTotal),
      packagingTotal: roundMoney(packagingTotal),
      otherExpTotal: roundMoney(otherExpTotal),
      totalExtra: roundMoney(totalExtra),
      grandTotal: roundMoney(grandTotal),
    };
  }, [visiblePurchases]);

  // Category-wise breakdown (respects date filter)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        count: number;
        goodsTotal: number;
        extraTotal: number;
        grandTotal: number;
        qtyTotal: number;
      }
    >();

    for (const cat of categories) {
      map.set(cat.id, {
        id: cat.id,
        name: cat.name,
        count: 0,
        goodsTotal: 0,
        extraTotal: 0,
        grandTotal: 0,
        qtyTotal: 0,
      });
    }

    for (const p of dateFilteredPurchases) {
      if (p.items && p.items.length > 1) {
        const touchedCats = new Set<string>();
        for (const it of p.items) {
          const cid = it.categoryId || p.categoryId;
          const cname = it.categoryName || p.categoryName;
          const cur = map.get(cid) ?? {
            id: cid,
            name: cname,
            count: 0,
            goodsTotal: 0,
            extraTotal: 0,
            grandTotal: 0,
            qtyTotal: 0,
          };
          if (!touchedCats.has(cid)) {
            cur.count += 1;
            touchedCats.add(cid);
          }
          cur.goodsTotal += Number(it.lineTotal) || 0;
          cur.extraTotal += Number(it.allocatedOverhead) || 0;
          cur.grandTotal += (Number(it.lineTotal) || 0) + (Number(it.allocatedOverhead) || 0);
          cur.qtyTotal += Number(it.quantity) || 0;
          map.set(cid, cur);
        }
      } else {
        const cur = map.get(p.categoryId) ?? {
          id: p.categoryId,
          name: p.categoryName,
          count: 0,
          goodsTotal: 0,
          extraTotal: 0,
          grandTotal: 0,
          qtyTotal: 0,
        };
        cur.count += 1;
        cur.goodsTotal += Number(p.itemsSubtotal) || 0;
        cur.extraTotal += Number(p.totalExtraExpenses) || 0;
        cur.grandTotal += Number(p.grandTotalCost) || 0;
        cur.qtyTotal += Number(p.quantity) || 0;
        map.set(p.categoryId, cur);
      }
    }

    return Array.from(map.values());
  }, [categories, dateFilteredPurchases]);

  // Expense-type breakdown (respects date filter & selected category)
  const expenseTypeBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    for (const p of visiblePurchases) {
      for (const ex of p.expenses || []) {
        const key = ex.typeName || ex.typeId;
        const cur = map.get(key) ?? { name: ex.typeName, total: 0, count: 0 };
        cur.total += Number(ex.amount) || 0;
        cur.count += 1;
        map.set(key, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [visiblePurchases]);

  // Open Create Modal
  const openCreateModal = () => {
    const defaultCat =
      (selectedCategoryId !== 'all'
        ? categories.find((c) => c.id === selectedCategoryId)
        : categories[0]) ?? {
        id: 'cat_shoes',
        name: 'জুতা',
        defaultUnitLabel: 'জোড়া',
      };
    setEditingPurchase(null);
    setFormDate(getDhakaDateString());
    setFormCategoryId(defaultCat.id);
    setFormSupplierName('');
    setFormSupplierPhone('');
    setFormMemoNumber('');
    setFormNote('');
    setFormAllocationMode('by_quantity');
    setFormItems([
      {
        id: `li_${generateId().slice(0, 10)}`,
        productName: '',
        categoryId: defaultCat.id,
        categoryName: defaultCat.name,
        quantity: '1',
        unitLabel: defaultCat.defaultUnitLabel || 'পিস',
        unitPrice: '',
        manualOverhead: '',
      },
    ]);
    setFormExpenses([]);
    setFormError('');
    setEntryModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (purchase: PurchaseEntry) => {
    setEditingPurchase(purchase);
    setFormDate(purchase.purchaseDate);
    setFormCategoryId(purchase.categoryId);
    setFormSupplierName(purchase.supplierName === 'উল্লেখ নেই' ? '' : purchase.supplierName);
    setFormSupplierPhone(purchase.supplierPhone || '');
    setFormMemoNumber(purchase.memoNumber || '');
    setFormNote(purchase.note || '');
    setFormAllocationMode(purchase.overheadAllocationMode || 'by_quantity');
    setFormItems(
      (purchase.items || []).map((it) => ({
        id: it.id,
        productName: it.productName,
        categoryId: it.categoryId || purchase.categoryId,
        categoryName: it.categoryName || purchase.categoryName,
        quantity: String(it.quantity),
        unitLabel: it.unitLabel,
        unitPrice: String(it.unitPrice),
        manualOverhead: it.manualOverhead != null ? String(it.manualOverhead) : '',
        linkedProductId: it.linkedProductId,
        linkedProductCode: it.linkedProductCode,
        linkedStockSynced: it.linkedStockSynced,
        syncedAt: it.syncedAt,
        syncedQty: it.syncedQty,
        syncedCostMethod: it.syncedCostMethod,
      }))
    );
    setFormExpenses(
      (purchase.expenses || []).map((ex) => ({
        id: ex.id,
        typeId: ex.typeId,
        typeName: ex.typeName,
        amount: String(ex.amount),
        note: ex.note || '',
      }))
    );
    setFormError('');
    setDetailPurchaseId(null);
    setEntryModalOpen(true);
  };

  // Live calculation preview inside Create/Edit modal
  const liveCalc = useMemo(() => {
    const parsedItems = formItems.map((it) => ({
      id: it.id,
      productName: it.productName,
      categoryId: it.categoryId || formCategoryId,
      categoryName:
        it.categoryName || categories.find((c) => c.id === formCategoryId)?.name || 'অন্যান্য',
      quantity: Math.max(0, Number(it.quantity) || 0),
      unitLabel: it.unitLabel || 'পিস',
      unitPrice: Math.max(0, Number(it.unitPrice) || 0),
      manualOverhead: Math.max(0, Number(it.manualOverhead) || 0),
    }));
    const parsedExpenses: PurchaseExpenseItem[] = formExpenses
      .filter((ex) => Number(ex.amount) > 0)
      .map((ex) => ({
        id: ex.id,
        typeId: ex.typeId,
        typeName: ex.typeName,
        amount: Math.max(0, Number(ex.amount) || 0),
        note: ex.note || undefined,
      }));
    return calculatePurchaseTotals({
      items: parsedItems,
      expenses: parsedExpenses,
      allocationMode: formAllocationMode,
    });
  }, [formItems, formExpenses, formAllocationMode, formCategoryId, categories]);

  const manualDiff = useMemo(() => {
    if (formAllocationMode !== 'manual' || formItems.length < 2) return 0;
    const sumManual = formItems.reduce((s, it) => s + (Math.max(0, Number(it.manualOverhead) || 0)), 0);
    return roundMoney(liveCalc.totalExtraExpenses - sumManual);
  }, [formAllocationMode, formItems, liveCalc.totalExtraExpenses]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const primaryCat = categories.find((c) => c.id === formCategoryId) ?? {
      id: formCategoryId || 'cat_other',
      name: 'অন্যান্য',
      defaultUnitLabel: 'পিস',
    };

    const cleanItems = formItems.map((it) => {
      const cat = categories.find((c) => c.id === it.categoryId) ?? primaryCat;
      return {
        id: it.id,
        productName: it.productName.trim(),
        categoryId: cat.id,
        categoryName: cat.name,
        quantity: Number(it.quantity) || 0,
        unitLabel: it.unitLabel.trim() || cat.defaultUnitLabel || 'পিস',
        unitPrice: Number(it.unitPrice) || 0,
        manualOverhead: formAllocationMode === 'manual' ? Number(it.manualOverhead) || 0 : undefined,
        linkedProductId: it.linkedProductId,
        linkedProductCode: it.linkedProductCode,
        linkedStockSynced: it.linkedStockSynced,
        syncedAt: it.syncedAt,
        syncedQty: it.syncedQty,
        syncedCostMethod: it.syncedCostMethod,
      };
    });

    if (cleanItems.some((it) => !it.productName || it.quantity <= 0)) {
      setFormError('প্রতিটি পণ্যের নাম এবং সঠিক পরিমাণ (১ বা বেশি) লিখুন।');
      return;
    }

    if (formAllocationMode === 'manual' && cleanItems.length > 1 && Math.abs(manualDiff) > 0.05) {
      setFormError(
        `ম্যানুয়াল ভাগ করা খরচের যোগফল মোট অতিরিক্ত খরচের (৳${liveCalc.totalExtraExpenses}) সমান হতে হবে। পার্থক্য: ৳${manualDiff}`
      );
      return;
    }

    setSavingEntry(true);
    setFormError('');
    try {
      await savePurchaseEntry({
        existing: editingPurchase ?? undefined,
        purchaseDate: formDate,
        categoryId: primaryCat.id,
        categoryName: primaryCat.name,
        items: cleanItems,
        expenses: formExpenses
          .filter((ex) => Number(ex.amount) > 0 && ex.typeName.trim())
          .map((ex) => ({
            id: ex.id,
            typeId: ex.typeId,
            typeName: ex.typeName,
            amount: Number(ex.amount),
            note: ex.note.trim() || undefined,
          })),
        overheadAllocationMode: formAllocationMode,
        supplierName: formSupplierName,
        supplierPhone: formSupplierPhone,
        memoNumber: formMemoNumber,
        note: formNote,
        actor,
      });
      setEntryModalOpen(false);
      setEditingPurchase(null);
      onNotify?.(
        editingPurchase ? 'ক্রয় এন্ট্রি আপডেট হয়েছে।' : 'নতুন মাল ক্রয়ের হিসাব সংরক্ষিত হয়েছে।',
        'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleConfirmDeletePurchase = async () => {
    if (!deleteTarget) return;
    setDeletingPurchase(true);
    try {
      const res = await deletePurchaseEntry({
        purchase: deleteTarget,
        documentAction: deleteDocAction,
        actor,
      });
      if (detailPurchaseId === deleteTarget.id) setDetailPurchaseId(null);
      setDeleteTarget(null);
      onNotify?.(
        res.keptDocs > 0
          ? `ক্রয় এন্ট্রি মুছে ফেলা হয়েছে। ${res.keptDocs}টি ডকুমেন্ট নিরাপদে সংরক্ষিত আছে।`
          : 'ক্রয় এন্ট্রি মুছে ফেলা হয়েছে।',
        'success'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', 'error');
    } finally {
      setDeletingPurchase(false);
    }
  };

  const handleOpenSyncModal = (purchase: PurchaseEntry, lineItem: PurchaseLineItem) => {
    setSyncTarget({ purchase, lineItem });
    setSyncProductId(lineItem.linkedProductId || '');
    setSyncCostMode('weighted_average');
    setSyncError('');
  };

  const handleConfirmStockSync = async () => {
    if (!syncTarget || !syncProductId) {
      setSyncError('ইনভেন্টরি থেকে একটি পণ্য নির্বাচন করুন।');
      return;
    }
    setSyncingStock(true);
    setSyncError('');
    try {
      const res = await syncPurchaseLineItemToInventory({
        purchaseId: syncTarget.purchase.id,
        lineItemId: syncTarget.lineItem.id,
        targetProductId: syncProductId,
        costUpdateMode: syncCostMode,
        actor,
      });
      setSyncTarget(null);
      onNotify?.(
        `স্টক সফলভাবে যোগ হয়েছে (নতুন স্টক: ${res.newStock}, ক্রয়মূল্য: ${formatBDT(res.newPurchaseCost)})।`,
        'success'
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'স্টক যোগ করা যায়নি।');
    } finally {
      setSyncingStock(false);
    }
  };

  // Helper preview for Inventory Sync modal
  const selectedSyncProduct = useMemo(
    () => products.find((p) => p.id === syncProductId) ?? null,
    [products, syncProductId]
  );

  const syncCostPreview = useMemo(() => {
    if (!syncTarget || !selectedSyncProduct) return null;
    const curStock = Math.max(0, Number(selectedSyncProduct.stockQuantity) || 0);
    const curCost = Math.max(0, Number(costMap.get(selectedSyncProduct.id)) || 0);
    const addQty = Math.max(0, Number(syncTarget.lineItem.quantity) || 0);
    const addEffCost = Math.max(
      0,
      Number(syncTarget.lineItem.effectiveUnitCost) || Number(syncTarget.lineItem.unitPrice) || 0
    );
    return {
      curStock,
      newStock: curStock + addQty,
      curCost,
      addEffCost,
      weightedCost: computeWeightedAverageCost({
        currentStock: curStock,
        currentUnitCost: curCost,
        addedQty: addQty,
        addedEffectiveUnitCost: addEffCost,
      }),
    };
  }, [syncTarget, selectedSyncProduct, costMap]);

  // Add Expense helper
  const addExpenseRow = (preset?: PurchaseExpenseType) => {
    const chosen = preset ?? expenseTypes[0] ?? { id: 'exp_other', name: 'অন্যান্য খরচ' };
    setFormExpenses((prev) => [
      ...prev,
      {
        id: `ex_${generateId().slice(0, 10)}`,
        typeId: chosen.id,
        typeName: chosen.name,
        amount: '',
        note: '',
      },
    ]);
  };

  // Category / Expense CRUD Handlers
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await savePurchaseCategory({
        name: newCatName,
        defaultUnitLabel: newCatUnit || 'পিস',
        sortOrder: categories.length + 1,
        actor,
      });
      setNewCatName('');
      setNewCatUnit('পিস');
      onNotify?.('নতুন ক্যাটাগরি যুক্ত হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ক্যাটাগরি যোগ করা যায়নি।', 'error');
    }
  };

  const handleSaveEditCategory = async () => {
    if (!editingCat || !editCatName.trim()) return;
    try {
      await savePurchaseCategory({
        id: editingCat.id,
        existing: editingCat,
        name: editCatName,
        defaultUnitLabel: editCatUnit || 'পিস',
        actor,
      });
      setEditingCat(null);
      onNotify?.('ক্যাটাগরি আপডেট হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'আপডেট করা যায়নি।', 'error');
    }
  };

  const handleDeleteCategory = async (cat: PurchaseCategory) => {
    try {
      await deletePurchaseCategory(cat.id, purchases, actor);
      if (selectedCategoryId === cat.id) setSelectedCategoryId('all');
      onNotify?.(`“${cat.name}” ক্যাটাগরি মুছে ফেলা হয়েছে।`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', 'error');
    }
  };

  const handleAddExpenseType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpName.trim()) return;
    try {
      await savePurchaseExpenseType({
        name: newExpName,
        sortOrder: expenseTypes.length + 1,
        actor,
      });
      setNewExpName('');
      onNotify?.('নতুন খরচের ধরন যুক্ত হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'যোগ করা যায়নি।', 'error');
    }
  };

  const handleSaveEditExpenseType = async () => {
    if (!editingExp || !editExpName.trim()) return;
    try {
      await savePurchaseExpenseType({
        id: editingExp.id,
        existing: editingExp,
        name: editExpName,
        actor,
      });
      setEditingExp(null);
      onNotify?.('খরচের ধরন আপডেট হয়েছে।', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'আপডেট করা যায়নি।', 'error');
    }
  };

  const handleDeleteExpenseType = async (exp: PurchaseExpenseType) => {
    try {
      await deletePurchaseExpenseType(exp.id, actor);
      onNotify?.(`“${exp.name}” খরচের ধরন মুছে ফেলা হয়েছে।`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।', 'error');
    }
  };

  if (actor.role !== 'owner') {
    return (
      <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center text-sm font-bold text-rose-800">
        এই মডিউলটি শুধুমাত্র অনুমোদিত মালিক (Owner)-এর জন্য সংরক্ষিত।
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F1F17]">
            মাল ক্রয় ও খরচের হিসাব
          </h1>
          <p className="text-xs text-[#52665C] mt-0.5">
            বিক্রির হিসাব থেকে আলাদা — ক্রয়মূল্য, পরিবহন, আনুষঙ্গিক খরচ ও ব্যক্তিগত মেমো/রসিদ সংরক্ষণ।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {orphanedDocs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOrphanedDocsModal(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              <span>সংরক্ষিত ডকুমেন্ট ({orphanedDocs.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => exportPurchasesCsv(visiblePurchases)}
            disabled={visiblePurchases.length === 0}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F17] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#F7F9F8] disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>CSV এক্সপোর্ট</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0A2F1E] shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন মাল ক্রয়</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8E4] pb-3">
        {[
          { id: 'list' as PurchasesTab, label: 'ড্যাশবোর্ড ও তালিকা', icon: Layers },
          { id: 'reports' as PurchasesTab, label: 'ক্যাটাগরি ও খরচ রিপোর্ট', icon: BarChart3 },
          { id: 'manage' as PurchasesTab, label: 'ক্যাটাগরি ও খরচের ধরন', icon: Settings2 },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
                active
                  ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                  : 'bg-white text-[#0F1F17] border-[#E2E8E4] hover:border-[#0D3B26]/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Global Date Filter Bar (applies to List, KPIs & Reports) */}
      {tab !== 'manage' && (
        <div className="rounded-2xl bg-white border border-[#E2E8E4] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((dp) => {
              const active = datePreset === dp.id;
              return (
                <button
                  key={dp.id}
                  type="button"
                  onClick={() => setDatePreset(dp.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold border transition ${
                    active
                      ? 'bg-[#C9A227] text-[#082819] border-[#C9A227]'
                      : 'bg-[#F7F9F8] text-[#52665C] border-[#E2E8E4] hover:text-[#0F1F17]'
                  }`}
                >
                  {dp.label}
                </button>
              );
            })}
          </div>
          {datePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-[#52665C]">শুরু:</label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] text-xs"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-bold text-[#52665C]">শেষ:</label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: DASHBOARD + LIST */}
      {tab === 'list' && (
        <div className="space-y-5">
          {/* Top KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">মোট মাল ক্রয়ের মূল্য</p>
              <p className="text-lg sm:text-xl font-bold font-mono-num text-[#0F1F17] mt-1">
                {formatBDT(summaryStats.goodsTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">পরিবহন ও অন্যান্য খরচ</p>
              <p className="text-lg sm:text-xl font-bold font-mono-num text-amber-700 mt-1">
                {formatBDT(summaryStats.totalExtra)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#0D3B26] text-white border border-[#0D3B26] p-4">
              <p className="text-[11px] font-bold text-[#E5C158]">সর্বমোট প্রকৃত ক্রয় খরচ</p>
              <p className="text-lg sm:text-xl font-bold font-mono-num mt-1">
                {formatBDT(summaryStats.grandTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">মোট ক্রয়ের সংখ্যা</p>
              <p className="text-lg sm:text-xl font-bold font-mono-num text-[#0D3B26] mt-1">
                {summaryStats.count}টি
              </p>
            </div>
          </div>

          {/* Clickable Category Cards */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold text-[#0F1F17]">
                ক্যাটাগরি অনুযায়ী মোট খরচ (ক্লিক করে ফিল্টার করুন)
              </h2>
              {selectedCategoryId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className="text-[11px] font-bold text-[#0D3B26] underline"
                >
                  সব ক্যাটাগরি দেখুন
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {categoryBreakdown.map((cat) => {
                const active = selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(active ? 'all' : cat.id)}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'bg-[#0D3B26] text-white border-[#0D3B26] shadow-sm'
                        : 'bg-white text-[#0F1F17] border-[#E2E8E4] hover:border-[#0D3B26]/40'
                    }`}
                  >
                    <p className={`text-xs font-bold truncate ${active ? 'text-[#E5C158]' : 'text-[#0F1F17]'}`}>
                      {cat.name}
                    </p>
                    <p className="text-base font-bold font-mono-num mt-1">
                      {formatBDT(cat.grandTotal)}
                    </p>
                    <p className={`text-[10px] mt-0.5 ${active ? 'text-[#B8D4C5]' : 'text-[#52665C]'}`}>
                      {cat.count}টি ক্রয় · {cat.qtyTotal} একক
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#7B8F85] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="পণ্য, সাপ্লায়ার, ক্যাটাগরি বা মেমো নম্বর দিয়ে খুঁজুন..."
              className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-[#CBD5E1] bg-white text-xs text-[#0F1F17]"
            />
          </div>

          {/* Purchase List (STRICTLY NO document image thumbnails shown inline!) */}
          {visiblePurchases.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white py-12 text-center space-y-2">
              <Truck className="w-9 h-9 text-[#94A3B8] mx-auto" />
              <p className="text-sm font-bold text-[#0F1F17]">কোনো মাল ক্রয়ের হিসাব পাওয়া যায়নি</p>
              <p className="text-xs text-[#52665C]">
                নতুন ক্রয় এন্ট্রি যুক্ত করতে উপরের <strong>“নতুন মাল ক্রয়”</strong> বাটনে ক্লিক করুন।
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visiblePurchases.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-[#E2E8E4] bg-white p-4 hover:border-[#0D3B26]/35 transition space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#BBF7D0] text-[#065F46] text-[10px] font-bold">
                          {p.categoryName}
                        </span>
                        <span className="text-[11px] text-[#52665C]">
                          {formatBanglaDate(p.purchaseDate)}
                        </span>
                        {p.memoNumber && (
                          <span className="text-[10px] font-mono-num bg-[#F1F5F9] px-2 py-0.5 rounded-md text-[#334155]">
                            মেমো: {p.memoNumber}
                          </span>
                        )}
                        {p.stockSyncStatus === 'synced' && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold inline-flex items-center gap-1">
                            <PackageCheck className="w-3 h-3" /> স্টকে যুক্ত
                          </span>
                        )}
                        {p.stockSyncStatus === 'partial' && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-bold">
                            আংশিক স্টক যুক্ত
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-[#0F1F17] truncate">
                        {p.productName}
                      </h3>
                      <p className="text-[11px] text-[#52665C]">
                        পরিমাণ: <strong className="text-[#0F1F17]">{p.quantity} {p.unitLabel}</strong> · সাপ্লায়ার:{' '}
                        <strong className="text-[#0F1F17]">{p.supplierName}</strong>
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-[10px] font-bold text-[#52665C]">সর্বমোট প্রকৃত খরচ</p>
                      <p className="text-lg font-bold font-mono-num text-[#0D3B26]">
                        {formatBDT(p.grandTotalCost)}
                      </p>
                      <p className="text-[11px] text-[#52665C] font-mono-num">
                        প্রতি {p.unitLabel}: {formatBDT(p.effectiveUnitCost)}
                      </p>
                    </div>
                  </div>

                  {/* Mini breakdown + actions */}
                  <div className="pt-2.5 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#52665C]">
                      <span>মাল: <strong className="text-[#0F1F17] font-mono-num">{formatBDT(p.itemsSubtotal)}</strong></span>
                      <span>অতিরিক্ত খরচ: <strong className="text-amber-700 font-mono-num">{formatBDT(p.totalExtraExpenses)}</strong></span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDocsModalPurchase(p)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#0D3B26]/30 bg-[#F4F8F6] text-[#0D3B26] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#E7F0EC]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Document ({p.documentCount || 0})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailPurchaseId(p.id)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#0D3B26] text-white text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#0A2F1E]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>বিস্তারিত</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#F7F9F8]"
                        title="সম্পাদনা"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(p);
                          setDeleteDocAction('keep');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-rose-100"
                        title="মুছে ফেলুন"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CATEGORY & EXPENSE REPORTS */}
      {tab === 'reports' && (
        <div className="space-y-5">
          {/* Expense Bucket Breakdown */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">মালের ক্রয়মূল্য</p>
              <p className="text-lg font-bold font-mono-num text-[#0F1F17] mt-1">
                {formatBDT(summaryStats.goodsTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">পরিবহন ও কুরিয়ার খরচ</p>
              <p className="text-lg font-bold font-mono-num text-blue-700 mt-1">
                {formatBDT(summaryStats.transportTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">প্যাকেজিং / বস্তা খরচ</p>
              <p className="text-lg font-bold font-mono-num text-purple-700 mt-1">
                {formatBDT(summaryStats.packagingTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E8E4] p-4">
              <p className="text-[11px] font-bold text-[#52665C]">অন্যান্য খরচ</p>
              <p className="text-lg font-bold font-mono-num text-amber-700 mt-1">
                {formatBDT(summaryStats.otherExpTotal)}
              </p>
            </div>
          </div>

          {/* Category-wise Full Table */}
          <div className="rounded-2xl border border-[#E2E8E4] bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8E4] bg-[#F7F9F8] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F1F17]">ক্যাটাগরি অনুযায়ী বিস্তারিত হিসাব</h2>
              <span className="text-[11px] text-[#52665C] font-bold">
                সর্বমোট: {formatBDT(dateFilteredPurchases.reduce((s, p) => s + p.grandTotalCost, 0))}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F4F8F6] text-[#52665C] border-b border-[#E2E8E4]">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">ক্যাটাগরি</th>
                    <th className="px-4 py-2.5 font-bold text-right">ক্রয় সংখ্যা</th>
                    <th className="px-4 py-2.5 font-bold text-right">পরিমাণ</th>
                    <th className="px-4 py-2.5 font-bold text-right">মালের মূল্য</th>
                    <th className="px-4 py-2.5 font-bold text-right">অতিরিক্ত খরচ</th>
                    <th className="px-4 py-2.5 font-bold text-right">মোট প্রকৃত খরচ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {categoryBreakdown.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => {
                        setSelectedCategoryId(c.id);
                        setTab('list');
                      }}
                      className="hover:bg-[#F7F9F8] cursor-pointer"
                    >
                      <td className="px-4 py-2.5 font-bold text-[#0D3B26]">{c.name}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{c.count}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{c.qtyTotal}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num">{formatBDT(c.goodsTotal)}</td>
                      <td className="px-4 py-2.5 text-right font-mono-num text-amber-700">
                        {formatBDT(c.extraTotal)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold font-mono-num text-[#0F1F17]">
                        {formatBDT(c.grandTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expense Type Breakdown */}
          <div className="rounded-2xl border border-[#E2E8E4] bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8E4] bg-[#F7F9F8]">
              <h2 className="text-sm font-bold text-[#0F1F17]">খরচের ধরন অনুযায়ী হিসাব</h2>
            </div>
            {expenseTypeBreakdown.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#52665C]">
                নির্বাচিত সময়ের মধ্যে কোনো অতিরিক্ত খরচ যুক্ত করা হয়নি।
              </p>
            ) : (
              <div className="p-4 space-y-2.5">
                {expenseTypeBreakdown.map((item) => {
                  const pct =
                    summaryStats.totalExtra > 0
                      ? Math.min(100, Math.round((item.total / summaryStats.totalExtra) * 100))
                      : 0;
                  return (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F1F17]">
                          {item.name} <span className="text-[#7B8F85] font-normal">({item.count} বার)</span>
                        </span>
                        <span className="font-bold font-mono-num text-[#0D3B26]">
                          {formatBDT(item.total)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                        <div className="h-full rounded-full bg-[#0D3B26]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CATEGORY & EXPENSE TYPE MANAGER */}
      {tab === 'manage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Categories Manager */}
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4 space-y-4">
            <div className="flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#0D3B26]" />
              <h2 className="text-sm font-bold text-[#0F1F17]">ক্রয় ক্যাটাগরি ব্যবস্থাপনা</h2>
            </div>

            <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="নতুন ক্যাটাগরির নাম (যেমন: ব্যাগ, বেল্ট)"
                maxLength={80}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
              />
              <input
                type="text"
                value={newCatUnit}
                onChange={(e) => setNewCatUnit(e.target.value)}
                placeholder="একক (পিস/জোড়া)"
                maxLength={24}
                className="sm:w-28 min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold shrink-0"
              >
                যোগ করুন
              </button>
            </form>

            <div className="space-y-2">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-xl border border-[#E2E8E4] bg-[#F7F9F8] p-3 flex items-center justify-between gap-2"
                >
                  {editingCat?.id === cat.id ? (
                    <div className="flex-1 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editCatName}
                        onChange={(e) => setEditCatName(e.target.value)}
                        className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                      />
                      <input
                        type="text"
                        value={editCatUnit}
                        onChange={(e) => setEditCatUnit(e.target.value)}
                        className="w-24 min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleSaveEditCategory}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0D3B26] text-white text-[11px] font-bold"
                      >
                        সেভ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCat(null)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[11px]"
                      >
                        বাতিল
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="text-xs font-bold text-[#0F1F17]">{cat.name}</p>
                        <p className="text-[10px] text-[#52665C]">ডিফল্ট একক: {cat.defaultUnitLabel}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCat(cat);
                            setEditCatName(cat.name);
                            setEditCatUnit(cat.defaultUnitLabel);
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Expense Types Manager */}
          <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#0D3B26]" />
              <h2 className="text-sm font-bold text-[#0F1F17]">অতিরিক্ত খরচের ধরন ব্যবস্থাপনা</h2>
            </div>

            <form onSubmit={handleAddExpenseType} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newExpName}
                onChange={(e) => setNewExpName(e.target.value)}
                placeholder="নতুন খরচের ধরন (যেমন: শুল্ক, ভ্যান ভাড়া)"
                maxLength={100}
                className="flex-1 min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold shrink-0"
              >
                যোগ করুন
              </button>
            </form>

            <div className="space-y-2">
              {expenseTypes.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-[#E2E8E4] bg-[#F7F9F8] p-3 flex items-center justify-between gap-2"
                >
                  {editingExp?.id === exp.id ? (
                    <div className="flex-1 flex items-center gap-2">
                      <input
                        type="text"
                        value={editExpName}
                        onChange={(e) => setEditExpName(e.target.value)}
                        className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleSaveEditExpenseType}
                        className="min-h-[34px] px-3 rounded-lg bg-[#0D3B26] text-white text-[11px] font-bold"
                      >
                        সেভ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingExp(null)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[11px]"
                      >
                        বাতিল
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs font-bold text-[#0F1F17]">{exp.name}</p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExp(exp);
                            setEditExpName(exp.name);
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F1F17]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpenseType(exp)}
                          className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT PURCHASE MODAL */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] overflow-hidden">
            <div className="bg-[#0D3B26] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold">
                  {editingPurchase ? 'মাল ক্রয় এন্ট্রি সম্পাদনা' : 'নতুন মাল ক্রয়ের এন্ট্রি'}
                </h2>
                <p className="text-[11px] text-[#B8D4C5]">
                  একাধিক পণ্য ও আলাদা পরিবহন/আনুষঙ্গিক খরচ যোগ করুন — প্রকৃত একক খরচ স্বয়ংক্রিয়ভাবে হিসাব হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* Basic Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">ক্রয়ের তারিখ *</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">মূল ক্যাটাগরি *</label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setFormCategoryId(nextId);
                      const cat = categories.find((c) => c.id === nextId);
                      if (cat && formItems.length === 1 && !formItems[0].productName) {
                        setFormItems((prev) =>
                          prev.map((it, idx) =>
                            idx === 0
                              ? { ...it, categoryId: cat.id, categoryName: cat.name, unitLabel: cat.defaultUnitLabel }
                              : it
                          )
                        );
                      }
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">চালান / ক্যাশ মেমো নম্বর</label>
                  <input
                    type="text"
                    value={formMemoNumber}
                    onChange={(e) => setFormMemoNumber(e.target.value)}
                    placeholder="ঐচ্ছিক"
                    maxLength={80}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">সাপ্লায়ার বা দোকানের নাম</label>
                  <input
                    type="text"
                    value={formSupplierName}
                    onChange={(e) => setFormSupplierName(e.target.value)}
                    placeholder="যেমন: নিউ মার্কেট হোলসেল"
                    maxLength={160}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">সাপ্লায়ারের মোবাইল নম্বর (ঐচ্ছিক)</label>
                  <input
                    type="tel"
                    value={formSupplierPhone}
                    onChange={(e) => setFormSupplierPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    maxLength={40}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] text-xs"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0F1F17]">ক্রয়কৃত পণ্যসমূহ ({formItems.length}টি)</h3>
                  <button
                    type="button"
                    onClick={() => {
                      const cat = categories.find((c) => c.id === formCategoryId) ?? categories[0];
                      setFormItems((prev) => [
                        ...prev,
                        {
                          id: `li_${generateId().slice(0, 10)}`,
                          productName: '',
                          categoryId: cat?.id || 'cat_other',
                          categoryName: cat?.name || 'অন্যান্য',
                          quantity: '1',
                          unitLabel: cat?.defaultUnitLabel || 'পিস',
                          unitPrice: '',
                          manualOverhead: '',
                        },
                      ]);
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#F4F8F6] border border-[#0D3B26]/30 text-[#0D3B26] text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>আরও পণ্য যোগ করুন</span>
                  </button>
                </div>

                {formItems.map((it, idx) => {
                  const computed = liveCalc.items[idx];
                  return (
                    <div
                      key={it.id}
                      className="rounded-xl border border-[#E2E8E4] bg-[#F7F9F8] p-3 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] font-bold text-[#52665C] mb-1">পণ্যের নাম *</label>
                          <input
                            type="text"
                            required
                            value={it.productName}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id ? { ...row, productName: e.target.value } : row
                                )
                              )
                            }
                            placeholder="যেমন: লেদার লোফার জুতা"
                            className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#52665C] mb-1">ক্যাটাগরি</label>
                          <select
                            value={it.categoryId || formCategoryId}
                            onChange={(e) => {
                              const cat = categories.find((c) => c.id === e.target.value);
                              setFormItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id
                                    ? {
                                        ...row,
                                        categoryId: e.target.value,
                                        categoryName: cat?.name || row.categoryName,
                                      }
                                    : row
                                )
                              );
                            }}
                            className="w-full min-h-[38px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#52665C] mb-1">পরিমাণ *</label>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            required
                            value={it.quantity}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id ? { ...row, quantity: e.target.value } : row
                                )
                              )
                            }
                            className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-mono-num"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="block text-[10px] font-bold text-[#52665C] mb-1">একক</label>
                          <input
                            type="text"
                            value={it.unitLabel}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id ? { ...row, unitLabel: e.target.value } : row
                                )
                              )
                            }
                            className="w-full min-h-[38px] px-2 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#52665C] mb-1">একক মূল্য (৳)</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={it.unitPrice}
                            onChange={(e) =>
                              setFormItems((prev) =>
                                prev.map((row) =>
                                  row.id === it.id ? { ...row, unitPrice: e.target.value } : row
                                )
                              )
                            }
                            placeholder="0"
                            className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-mono-num"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52665C]">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>মালের মূল্য: <strong className="text-[#0F1F17] font-mono-num">{formatBDT(computed?.lineTotal || 0)}</strong></span>
                          {formItems.length > 1 && formAllocationMode === 'manual' ? (
                            <label className="inline-flex items-center gap-1.5">
                              <span>ভাগ করা খরচ (৳):</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={it.manualOverhead}
                                onChange={(e) =>
                                  setFormItems((prev) =>
                                    prev.map((row) =>
                                      row.id === it.id ? { ...row, manualOverhead: e.target.value } : row
                                    )
                                  )
                                }
                                className="w-24 min-h-[28px] px-2 rounded-md border border-[#CBD5E1] bg-white text-[11px] font-mono-num"
                              />
                            </label>
                          ) : (
                            <span>ভাগ করা খরচ: <strong className="text-amber-700 font-mono-num">{formatBDT(computed?.allocatedOverhead || 0)}</strong></span>
                          )}
                          <span>প্রকৃত একক খরচ: <strong className="text-[#0D3B26] font-mono-num">{formatBDT(computed?.effectiveUnitCost || 0)}</strong></span>
                        </div>
                        {formItems.length > 1 && !it.linkedStockSynced && (
                          <button
                            type="button"
                            onClick={() => setFormItems((prev) => prev.filter((row) => row.id !== it.id))}
                            className="text-rose-600 font-bold inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> বাদ দিন
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Extra Expenses Section */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#0F1F17]">অন্যান্য আনুষঙ্গিক খরচ</h3>
                  <button
                    type="button"
                    onClick={() => addExpenseRow()}
                    className="min-h-[32px] px-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>খরচ যোগ করুন</span>
                  </button>
                </div>

                {/* Quick preset pills */}
                <div className="flex flex-wrap gap-1.5">
                  {expenseTypes.slice(0, 6).map((et) => (
                    <button
                      key={et.id}
                      type="button"
                      onClick={() => addExpenseRow(et)}
                      className="px-2.5 py-1 rounded-lg bg-[#F7F9F8] border border-[#E2E8E4] text-[10px] font-bold text-[#52665C] hover:border-[#0D3B26]/40 hover:text-[#0D3B26]"
                    >
                      + {et.name}
                    </button>
                  ))}
                </div>

                {formExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-[#E2E8E4] bg-white p-2.5"
                  >
                    <select
                      value={ex.typeId}
                      onChange={(e) => {
                        const et = expenseTypes.find((t) => t.id === e.target.value);
                        setFormExpenses((prev) =>
                          prev.map((row) =>
                            row.id === ex.id
                              ? { ...row, typeId: e.target.value, typeName: et?.name || row.typeName }
                              : row
                          )
                        );
                      }}
                      className="sm:col-span-5 min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs"
                    >
                      {expenseTypes.map((et) => (
                        <option key={et.id} value={et.id}>
                          {et.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={ex.amount}
                      onChange={(e) =>
                        setFormExpenses((prev) =>
                          prev.map((row) => (row.id === ex.id ? { ...row, amount: e.target.value } : row))
                        )
                      }
                      placeholder="টাকার পরিমাণ (৳)"
                      className="sm:col-span-3 min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] text-xs font-mono-num"
                    />
                    <input
                      type="text"
                      value={ex.note}
                      onChange={(e) =>
                        setFormExpenses((prev) =>
                          prev.map((row) => (row.id === ex.id ? { ...row, note: e.target.value } : row))
                        )
                      }
                      placeholder="নোট (ঐচ্ছিক)"
                      className="sm:col-span-3 min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setFormExpenses((prev) => prev.filter((row) => row.id !== ex.id))}
                      className="sm:col-span-1 min-h-[36px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                {/* Overhead Allocation Mode (for multi-item purchases) */}
                {formItems.length > 1 && liveCalc.totalExtraExpenses > 0 && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
                    <p className="text-[11px] font-bold text-amber-900">
                      একাধিক পণ্যের মধ্যে অতিরিক্ত খরচ ({formatBDT(liveCalc.totalExtraExpenses)}) কীভাবে ভাগ করবেন?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'by_quantity' as const, label: 'পরিমাণ অনুযায়ী' },
                        { id: 'by_value' as const, label: 'মূল্যের অনুপাতে' },
                        { id: 'manual' as const, label: 'ম্যানুয়াল ভাগ' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setFormAllocationMode(m.id)}
                          className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold border ${
                            formAllocationMode === m.id
                              ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                              : 'bg-white text-[#52665C] border-amber-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    {formAllocationMode === 'manual' && Math.abs(manualDiff) > 0.05 && (
                      <p className="text-[11px] font-bold text-rose-700">
                        অবশিষ্ট / পার্থক্য: {formatBDT(manualDiff)} (সঠিক যোগফল মিলিয়ে নিন)
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Note */}
              <div>
                <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">অতিরিক্ত নোট</label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="যেকোনো গুরুত্বপূর্ণ তথ্য লিখে রাখুন..."
                  maxLength={600}
                  className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs"
                />
              </div>

              {/* Live Calculation Summary Box */}
              <div className="rounded-2xl bg-[#0D3B26] text-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <p className="text-[10px] text-[#B8D4C5]">মোট মালের মূল্য</p>
                  <p className="text-sm font-bold font-mono-num">{formatBDT(liveCalc.itemsSubtotal)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#B8D4C5]">মোট অতিরিক্ত খরচ</p>
                  <p className="text-sm font-bold font-mono-num text-[#E5C158]">
                    {formatBDT(liveCalc.totalExtraExpenses)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#B8D4C5]">সর্বমোট প্রকৃত খরচ</p>
                  <p className="text-base font-bold font-mono-num">{formatBDT(liveCalc.grandTotalCost)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#B8D4C5]">গড় প্রকৃত একক খরচ</p>
                  <p className="text-sm font-bold font-mono-num text-[#E5C158]">
                    {formatBDT(liveCalc.effectiveUnitCost)}
                  </p>
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="min-h-[42px] px-5 rounded-xl border border-[#CBD5E1] bg-white text-xs font-bold text-[#52665C]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="min-h-[42px] px-6 rounded-xl bg-[#0D3B26] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingEntry ? 'সংরক্ষণ হচ্ছে...' : editingPurchase ? 'আপডেট করুন' : 'ক্রয় সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PURCHASE DETAIL MODAL (Shows Document button & Inventory Sync per line item!) */}
      {detailPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] overflow-hidden">
            <div className="bg-[#0D3B26] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] text-[#E5C158] font-bold">{detailPurchase.categoryName}</p>
                <h2 className="text-base sm:text-lg font-bold truncate">{detailPurchase.productName}</h2>
                <p className="text-[11px] text-[#B8D4C5]">
                  {formatBanglaDate(detailPurchase.purchaseDate)} · সাপ্লায়ার: {detailPurchase.supplierName}
                  {detailPurchase.supplierPhone ? ` (${detailPurchase.supplierPhone})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailPurchaseId(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Document Trigger Button (NO thumbnail preview inside detail either—click to open vault) */}
              <div className="rounded-2xl border border-[#0D3B26]/20 bg-[#F4F8F6] p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#0F1F17]">সংযুক্ত ক্যাশ মেমো, চালান ও স্লিপ</p>
                  <p className="text-[11px] text-[#52665C]">
                    মোট {detailPurchase.documentCount || 0}টি ডকুমেন্ট (ব্যক্তিগত ও সুরক্ষিত)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDocsModalPurchase(detailPurchase)}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  <span>Document ({detailPurchase.documentCount || 0})</span>
                </button>
              </div>

              {/* Line Items & Inventory Sync */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-[#0F1F17]">পণ্যের হিসাব ও ইনভেন্টরি স্টক সংযোগ</h3>
                {detailPurchase.items.map((it) => (
                  <div
                    key={it.id}
                    className="rounded-xl border border-[#E2E8E4] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-[#0F1F17]">
                        {it.productName}{' '}
                        {it.categoryName && (
                          <span className="text-[10px] font-normal text-[#52665C]">({it.categoryName})</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#52665C]">
                        {it.quantity} {it.unitLabel} × {formatBDT(it.unitPrice)} ={' '}
                        <strong className="text-[#0F1F17]">{formatBDT(it.lineTotal)}</strong>
                        {' · '}ভাগ করা খরচ: <strong className="text-amber-700">{formatBDT(it.allocatedOverhead)}</strong>
                      </p>
                      <p className="text-[11px] font-bold text-[#0D3B26]">
                        প্রকৃত একক খরচ: {formatBDT(it.effectiveUnitCost)} / {it.unitLabel}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {it.linkedStockSynced ? (
                        <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>স্টক যুক্ত হয়েছে ({it.linkedProductCode || 'OK'})</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenSyncModal(detailPurchase, it)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#C9A227] text-[#082819] text-[11px] font-bold inline-flex items-center gap-1 hover:opacity-90"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>ইনভেন্টরিতে যোগ করুন</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Extra Expenses */}
              {detailPurchase.expenses.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold text-[#0F1F17]">অতিরিক্ত খরচসমূহ</h3>
                  <div className="rounded-xl border border-[#E2E8E4] divide-y divide-[#F1F5F9]">
                    {detailPurchase.expenses.map((ex) => (
                      <div key={ex.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="text-[#0F1F17]">
                          {ex.typeName}
                          {ex.note ? <span className="text-[#7B8F85]"> — {ex.note}</span> : null}
                        </span>
                        <span className="font-bold font-mono-num text-amber-700">{formatBDT(ex.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Totals Summary */}
              <div className="rounded-2xl bg-[#F7F9F8] border border-[#E2E8E4] p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#52665C]">মোট মাল ক্রয়ের মূল্য</span>
                  <span className="font-bold font-mono-num">{formatBDT(detailPurchase.itemsSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#52665C]">মোট পরিবহন ও অন্যান্য খরচ</span>
                  <span className="font-bold font-mono-num text-amber-700">
                    {formatBDT(detailPurchase.totalExtraExpenses)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-[#CBD5E1] text-sm font-bold text-[#0D3B26]">
                  <span>সর্বমোট প্রকৃত ক্রয় খরচ</span>
                  <span className="font-mono-num">{formatBDT(detailPurchase.grandTotalCost)}</span>
                </div>
              </div>

              {detailPurchase.note && (
                <div className="text-xs text-[#52665C] bg-[#F7F9F8] rounded-xl p-3">
                  <strong className="text-[#0F1F17]">নোট:</strong> {detailPurchase.note}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openEditModal(detailPurchase)}
                  className="min-h-[38px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>সম্পাদনা</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(detailPurchase);
                    setDeleteDocAction('keep');
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>মুছে ফেলুন</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY STOCK SYNC MODAL */}
      {syncTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4 shadow-2xl border border-[#E2E8E4]">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0F1F17]">ইনভেন্টরি স্টকে যোগ করুন</h3>
                <p className="text-[11px] text-[#52665C]">
                  {syncTarget.lineItem.productName} — পরিমাণ: {syncTarget.lineItem.quantity}{' '}
                  {syncTarget.lineItem.unitLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncTarget(null)}
                className="p-1 text-[#52665C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                  ইনভেন্টরির কোন পণ্যে যোগ হবে?
                </label>
                <select
                  value={syncProductId}
                  onChange={(e) => setSyncProductId(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs"
                >
                  <option value="">-- পণ্য নির্বাচন করুন --</option>
                  {products.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name} ({pr.code}) — বর্তমান স্টক: {pr.stockQuantity}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0F1F17] mb-1">
                  ক্রয়মূল্য আপডেট করার নিয়ম
                </label>
                <select
                  value={syncCostMode}
                  onChange={(e) =>
                    setSyncCostMode(
                      e.target.value as 'weighted_average' | 'latest_effective' | 'keep_existing'
                    )
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs"
                >
                  <option value="weighted_average">গড় ক্রয়মূল্য (Weighted Average — সুপারিশকৃত)</option>
                  <option value="latest_effective">সর্বশেষ প্রকৃত ক্রয়মূল্য বসান</option>
                  <option value="keep_existing">আগের ক্রয়মূল্য অপরিবর্তিত রাখুন</option>
                </select>
              </div>

              {syncCostPreview && (
                <div className="rounded-xl bg-[#F4F8F6] border border-[#0D3B26]/20 p-3 text-xs space-y-1">
                  <p>
                    স্টক পরিবর্তন: <strong>{syncCostPreview.curStock}</strong> →{' '}
                    <strong className="text-[#0D3B26]">{syncCostPreview.newStock}</strong>
                  </p>
                  <p>
                    নতুন ক্রয়মূল্য:{' '}
                    <strong className="text-[#0D3B26]">
                      {formatBDT(
                        syncCostMode === 'weighted_average'
                          ? syncCostPreview.weightedCost
                          : syncCostMode === 'latest_effective'
                            ? syncCostPreview.addEffCost
                            : syncCostPreview.curCost
                      )}
                    </strong>{' '}
                    <span className="text-[10px] text-[#52665C]">
                      (পুরোনো ইনভয়েস ও হিসাব অপরিবর্তিত থাকবে)
                    </span>
                  </p>
                </div>
              )}

              {syncError && (
                <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {syncError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-bold text-[#52665C]"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={syncingStock || !syncProductId}
                onClick={handleConfirmStockSync}
                className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold disabled:opacity-50"
              >
                {syncingStock ? 'যোগ হচ্ছে...' : 'স্টক যোগ নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE PURCHASE CONFIRMATION (Explicit Document Handling Choice!) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 space-y-4 shadow-2xl border border-[#E2E8E4]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-[#0F1F17]">ক্রয় এন্ট্রিটি মুছে ফেলবেন?</h3>
                <p className="text-xs text-[#52665C] mt-1">
                  <strong>“{deleteTarget.productName}”</strong> ({formatBDT(deleteTarget.grandTotalCost)}) মুছে যাবে। ইনভেন্টরির স্টক বা পুরোনো ইনভয়েস পরিবর্তিত হবে না।
                </p>
              </div>
            </div>

            {(deleteTarget.documentCount || 0) > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs">
                <p className="font-bold text-amber-900">
                  এই ক্রয়ের সঙ্গে {deleteTarget.documentCount}টি ডকুমেন্ট যুক্ত আছে। কী করতে চান?
                </p>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="delDocChoice"
                    checked={deleteDocAction === 'keep'}
                    onChange={() => setDeleteDocAction('keep')}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>ডকুমেন্টগুলো সংরক্ষণ করে রাখুন</strong> (নিরাপদে আর্কাইভ ফোল্ডারে থাকবে — সুপারিশকৃত)
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="delDocChoice"
                    checked={deleteDocAction === 'delete_docs'}
                    onChange={() => setDeleteDocAction('delete_docs')}
                    className="mt-0.5"
                  />
                  <span className="text-rose-800">
                    সংযুক্ত সব ডকুমেন্টও স্থায়ীভাবে মুছে ফেলুন
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[38px] px-4 rounded-xl border border-[#CBD5E1] text-xs font-bold text-[#52665C]"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deletingPurchase}
                onClick={handleConfirmDeletePurchase}
                className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
              >
                {deletingPurchase ? 'মুছছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRIVATE DOCUMENT MANAGER MODAL */}
      {docsModalPurchase && (
        <PurchaseDocumentsModal
          purchase={docsModalPurchase}
          actor={actor}
          onClose={() => setDocsModalPurchase(null)}
          onNotify={onNotify}
        />
      )}

      {/* ORPHANED / SAVED DOCUMENTS MODAL */}
      {showOrphanedDocsModal && (
        <PurchaseDocumentsModal
          purchase={null}
          orphanedDocs={orphanedDocs}
          actor={actor}
          onClose={() => setShowOrphanedDocsModal(false)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
