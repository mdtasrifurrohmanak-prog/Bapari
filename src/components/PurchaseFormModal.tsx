import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  createMultiProductPurchaseWithStockUpdate,
  makePurchaseId,
  updatePurchase,
} from '../firebase/purchaseStore';
import type {
  MainCategory,
  Product,
  ProductCost,
  PurchaseBatchItem,
  PurchaseFormInput,
  PurchaseRecord,
  UserRoleProfile,
} from '../types/business';
import { getCategoryMeta, inferMainCategory, MAIN_CATEGORIES } from '../utils/categories';
import { getDhakaDateString, toBengaliDigits } from '../utils/dhakaTime';
import { formatBDT, roundMoney } from '../utils/money';
import {
  lookupAutoProductInfo,
  normalizePurchaseItems,
  resolvePurchaseMainCategory,
} from '../utils/purchaseLedger';
import {
  computeMultiProductBatchTotals,
  computeMultiProductLineTotal,
} from '../utils/purchases';

export interface PreselectedPurchaseItem {
  productId?: string;
  productCode?: string;
  productName: string;
  mainCategory: MainCategory;
  quantity?: number;
  date?: string;
}

interface PurchaseFormModalProps {
  open: boolean;
  defaultCategory: MainCategory;
  defaultDate?: string;
  editingPurchase: PurchaseRecord | null;
  preselectedItem?: PreselectedPurchaseItem | null;
  products: Product[];
  productCosts: ProductCost[];
  purchases: PurchaseRecord[];
  actor: UserRoleProfile;
  onClose: () => void;
  onSaved: (message: string, savedDate: string, savedCategory: MainCategory) => void;
}

const MAX_BATCH_ITEMS = 50;

