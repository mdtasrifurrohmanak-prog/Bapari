import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Lock,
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

  // Strictly confirmed (non-cancelled, deduplicated) invoice-based FIFO calculation!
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

  // Distinct suppliers for the selected category (e.g., আদি কুটুম, লাইফ ফ্যাশন)
  const categorySuppliers = useMemo(() => {
    return Array.from(invoiceSummary.bySupplierKey.values())
      .filter((s) => s.mainCategory === selectedCategory)
      .sort((a, b) => a.supplierName.localeCompare(b.supplierName));
  }, [invoiceSummary, selectedCategory]);

  const activePurchase = useMemo(() => {
    if (!selectedPurchaseId) return null;
    return purchases.find((p) => p.id === selectedPurchaseId) ?? null;
  }, [purchases, selectedPurchaseId]);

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
          <h2 className="text-lg sm:text-xl font-bold text-[#0F1F3A] tracking-tight truncate">
            ক্রয়ের হিসাব
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF5E6] border border-[#C9A24B]/40 text-[#8C6D14] text-[10px] font-bold shrink-0">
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
          className="min-h-[38px] px-3.5 rounded-xl bg-[#0F1F3A] hover:bg-[#162B4E] text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5 transition shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন ক্রয়</span>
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
                  ? 'bg-[#0F1F3A] text-white border-[#C9A24B] shadow-md ring-1 ring-[#C9A24B]/50'
                  : 'bg-white text-[#0F1F3A] border-[#E5E9F0] hover:border-[#0F1F3A]/40 shadow-2xs'
              }`}
            >
              <div
                className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl overflow-hidden shrink-0 border ${
                  isSelected ? 'border-[#E8C973]/70' : 'border-[#E5E9F0]'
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
                    isSelected ? 'text-white' : 'text-[#0F1F3A]'
                  }`}
                >
                  {cat.labelBn}
                </div>
                <div
                  className={`text-[10px] font-mono-num truncate mt-0.5 ${
                    isSelected ? 'text-[#E8C973]' : 'text-[#64748B]'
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
        <div className="rounded-xl bg-[#FAF5E6] border border-[#C9A24B]/50 px-3.5 py-2.5 text-xs font-semibold text-[#0F1F3A] flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[#8C6D14] hover:text-[#0F1F3A]"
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

      {/* VIEW A: ক্রয়ের বিস্তারিত পেজ (একটি নির্দিষ্ট রেকর্ড) */}
      {activePurchase && activeProfit ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedPurchaseId(null);
                setConfirmDeleteId(null);
              }}
              className="min-h-[36px] px-3 rounded-xl bg-white border border-[#E5E9F0] hover:border-[#0F1F3A] text-xs font-bold text-[#0F1F3A] inline-flex items-center gap-1.5"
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
                className="min-h-[34px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F3A] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#F7F8FB]"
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
                    className="min-h-[34px] px-2.5 rounded-xl border border-[#CBD5E1] bg-white text-xs text-[#5B6B82]"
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

          {/* Supplier, Date, Costs, Document & Multi-Select Product Add Card */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
            <div className="bg-[#0F1F3A] text-white px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#C9A24B]/30">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-[#E8C973] font-bold">
                  {currentCatMeta.labelBn} • {formatBanglaDate(activePurchase.purchaseDate)}
                </div>
                <h3 className="text-base sm:text-lg font-bold mt-0.5 truncate">
                  {activePurchase.supplierName || `${currentCatMeta.labelBn} সাপ্লায়ার`}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDocPurchaseId(activePurchase.id)}
                  className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Paperclip className="w-3.5 h-3.5 text-[#E8C973]" />
                  <span>ডকুমেন্ট</span>
                  {activePurchase.documentCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#E8C973] text-[#0F1F3A] text-[10px] font-mono-num leading-none">
                      {toBengaliDigits(activePurchase.documentCount)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setAddProductsOpen(true)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[#C9A24B] hover:bg-[#D8B45E] text-[#0F1F3A] text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>প্রোডাক্ট অ্যাড</span>
                </button>
              </div>
            </div>

            {/* 4 Cost Boxes */}
            <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">ক্রয়মূল্য</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activePurchase.productCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">পার্সেল খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activePurchase.parcelCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">অন্যান্য খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(
                    (activePurchase.transportCost || 0) +
                      (activePurchase.foodCost || 0) +
                      (activePurchase.otherCost || 0)
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF5E6] border border-[#C9A24B]/50 p-3">
                <div className="text-[11px] text-[#8C6D14] font-bold">মোট খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activePurchase.totalCost)}
                </div>
              </div>
            </div>

            {activePurchase.extraCostNote && (
              <div className="px-4 sm:px-5 pb-3.5 text-[11px] text-[#5B6B82] truncate">
                {activePurchase.extraCostNote}
              </div>
            )}
          </div>

          {/* এই ক্রয় রেকর্ডের স্বয়ংক্রিয় বিক্রয় ও লাভের সামগ্রিক হিসাব */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="text-[11px] uppercase tracking-wider text-[#8C6D14] font-bold">
                স্বয়ংক্রিয় বিক্রয় ও লাভের হিসাব
              </div>
              <div className="text-[10px] text-[#64748B] font-semibold">
                শুধু কনফার্ম করা ইনভয়েস (FIFO)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-4 text-center">
                <div className="text-xs font-semibold text-[#5B6B82]">মোট ক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeProfit.soldPurchaseCost)}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-4 text-center">
                <div className="text-xs font-semibold text-[#5B6B82]">মোট বিক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeProfit.soldRevenue)}
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-[#0F1F3A] via-[#132647] to-[#0A1529] border border-[#C9A24B]/55 p-4 text-center shadow-sm">
                <div className="text-xs font-bold text-[#E8C973]">মোট লাভ</div>
                <div
                  className={`mt-1.5 text-xl sm:text-2xl font-bold font-mono-num ${
                    activeProfit.netProfit >= 0 ? 'text-[#E8C973]' : 'text-rose-300'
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
            <div className="rounded-2xl bg-[#FFFDF5] border border-[#C9A24B]/45 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#0F1F3A] truncate">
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
                  className="text-[11px] font-bold text-[#8C6D14] hover:underline shrink-0"
                >
                  সাপ্লায়ার পেজ
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-white border border-[#E5E9F0] p-2.5">
                  <div className="text-[10px] text-[#5B6B82] font-semibold">মোট ক্রয়মূল্য</div>
                  <div className="text-sm font-bold font-mono-num text-[#0F1F3A] mt-0.5">
                    {formatBDT(activeSupplierCombinedOnRecord.soldPurchaseCost)}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#E5E9F0] p-2.5">
                  <div className="text-[10px] text-[#5B6B82] font-semibold">মোট বিক্রয়মূল্য</div>
                  <div className="text-sm font-bold font-mono-num text-[#0F1F3A] mt-0.5">
                    {formatBDT(activeSupplierCombinedOnRecord.soldRevenue)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0F1F3A] border border-[#C9A24B]/40 p-2.5">
                  <div className="text-[10px] text-[#E8C973] font-bold">মোট লাভ</div>
                  <div
                    className={`text-sm font-bold font-mono-num mt-0.5 ${
                      activeSupplierCombinedOnRecord.netProfit >= 0
                        ? 'text-[#E8C973]'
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
        /* VIEW B: সাপ্লায়ারভিত্তিক বিস্তারিত পেজ (৩টি সামগ্রিক হিসাব + তারিখভিত্তিক রেকর্ড) */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedSupplierKey(null)}
            className="min-h-[36px] px-3 rounded-xl bg-white border border-[#E5E9F0] hover:border-[#0F1F3A] text-xs font-bold text-[#0F1F3A] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>সাপ্লায়ার তালিকায় ফিরুন</span>
          </button>

          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
            <div className="bg-[#0F1F3A] text-white px-5 py-4 border-b border-[#C9A24B]/30 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#C9A24B]/20 border border-[#C9A24B]/40 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5 text-[#E8C973]" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest text-[#E8C973] font-bold">
                  {currentCatMeta.labelBn} • {toBengaliDigits(activeSupplier.recordCount)}টি ক্রয় রেকর্ড
                </div>
                <h3 className="text-base sm:text-lg font-bold truncate">
                  {activeSupplier.supplierName}
                </h3>
              </div>
            </div>

            {/* ৫. সাপ্লায়ারভিত্তিক তিনটি সামগ্রিক হিসাব */}
            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-4 text-center">
                <div className="text-xs font-semibold text-[#5B6B82]">মোট ক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeSupplier.soldPurchaseCost)}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-4 text-center">
                <div className="text-xs font-semibold text-[#5B6B82]">মোট বিক্রয়মূল্য</div>
                <div className="mt-1.5 text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeSupplier.soldRevenue)}
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-[#0F1F3A] via-[#132647] to-[#0A1529] border border-[#C9A24B]/55 p-4 text-center shadow-sm">
                <div className="text-xs font-bold text-[#E8C973]">মোট লাভ</div>
                <div
                  className={`mt-1.5 text-xl sm:text-2xl font-bold font-mono-num ${
                    activeSupplier.netProfit >= 0 ? 'text-[#E8C973]' : 'text-rose-300'
                  }`}
                >
                  {activeSupplier.netProfit >= 0 ? '' : '-'}
                  {formatBDT(Math.abs(activeSupplier.netProfit))}
                </div>
              </div>
            </div>
          </div>

          {/* Supplier's Purchase Batches Table */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[480px]">
                <thead>
                  <tr className="bg-[#0F1F3A] text-[#E8C973] text-[11px] font-bold border-b border-[#C9A24B]/40">
                    <th className="py-3 px-4 border-r border-white/10">তারিখ</th>
                    <th className="py-3 px-3 text-right border-r border-white/10">ক্রয়মূল্য</th>
                    <th className="py-3 px-3 text-right border-r border-white/10">পার্সেল/অন্যান্য</th>
                    <th className="py-3 px-4 text-right">মোট খরচ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F0] text-xs sm:text-sm">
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
                        className={`cursor-pointer hover:bg-[#FAF5E6]/55 transition ${
                          idx % 2 === 1 ? 'bg-[#F7F8FB]/70' : 'bg-white'
                        }`}
                      >
                        <td className="py-3 px-4 border-r border-[#E5E9F0] font-bold text-[#0F1F3A] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            {formatBanglaDate(rec.purchaseDate)}
                            <ChevronRight className="w-3.5 h-3.5 text-[#C9A24B]" />
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[#0F1F3A] border-r border-[#E5E9F0] whitespace-nowrap">
                          {formatBDT(rec.productCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[#334155] border-r border-[#E5E9F0] whitespace-nowrap">
                          {formatBDT(extra)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-[#0F1F3A] whitespace-nowrap">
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
          {/* Compact Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-[#EEF2F7] border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setListMode('date')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition ${
                listMode === 'date'
                  ? 'bg-[#0F1F3A] text-[#E8C973] shadow-xs'
                  : 'text-[#5B6B82] hover:text-[#0F1F3A]'
              }`}
            >
              তারিখ অনুযায়ী
            </button>
            <button
              type="button"
              onClick={() => setListMode('supplier')}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition ${
                listMode === 'supplier'
                  ? 'bg-[#0F1F3A] text-[#E8C973] shadow-xs'
                  : 'text-[#5B6B82] hover:text-[#0F1F3A]'
              }`}
            >
              সাপ্লায়ার অনুযায়ী
            </button>
          </div>

          {listMode === 'date' ? (
            <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
              {loading ? (
                <div className="p-10 flex items-center justify-center gap-2 text-[#5B6B82] text-xs font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0F1F3A]" />
                  <span>লোড হচ্ছে...</span>
                </div>
              ) : categoryRecords.length === 0 ? (
                <div className="p-10 text-center space-y-2.5">
                  <p className="text-sm font-bold text-[#0F1F3A]">
                    {currentCatMeta.labelBn} ক্যাটাগরিতে এখনো কোনো ক্রয়ের হিসাব নেই
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPurchase(null);
                      setFormOpen(true);
                    }}
                    className="min-h-[38px] px-4 rounded-xl bg-[#0F1F3A] text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন ক্রয় যোগ করুন</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[580px]">
                    <thead>
                      <tr className="bg-[#0F1F3A] text-[#E8C973] text-[11px] sm:text-xs font-bold border-b border-[#C9A24B]/40">
                        <th className="py-3 px-3 sm:px-4 whitespace-nowrap border-r border-white/10">
                          তারিখ
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          ক্রয়মূল্য
                        </th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                          পার্সেল/কুরিয়ার খরচ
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
                    <tbody className="divide-y divide-[#E5E9F0] text-xs sm:text-sm">
                      {categoryRecords.map((rec, idx) => {
                        const otherSum =
                          (rec.transportCost || 0) + (rec.foodCost || 0) + (rec.otherCost || 0);
                        const total =
                          Number(rec.totalCost) ||
                          (rec.productCost || 0) + (rec.parcelCost || 0) + otherSum;
                        return (
                          <tr
                            key={rec.id}
                            onClick={() => {
                              setSelectedPurchaseId(rec.id);
                              setConfirmDeleteId(null);
                            }}
                            className={`cursor-pointer transition hover:bg-[#FAF5E6]/55 ${
                              idx % 2 === 1 ? 'bg-[#F7F8FB]/70' : 'bg-white'
                            }`}
                          >
                            <td className="py-3.5 px-3 sm:px-4 whitespace-nowrap border-r border-[#E5E9F0]">
                              <div className="flex items-center gap-1.5 font-bold text-[#0F1F3A]">
                                <span>{formatBanglaDate(rec.purchaseDate)}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-[#C9A24B]" />
                              </div>
                              {rec.supplierName && (
                                <div className="text-[10px] text-[#5B6B82] truncate max-w-[160px] mt-0.5">
                                  {rec.supplierName}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[#0F1F3A] whitespace-nowrap border-r border-[#E5E9F0]">
                              {formatBDT(rec.productCost)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[#334155] whitespace-nowrap border-r border-[#E5E9F0]">
                              {formatBDT(rec.parcelCost)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[#334155] whitespace-nowrap border-r border-[#E5E9F0]">
                              {formatBDT(otherSum)}
                            </td>
                            <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num font-bold text-[#0F1F3A] whitespace-nowrap border-r border-[#E5E9F0]">
                              {formatBDT(total)}
                            </td>
                            <td
                              className="py-3.5 px-3 sm:px-4 text-center whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => setDocPurchaseId(rec.id)}
                                className="min-h-[30px] px-2.5 rounded-lg bg-[#0F1F3A]/8 hover:bg-[#0F1F3A] hover:text-[#E8C973] text-[#0F1F3A] text-[11px] font-bold inline-flex items-center gap-1 transition"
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
            /* সাপ্লায়ার অনুযায়ী তালিকা */
            <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
              {categorySuppliers.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#5B6B82]">
                  {currentCatMeta.labelBn} ক্যাটাগরিতে এখনো কোনো সাপ্লায়ার নেই।
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[480px]">
                    <thead>
                      <tr className="bg-[#0F1F3A] text-[#E8C973] text-[11px] sm:text-xs font-bold border-b border-[#C9A24B]/40">
                        <th className="py-3 px-4 border-r border-white/10">সাপ্লায়ার / দোকান</th>
                        <th className="py-3 px-3 text-right border-r border-white/10">মোট ক্রয়মূল্য</th>
                        <th className="py-3 px-3 text-right border-r border-white/10">মোট বিক্রয়মূল্য</th>
                        <th className="py-3 px-4 text-right">মোট লাভ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E9F0] text-xs sm:text-sm">
                      {categorySuppliers.map((sup, idx) => (
                        <tr
                          key={sup.supplierKey}
                          onClick={() => setSelectedSupplierKey(sup.supplierKey)}
                          className={`cursor-pointer transition hover:bg-[#FAF5E6]/55 ${
                            idx % 2 === 1 ? 'bg-[#F7F8FB]/70' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-4 border-r border-[#E5E9F0]">
                            <div className="flex items-center gap-1.5 font-bold text-[#0F1F3A]">
                              <span className="truncate max-w-[180px]">{sup.supplierName}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#C9A24B] shrink-0" />
                            </div>
                            <div className="text-[10px] text-[#5B6B82] mt-0.5">
                              {toBengaliDigits(sup.recordCount)}টি ব্যাচ
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-[#0F1F3A] border-r border-[#E5E9F0] whitespace-nowrap">
                            {formatBDT(sup.soldPurchaseCost)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-[#0F1F3A] border-r border-[#E5E9F0] whitespace-nowrap">
                            {formatBDT(sup.soldRevenue)}
                          </td>
                          <td
                            className={`py-3.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                              sup.netProfit >= 0 ? 'text-[#0E6F4E]' : 'text-[#B42318]'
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
