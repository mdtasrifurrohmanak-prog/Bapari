import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { createPurchase, updatePurchase } from '../firebase/purchaseStore';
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
import { getDhakaDateString } from '../utils/dhakaTime';
import { formatBDT, roundMoney } from '../utils/money';
import {
  lookupAutoProductInfo,
  normalizePurchaseItems,
  resolvePurchaseMainCategory,
} from '../utils/purchaseLedger';
import { computePurchaseTotals } from '../utils/purchases';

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
      lineTotal: roundMoney(safeQty * auto.unitCost),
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

function costSourceLabel(src?: PurchaseBatchItem['costSource']): string {
  if (src === 'product_cost') return 'প্রোডাক্ট কস্ট থেকে স্বয়ংক্রিয়';
  if (src === 'last_purchase') return 'সর্বশেষ ব্যাচ থেকে স্বয়ংক্রিয়';
  return 'ম্যানুয়াল';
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
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  const [expandedItemIds, setExpandedItemIds] = useState<Record<string, boolean>>({});
  const [parcelCost, setParcelCost] = useState(editingPurchase?.parcelCost || 0);
  const [transportCost, setTransportCost] = useState(editingPurchase?.transportCost || 0);
  const [foodCost, setFoodCost] = useState(editingPurchase?.foodCost || 0);
  const [otherCost, setOtherCost] = useState(editingPurchase?.otherCost || 0);
  const [extraCostNote, setExtraCostNote] = useState(editingPurchase?.extraCostNote || '');

  // Product picker state
  const [productQuery, setProductQuery] = useState('');
  const [searchAllCategories, setSearchAllCategories] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Quick lookup for already-added product IDs in this batch
  const addedCountsByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      if (it.productId) {
        map.set(it.productId, (map.get(it.productId) || 0) + 1);
      }
    }
    return map;
  }, [items]);

  // Filtered uploaded products for search dropdown
  const matchingProducts = useMemo(() => {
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
      .slice(0, 30);
  }, [products, productQuery, mainCategory, searchAllCategories]);

  const totals = useMemo(() => {
    const qty = items.reduce((sum, it) => sum + Math.max(0, Math.floor(it.quantity || 0)), 0);
    const prodCost = roundMoney(items.reduce((sum, it) => sum + Math.max(0, it.lineTotal || 0), 0));
    return computePurchaseTotals({
      quantity: qty,
      productCost: prodCost,
      parcelCost,
      transportCost,
      foodCost,
      otherCost,
    });
  }, [items, parcelCost, transportCost, foodCost, otherCost]);

  if (!open) return null;

  const focusAddMoreProduct = () => {
    setShowDropdown(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  const addExistingProduct = (prod: Product) => {
    const { item, suggestedSupplier } = buildItemFromProduct(prod, productCosts, purchases, 1);
    setItems((prev) => [...prev, item]);
    if (!supplierName.trim() && suggestedSupplier) {
      setSupplierName(suggestedSupplier);
    }
    setProductQuery('');
    setShowDropdown(false);
  };

  const addCustomProduct = () => {
    const name = productQuery.trim();
    if (!name) return;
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
    setShowDropdown(false);
  };

  const updateItemField = (
    itemId: string,
    field: 'productName' | 'quantity' | 'unitCost' | 'lineTotal' | 'sellingPrice' | 'category',
    raw: string
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.itemId !== itemId) return it;
        if (field === 'productName') return { ...it, productName: raw };
        if (field === 'category') return { ...it, category: raw };
        const num = raw === '' ? 0 : Number(raw);
        if (!Number.isFinite(num) || num < 0) return it;
        if (field === 'sellingPrice') {
          return { ...it, sellingPrice: raw === '' ? undefined : roundMoney(num) };
        }
        if (field === 'quantity') {
          const qty = Math.max(0, Math.floor(num));
          return { ...it, quantity: qty, lineTotal: roundMoney(qty * it.unitCost) };
        }
        if (field === 'unitCost') {
          return {
            ...it,
            unitCost: num,
            lineTotal: roundMoney(it.quantity * num),
            costSource: 'manual',
          };
        }
        const unitCost = it.quantity > 0 ? roundMoney(num / it.quantity) : 0;
        return { ...it, lineTotal: num, unitCost, costSource: 'manual' };
      })
    );
  };

  const removeItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.itemId !== itemId));
  };

  const toggleItemDetails = (itemId: string) => {
    setExpandedItemIds((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      setErrorMsg('সঠিক তারিখ নির্বাচন করুন।');
      return;
    }
    if (items.length === 0) {
      setErrorMsg('অন্তত একটি প্রোডাক্ট নির্বাচন করুন বা নতুন প্রোডাক্টের নাম লিখুন।');
      return;
    }
    for (const it of items) {
      if (!it.productName.trim()) {
        setErrorMsg('সব প্রোডাক্টের নাম পূরণ করুন।');
        return;
      }
      if (it.quantity < 1) {
        setErrorMsg(`"${it.productName}"-এর পিস সংখ্যা কমপক্ষে ১ হতে হবে।`);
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
      items: items.map((it) => ({
        ...it,
        productName: it.productName.trim(),
        mainCategory: it.mainCategory || mainCategory,
        category: it.category?.trim() || catMeta.labelBn,
        supplierName: it.supplierName?.trim() || resolvedSupplier,
        quantity: Math.max(1, Math.floor(it.quantity)),
        unitCost: roundMoney(it.unitCost),
        lineTotal: roundMoney(Math.max(1, Math.floor(it.quantity)) * roundMoney(it.unitCost)),
      })),
    };

    setSaving(true);
    try {
      if (editingPurchase) {
        await updatePurchase(editingPurchase.id, payload);
        onSaved('ক্রয় ব্যাচটি সফলভাবে আপডেট করা হয়েছে।', purchaseDate, mainCategory);
      } else {
        await createPurchase(payload, actor);
        onSaved('নতুন ক্রয় ব্যাচ সফলভাবে সংরক্ষণ করা হয়েছে।', purchaseDate, mainCategory);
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
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A1529]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-2xl max-h-[94vh] bg-white rounded-3xl border border-[#E5E9F0] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0F1F3A] text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0 border-b border-[#C9A24B]/30">
          <div>
            <h3 className="text-base sm:text-lg font-bold tracking-tight">
              {editingPurchase ? 'ক্রয় ব্যাচ সম্পাদনা' : 'নতুন ক্রয় যোগ করুন'}
            </h3>
            <p className="text-[11px] text-[#C6D1E2] mt-0.5">
              একই ব্যাচে একাধিক প্রোডাক্ট যোগ করুন—ক্রয়মূল্য ও বিক্রয়মূল্য স্বয়ংক্রিয়ভাবে সংগ্রহ হবে।
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F7F8FB]"
        >
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Core Info */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                ক্রয়ের তারিখ *
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-3 text-sm text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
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
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        active
                          ? 'bg-[#0F1F3A] text-[#E8C973] border-[#0F1F3A]'
                          : 'bg-[#F7F8FB] text-[#334155] border-[#E5E9F0] hover:border-[#0F1F3A]/40'
                      }`}
                    >
                      <img
                        src={cat.image}
                        alt={cat.labelBn}
                        className={`w-5 h-5 rounded-md object-cover ${cat.imagePosition} shrink-0`}
                      />
                      <span className="truncate">{cat.labelBn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                দোকান / সাপ্লায়ারের নাম (ঐচ্ছিক)
              </label>
              <input
                type="text"
                placeholder="যেমন: ইসলামপুর গার্মেন্টস, মিরপুর ফুটওয়্যার..."
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-3 text-sm text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>
          </div>

          {/* Product Search & Multi-Product Batch Items */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#0F1F3A]">
                  একাধিক প্রোডাক্ট নির্বাচন ও ব্যাচ এন্ট্রি
                </h4>
                <p className="text-[11px] text-[#5B6B82]">
                  ক্যাটালগ থেকে সার্চ করে একের পর এক যোগ করুন বা নতুন নাম লিখুন।
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5B6B82] cursor-pointer">
                <input
                  type="checkbox"
                  checked={searchAllCategories}
                  onChange={(e) => setSearchAllCategories(e.target.checked)}
                  className="rounded border-[#CBD5E1] accent-[#0F1F3A]"
                />
                <span>সব ক্যাটাগরি</span>
              </label>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#5B6B82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="প্রোডাক্টের নাম বা কোড লিখুন..."
                value={productQuery}
                onFocus={() => setShowDropdown(true)}
                onChange={(e) => {
                  setProductQuery(e.target.value);
                  setShowDropdown(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (productQuery.trim()) addCustomProduct();
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] pl-10 pr-24 text-sm text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
              {productQuery.trim() && (
                <button
                  type="button"
                  onClick={addCustomProduct}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[32px] px-2.5 rounded-lg bg-[#0F1F3A] text-[#E8C973] text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন যোগ</span>
                </button>
              )}

              {showDropdown && (
                <div className="absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[#CBD5E1] rounded-2xl shadow-xl max-h-60 overflow-y-auto divide-y divide-[#E5E9F0]">
                  {productQuery.trim() && (
                    <button
                      type="button"
                      onClick={addCustomProduct}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#FAF5E6] flex items-center justify-between gap-2 text-xs font-bold text-[#0F1F3A]"
                    >
                      <span className="truncate">
                        + “{productQuery.trim()}” নতুন পণ্য হিসেবে যোগ করুন
                      </span>
                      <span className="text-[10px] text-[#8C6D14] shrink-0">কাস্টম</span>
                    </button>
                  )}

                  {matchingProducts.map((prod) => {
                    const auto = lookupAutoProductInfo(prod, productCosts, purchases);
                    const alreadyCount = addedCountsByProductId.get(prod.id) || 0;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => addExistingProduct(prod)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#F7F8FB] flex items-center gap-3 transition"
                      >
                        <div className="w-9 h-9 rounded-lg border border-[#E5E9F0] bg-[#F7F8FB] overflow-hidden shrink-0 flex items-center justify-center">
                          {prod.imageDataUrl ? (
                            <img
                              src={prod.imageDataUrl}
                              alt={prod.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-4 h-4 text-[#94A3B8]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#0F1F3A] truncate">
                              {prod.name}
                            </span>
                            {alreadyCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold shrink-0">
                                <Check className="w-2.5 h-2.5" />
                                যুক্ত
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#5B6B82] font-mono-num truncate">
                            {prod.code} • স্টক: {prod.stockQuantity}
                            {auto.unitCost > 0 ? ` • ক্রয়: ${formatBDT(auto.unitCost)}` : ''}
                            {auto.sellingPrice ? ` • বিক্রয়: ${formatBDT(auto.sellingPrice)}` : ''}
                          </div>
                        </div>
                        <Plus className="w-4 h-4 text-[#C9A24B] shrink-0" />
                      </button>
                    );
                  })}

                  {matchingProducts.length === 0 && !productQuery.trim() && (
                    <div className="px-4 py-4 text-center text-xs text-[#5B6B82]">
                      এই ক্যাটাগরিতে কোনো আপলোড করা প্রোডাক্ট নেই। নাম লিখে নতুন যোগ করুন।
                    </div>
                  )}

                  <div className="px-3 py-1.5 bg-[#F7F8FB] flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowDropdown(false)}
                      className="text-[11px] font-bold text-[#5B6B82] hover:text-[#0F1F3A]"
                    >
                      তালিকা বন্ধ করুন
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Selected Batch Items */}
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F7F8FB] py-5 text-center text-xs text-[#5B6B82]">
                উপরের সার্চ বক্স থেকে এক বা একাধিক প্রোডাক্ট যোগ করুন।
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((it) => {
                  const isExpanded = Boolean(expandedItemIds[it.itemId]);
                  return (
                    <div
                      key={it.itemId}
                      className="rounded-xl border border-[#E5E9F0] bg-[#F7F8FB] p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <input
                            type="text"
                            value={it.productName}
                            onChange={(e) =>
                              updateItemField(it.itemId, 'productName', e.target.value)
                            }
                            className="w-full bg-transparent text-xs sm:text-sm font-bold text-[#0F1F3A] focus:outline-none border-b border-transparent focus:border-[#0F1F3A] pb-0.5"
                          />
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] text-[#5B6B82]">
                            {it.productCode && (
                              <span className="font-mono-num font-semibold text-[#0F1F3A]">
                                {it.productCode}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-[#FAF5E6] text-[#8C6D14] font-semibold">
                              {it.productId ? 'ক্যাটালগ' : 'কাস্টম'}
                            </span>
                            {it.costSource && it.costSource !== 'manual' && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                                অটো দর
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleItemDetails(it.itemId)}
                              className="inline-flex items-center gap-0.5 text-[#0F1F3A] font-bold hover:underline ml-1"
                            >
                              <span>{isExpanded ? 'কম দেখুন' : 'বিস্তারিত'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(it.itemId)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                          aria-label="বাদ দিন"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-[#5B6B82] mb-0.5">
                            পিস
                          </label>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={it.quantity || ''}
                            onChange={(e) =>
                              updateItemField(it.itemId, 'quantity', e.target.value)
                            }
                            className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono-num font-bold text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-[#5B6B82] mb-0.5">
                            ক্রয়মূল্য/পিস (৳)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={it.unitCost || ''}
                            onChange={(e) =>
                              updateItemField(it.itemId, 'unitCost', e.target.value)
                            }
                            placeholder="0"
                            className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono-num text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-[#5B6B82] mb-0.5">
                            মোট দাম (৳)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={it.lineTotal || ''}
                            onChange={(e) =>
                              updateItemField(it.itemId, 'lineTotal', e.target.value)
                            }
                            placeholder="0"
                            className="w-full min-h-[38px] rounded-lg border border-[#C9A24B]/60 bg-[#FAF5E6]/50 px-2.5 text-xs font-mono-num font-bold text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
                          />
                        </div>
                      </div>

                      {/* Collapsible Auto-Captured Details (saved automatically even while collapsed!) */}
                      {isExpanded && (
                        <div className="pt-2 border-t border-[#E5E9F0] grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <label className="block text-[10px] font-semibold text-[#5B6B82] mb-0.5">
                              নির্ধারিত বিক্রয়মূল্য (৳)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={it.sellingPrice ?? ''}
                              onChange={(e) =>
                                updateItemField(it.itemId, 'sellingPrice', e.target.value)
                              }
                              placeholder="নির্ধারিত নয়"
                              className="w-full min-h-[34px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono-num text-[#0F1F3A]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-[#5B6B82] mb-0.5">
                              ক্যাটাগরি
                            </label>
                            <input
                              type="text"
                              value={it.category || getCategoryMeta(mainCategory).labelBn}
                              onChange={(e) =>
                                updateItemField(it.itemId, 'category', e.target.value)
                              }
                              className="w-full min-h-[34px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs text-[#0F1F3A]"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 rounded-lg bg-white border border-[#E5E9F0] px-2.5 py-1.5 flex flex-col justify-center">
                            <div className="text-[10px] text-[#5B6B82]">
                              বর্তমান স্টক:{' '}
                              <strong className="text-[#0F1F3A] font-mono-num">
                                {it.snapshotStock !== undefined ? `${it.snapshotStock} পিস` : 'নতুন'}
                              </strong>
                            </div>
                            <div className="text-[10px] text-[#8C6D14] font-semibold truncate">
                              {costSourceLabel(it.costSource)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={focusAddMoreProduct}
                  className="w-full min-h-[38px] rounded-xl border border-dashed border-[#0F1F3A]/40 bg-white hover:bg-[#FAF5E6]/60 text-xs font-bold text-[#0F1F3A] inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5 text-[#C9A24B]" />
                  <span>আরেকটি প্রোডাক্ট যোগ করুন</span>
                </button>
              </div>
            )}
          </div>

          {/* Expenses */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                পার্সেল খরচ (৳)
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
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-2.5 text-sm font-mono-num text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                যাতায়াত (৳)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={transportCost || ''}
                onChange={(e) =>
                  setTransportCost(e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)))
                }
                placeholder="0"
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-2.5 text-sm font-mono-num text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                খাবার খরচ (৳)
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
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-2.5 text-sm font-mono-num text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                অন্যান্য (৳)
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
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-2.5 text-sm font-mono-num text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>

            <div className="col-span-2 sm:col-span-4">
              <label className="block text-[11px] font-bold text-[#0F1F3A] mb-1">
                খরচের বিবরণ / নোট (ঐচ্ছিক)
              </label>
              <input
                type="text"
                placeholder="সংক্ষিপ্ত নোট..."
                value={extraCostNote}
                onChange={(e) => setExtraCostNote(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-[#F7F8FB] px-3 text-sm text-[#0F1F3A] focus:outline-none focus:border-[#0F1F3A]"
              />
            </div>
          </div>

          {/* Navy & Gold Auto Totals */}
          <div className="bg-[#0F1F3A] text-white rounded-2xl p-4 border border-[#C9A24B]/40">
            <div className="grid grid-cols-3 gap-2 text-center border-b border-white/10 pb-3 mb-3">
              <div>
                <div className="text-[10px] text-[#C6D1E2]">মালের দাম</div>
                <div className="text-sm font-bold font-mono-num">
                  {formatBDT(totals.productCost)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#C6D1E2]">পার্সেল</div>
                <div className="text-sm font-bold font-mono-num">
                  {formatBDT(totals.parcelCost)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#C6D1E2]">অন্যান্য</div>
                <div className="text-sm font-bold font-mono-num">
                  {formatBDT(totals.transportCost + totals.foodCost + totals.otherCost)}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-[#C6D1E2]">
                প্রোডাক্ট: <strong className="text-white font-mono-num">{items.length}</strong> • মোট পিস:{' '}
                <strong className="text-white font-mono-num">{totals.quantity}</strong>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-[#E8C973] uppercase tracking-wider font-semibold">
                  সর্বমোট খরচ
                </div>
                <div className="text-lg font-bold font-mono-num text-[#E8C973]">
                  {formatBDT(totals.totalCost)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-sm font-bold text-[#5B6B82]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-[#0F1F3A] hover:bg-[#162B4E] disabled:opacity-60 text-[#E8C973] text-sm font-bold inline-flex items-center gap-2 transition"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingPurchase ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
