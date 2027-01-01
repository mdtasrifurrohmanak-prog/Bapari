import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Lock,
  Package,
  Paperclip,
  Plus,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { PurchaseAddProductsModal } from '../components/PurchaseAddProductsModal';
import { PurchaseDocumentsModal } from '../components/PurchaseDocumentsModal';
import { PurchaseFormModal } from '../components/PurchaseFormModal';
import { deletePurchase } from '../firebase/purchaseStore';
import type {
  CustomerOrder,
  Invoice,
  MainCategory,
  Product,
  ProductCost,
  PurchaseRecord,
  PurchaseReturnRecord,
  SalesProfitLedgerEntry,
  UserRoleProfile,
} from '../types/business';
import { getCategoryMeta, MAIN_CATEGORIES } from '../utils/categories';
import { formatBanglaDate, toBengaliDigits } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import {
  computeInvoiceConfirmedPurchaseSummary,
  normalizePurchaseItems,
  resolvePurchaseMainCategory,
} from '../utils/purchaseLedger';

interface PurchasesViewProps {
  purchases: PurchaseRecord[];
  returnRecords?: PurchaseReturnRecord[];
  products: Product[];
  productCosts?: ProductCost[];
  salesProfitLedger?: SalesProfitLedgerEntry[];
  orders?: CustomerOrder[];
  invoices: Invoice[];
  actor: UserRoleProfile;
  loading?: boolean;
  loadError?: string;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  products,
  productCosts = [],
  invoices,
  actor,
  loading = false,
  loadError = '',
}) => {
  const [selectedCategory, setSelectedCategory] = useState<MainCategory>('shoes');
  const [listMode, setListMode] = useState<'date' | 'supplier'>('date');
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);
  const [selectedSupplierKey, setSelectedSupplierKey] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [addProductsOpen, setAddProductsOpen] = useState(false);
  const [docPurchaseId, setDocPurchaseId] = useState<string | null>(null);

  // Delete confirmation & notice
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  // Strictly confirmed (non-cancelled, deduplicated) invoice-based FIFO calculation
  const invoiceSummary = useMemo(
    () =>
      computeInvoiceConfirmedPurchaseSummary({
        purchases,
        invoices,
        products,
      }),
    [purchases, invoices, products]
  );

  // Individual purchase records for the selected category, newest date first
  const categoryRecords = useMemo(() => {
    return purchases
      .filter((p) => resolvePurchaseMainCategory(p) === selectedCategory)
      .sort((a, b) => {
        const byDate = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
        if (byDate !== 0) return byDate;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [purchases, selectedCategory]);

  // Distinct suppliers for the selected category
  const categorySuppliers = useMemo(() => {
    return Array.from(invoiceSummary.bySupplierKey.values())
      .filter((s) => s.mainCategory === selectedCategory)
      .sort((a, b) => a.supplierName.localeCompare(b.supplierName));
  }, [invoiceSummary, selectedCategory]);

  const activePurchase = useMemo(() => {
    if (!selectedPurchaseId) return null;
    return purchases.find((p) => p.id === selectedPurchaseId) ?? null;
  }, [purchases, selectedPurchaseId]);

  // Permanent snapshot items saved inside the Purchase Batch (NEVER recomputed from live productCosts)
  const activePurchaseItems = useMemo(() => {
    if (!activePurchase) return [];
    return normalizePurchaseItems(activePurchase);
  }, [activePurchase]);

  const activePurchaseTotalUnits = useMemo(() => {
    if (!activePurchase) return 0;
    if (activePurchaseItems.length > 0) {
      return activePurchaseItems.reduce((sum, it) => sum + Math.max(0, Math.floor(it.quantity || 0)), 0);
    }
    return Math.max(0, Math.floor(Number(activePurchase.quantity) || 0));
  }, [activePurchase, activePurchaseItems]);

  const activeProfit = useMemo(() => {
    if (!activePurchase) return null;
    return invoiceSummary.byPurchaseId.get(activePurchase.id) ?? null;
  }, [invoiceSummary, activePurchase]);

  const activeSupplier = useMemo(() => {
    if (!selectedSupplierKey) return null;
    return invoiceSummary.bySupplierKey.get(selectedSupplierKey) ?? null;
  }, [invoiceSummary, selectedSupplierKey]);

  const activeSupplierRecords = useMemo(() => {
    if (!selectedSupplierKey) return [];
    return categoryRecords.filter((rec) => {
      const pSum = invoiceSummary.byPurchaseId.get(rec.id);
      return pSum?.supplierKey === selectedSupplierKey;
    });
  }, [categoryRecords, invoiceSummary, selectedSupplierKey]);

  const activeSupplierCombinedOnRecord = useMemo(() => {
    if (!activeProfit) return null;
    const sup = invoiceSummary.bySupplierKey.get(activeProfit.supplierKey);
    if (!sup || sup.recordCount <= 1) return null;
    return sup;
  }, [invoiceSummary, activeProfit]);

  const docPurchase = useMemo(
    () => purchases.find((p) => p.id === docPurchaseId) ?? null,
    [purchases, docPurchaseId]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<MainCategory, number> = { shoes: 0, panjabi: 0, 'three-piece': 0 };
    for (const p of purchases) {
      counts[resolvePurchaseMainCategory(p)] += 1;
    }
    return counts;
  }, [purchases]);

  const currentCatMeta = getCategoryMeta(selectedCategory);

  const handleSelectCategory = (cat: MainCategory) => {
    setSelectedCategory(cat);
    setSelectedPurchaseId(null);
    setSelectedSupplierKey(null);
    setConfirmDeleteId(null);
  };

  const handleDeletePurchase = async (purchaseId: string) => {
    setDeletingId(purchaseId);
    setNotice('');
    try {
      await deletePurchase(purchaseId);
      setConfirmDeleteId(null);
      setSelectedPurchaseId(null);
      setNotice('ক্রয় রেকর্ডটি মুছে ফেলা হয়েছে।');
    } catch {
      setNotice('মুছে ফেলা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Slim Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-sans text-lg sm:text-xl font-bold text-[var(--theme-heading)] tracking-tight truncate">
            ক্রয়ের হিসাব
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/30 text-[var(--theme-heading)] text-[10px] font-bold shrink-0">
            <Lock className="w-2.5 h-2.5" />
            <span>Private</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingPurchase(null);
            setFormOpen(true);
          }}
          className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-footer-bg)] hover:bg-[var(--theme-btn-secondary-hover)] border border-[var(--theme-btn-secondary)]/40 text-[var(--theme-badge)] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন ক্রয় এন্ট্রি</span>
        </button>
      </div>

      {/* উপরের তিনটি ক্যাটাগরি (ওয়েবসাইটের মূল আইকনসহ) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {MAIN_CATEGORIES.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`group rounded-2xl px-2.5 py-2.5 sm:px-4 sm:py-3 border flex items-center gap-2 sm:gap-3 transition-all min-w-0 ${
                isSelected
                  ? 'bg-[var(--theme-footer-bg)] text-white border-[var(--theme-btn-secondary)] shadow-md ring-1 ring-[var(--theme-btn-secondary)]/40'
                  : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/50 shadow-2xs'
              }`}
            >
              <div
                className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl overflow-hidden shrink-0 border ${
                  isSelected ? 'border-[var(--theme-btn-secondary)]/80' : 'border-[var(--theme-border)]'
                }`}
              >
                <img
                  src={cat.image}
                  alt={cat.labelBn}
                  className={`w-full h-full object-cover ${cat.imagePosition} transition-transform duration-300 group-hover:scale-105`}
                />
              </div>
              <div className="min-w-0 text-left flex-1">
                <div
                  className={`text-xs sm:text-sm font-bold truncate leading-tight ${
                    isSelected ? 'text-white' : 'text-[var(--theme-heading)]'
                  }`}
                >
                  {cat.labelBn}
                </div>
                <div
                  className={`text-[10px] font-mono-num truncate mt-0.5 ${
                    isSelected ? 'text-[var(--theme-badge)]' : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  {toBengaliDigits(categoryCounts[cat.id])} রেকর্ড
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Inline Notice */}
      {notice && (
        <div className="rounded-xl bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/35 px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-heading)] flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[var(--theme-badge)] hover:text-[var(--theme-heading)]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          {loadError}
        </div>
      )}

      {/* VIEW A: ক্রয়ের বিস্তারিত পেজ (একটি নির্দিষ্ট Purchase Batch) */}
      {activePurchase && activeProfit ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedPurchaseId(null);
                setConfirmDeleteId(null);
              }}
              className="min-h-[36px] px-3 rounded-xl bg-white border border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)] text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>ফিরে যান</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditingPurchase(activePurchase);
                  setFormOpen(true);
                }}
                className="min-h-[34px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-bg)]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>সম্পাদনা</span>
              </button>

              {confirmDeleteId === activePurchase.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={deletingId === activePurchase.id}
                    onClick={() => handleDeletePurchase(activePurchase.id)}
                    className="min-h-[34px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold"
                  >
                    {deletingId === activePurchase.id ? '...' : 'নিশ্চিত মুছুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[34px] px-2.5 rounded-xl border border-[var(--theme-border-strong)] bg-white text-xs text-[var(--theme-text-secondary)]"
                  >
                    না
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activePurchase.id)}
                  className="min-h-[34px] min-w-[34px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 inline-flex items-center justify-center"
                  aria-label="মুছে ফেলুন"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Supplier, Date, Batch Totals, Costs & Documents Card */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
            <div className="bg-[var(--theme-footer-bg)] text-white px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--theme-btn-secondary)]/25">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-[var(--theme-badge)] font-bold">
                  {currentCatMeta.labelBn} • {formatBanglaDate(activePurchase.purchaseDate)}
                </div>
                <h3 className="font-sans text-base sm:text-lg font-bold mt-0.5 truncate">
                  {activePurchase.supplierName || `${currentCatMeta.labelBn} সাপ্লায়ার`}
                </h3>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[var(--theme-accent-soft)] font-mono-num">
                  <span>
                    প্রোডাক্টের ধরন:{' '}
                    <strong className="text-white">
                      {toBengaliDigits(activePurchaseItems.length)}টি
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    মোট কেনা পরিমাণ:{' '}
                    <strong className="text-white">
                      {toBengaliDigits(activePurchaseTotalUnits)} পিস
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDocPurchaseId(activePurchase.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Paperclip className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                  <span>ডকুমেন্ট</span>
                  {activePurchase.documentCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--theme-btn-secondary)] text-[#FFFFFF] text-[10px] font-mono-num font-bold leading-none">
                      {toBengaliDigits(activePurchase.documentCount)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setAddProductsOpen(true)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] text-[#FFFFFF] text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>প্রোডাক্ট অ্যাড</span>
                </button>
              </div>
            </div>

            {/* Expense Breakdown Boxes */}
            <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">মালের ক্রয়মূল্য</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                  {formatBDT(activePurchase.productCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">পার্সেল / কুরিয়ার</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                  {formatBDT(activePurchase.parcelCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">যাতায়াত</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                  {formatBDT(activePurchase.transportCost || 0)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">খাবার / নাস্তা</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                  {formatBDT(activePurchase.foodCost || 0)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-semibold">প্যাকেজিং / অন্যান্য</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                  {formatBDT(activePurchase.otherCost || 0)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--theme-btn-primary)] border border-[var(--theme-btn-secondary)]/50 p-3 text-white">
                <div className="text-[11px] text-[var(--theme-badge)] font-bold">সর্বমোট খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-white mt-0.5">
                  {formatBDT(activePurchase.totalCost)}
                </div>
              </div>
            </div>

            {activePurchase.extraCostNote && (
              <div className="px-4 sm:px-5 pb-3.5 text-xs text-[var(--theme-text-secondary)]">
                নোট: {activePurchase.extraCostNote}
              </div>
            )}
          </div>

          {/* ব্যাচের প্রতিটি প্রোডাক্টের বিস্তারিত তালিকা (Snapshot — পরবর্তীতে দাম বদলালেও অপরিবর্তিত থাকে) */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
            <div className="px-4 sm:px-5 py-3.5 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-sans text-sm font-bold text-[var(--theme-heading)]">
                  এই ক্রয় ব্যাচের প্রোডাক্ট তালিকা
                </h4>
                <p className="text-[10px] text-[var(--theme-text-secondary)]">
                  ক্রয়ের সময়ের সংরক্ষিত একক ক্রয়মূল্য (স্ন্যাপশট) দেখানো হচ্ছে
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--theme-btn-primary)] text-[var(--theme-badge)] text-[11px] font-bold font-mono-num">
                {toBengaliDigits(activePurchaseItems.length)}টি প্রোডাক্ট •{' '}
                {toBengaliDigits(activePurchaseTotalUnits)} পিস
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[500px]">
                <thead>
                  <tr className="bg-[var(--theme-btn-primary)] text-[var(--theme-accent-soft)] text-[11px] font-bold border-b border-[var(--theme-btn-secondary)]/30">
                    <th className="py-2.5 px-4 border-r border-white/10">প্রোডাক্ট</th>
                    <th className="py-2.5 px-3 text-right border-r border-white/10 whitespace-nowrap">
                      একক ক্রয়মূল্য
                    </th>
                    <th className="py-2.5 px-3 text-center border-r border-white/10 whitespace-nowrap">
                      পরিমাণ
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">মোট মূল্য</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--theme-bg-hover)] text-xs sm:text-sm">
                  {activePurchaseItems.map((it, idx) => {
                    const prod = it.productId ? productById.get(it.productId) : undefined;
                    return (
                      <tr
                        key={it.itemId || `${idx}`}
                        className={idx % 2 === 1 ? 'bg-[var(--theme-bg)]' : 'bg-white'}
                      >
                        <td className="py-3 px-4 border-r border-[var(--theme-bg-hover)]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-bg)] overflow-hidden shrink-0 flex items-center justify-center">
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
                            <div className="min-w-0">
                              <div className="font-bold text-[var(--theme-heading)] truncate max-w-[240px]">
                                {it.productName}
                              </div>
                              <div className="text-[10px] text-[var(--theme-text-secondary)] font-mono-num flex flex-wrap gap-x-2">
                                {it.productCode && <span>{it.productCode}</span>}
                                {it.snapshotStock !== undefined && (
                                  <span>
                                    ক্রয়ের আগে স্টক: {toBengaliDigits(it.snapshotStock)} পিস
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--theme-heading)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                          {formatBDT(it.unitCost)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num font-bold text-[var(--theme-heading)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                          {toBengaliDigits(it.quantity)} পিস
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-[var(--theme-heading)] whitespace-nowrap">
                          {formatBDT(it.lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--theme-accent-soft)] border-t border-[var(--theme-btn-secondary)]/25 text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                    <td className="py-2.5 px-4 border-r border-[var(--theme-border)]">
                      মোট ({toBengaliDigits(activePurchaseItems.length)} ধরনের প্রোডাক্ট)
                    </td>
                    <td className="py-2.5 px-3 text-right border-r border-[var(--theme-border)] text-[var(--theme-text-secondary)]">
                      —
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-num border-r border-[var(--theme-border)]">
                      {toBengaliDigits(activePurchaseTotalUnits)} পিস
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatBDT(activePurchase.productCost)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* এই ক্রয় রেকর্ডের স্বয়ংক্রিয় বিক্রয় ও লাভের সামগ্রিক হিসাব */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="text-[11px] uppercase tracking-wider text-[var(--theme-heading)] font-bold">
                স্বয়ংক্রিয় বিক্রয় ও লাভের হিসাব
              </div>
              <div className="text-[10px] text-[var(--theme-text-secondary)] font-semibold">
                শুধু কনফার্ম করা ইনভয়েস (FIFO)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 text-center">
                <div className="text-xs font-semibold text-[var(--theme-text-secondary)]">বিক্রীত পণ্যের ক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[var(--theme-heading)]">
                  {formatBDT(activeProfit.soldPurchaseCost)}
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 text-center">
                <div className="text-xs font-semibold text-[var(--theme-text-secondary)]">মোট বিক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[var(--theme-heading)]">
                  {formatBDT(activeProfit.soldRevenue)}
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-[var(--theme-btn-primary)] via-[var(--theme-btn-primary)] to-[var(--theme-footer-bg)] border border-[var(--theme-btn-secondary)]/50 p-4 text-center shadow-sm">
                <div className="text-xs font-bold text-[var(--theme-badge)]">মোট লাভ</div>
                <div
                  className={`mt-1.5 text-xl sm:text-2xl font-bold font-mono-num ${
                    activeProfit.netProfit >= 0 ? 'text-[var(--theme-badge)]' : 'text-rose-300'
                  }`}
                >
                  {activeProfit.netProfit >= 0 ? '' : '-'}
                  {formatBDT(Math.abs(activeProfit.netProfit))}
                </div>
              </div>
            </div>
          </div>

          {/* একই সাপ্লায়ারের সব ক্রয়ের সামগ্রিক হিসাব (একাধিক রেকর্ড থাকলে) */}
          {activeSupplierCombinedOnRecord && (
            <div className="rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-btn-secondary)]/35 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--theme-heading)] truncate">
                  {activeSupplierCombinedOnRecord.supplierName} — সামগ্রিক হিসাব (
                  {toBengaliDigits(activeSupplierCombinedOnRecord.recordCount)}টি ব্যাচ)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPurchaseId(null);
                    setSelectedSupplierKey(activeSupplierCombinedOnRecord.supplierKey);
                    setListMode('supplier');
                  }}
                  className="text-[11px] font-bold text-[var(--theme-heading)] hover:underline shrink-0"
                >
                  সাপ্লায়ার পেজ
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-white border border-[var(--theme-border)] p-2.5">
                  <div className="text-[10px] text-[var(--theme-text-secondary)] font-semibold">মোট ক্রয়মূল্য</div>
                  <div className="text-sm font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                    {formatBDT(activeSupplierCombinedOnRecord.soldPurchaseCost)}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[var(--theme-border)] p-2.5">
                  <div className="text-[10px] text-[var(--theme-text-secondary)] font-semibold">মোট বিক্রয়মূল্য</div>
                  <div className="text-sm font-bold font-mono-num text-[var(--theme-heading)] mt-0.5">
                    {formatBDT(activeSupplierCombinedOnRecord.soldRevenue)}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--theme-footer-bg)] border border-[var(--theme-btn-secondary)]/40 p-2.5">
                  <div className="text-[10px] text-[var(--theme-badge)] font-bold">মোট লাভ</div>
                  <div
                    className={`text-sm font-bold font-mono-num mt-0.5 ${
                      activeSupplierCombinedOnRecord.netProfit >= 0
                        ? 'text-[var(--theme-badge)]'
                        : 'text-rose-300'
                    }`}
                  >
                    {activeSupplierCombinedOnRecord.netProfit >= 0 ? '' : '-'}
                    {formatBDT(Math.abs(activeSupplierCombinedOnRecord.netProfit))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : activeSupplier ? (
        /* VIEW B: সাপ্লায়ারভিত্তিক বিস্তারিত পেজ */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedSupplierKey(null)}
            className="min-h-[36px] px-3 rounded-xl bg-white border border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)] text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>সাপ্লায়ার তালিকায় ফিরুন</span>
          </button>

          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
            <div className="bg-[var(--theme-footer-bg)] text-white px-5 py-4 border-b border-[var(--theme-btn-secondary)]/25 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-secondary)]/60 border border-[var(--theme-btn-secondary)]/40 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5 text-[var(--theme-badge)]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-[var(--theme-badge)] font-bold">
                  {currentCatMeta.labelBn} • {toBengaliDigits(activeSupplier.recordCount)}টি ক্রয় রেকর্ড
                </div>
                <h3 className="font-sans text-base sm:text-lg font-bold truncate">
                  {activeSupplier.supplierName}
                </h3>
              </div>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 text-center">
                <div className="text-xs font-semibold text-[var(--theme-text-secondary)]">মোট ক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[var(--theme-heading)]">
                  {formatBDT(activeSupplier.soldPurchaseCost)}
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 text-center">
                <div className="text-xs font-semibold text-[var(--theme-text-secondary)]">মোট বিক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[var(--theme-heading)]">
                  {formatBDT(activeSupplier.soldRevenue)}
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-[var(--theme-btn-primary)] via-[var(--theme-btn-primary)] to-[var(--theme-footer-bg)] border border-[var(--theme-btn-secondary)]/50 p-4 text-center shadow-sm">
                <div className="text-xs font-bold text-[var(--theme-badge)]">মোট লাভ</div>
                <div
                  className={`mt-1.5 text-xl sm:text-2xl font-bold font-mono-num ${
                    activeSupplier.netProfit >= 0 ? 'text-[var(--theme-badge)]' : 'text-rose-300'
                  }`}
                >
                  {activeSupplier.netProfit >= 0 ? '' : '-'}
                  {formatBDT(Math.abs(activeSupplier.netProfit))}
                </div>
              </div>
            </div>
          </div>

          {/* Supplier's Purchase Batches Table */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[480px]">
                <thead>
                  <tr className="bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-[11px] font-bold border-b border-[var(--theme-btn-secondary)]/30">
                    <th className="py-3 px-4 border-r border-white/10">তারিখ</th>
                    <th className="py-3 px-3 text-right border-r border-white/10">ক্রয়মূল্য</th>
                    <th className="py-3 px-3 text-right border-r border-white/10">পার্সেল/অন্যান্য</th>
                    <th className="py-3 px-4 text-right">মোট খরচ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--theme-bg-hover)] text-xs sm:text-sm">
                  {activeSupplierRecords.map((rec, idx) => {
                    const extra =
                      (rec.parcelCost || 0) +
                      (rec.transportCost || 0) +
                      (rec.foodCost || 0) +
                      (rec.otherCost || 0);
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedPurchaseId(rec.id)}
                        className={`cursor-pointer hover:bg-[var(--theme-accent-soft)]/70 transition ${
                          idx % 2 === 1 ? 'bg-[var(--theme-bg)]' : 'bg-white'
                        }`}
                      >
                        <td className="py-3 px-4 border-r border-[var(--theme-bg-hover)] font-bold text-[var(--theme-heading)] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {formatBanglaDate(rec.purchaseDate)}
                            <ChevronRight className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--theme-heading)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                          {formatBDT(rec.productCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[var(--theme-text-primary)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                          {formatBDT(extra)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-[var(--theme-heading)] whitespace-nowrap">
                          {formatBDT(rec.totalCost || rec.productCost + extra)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW C: মূল ক্রয়ের হিসাব তালিকা (তারিখ অনুযায়ী / সাপ্লায়ার অনুযায়ী) */
        <div className="space-y-3">
          <div className="inline-flex p-1 rounded-xl bg-[var(--theme-bg-hover)] border border-[var(--theme-border)]">
            <button
              type="button"
              onClick={() => setListMode('date')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition ${
                listMode === 'date'
                  ? 'bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] shadow-xs'
                  : 'text-[var(--theme-text-primary)] hover:text-[var(--theme-heading)]'
              }`}
            >
              তারিখ অনুযায়ী
            </button>
            <button
              type="button"
              onClick={() => setListMode('supplier')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition ${
                listMode === 'supplier'
                  ? 'bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] shadow-xs'
                  : 'text-[var(--theme-text-primary)] hover:text-[var(--theme-heading)]'
              }`}
            >
              সাপ্লায়ার অনুযায়ী
            </button>
          </div>

          {listMode === 'date' ? (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
              {loading ? (
                <div className="p-10 flex items-center justify-center gap-2 text-[var(--theme-text-secondary)] text-xs font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-heading)]" />
                  <span>লোড হচ্ছে...</span>
                </div>
              ) : categoryRecords.length === 0 ? (
                <div className="p-10 text-center space-y-2.5">
                  <p className="text-sm font-bold text-[var(--theme-heading)]">
                    {currentCatMeta.labelBn} ক্যাটাগরিতে এখনো কোনো ক্রয়ের হিসাব নেই
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPurchase(null);
                      setFormOpen(true);
                    }}
                    className="min-h-[38px] px-4 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন ক্রয় এন্ট্রি যোগ করুন</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-[11px] sm:text-xs font-bold border-b border-[var(--theme-btn-secondary)]/30">
                        <th className="py-3 px-3 sm:px-4 whitespace-nowrap border-r border-white/10">
                          তারিখ ও সাপ্লায়ার
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          ক্রয়মূল্য
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          পার্সেল/কুরিয়ার
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          অন্যান্য খরচ
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          মোট খরচ
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-center whitespace-nowrap">
                          ডকুমেন্ট
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--theme-bg-hover)] text-xs sm:text-sm">
                      {categoryRecords.map((rec, idx) => {
                        const otherSum =
                          (rec.transportCost || 0) + (rec.foodCost || 0) + (rec.otherCost || 0);
                        const total =
                          Number(rec.totalCost) ||
                          (rec.productCost || 0) + (rec.parcelCost || 0) + otherSum;
                        const batchTypeCount =
                          Array.isArray(rec.items) && rec.items.length > 0 ? rec.items.length : 1;
                        return (
                          <tr
                            key={rec.id}
                            onClick={() => {
                              setSelectedPurchaseId(rec.id);
                              setConfirmDeleteId(null);
                            }}
                            className={`cursor-pointer transition hover:bg-[var(--theme-accent-soft)]/70 ${
                              idx % 2 === 1 ? 'bg-[var(--theme-bg)]' : 'bg-white'
                            }`}
                          >
                            <td className="py-3.5 px-3 sm:px-4 whitespace-nowrap border-r border-[var(--theme-bg-hover)]">
                              <div className="flex items-center gap-1.5 font-bold text-[var(--theme-heading)]">
                                <span>{formatBanglaDate(rec.purchaseDate)}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                                {rec.supplierName && (
                                  <span className="text-[var(--theme-text-secondary)] truncate max-w-[150px]">
                                    {rec.supplierName}
                                  </span>
                                )}
                                <span className="px-1.5 py-0.5 rounded bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] font-mono-num font-semibold">
                                  {toBengaliDigits(batchTypeCount)} পণ্য •{' '}
                                  {toBengaliDigits(rec.quantity || 0)} পিস
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[var(--theme-heading)] whitespace-nowrap border-r border-[var(--theme-bg-hover)]">
                              {formatBDT(rec.productCost)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[var(--theme-text-primary)] whitespace-nowrap border-r border-[var(--theme-bg-hover)]">
                              {formatBDT(rec.parcelCost)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[var(--theme-text-primary)] whitespace-nowrap border-r border-[var(--theme-bg-hover)]">
                              {formatBDT(otherSum)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num font-bold text-[var(--theme-heading)] whitespace-nowrap border-r border-[var(--theme-bg-hover)]">
                              {formatBDT(total)}
                            </td>
                            <td
                              className="py-3.5 px-3 sm:px-4 text-center whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => setDocPurchaseId(rec.id)}
                                className="min-h-[30px] px-2.5 rounded-lg bg-[var(--theme-accent-soft)] hover:bg-[var(--theme-footer-bg)] hover:text-[var(--theme-badge)] text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1 transition"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>
                                  {rec.documentCount > 0
                                    ? toBengaliDigits(rec.documentCount)
                                    : 'যোগ'}
                                </span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs">
              {categorySuppliers.length === 0 ? (
                <div className="p-10 text-center text-xs text-[var(--theme-text-secondary)]">
                  {currentCatMeta.labelBn} ক্যাটাগরিতে এখনো কোনো সাপ্লায়ার নেই।
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[480px]">
                    <thead>
                      <tr className="bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-[11px] sm:text-xs font-bold border-b border-[var(--theme-btn-secondary)]/30">
                        <th className="py-3 px-4 border-r border-white/10">সাপ্লায়ার / দোকান</th>
                        <th className="py-3 px-3 text-right border-r border-white/10">মোট ক্রয়মূল্য</th>
                        <th className="py-3 px-3 text-right border-r border-white/10">মোট বিক্রয়মূল্য</th>
                        <th className="py-3 px-4 text-right">মোট লাভ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--theme-bg-hover)] text-xs sm:text-sm">
                      {categorySuppliers.map((sup, idx) => (
                        <tr
                          key={sup.supplierKey}
                          onClick={() => setSelectedSupplierKey(sup.supplierKey)}
                          className={`cursor-pointer transition hover:bg-[var(--theme-accent-soft)]/70 ${
                            idx % 2 === 1 ? 'bg-[var(--theme-bg)]' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-4 border-r border-[var(--theme-bg-hover)]">
                            <div className="flex items-center gap-1.5 font-bold text-[var(--theme-heading)]">
                              <span className="truncate max-w-[180px]">{sup.supplierName}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--theme-badge)] shrink-0" />
                            </div>
                            <div className="text-[10px] text-[var(--theme-text-secondary)] mt-0.5">
                              {toBengaliDigits(sup.recordCount)}টি ব্যাচ
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-[var(--theme-heading)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                            {formatBDT(sup.soldPurchaseCost)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-[var(--theme-heading)] border-r border-[var(--theme-bg-hover)] whitespace-nowrap">
                            {formatBDT(sup.soldRevenue)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                              sup.netProfit >= 0 ? 'text-[var(--theme-heading)]' : 'text-[var(--theme-error)]'
                            }`}
                          >
                            {sup.netProfit >= 0 ? '' : '-'}
                            {formatBDT(Math.abs(sup.netProfit))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {formOpen && (
        <PurchaseFormModal
          open={formOpen}
          defaultCategory={selectedCategory}
          editingPurchase={editingPurchase}
          products={products}
          productCosts={productCosts}
          purchases={purchases}
          actor={actor}
          onClose={() => {
            setFormOpen(false);
            setEditingPurchase(null);
          }}
          onSaved={(msg, _savedDate, savedCat) => {
            setNotice(msg);
            setSelectedCategory(savedCat);
          }}
        />
      )}

      {addProductsOpen && activePurchase && (
        <PurchaseAddProductsModal
          open={addProductsOpen}
          purchase={activePurchase}
          mainCategory={selectedCategory}
          products={products}
          productCosts={productCosts}
          allPurchases={purchases}
          onClose={() => setAddProductsOpen(false)}
          onSaved={(msg) => setNotice(msg)}
        />
      )}

      <PurchaseDocumentsModal
        purchase={docPurchase}
        actor={actor}
        onClose={() => setDocPurchaseId(null)}
      />
    </div>
  );
};
