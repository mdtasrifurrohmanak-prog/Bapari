import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Loader2, Package, Search, X } from 'lucide-react';
import { attachProductsToPurchase } from '../firebase/purchaseStore';
import type {
  MainCategory,
  Product,
  ProductCost,
  PurchaseBatchItem,
  PurchaseRecord,
} from '../types/business';
import { getCategoryMeta, inferMainCategory } from '../utils/categories';
import { toBengaliDigits } from '../utils/dhakaTime';
import { formatBDT, fromPaisa, roundMoney, toPaisa } from '../utils/money';
import { lookupAutoProductInfo } from '../utils/purchaseLedger';

interface PurchaseAddProductsModalProps {
  open: boolean;
  purchase: PurchaseRecord;
  mainCategory: MainCategory;
  products: Product[];
  productCosts: ProductCost[];
  allPurchases: PurchaseRecord[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface DraftSelection {
  prod: Product;
  quantity: number;
  unitCost: number;
  sellingPrice?: number;
  snapshotStock: number;
  category: string;
  supplierName: string;
  costSource: 'product_cost' | 'last_purchase' | 'manual';
}

const LONG_PRESS_MS = 420;

function makeBatchItemId(): string {
  return `bi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export const PurchaseAddProductsModal: React.FC<PurchaseAddProductsModalProps> = ({
  open,
  purchase,
  mainCategory,
  products,
  productCosts,
  allPurchases,
  onClose,
  onSaved,
}) => {
  const [step, setStep] = useState<'select' | 'review'>('select');
  const [queryText, setQueryText] = useState('');
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedMap, setSelectedMap] = useState<Map<string, DraftSelection>>(() => new Map());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Long-press refs (so scrolling never triggers accidental selection)
  const pressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  const catMeta = getCategoryMeta(mainCategory);

  const existingRealCount = useMemo(() => {
    if (!Array.isArray(purchase.items)) return 0;
    return purchase.items.filter((it) => !it.itemId?.startsWith('legacy_')).length;
  }, [purchase.items]);

  const alreadyLinkedProductIds = useMemo(() => {
    const set = new Set<string>();
    if (!Array.isArray(purchase.items)) return set;
    for (const it of purchase.items) {
      if (it.productId && !it.itemId?.startsWith('legacy_')) {
        set.add(it.productId);
      }
    }
    return set;
  }, [purchase.items]);

  // All uploaded products belonging strictly to this purchase category
  const categoryProducts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return products
      .filter((p) => inferMainCategory(p) === mainCategory)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      });
  }, [products, mainCategory, queryText]);

  const selectedList = useMemo(() => Array.from(selectedMap.values()), [selectedMap]);

  const reviewTotalPurchaseCost = useMemo(() => {
    let paisa = 0;
    for (const s of selectedList) {
      const qty = Math.max(0, Math.floor(s.quantity || 0));
      const unit = Math.max(0, Number(s.unitCost) || 0);
      paisa += toPaisa(roundMoney(qty * unit));
    }
    return fromPaisa(paisa);
  }, [selectedList]);

  const reviewTotalUnits = useMemo(
    () => selectedList.reduce((sum, s) => sum + Math.max(0, Math.floor(s.quantity || 0)), 0),
    [selectedList]
  );

  if (!open) return null;

  const remainingSlots = Math.max(0, 50 - existingRealCount);

  const buildSelectionFromProduct = (prod: Product): DraftSelection => {
    const auto = lookupAutoProductInfo(prod, productCosts, allPurchases);
    // Auto-detect product's current stock quantity (default to 1 if 0 so owner can adjust)
    const detectedQty = auto.snapshotStock >= 1 ? auto.snapshotStock : 1;
    return {
      prod,
      quantity: detectedQty,
      unitCost: auto.unitCost,
      sellingPrice: auto.sellingPrice,
      snapshotStock: auto.snapshotStock,
      category: auto.category,
      supplierName: auto.supplierName || purchase.supplierName || '',
      costSource: auto.costSource,
    };
  };

  const toggleProduct = (prod: Product) => {
    setErrorMsg('');
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(prod.id)) {
        next.delete(prod.id);
        return next;
      }
      if (next.size >= remainingSlots) {
        setErrorMsg('একটি ক্রয় রেকর্ডে সর্বোচ্চ ৫০টি প্রোডাক্ট যুক্ত করা যায়।');
        return prev;
      }
      next.set(prod.id, buildSelectionFromProduct(prod));
      return next;
    });
  };

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  const handleRowPointerDown = (e: React.PointerEvent, prod: Product) => {
    // Only primary mouse button or touch
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    longPressFiredRef.current = false;
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    clearPressTimer();
    pressStartRef.current = { x: e.clientX, y: e.clientY };

    pressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      setMultiSelectMode(true);
      setSelectedMap((prev) => {
        if (prev.has(prod.id)) return prev;
        if (prev.size >= remainingSlots) {
          setErrorMsg('একটি ক্রয় রেকর্ডে সর্বোচ্চ ৫০টি প্রোডাক্ট যুক্ত করা যায়।');
          return prev;
        }
        const next = new Map(prev);
        next.set(prod.id, buildSelectionFromProduct(prod));
        return next;
      });
      // Subtle haptic cue where supported
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(25);
        }
      } catch {
        // Ignore unsupported vibration API
      }
    }, LONG_PRESS_MS);
  };

  const handleRowPointerMove = (e: React.PointerEvent) => {
    const start = pressStartRef.current;
    if (!start) return;
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    if (dx > 10 || dy > 10) {
      clearPressTimer();
    }
  };

  const handleRowPointerEnd = () => {
    clearPressTimer();
  };

  const handleRowClick = (prod: Product) => {
    // Swallow synthetic click right after a long-press activated selection
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    toggleProduct(prod);
    if (!multiSelectMode) {
      setMultiSelectMode(true);
    }
  };

  const selectAllVisible = () => {
    setErrorMsg('');
    setMultiSelectMode(true);
    setSelectedMap((prev) => {
      const next = new Map(prev);
      for (const prod of categoryProducts) {
        if (next.has(prod.id)) continue;
        if (next.size >= remainingSlots) break;
        next.set(prod.id, buildSelectionFromProduct(prod));
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedMap(new Map());
    setMultiSelectMode(false);
    setErrorMsg('');
  };

  const updateSelected = (
    productId: string,
    field: 'quantity' | 'unitCost',
    raw: string
  ) => {
    const num = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(num) || num < 0) return;
    setSelectedMap((prev) => {
      const current = prev.get(productId);
      if (!current) return prev;
      const next = new Map(prev);
      if (field === 'quantity') {
        next.set(productId, { ...current, quantity: Math.max(0, Math.floor(num)) });
      } else {
        next.set(productId, { ...current, unitCost: num, costSource: 'manual' });
      }
      return next;
    });
  };

  const handleNext = () => {
    setErrorMsg('');
    if (selectedList.length === 0) {
      setErrorMsg('প্রোডাক্টে দীর্ঘক্ষণ চাপ দিয়ে বা ট্যাপ করে অন্তত একটি প্রোডাক্ট সিলেক্ট করুন।');
      return;
    }
    setStep('review');
  };

  const handleSave = async () => {
    setErrorMsg('');
    if (selectedList.length === 0) {
      setStep('select');
      return;
    }
    for (const sel of selectedList) {
      if ((sel.quantity || 0) < 1) {
        setErrorMsg(`“${sel.prod.name}”-এর পরিমাণ কমপক্ষে ১ পিস হতে হবে।`);
        return;
      }
    }

    const newItems: PurchaseBatchItem[] = selectedList.map((sel) => {
      const qty = Math.max(1, Math.floor(sel.quantity));
      const unitCost = roundMoney(Math.max(0, sel.unitCost || 0));
      return {
        itemId: makeBatchItemId(),
        productId: sel.prod.id,
        productCode: sel.prod.code || undefined,
        productName: sel.prod.name,
        mainCategory,
        category: sel.category || catMeta.labelBn,
        isCustom: false,
        quantity: qty,
        unitCost,
        lineTotal: roundMoney(qty * unitCost),
        sellingPrice: sel.sellingPrice,
        snapshotStock: sel.snapshotStock,
        supplierName: purchase.supplierName || sel.supplierName || undefined,
        size: sel.prod.size?.trim() || undefined,
        color: sel.prod.color?.trim() || undefined,
        costSource: sel.costSource,
      };
    });

    setSaving(true);
    try {
      await attachProductsToPurchase(purchase, newItems);
      onSaved(
        `${toBengaliDigits(newItems.length)}টি প্রোডাক্ট (${formatBDT(reviewTotalPurchaseCost)}) সফলভাবে যুক্ত করা হয়েছে।`
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'প্রোডাক্ট যুক্ত করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--theme-footer-bg)]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] bg-[var(--theme-popup-bg)] rounded-3xl border border-[var(--theme-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[var(--theme-footer-bg)] text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0 border-b border-[var(--theme-btn-secondary)]/30">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate">
              {step === 'select'
                ? `${catMeta.labelBn} প্রোডাক্ট সিলেক্ট করুন`
                : 'পরিমাণ ও ক্রয়মূল্য যাচাই করুন'}
            </h3>
            <p className="text-[11px] text-[var(--theme-border-strong)] mt-0.5 truncate">
              {step === 'select'
                ? multiSelectMode
                  ? `${toBengaliDigits(selectedList.length)}টি সিলেক্ট করা হয়েছে — Next-এ ট্যাপ করুন`
                  : 'দীর্ঘক্ষণ চাপ দিন বা ট্যাপ করে একাধিক প্রোডাক্ট সিলেক্ট করুন।'
                : `${purchase.supplierName || catMeta.labelBn} • প্রয়োজনে পরিমাণ বা দর সংশোধন করুন।`}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 'select' ? (
          <>
            {/* Search & Multi-select Toolbar */}
            <div className="px-4 py-3 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] shrink-0 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder={`${catMeta.labelBn} প্রোডাক্ট খুঁজুন...`}
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-10 pr-3 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[var(--theme-text-secondary)]">
                  মোট {toBengaliDigits(categoryProducts.length)}টি প্রোডাক্ট
                </span>
                <div className="flex items-center gap-2">
                  {selectedList.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="font-bold text-rose-700 hover:underline"
                    >
                      মুছুন
                    </button>
                  )}
                  {categoryProducts.length > 0 && (
                    <button
                      type="button"
                      onClick={selectAllVisible}
                      className="font-bold text-[var(--theme-heading)] hover:underline"
                    >
                      সব সিলেক্ট
                    </button>
                  )}
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Product List with Long-Press Multi-Selection & Checkmarks */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--theme-border)] select-none">
              {categoryProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--theme-text-secondary)]">
                  এই ক্যাটাগরিতে কোনো আপলোড করা প্রোডাক্ট পাওয়া যায়নি।
                </div>
              ) : (
                categoryProducts.map((prod) => {
                  const isSelected = selectedMap.has(prod.id);
                  const alreadyLinked = alreadyLinkedProductIds.has(prod.id);
                  const auto = lookupAutoProductInfo(prod, productCosts, allPurchases);

                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onPointerDown={(e) => handleRowPointerDown(e, prod)}
                      onPointerMove={handleRowPointerMove}
                      onPointerUp={handleRowPointerEnd}
                      onPointerCancel={handleRowPointerEnd}
                      onPointerLeave={handleRowPointerEnd}
                      onClick={() => handleRowClick(prod)}
                      className={`w-full px-4 py-3 text-left flex items-center gap-3 transition ${
                        isSelected
                          ? 'bg-[var(--theme-accent-soft)] ring-1 ring-inset ring-[var(--theme-btn-secondary)]/40'
                          : 'bg-white hover:bg-[var(--theme-bg)]'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] overflow-hidden shrink-0 flex items-center justify-center">
                        {prod.imageDataUrl ? (
                          <img
                            src={prod.imageDataUrl}
                            alt={prod.name}
                            className="w-full h-full object-cover pointer-events-none"
                          />
                        ) : (
                          <Package className="w-5 h-5 text-[var(--theme-text-muted)]" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                            {prod.name}
                          </span>
                          {alreadyLinked && !isSelected && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold shrink-0">
                              আগে যুক্ত
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--theme-text-secondary)] font-mono-num truncate mt-0.5">
                          {prod.code}
                          {auto.unitCost > 0 ? ` • ক্রয়: ${formatBDT(auto.unitCost)}` : ''}
                          {` • স্টক: ${prod.stockQuantity} পিস`}
                        </div>
                      </div>

                      {/* Checkmark Circle */}
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition shrink-0 ${
                          isSelected
                            ? 'bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] border border-[var(--theme-btn-primary)] shadow-xs'
                            : 'bg-white border-2 border-[var(--theme-border-strong)] text-transparent'
                        }`}
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer with Next Button */}
            <div className="px-4 py-3.5 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-2 shrink-0 border-t border-[var(--theme-btn-secondary)]/30">
              <div className="text-xs text-[var(--theme-border-strong)]">
                সিলেক্ট:{' '}
                <strong className="text-[var(--theme-badge)] font-mono-num">
                  {toBengaliDigits(selectedList.length)}
                </strong>
                টি
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={selectedList.length === 0}
                  onClick={handleNext}
                  className="min-h-[40px] px-5 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <span>Next</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Step 2: Review Auto-Detected Stock Qty × Unit Cost & Edit if Needed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[var(--theme-bg)]">
              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {errorMsg}
                </div>
              )}

              {selectedList.map((sel) => {
                const qty = Math.max(0, Math.floor(sel.quantity || 0));
                const unitCost = Math.max(0, Number(sel.unitCost) || 0);
                const lineTotal = roundMoney(qty * unitCost);
                return (
                  <div
                    key={sel.prod.id}
                    className="rounded-2xl bg-white border border-[var(--theme-border)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                          {sel.prod.name}
                        </div>
                        <div className="text-[10px] text-[var(--theme-text-secondary)] font-mono-num">
                          {sel.prod.code} • বর্তমান স্টক: {sel.snapshotStock} পিস
                        </div>
                      </div>
                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                          {formatBDT(lineTotal)}
                        </div>
                        <div className="text-[10px] text-[var(--theme-accent-soft-text)] font-semibold">
                          {qty} × {unitCost}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-[var(--theme-text-secondary)] mb-0.5">
                          পরিমাণ (পিস)
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={sel.quantity || ''}
                          onChange={(e) => updateSelected(sel.prod.id, 'quantity', e.target.value)}
                          className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-mono-num font-bold text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-[var(--theme-text-secondary)] mb-0.5">
                          ক্রয়মূল্য / পিস (৳)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={sel.unitCost || ''}
                          onChange={(e) => updateSelected(sel.prod.id, 'unitCost', e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-mono-num font-bold text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Grand Total Summary & Confirm */}
            <div className="px-4 py-4 bg-[var(--theme-footer-bg)] text-white shrink-0 border-t border-[var(--theme-btn-secondary)]/30 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--theme-border-strong)]">
                  {toBengaliDigits(selectedList.length)}টি প্রোডাক্ট • মোট{' '}
                  <strong className="text-white font-mono-num">
                    {toBengaliDigits(reviewTotalUnits)}
                  </strong>{' '}
                  পিস
                </span>
                <div className="text-right">
                  <span className="text-[10px] text-[var(--theme-badge)] uppercase tracking-wider font-semibold mr-2">
                    মোট ক্রয়মূল্য:
                  </span>
                  <strong className="text-base font-bold font-mono-num text-[var(--theme-badge)]">
                    {formatBDT(reviewTotalPurchaseCost)}
                  </strong>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep('select')}
                  className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>পিছনে</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] disabled:opacity-55 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>যুক্ত ও সংরক্ষণ করুন</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