function makeBatchItemId(): string {
  return `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildItemFromProduct(
  prod: Product,
  productCosts: ProductCost[],
  purchases: PurchaseRecord[],
  qty = 1
): { item: PurchaseBatchItem; suggestedSupplier: string } {
  const auto = lookupAutoProductInfo(prod, productCosts, purchases);
  const safeQty = Math.max(1, Math.floor(qty));
  return {
    item: {
      itemId: makeBatchItemId(),
      productId: auto.productId,
      productCode: auto.productCode || undefined,
      productName: auto.productName,
      mainCategory: auto.mainCategory,
      category: auto.category,
      isCustom: false,
      quantity: safeQty,
      unitCost: auto.unitCost,
      lineTotal: computeMultiProductLineTotal(safeQty, auto.unitCost),
      sellingPrice: auto.sellingPrice,
      snapshotStock: auto.snapshotStock,
      supplierName: auto.supplierName || undefined,
      size: auto.size,
      color: auto.color,
      costSource: auto.costSource,
    },
    suggestedSupplier: auto.supplierName,
  };
}

function costSourceShortLabel(src?: PurchaseBatchItem['costSource']): string {
  if (src === 'product_cost') return 'সেভ করা দর';
  if (src === 'last_purchase') return 'সর্বশেষ ক্রয় দর';
  return 'ম্যানুয়াল দর';
}

export const PurchaseFormModal: React.FC<PurchaseFormModalProps> = ({
  open,
  defaultCategory,
  defaultDate,
  editingPurchase,
  preselectedItem,
  products,
  productCosts,
  purchases,
  actor,
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(editingPurchase);

  // Deterministic purchaseId generated once per modal session so retries/double-clicks are idempotent
  const draftPurchaseIdRef = useRef<string>(editingPurchase?.id || makePurchaseId());
  const submitLockRef = useRef(false);

  const initialMainCat = editingPurchase
    ? resolvePurchaseMainCategory(editingPurchase)
    : preselectedItem?.mainCategory || defaultCategory;

  const [purchaseDate, setPurchaseDate] = useState(
    editingPurchase?.purchaseDate || preselectedItem?.date || defaultDate || getDhakaDateString()
  );
  const [mainCategory, setMainCategory] = useState<MainCategory>(initialMainCat);
  const [supplierName, setSupplierName] = useState(() => {
    if (editingPurchase?.supplierName) return editingPurchase.supplierName;
    if (preselectedItem?.productId) {
      const prod = products.find((p) => p.id === preselectedItem.productId);
      if (prod) {
        return lookupAutoProductInfo(prod, productCosts, purchases).supplierName || '';
      }
    }
    return '';
  });

  const [items, setItems] = useState<PurchaseBatchItem[]>(() => {
    if (editingPurchase) return normalizePurchaseItems(editingPurchase);
    if (preselectedItem) {
      const prod = preselectedItem.productId
        ? products.find((p) => p.id === preselectedItem.productId)
        : undefined;
      if (prod) {
        return [
          buildItemFromProduct(prod, productCosts, purchases, preselectedItem.quantity || 1).item,
        ];
      }
      return [
        {
          itemId: makeBatchItemId(),
          productId: preselectedItem.productId || undefined,
          productCode: preselectedItem.productCode || undefined,
          productName: preselectedItem.productName,
          mainCategory: preselectedItem.mainCategory,
          category: getCategoryMeta(preselectedItem.mainCategory).labelBn,
          isCustom: !preselectedItem.productId,
          quantity: Math.max(1, Math.floor(preselectedItem.quantity || 1)),
          unitCost: 0,
          lineTotal: 0,
          costSource: 'manual',
        },
      ];
    }
    return [];
  });

  const [parcelCost, setParcelCost] = useState(editingPurchase?.parcelCost || 0);
  const [transportCost, setTransportCost] = useState(editingPurchase?.transportCost || 0);
  const [foodCost, setFoodCost] = useState(editingPurchase?.foodCost || 0);
  const [otherCost, setOtherCost] = useState(editingPurchase?.otherCost || 0);
  const [extraCostNote, setExtraCostNote] = useState(editingPurchase?.extraCostNote || '');

  // Product picker controls
  const [productQuery, setProductQuery] = useState('');
  const [searchAllCategories, setSearchAllCategories] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Quick image & live stock lookup by productId (used for display only; saved snapshots never depend on live edits)
  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  // Suggestions of previously used supplier names
  const supplierSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of purchases) {
      const name = (p.supplierName || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      list.push(name);
      if (list.length >= 25) break;
    }
    return list;
  }, [purchases]);

  // Fast map to check whether a product is selected via checkbox
  const selectedProductIds = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.productId) set.add(it.productId);
    }
    return set;
  }, [items]);

  // Existing products shown in checkbox selector list
  const catalogProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!searchAllCategories && inferMainCategory(p) !== mainCategory) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, productQuery, mainCategory, searchAllCategories]);

  // Live automatic totals using exact paisa arithmetic
  const totals = useMemo(
    () =>
      computeMultiProductBatchTotals(items, {
        parcelCost,
        transportCost,
        foodCost,
        otherCost,
      }),
    [items, parcelCost, transportCost, foodCost, otherCost]
  );

  // Count how many selected products have NO saved purchase price anywhere yet
  const missingCostCount = useMemo(
    () => items.filter((it) => (Number(it.unitCost) || 0) <= 0).length,
    [items]
  );

  if (!open) return null;

  const toggleCatalogProduct = (prod: Product) => {
    setErrorMsg('');
    if (selectedProductIds.has(prod.id)) {
      setItems((prev) => prev.filter((it) => it.productId !== prod.id));
      return;
    }
    if (items.length >= MAX_BATCH_ITEMS) {
      setErrorMsg(`একটি ক্রয় ব্যাচে সর্বোচ্চ ${toBengaliDigits(MAX_BATCH_ITEMS)}টি প্রোডাক্ট যুক্ত করা যায়।`);
      return;
    }
    const { item, suggestedSupplier } = buildItemFromProduct(prod, productCosts, purchases, 1);
    setItems((prev) => [...prev, item]);
    if (!supplierName.trim() && suggestedSupplier) {
      setSupplierName(suggestedSupplier);
    }
  };

  const selectAllVisible = () => {
    setErrorMsg('');
    setItems((prev) => {
      const existingIds = new Set(prev.map((it) => it.productId).filter(Boolean));
      const additions: PurchaseBatchItem[] = [];
      let remaining = MAX_BATCH_ITEMS - prev.length;
      for (const prod of catalogProducts) {
        if (remaining <= 0) break;
        if (existingIds.has(prod.id)) continue;
        const { item } = buildItemFromProduct(prod, productCosts, purchases, 1);
        additions.push(item);
        remaining -= 1;
      }
      if (additions.length === 0 && prev.length >= MAX_BATCH_ITEMS) {
        setErrorMsg(`একটি ক্রয় ব্যাচে সর্বোচ্চ ${toBengaliDigits(MAX_BATCH_ITEMS)}টি প্রোডাক্ট যুক্ত করা যায়।`);
      }
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  };

  const clearSelectedProducts = () => {
    setErrorMsg('');
    setItems([]);
  };

  const addCustomFallbackProduct = () => {
    const name = productQuery.trim();
    if (!name) return;
    if (items.length >= MAX_BATCH_ITEMS) {
      setErrorMsg(`একটি ক্রয় ব্যাচে সর্বোচ্চ ${toBengaliDigits(MAX_BATCH_ITEMS)}টি প্রোডাক্ট যুক্ত করা যায়।`);
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        itemId: makeBatchItemId(),
        productName: name,
        mainCategory,
        category: getCategoryMeta(mainCategory).labelBn,
        isCustom: true,
        quantity: 1,
        unitCost: 0,
        lineTotal: 0,
        costSource: 'manual',
      },
    ]);
    setProductQuery('');
  };

  const updateItemQuantity = (itemId: string, rawQty: string | number) => {
    const parsed = rawQty === '' ? 0 : Math.floor(Number(rawQty));
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.itemId !== itemId) return it;
        const qty = Math.min(100000, Math.max(0, parsed));
        return {
          ...it,
          quantity: qty,
          lineTotal: computeMultiProductLineTotal(qty, it.unitCost),
        };
      })
    );
  };

  const stepItemQuantity = (itemId: string, delta: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.itemId !== itemId) return it;
        const nextQty = Math.min(100000, Math.max(1, Math.floor((it.quantity || 1) + delta)));
        return {
          ...it,
          quantity: nextQty,
          lineTotal: computeMultiProductLineTotal(nextQty, it.unitCost),
        };
      })
    );
  };

  // Used ONLY when editing a legacy record or when a product has no saved purchase price yet
  const updateFallbackUnitCost = (itemId: string, raw: string) => {
    const num = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(num) || num < 0) return;
    const safeUnit = roundMoney(num);
    setItems((prev) =>
      prev.map((it) => {
        if (it.itemId !== itemId) return it;
        return {
          ...it,
          unitCost: safeUnit,
          lineTotal: computeMultiProductLineTotal(it.quantity, safeUnit),
          costSource: 'manual',
        };
      })
    );
  };

  const removeItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.itemId !== itemId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || saving) return;
    setErrorMsg('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      setErrorMsg('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
      return;
    }
    if (items.length === 0) {
      setErrorMsg('চেকবক্স দিয়ে অন্তত একটি প্রোডাক্ট নির্বাচন করুন।');
      return;
    }
    for (const it of items) {
      if (!it.productName.trim()) {
        setErrorMsg('সব প্রোডাক্টের নাম পূরণ করুন।');
        return;
      }
      if ((it.quantity || 0) < 1) {
        setErrorMsg(`“${it.productName}”-এর ক্রয়ের পরিমাণ কমপক্ষে ১ পিস হতে হবে।`);
        return;
      }
    }

    const catMeta = getCategoryMeta(mainCategory);
    const resolvedSupplier = supplierName.trim() || `${catMeta.labelBn} পাইকারি ক্রয়`;
    const payload: PurchaseFormInput = {
      purchaseDate,
      supplierName: resolvedSupplier,
      category: catMeta.labelBn,
      mainCategory,
      quantity: totals.quantity,
      productCost: totals.productCost,
      parcelCost,
      transportCost,
      foodCost,
      otherCost,
      extraCostNote: extraCostNote.trim(),
      items: items.map((it) => {
        const qty = Math.max(1, Math.floor(it.quantity));
        const unitCost = roundMoney(Math.max(0, Number(it.unitCost) || 0));
        return {
          ...it,
          productName: it.productName.trim(),
          mainCategory: it.mainCategory || mainCategory,
          category: it.category?.trim() || catMeta.labelBn,
          supplierName: it.supplierName?.trim() || resolvedSupplier,
          quantity: qty,
          unitCost,
          lineTotal: computeMultiProductLineTotal(qty, unitCost),
        };
      }),
    };

    submitLockRef.current = true;
    setSaving(true);
    try {
      if (editingPurchase) {
        await updatePurchase(editingPurchase.id, payload);
        onSaved('ক্রয় ব্যাচটি সফলভাবে আপডেট করা হয়েছে।', purchaseDate, mainCategory);
      } else {
        const result = await createMultiProductPurchaseWithStockUpdate({
          purchaseId: draftPurchaseIdRef.current,
          input: payload,
          actor,
        });
        if (result.alreadySaved) {
          onSaved(
            'এই ক্রয় ব্যাচটি ইতিমধ্যে সংরক্ষিত রয়েছে (ডুপ্লিকেট স্টক যোগ হয়নি)।',
            purchaseDate,
            mainCategory
          );
        } else {
          const stockMsg =
            result.updatedProductsCount > 0
              ? ` ও ${toBengaliDigits(result.updatedProductsCount)}টি প্রোডাক্টের স্টক আপডেট হয়েছে`
              : '';
          onSaved(
            `${toBengaliDigits(items.length)}টি প্রোডাক্ট (${toBengaliDigits(totals.quantity)} পিস, ${formatBDT(totals.totalCost)}) সফলভাবে সংরক্ষিত${stockMsg}।`,
            purchaseDate,
            mainCategory
          );
        }
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'সংরক্ষণ করা যায়নি। অনুমতি ও ইন্টারনেট সংযোগ পরীক্ষা করুন।'
      );
    } finally {
      setSaving(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--theme-footer-bg)]/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-5xl max-h-[94vh] bg-[var(--theme-popup-bg)] rounded-3xl border border-[var(--theme-btn-secondary)]/30 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Deep Emerald Header */}
        <div className="bg-[var(--theme-footer-bg)] text-white px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 shrink-0 border-b border-[var(--theme-btn-secondary)]/25">
          <div className="min-w-0">
            <h3 className="font-sans text-base sm:text-lg font-bold tracking-tight truncate">
              {isEditing ? 'ক্রয় ব্যাচ সম্পাদনা' : 'নতুন মাল্টি-প্রোডাক্ট ক্রয় এন্ট্রি'}
            </h3>
            <p className="text-[11px] sm:text-xs text-[var(--theme-accent-soft)] mt-0.5 truncate">
              {isEditing
                ? 'খরচ, তারিখ বা নোট আপডেট করুন। (স্টক পুনরায় যোগ হবে না)'
                : 'চেকবক্স দিয়ে একাধিক প্রোডাক্ট সিলেক্ট করে শুধু নতুন পরিমাণ দিন — দর ও স্টক স্বয়ংক্রিয়ভাবে যুক্ত হবে।'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 transition"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto flex flex-col bg-[var(--theme-bg)]"
        >
          <div className="p-3.5 sm:p-5 space-y-4 flex-1">
            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Top Core Info Row */}
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 shadow-2xs">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                  ক্রয়ের তারিখ *
                </label>
                <input
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)] focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                  ক্যাটাগরি *
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {MAIN_CATEGORIES.map((cat) => {
                    const active = mainCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setMainCategory(cat.id)}
                        className={`min-h-[40px] rounded-xl border px-1.5 text-xs font-bold flex items-center justify-center gap-1 transition ${
                          active
                            ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]/70 shadow-xs'
                            : 'bg-[var(--theme-bg)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/50'
                        }`}
                      >
                        <img
                          src={cat.image}
                          alt={cat.labelBn}
                          className={`w-4 h-4 rounded object-cover ${cat.imagePosition} shrink-0`}
                        />
                        <span className="truncate">{cat.labelBn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                  দোকান / সাপ্লায়ারের নাম
                </label>
                <input
                  type="text"
                  list="bapari-supplier-suggestions"
                  placeholder="যেমন: আদি কুটুম, ইসলামপুর গার্মেন্টস..."
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)] focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
                />
                {supplierSuggestions.length > 0 && (
                  <datalist id="bapari-supplier-suggestions">
                    {supplierSuggestions.map((sup) => (
                      <option key={sup} value={sup} />
                    ))}
                  </datalist>
                )}
              </div>
            </div>

            {/* Dual-Pane Workspace: Left = Multi-Product Checkbox Selector, Right = Selected Items (Quantity-Only Input) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* LEFT: Product Catalog Checkbox Selector */}
              <div className="lg:col-span-6 bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-2xs flex flex-col">
                <div className="px-4 py-3 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-sans text-sm font-bold truncate">
                      প্রোডাক্ট নির্বাচন (চেকবক্স)
                    </h4>
                    <p className="text-[10px] text-[var(--theme-accent-soft)] mt-0.5">
                      একসাথে সর্বোচ্চ {toBengaliDigits(MAX_BATCH_ITEMS)}টি প্রোডাক্ট সিলেক্ট করুন
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--theme-btn-secondary)] border border-[var(--theme-btn-secondary)]/40 text-xs font-bold font-mono-num text-white shrink-0">
                    {toBengaliDigits(items.length)}/{toBengaliDigits(MAX_BATCH_ITEMS)}
                  </span>
                </div>

                <div className="p-3 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="প্রোডাক্টের নাম বা কোড লিখে খুঁজুন..."
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-9 pr-3 text-xs sm:text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--theme-heading)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={searchAllCategories}
                        onChange={(e) => setSearchAllCategories(e.target.checked)}
                        className="w-3.5 h-3.5 rounded accent-[var(--theme-btn-secondary)]"
                      />
                      <span>সব ক্যাটাগরি দেখান</span>
                    </label>

                    <div className="flex items-center gap-3">
                      <span className="text-[var(--theme-text-secondary)] font-medium">
                        {toBengaliDigits(catalogProducts.length)}টি প্রোডাক্ট
                      </span>
                      {catalogProducts.length > 0 && (
                        <button
                          type="button"
                          onClick={selectAllVisible}
                          className="font-bold text-[var(--theme-heading)] hover:text-[var(--theme-badge)] hover:underline"
                        >
                          সব সিলেক্ট
                        </button>
                      )}
                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={clearSelectedProducts}
                          className="font-bold text-rose-700 hover:underline"
                        >
                          মুছুন
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Scrollable Checkbox Product List */}
                <div className="max-h-[320px] lg:max-h-[410px] overflow-y-auto divide-y divide-[var(--theme-bg-hover)]">
                  {catalogProducts.length === 0 ? (
                    <div className="p-6 text-center space-y-2.5">
                      <p className="text-xs text-[var(--theme-text-secondary)]">
                        {productQuery.trim()
                          ? `“${productQuery.trim()}” নামে কোনো প্রোডাক্ট পাওয়া যায়নি।`
                          : 'এই ক্যাটাগরিতে এখনো কোনো প্রোডাক্ট নেই।'}
                      </p>
                      {productQuery.trim() && (
                        <button
                          type="button"
                          onClick={addCustomFallbackProduct}
                          className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                          <span>কাস্টম হিসেবে যোগ করুন</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    catalogProducts.map((prod) => {
                      const isChecked = selectedProductIds.has(prod.id);
                      const auto = lookupAutoProductInfo(prod, productCosts, purchases);
                      const currentStock = Math.max(0, Math.floor(Number(prod.stockQuantity) || 0));

                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => toggleCatalogProduct(prod)}
                          aria-pressed={isChecked}
                          className={`w-full px-3 py-2.5 text-left flex items-center gap-2.5 transition ${
                            isChecked
                              ? 'bg-[var(--theme-accent-soft)] hover:bg-[var(--theme-accent-soft)]'
                              : 'bg-white hover:bg-[var(--theme-bg)]'
                          }`}
                        >
                          {/* Checkbox */}
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition ${
                              isChecked
                                ? 'bg-[var(--theme-btn-secondary)] border-[var(--theme-btn-secondary)] text-white shadow-2xs'
                                : 'bg-white border-[var(--theme-text-placeholder)] text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>

                          {/* Product Image */}
                          <div className="w-10 h-10 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg)] overflow-hidden shrink-0 flex items-center justify-center">
                            {prod.imageDataUrl ? (
                              <img
                                src={prod.imageDataUrl}
                                alt={prod.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-[var(--theme-text-muted)]" />
                            )}
                          </div>

                          {/* Product Info */}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                              {prod.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] font-mono-num mt-0.5">
                              {auto.unitCost > 0 ? (
                                <span className="font-bold text-[var(--theme-heading)]">
                                  ক্রয়: {formatBDT(auto.unitCost)}
                                </span>
                              ) : (
                                <span className="text-amber-700 font-semibold font-sans">
                                  ক্রয়মূল্য সেট নেই
                                </span>
                              )}
                              <span className="text-[var(--theme-text-secondary)]">
                                স্টক: <strong className="text-[var(--theme-heading)]">{toBengaliDigits(currentStock)}</strong>
                              </span>
                              {auto.sellingPrice !== undefined && auto.sellingPrice > 0 && (
                                <span className="text-[var(--theme-text-secondary)]">
                                  বিক্রয়: {formatBDT(auto.sellingPrice)}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* RIGHT: Selected Products List (Auto Price Locked + Quantity-Only Input) */}
              <div className="lg:col-span-6 bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-2xs flex flex-col">
                <div className="px-4 py-3 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-sans text-sm font-bold truncate">
                      নির্বাচিত প্রোডাক্টসমূহ
                    </h4>
                    <p className="text-[10px] text-[var(--theme-accent-soft)] mt-0.5">
                      শুধু এবার ক্রয়ের পরিমাণ লিখুন — মোট হিসাব স্বয়ংক্রিয়
                    </p>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-xs font-bold text-[var(--theme-badge)]">
                      {toBengaliDigits(totals.quantity)} পিস
                    </div>
                    <div className="text-[10px] text-white/80">
                      {toBengaliDigits(items.length)} ধরন
                    </div>
                  </div>
                </div>

                {missingCostCount > 0 && items.length > 0 && (
                  <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-semibold text-amber-900 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                    <span>
                      {toBengaliDigits(missingCostCount)}টি প্রোডাক্টের সেভ করা ক্রয়মূল্য নেই — নিচে একবার দর লিখতে পারবেন।
                    </span>
                  </div>
                )}

                <div className="max-h-[340px] lg:max-h-[430px] overflow-y-auto p-3 space-y-2.5 bg-[var(--theme-bg)]">
                  {items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--theme-sidebar-text-muted)] bg-white py-10 px-4 text-center space-y-1.5">
                      <Package className="w-7 h-7 text-[var(--theme-text-muted)] mx-auto" />
                      <div className="text-xs font-bold text-[var(--theme-heading)]">
                        এখনো কোনো প্রোডাক্ট সিলেক্ট করা হয়নি
                      </div>
                      <p className="text-[11px] text-[var(--theme-text-secondary)]">
                        বাম পাশের তালিকা থেকে চেকবক্সে টিক দিয়ে একসাথে ৫টি, ১০টি বা তার বেশি প্রোডাক্ট নির্বাচন করুন।
                      </p>
                    </div>
                  ) : (
                    items.map((it) => {
                      const prod = it.productId ? productById.get(it.productId) : undefined;
                      const currentStock = prod
                        ? Math.max(0, Math.floor(Number(prod.stockQuantity) || 0))
                        : it.snapshotStock;
                      const qty = Math.max(0, Math.floor(Number(it.quantity) || 0));
                      const unitCost = Math.max(0, Number(it.unitCost) || 0);
                      const lineTotal = computeMultiProductLineTotal(qty, unitCost);
                      const hasSavedCost =
                        !isEditing &&
                        (it.costSource === 'product_cost' || it.costSource === 'last_purchase') &&
                        unitCost > 0;
                      const nextStockPreview =
                        !isEditing && currentStock !== undefined ? currentStock + qty : undefined;

                      return (
                        <div
                          key={it.itemId}
                          className="rounded-xl bg-white border border-[var(--theme-border)] p-3 space-y-2.5 shadow-2xs"
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="w-10 h-10 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg)] overflow-hidden shrink-0 flex items-center justify-center">
                              {prod?.imageDataUrl ? (
                                <img
                                  src={prod.imageDataUrl}
                                  alt={it.productName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Package className="w-4 h-4 text-[var(--theme-text-muted)]" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate leading-tight">
                                    {it.productName}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                                    {hasSavedCost ? (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/25 text-[var(--theme-heading)] font-bold font-mono-num">
                                        <Lock className="w-2.5 h-2.5" />
                                        <span>ক্রয়মূল্য: {formatBDT(unitCost)}</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                                        {costSourceShortLabel(it.costSource)}
                                      </span>
                                    )}
                                    {currentStock !== undefined && (
                                      <span className="px-1.5 py-0.5 rounded bg-[var(--theme-bg-soft)] text-[var(--theme-text-primary)] font-semibold font-mono-num">
                                        বর্তমান স্টক: {toBengaliDigits(currentStock)} পিস
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => removeItem(it.itemId)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0 transition"
                                  aria-label="বাদ দিন"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Quantity-Only Control + Line Total (and fallback cost input ONLY if missing/editing) */}
                          <div className="flex flex-wrap items-end justify-between gap-2.5 pt-2 border-t border-[var(--theme-bg-soft)]">
                            <div className="flex items-end gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-[var(--theme-heading)] mb-1">
                                  এবার ক্রয়ের পরিমাণ
                                </label>
                                <div className="inline-flex items-center rounded-lg border border-[var(--theme-btn-secondary)]/45 bg-[var(--theme-bg)] overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => stepItemQuantity(it.itemId, -1)}
                                    className="w-8 h-9 flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-accent-soft)] transition"
                                    aria-label="পরিমাণ কমান"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={it.quantity || ''}
                                    onChange={(e) => updateItemQuantity(it.itemId, e.target.value)}
                                    className="w-14 h-9 bg-[var(--theme-input-bg)] text-center text-xs font-mono-num font-bold text-[var(--theme-heading)] border-x border-[var(--theme-border)] focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => stepItemQuantity(it.itemId, 1)}
                                    className="w-8 h-9 flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-accent-soft)] transition"
                                    aria-label="পরিমাণ বাড়ান"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Show editable unitCost input ONLY if cost is missing OR editing existing batch */}
                              {!hasSavedCost && (
                                <div>
                                  <label className="block text-[10px] font-bold text-amber-800 mb-1">
                                    ক্রয়মূল্য/পিস (৳)
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={it.unitCost || ''}
                                    onChange={(e) =>
                                      updateFallbackUnitCost(it.itemId, e.target.value)
                                    }
                                    placeholder="0"
                                    className="w-24 h-9 rounded-lg border border-amber-300 bg-amber-50/50 px-2 text-xs font-mono-num font-bold text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                                  />
                                </div>
                              )}
                            </div>

                            <div className="text-right font-mono-num ml-auto">
                              <div className="text-[10px] text-[var(--theme-text-secondary)]">
                                {formatBDT(unitCost)} × {toBengaliDigits(qty)}
                              </div>
                              <div className="text-sm font-bold text-[var(--theme-heading)]">
                                {formatBDT(lineTotal)}
                              </div>
                              {nextStockPreview !== undefined && (
                                <div className="text-[10px] text-[var(--theme-badge)] font-semibold">
                                  নতুন স্টক: {toBengaliDigits(nextStockPreview)} পিস
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Extra Expenses (Existing fields fully preserved) */}
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 sm:p-4 shadow-2xs space-y-3">
              <div className="text-xs font-bold text-[var(--theme-heading)]">
                অতিরিক্ত খরচসমূহ (ঐচ্ছিক)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--theme-text-primary)] mb-1">
                    পার্সেল / কুরিয়ার (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={parcelCost || ''}
                    onChange={(e) =>
                      setParcelCost(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))
                    }
                    placeholder="0"
                    className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--theme-text-primary)] mb-1">
                    যাতায়াত / পরিবহন (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={transportCost || ''}
                    onChange={(e) =>
                      setTransportCost(
                        e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))
                      )
                    }
                    placeholder="0"
                    className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--theme-text-primary)] mb-1">
                    খাবার / নাস্তা (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={foodCost || ''}
                    onChange={(e) =>
                      setFoodCost(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))
                    }
                    placeholder="0"
                    className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--theme-text-primary)] mb-1">
                    প্যাকেজিং / অন্যান্য (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={otherCost || ''}
                    onChange={(e) =>
                      setOtherCost(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))
                    }
                    placeholder="0"
                    className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                  />
                </div>
              </div>
              <div>
                <input
                  type="text"
                  placeholder="খরচের বিবরণ বা সংক্ষিপ্ত নোট (ঐচ্ছিক)..."
                  value={extraCostNote}
                  onChange={(e) => setExtraCostNote(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs sm:text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>
            </div>
          </div>

          {/* Sticky Live Grand Total Summary & One Save Purchase Button */}
          <div className="sticky bottom-0 bg-[var(--theme-footer-bg)] text-white px-4 sm:px-6 py-3.5 border-t border-[var(--theme-btn-secondary)]/30 space-y-3 shrink-0 shadow-[0_-6px_20px_rgba(32,37,34,0.18)]">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              <div className="rounded-xl bg-[var(--theme-btn-primary)]/80 border border-[var(--theme-btn-secondary)]/15 px-2 py-1.5">
                <div className="text-[10px] text-[var(--theme-accent-soft)]">প্রোডাক্টের ধরন</div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {toBengaliDigits(items.length)}টি
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-btn-primary)]/80 border border-[var(--theme-btn-secondary)]/15 px-2 py-1.5">
                <div className="text-[10px] text-[var(--theme-accent-soft)]">মোট কেনা পিস</div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {toBengaliDigits(totals.quantity)} পিস
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-btn-primary)]/80 border border-[var(--theme-btn-secondary)]/15 px-2 py-1.5">
                <div className="text-[10px] text-[var(--theme-accent-soft)]">মোট ক্রয়মূল্য</div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {formatBDT(totals.productCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-btn-primary)]/80 border border-[var(--theme-btn-secondary)]/15 px-2 py-1.5">
                <div className="text-[10px] text-[var(--theme-accent-soft)]">অন্যান্য খরচ</div>
                <div className="text-sm font-bold font-mono-num text-white">
                  {formatBDT(totals.otherExpensesTotal)}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-[var(--theme-btn-secondary)] border border-[var(--theme-btn-secondary)]/60 px-2.5 py-1.5">
                <div className="text-[10px] text-[var(--theme-accent-soft)] font-semibold">সর্বমোট (Grand Total)</div>
                <div className="text-base font-bold font-mono-num text-white">
                  {formatBDT(totals.totalCost)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-bold text-white transition"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving || items.length === 0}
                className="min-h-[42px] px-6 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition shadow-md"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isEditing ? 'আপডেট করুন' : 'Save Purchase'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
