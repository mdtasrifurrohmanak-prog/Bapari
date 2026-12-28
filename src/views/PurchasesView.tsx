import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  Loader2,
  Lock,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { PurchaseDocumentsModal } from '../components/PurchaseDocumentsModal';
import {
  PurchaseFormModal,
  type PreselectedPurchaseItem,
} from '../components/PurchaseFormModal';
import { PurchaseReturnModal } from '../components/PurchaseReturnModal';
import { deletePurchase, deletePurchaseReturnRecord } from '../firebase/purchaseStore';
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
  computePurchaseLedgerSnapshot,
  groupPurchasesByCategoryAndDate,
  resolvePurchaseMainCategory,
} from '../utils/purchaseLedger';

interface PurchasesViewProps {
  purchases: PurchaseRecord[];
  returnRecords: PurchaseReturnRecord[];
  products: Product[];
  productCosts?: ProductCost[];
  salesProfitLedger?: SalesProfitLedgerEntry[];
  orders: CustomerOrder[];
  invoices: Invoice[];
  actor: UserRoleProfile;
  loading?: boolean;
  loadError?: string;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  returnRecords,
  products,
  productCosts = [],
  salesProfitLedger = [],
  orders,
  invoices,
  actor,
  loading = false,
  loadError = '',
}) => {
  const [selectedCategory, setSelectedCategory] = useState<MainCategory>('shoes');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [activeSubView, setActiveSubView] = useState<'register' | 'returns'>('register');

  // Detail page collapsed-by-default toggles
  const [productsExpanded, setProductsExpanded] = useState(false);
  const [expandedProductKey, setExpandedProductKey] = useState<string | null>(null);
  const [salesDetailExpanded, setSalesDetailExpanded] = useState(false);
  const [historicalExpanded, setHistoricalExpanded] = useState(false);
  const [uncostedExpanded, setUncostedExpanded] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [formDefaultDate, setFormDefaultDate] = useState<string | undefined>(undefined);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [preselectedPurchaseItem, setPreselectedPurchaseItem] =
    useState<PreselectedPurchaseItem | null>(null);
  const [docPurchaseId, setDocPurchaseId] = useState<string | null>(null);

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnTargetPurchase, setReturnTargetPurchase] = useState<PurchaseRecord | null>(null);
  const [returnPreselectedOrder, setReturnPreselectedOrder] = useState<CustomerOrder | null>(null);
  const [editingReturn, setEditingReturn] = useState<PurchaseReturnRecord | null>(null);

  // Confirmations & notices
  const [confirmDeletePurchaseId, setConfirmDeletePurchaseId] = useState<string | null>(null);
  const [deletingPurchaseId, setDeletingPurchaseId] = useState<string | null>(null);
  const [confirmDeleteReturnId, setConfirmDeleteReturnId] = useState<string | null>(null);
  const [deletingReturnId, setDeletingReturnId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  // FIFO Sales, Historical Sales, Profit, Return & Damaged Stock Snapshot (Zero double counting!)
  const ledger = useMemo(
    () =>
      computePurchaseLedgerSnapshot({
        purchases,
        orders,
        invoices,
        returnRecords,
        products,
        productCosts,
        salesProfitLedger,
      }),
    [purchases, orders, invoices, returnRecords, products, productCosts, salesProfitLedger]
  );

  const activeHistoricalSummary = ledger.historicalSummaryByCategory[selectedCategory];
  const activeUncostedSales = ledger.uncostedByCategory[selectedCategory];
  const activePendingOrdersCount = ledger.pendingOrdersCountByCategory[selectedCategory];

  // Date-grouped rows strictly for selected category
  const dateGroups = useMemo(
    () => groupPurchasesByCategoryAndDate(purchases, selectedCategory),
    [purchases, selectedCategory]
  );

  // Selected date group & metrics
  const activeDateGroup = useMemo(() => {
    if (!selectedDate) return null;
    return dateGroups.find((g) => g.date === selectedDate) ?? null;
  }, [dateGroups, selectedDate]);

  const activeDateMetrics = useMemo(() => {
    if (!selectedDate) return null;
    return ledger.dateMetricsMap.get(`${selectedCategory}::${selectedDate}`) ?? null;
  }, [ledger, selectedCategory, selectedDate]);

  const activeBatch = useMemo(() => {
    if (!activeDateGroup || activeDateGroup.batches.length === 0) return null;
    if (activeBatchId) {
      const found = activeDateGroup.batches.find((b) => b.id === activeBatchId);
      if (found) return found;
    }
    return activeDateGroup.batches[0];
  }, [activeDateGroup, activeBatchId]);

  const docPurchase = useMemo(
    () => purchases.find((p) => p.id === docPurchaseId) ?? null,
    [purchases, docPurchaseId]
  );

  const pendingReturnCount = ledger.pendingOrderReturns.length;

  // Quick badge count for each category (subtle, not a bloated dashboard)
  const categoryDateCounts = useMemo(() => {
    const counts: Record<MainCategory, number> = { shoes: 0, panjabi: 0, 'three-piece': 0 };
    const seen = new Set<string>();
    for (const p of purchases) {
      const mc = resolvePurchaseMainCategory(p);
      const key = `${mc}::${p.purchaseDate}`;
      if (!seen.has(key)) {
        seen.add(key);
        counts[mc] += 1;
      }
    }
    return counts;
  }, [purchases]);

  const handleSelectCategory = (cat: MainCategory) => {
    setSelectedCategory(cat);
    setSelectedDate(null);
    setActiveBatchId(null);
    setProductsExpanded(false);
    setExpandedProductKey(null);
    setSalesDetailExpanded(false);
    setHistoricalExpanded(false);
    setUncostedExpanded(false);
    setActiveSubView('register');
  };

  const openDateDetail = (date: string) => {
    setSelectedDate(date);
    setActiveBatchId(null);
    setProductsExpanded(false);
    setExpandedProductKey(null);
    setSalesDetailExpanded(false);
    setActiveSubView('register');
  };

  const openNewPurchase = (date?: string, preselect?: PreselectedPurchaseItem | null) => {
    setEditingPurchase(null);
    setPreselectedPurchaseItem(preselect || null);
    setFormDefaultDate(date);
    setFormOpen(true);
  };

  const openEditPurchase = (p: PurchaseRecord) => {
    setEditingPurchase(p);
    setPreselectedPurchaseItem(null);
    setFormDefaultDate(p.purchaseDate);
    setFormOpen(true);
  };

  const handleDeletePurchase = async (purchaseId: string) => {
    setDeletingPurchaseId(purchaseId);
    setNotice('');
    try {
      await deletePurchase(purchaseId);
      setConfirmDeletePurchaseId(null);
      setNotice('ক্রয় ব্যাচটি মুছে ফেলা হয়েছে।');
      // If that was the last batch on the open date, go back to register
      if (activeDateGroup && activeDateGroup.batches.length <= 1) {
        setSelectedDate(null);
      }
    } catch {
      setNotice('মুছে ফেলা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setDeletingPurchaseId(null);
    }
  };

  const handleDeleteReturn = async (recordId: string) => {
    setDeletingReturnId(recordId);
    setNotice('');
    try {
      await deletePurchaseReturnRecord(recordId);
      setConfirmDeleteReturnId(null);
      setNotice('রিটার্ন রেকর্ডটি মুছে ফেলা হয়েছে।');
    } catch {
      setNotice('রিটার্ন রেকর্ড মুছে ফেলা যায়নি।');
    } finally {
      setDeletingReturnId(null);
    }
  };

  const currentCatMeta = getCategoryMeta(selectedCategory);

  return (
    <div className="space-y-4 pb-6">
      {/* Slim Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F1F3A] tracking-tight truncate">
              ক্রয় হিসাব
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF5E6] border border-[#C9A24B]/40 text-[#8C6D14] text-[10px] font-bold shrink-0">
              <Lock className="w-2.5 h-2.5" />
              <span>Private</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedDate(null);
              setActiveSubView((prev) => (prev === 'returns' ? 'register' : 'returns'));
            }}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
              activeSubView === 'returns'
                ? 'bg-[#0F1F3A] text-[#E8C973] border-[#0F1F3A]'
                : 'bg-white text-[#0F1F3A] border-[#CBD5E1] hover:border-[#0F1F3A]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>রিটার্ন ও রিফান্ড</span>
            {pendingReturnCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#B42318] text-white text-[10px] font-mono-num leading-none">
                {pendingReturnCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openNewPurchase(selectedDate || undefined)}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#0F1F3A] hover:bg-[#162B4E] text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5 transition shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন ক্রয়</span>
          </button>
        </div>
      </div>

      {/* 1. Single-Line 3 Category Strip (Reuses EXACT website category icons/images!) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {MAIN_CATEGORIES.map((cat) => {
          const isSelected = activeSubView === 'register' && selectedCategory === cat.id;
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
                  {toBengaliDigits(categoryDateCounts[cat.id])} দিন
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Inline Toast Notice */}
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

      {/* RETURN, REFUND & DAMAGED STOCK SUB-VIEW */}
      {activeSubView === 'returns' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveSubView('register')}
              className="text-xs font-bold text-[#0F1F3A] inline-flex items-center gap-1 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>ক্রয় রেজিস্টারে ফিরুন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReturnTargetPurchase(null);
                setReturnPreselectedOrder(null);
                setEditingReturn(null);
                setReturnModalOpen(true);
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#0F1F3A] text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>রিটার্ন / রিফান্ড এন্ট্রি</span>
            </button>
          </div>

          {/* Pending Unreconciled Order Returns */}
          {ledger.pendingOrderReturns.length > 0 && (
            <div className="bg-[#FFFDF5] rounded-2xl border border-[#C9A24B]/50 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#C9A24B]/30 flex items-center gap-2 text-xs font-bold text-[#8C6D14]">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>অসম্পূর্ণ রিটার্ন সমন্বয় ({toBengaliDigits(ledger.pendingOrderReturns.length)})</span>
              </div>
              <div className="divide-y divide-[#E5E9F0]">
                {ledger.pendingOrderReturns.map((ord) => (
                  <div
                    key={ord.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F1F3A]">
                        {ord.orderNumber} — {ord.productName}
                      </div>
                      <div className="text-[11px] text-[#5B6B82]">
                        {ord.quantity} পিস • রিটার্ন: {ord.returnStatus} • রিফান্ড: {ord.refundStatus || 'none'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setReturnTargetPurchase(null);
                        setReturnPreselectedOrder(ord);
                        setEditingReturn(null);
                        setReturnModalOpen(true);
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-[#0F1F3A] text-[#E8C973] text-[11px] font-bold"
                    >
                      সমন্বয় করুন
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recorded Return & Refund Transactions */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E9F0] bg-[#0F1F3A] text-white flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold">
                রিটার্ন ও রিফান্ড লেনদেন ({toBengaliDigits(returnRecords.length)})
              </h3>
            </div>
            {returnRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5B6B82]">
                এখনও কোনো রিটার্ন বা রিফান্ড রেকর্ড সংরক্ষিত নেই।
              </div>
            ) : (
              <div className="divide-y divide-[#E5E9F0]">
                {returnRecords.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#0F1F3A]">{r.productName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            r.returnType === 'courier_return'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {r.returnType === 'courier_return' ? 'কুরিয়ার রিটার্ন' : 'কাস্টমার রিফান্ড'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            r.stockCondition === 'damaged'
                              ? 'bg-rose-100 text-rose-800'
                              : r.stockCondition === 'resellable'
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-[#FAF5E6] text-[#8C6D14]'
                          }`}
                        >
                          {r.stockCondition === 'damaged'
                            ? 'নষ্ট (Damaged)'
                            : r.stockCondition === 'resellable'
                              ? 'বিক্রয়যোগ্য'
                              : 'আংশিক রিফান্ড'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5B6B82]">
                        {formatBanglaDate(r.returnDate)}
                        {r.orderNumber ? ` • ${r.orderNumber}` : ''}
                        {` • ${r.returnQuantity} পিস`}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="text-right mr-1">
                        {r.returnType === 'customer_return' && (
                          <div className="font-mono-num font-bold text-[#B42318]">
                            রিফান্ড: {formatBDT(r.refundAmount)}{' '}
                            <span className="text-[10px] font-semibold">
                              ({r.refundStatus === 'refunded' ? 'সম্পন্ন' : 'বাকি'})
                            </span>
                          </div>
                        )}
                        <div className="text-[10px] font-mono-num text-[#5B6B82]">
                          চার্জ/ক্ষতি: {formatBDT(r.totalReturnExpense)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReturn(r);
                          setReturnTargetPurchase(null);
                          setReturnPreselectedOrder(null);
                          setReturnModalOpen(true);
                        }}
                        className="min-h-[32px] px-2.5 rounded-lg border border-[#CBD5E1] text-[#0F1F3A] text-[11px] font-bold"
                      >
                        আপডেট
                      </button>
                      {confirmDeleteReturnId === r.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingReturnId === r.id}
                            onClick={() => handleDeleteReturn(r.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                          >
                            মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReturnId(null)}
                            className="min-h-[32px] px-2 rounded-lg border border-[#CBD5E1] text-[11px] text-[#5B6B82]"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteReturnId(r.id)}
                          className="min-h-[32px] min-w-[32px] rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center"
                          aria-label="মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Damaged / Returned Stock (Strictly Separate from Sellable Stock!) */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E9F0] bg-[#FAF5E6] flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold text-[#0F1F3A]">
                Damaged / Returned Stock (আলাদা হিসাব)
              </h3>
              <span className="text-xs font-mono-num font-bold text-[#B42318]">
                মোট {toBengaliDigits(ledger.totalDamagedUnits)} পিস
              </span>
            </div>
            {ledger.damagedStockEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5B6B82]">
                কোনো নষ্ট বা ব্যবহার অনুপযোগী পণ্য নেই।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F7F8FB] border-b border-[#E5E9F0] text-[#5B6B82] font-bold">
                      <th className="py-2.5 px-4">পণ্য</th>
                      <th className="py-2.5 px-3">ক্যাটাগরি</th>
                      <th className="py-2.5 px-3 text-right">নষ্ট পিস</th>
                      <th className="py-2.5 px-4 text-right">সর্বশেষ তারিখ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E9F0]">
                    {ledger.damagedStockEntries.map((d) => (
                      <tr key={d.productKey}>
                        <td className="py-2.5 px-4 font-bold text-[#0F1F3A]">
                          {d.productName}
                          {d.productCode && (
                            <span className="ml-1.5 text-[10px] font-mono-num text-[#64748B]">
                              ({d.productCode})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#5B6B82]">
                          {getCategoryMeta(d.mainCategory).labelBn}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#B42318]">
                          {d.quantity}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#5B6B82]">
                          {formatBanglaDate(d.lastReturnDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeDateGroup && activeDateMetrics ? (
        /* 4. DETAILED PURCHASE PAGE (Opened by clicking a Date row) */
        <div className="space-y-4">
          {/* Top Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="min-h-[36px] px-3 rounded-xl bg-white border border-[#E5E9F0] hover:border-[#0F1F3A] text-xs font-bold text-[#0F1F3A] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{currentCatMeta.labelBn} রেজিস্টারে ফিরুন</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setReturnTargetPurchase(activeBatch);
                  setReturnPreselectedOrder(null);
                  setEditingReturn(null);
                  setReturnModalOpen(true);
                }}
                className="min-h-[36px] px-3 rounded-xl bg-white border border-[#CBD5E1] hover:border-[#0F1F3A] text-[11px] font-bold text-[#0F1F3A] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>রিটার্ন</span>
              </button>
              <button
                type="button"
                onClick={() => openNewPurchase(activeDateGroup.date)}
                className="min-h-[36px] px-3 rounded-xl bg-[#FAF5E6] border border-[#C9A24B]/50 text-[11px] font-bold text-[#0F1F3A] inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>এই তারিখে ব্যাচ</span>
              </button>
            </div>
          </div>

          {/* Date Cost Breakdown Card (Clean Navy/White/Gold) */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
            <div className="bg-[#0F1F3A] text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#C9A24B]/30">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[#E8C973] font-semibold">
                  {currentCatMeta.labelBn} • ক্রয় বিবরণী
                </div>
                <h3 className="text-base sm:text-lg font-bold mt-0.5">
                  {formatBanglaDate(activeDateGroup.date)}
                </h3>
              </div>

              {activeBatch && (
                <button
                  type="button"
                  onClick={() => setDocPurchaseId(activeBatch.id)}
                  className="min-h-[34px] px-3 rounded-lg bg-[#C9A24B]/18 hover:bg-[#C9A24B]/28 border border-[#C9A24B]/50 text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Document</span>
                  {activeDateGroup.documentCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#E8C973] text-[#0F1F3A] text-[10px] font-mono-num leading-none">
                      {activeDateGroup.documentCount}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Batch Selector Tabs (only if >1 batch on same date) */}
            {activeDateGroup.batches.length > 1 && (
              <div className="px-4 py-2.5 bg-[#F7F8FB] border-b border-[#E5E9F0] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {activeDateGroup.batches.map((b, idx) => {
                  const selected = activeBatch?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setActiveBatchId(b.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
                        selected
                          ? 'bg-[#0F1F3A] text-[#E8C973]'
                          : 'bg-white border border-[#E5E9F0] text-[#334155]'
                      }`}
                    >
                      ব্যাচ {toBengaliDigits(idx + 1)} • {formatBDT(b.productCost)}
                    </button>
                  );
                })}
              </div>
            )}

            {/* 4 Cost Lines */}
            <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">মালের ক্রয়মূল্য</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activeDateGroup.productCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">পার্সেল খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activeDateGroup.parcelCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3">
                <div className="text-[11px] text-[#5B6B82] font-semibold">অন্যান্য খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activeDateGroup.otherCost)}
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF5E6] border border-[#C9A24B]/50 p-3">
                <div className="text-[11px] text-[#8C6D14] font-bold">সর্বমোট খরচ</div>
                <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-1">
                  {formatBDT(activeDateGroup.totalCost)}
                </div>
              </div>
            </div>

            {/* Active Batch Actions */}
            {activeBatch && (
              <div className="px-4 sm:px-5 pb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5B6B82] truncate">
                  {activeBatch.supplierName}
                  {activeBatch.extraCostNote ? ` • ${activeBatch.extraCostNote}` : ''}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditPurchase(activeBatch)}
                    className="min-h-[30px] px-2.5 rounded-lg border border-[#CBD5E1] text-[#0F1F3A] text-[11px] font-bold inline-flex items-center gap-1 hover:bg-[#F7F8FB]"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>সম্পাদনা</span>
                  </button>
                  {confirmDeletePurchaseId === activeBatch.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingPurchaseId === activeBatch.id}
                        onClick={() => handleDeletePurchase(activeBatch.id)}
                        className="min-h-[30px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                      >
                        {deletingPurchaseId === activeBatch.id ? '...' : 'নিশ্চিত'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePurchaseId(null)}
                        className="min-h-[30px] px-2 rounded-lg border border-[#CBD5E1] text-[11px] text-[#5B6B82]"
                      >
                        না
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePurchaseId(activeBatch.id)}
                      className="min-h-[30px] px-2.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Purchased Products List (Collapsed by DEFAULT!) */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden">
            <button
              type="button"
              onClick={() => setProductsExpanded((prev) => !prev)}
              className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FB] transition"
            >
              <span className="text-xs sm:text-sm font-bold text-[#0F1F3A]">
                কেনা প্রোডাক্ট তালিকা ({toBengaliDigits(activeDateMetrics.productMetrics.length)})
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8C6D14]">
                <span>{productsExpanded ? 'লুকান' : 'দেখুন'}</span>
                {productsExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {productsExpanded && (
              <div className="border-t border-[#E5E9F0] overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F7F8FB] text-[#5B6B82] font-bold border-b border-[#E5E9F0]">
                      <th className="py-2.5 px-4">প্রোডাক্ট</th>
                      <th className="py-2.5 px-3 text-right">কেনা পিস</th>
                      <th className="py-2.5 px-3 text-right">বিক্রি</th>
                      <th className="py-2.5 px-4 text-right">অবশিষ্ট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E9F0]">
                    {activeDateMetrics.productMetrics.map((pm) => {
                      const isRowOpen = expandedProductKey === pm.key;
                      return (
                        <React.Fragment key={pm.key}>
                          <tr>
                            <td className="py-3 px-4">
                              <div className="font-bold text-[#0F1F3A]">{pm.productName}</div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[10px] text-[#64748B] font-mono-num">
                                <span>
                                  {pm.productCode ? `${pm.productCode} • ` : ''}
                                  দর: {formatBDT(pm.unitCost)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedProductKey((prev) =>
                                      prev === pm.key ? null : pm.key
                                    )
                                  }
                                  className="inline-flex items-center gap-0.5 font-sans font-bold text-[#8C6D14] hover:text-[#0F1F3A]"
                                >
                                  <span>{isRowOpen ? 'কম দেখুন' : 'Details'}</span>
                                  {isRowOpen ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#0F1F3A]">
                              {pm.purchasedQty}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#0E6F4E]">
                              {pm.soldQty}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-bold text-[#0F1F3A]">
                              {pm.remainingQty}
                            </td>
                          </tr>
                          {isRowOpen && (
                            <tr className="bg-[#F7F8FB]/90">
                              <td colSpan={4} className="px-4 py-3 text-[11px] text-[#334155]">
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  <div>
                                    <span className="text-[#64748B]">ক্যাটাগরি:</span>{' '}
                                    <strong className="text-[#0F1F3A]">
                                      {pm.category || currentCatMeta.labelBn}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[#64748B]">ব্যাচ ক্রয়মূল্য:</span>{' '}
                                    <strong className="font-mono-num text-[#0F1F3A]">
                                      {formatBDT(pm.unitCost)} × {pm.purchasedQty} ={' '}
                                      {formatBDT(pm.unitCost * pm.purchasedQty)}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[#64748B]">বিক্রয়মূল্য:</span>{' '}
                                    <strong className="font-mono-num text-[#0F1F3A]">
                                      {pm.sellingPrice !== undefined
                                        ? formatBDT(pm.sellingPrice)
                                        : 'নির্ধারিত নয়'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[#64748B]">ক্রয়কালীন স্টক:</span>{' '}
                                    <strong className="font-mono-num text-[#0F1F3A]">
                                      {pm.snapshotStock !== undefined
                                        ? `${pm.snapshotStock} পিস`
                                        : '—'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[#64748B]">বর্তমান স্টক:</span>{' '}
                                    <strong className="font-mono-num text-[#0F1F3A]">
                                      {pm.currentStock !== undefined
                                        ? `${pm.currentStock} পিস`
                                        : '—'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-[#64748B]">সাপ্লায়ার:</span>{' '}
                                    <strong className="text-[#0F1F3A]">
                                      {pm.supplierName || pm.batchSupplier || '—'}
                                    </strong>
                                  </div>
                                  {(pm.size || pm.color) && (
                                    <div>
                                      <span className="text-[#64748B]">সাইজ/কালার:</span>{' '}
                                      <strong className="text-[#0F1F3A]">
                                        {[pm.size, pm.color].filter(Boolean).join(' • ')}
                                      </strong>
                                    </div>
                                  )}
                                  {pm.costSource && (
                                    <div>
                                      <span className="text-[#64748B]">দরের উৎস:</span>{' '}
                                      <strong className="text-[#8C6D14]">
                                        {pm.costSource === 'product_cost'
                                          ? 'ক্যাটালগ কস্ট'
                                          : pm.costSource === 'last_purchase'
                                            ? 'পূর্ববর্তী ব্যাচ'
                                            : 'ম্যানুয়াল'}
                                      </strong>
                                    </div>
                                  )}
                                  {(pm.returnedQty > 0 || pm.damagedQty > 0) && (
                                    <div>
                                      <span className="text-[#64748B]">রিটার্ন/নষ্ট:</span>{' '}
                                      <strong className="font-mono-num text-[#B42318]">
                                        {pm.returnedQty} / {pm.damagedQty}
                                      </strong>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 5. PREMIUM AUTOMATED SALES & PROFIT SECTION */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="text-[10px] uppercase tracking-widest text-[#8C6D14] font-bold">
              স্বয়ংক্রিয় বিক্রয় ও লাভ (শুধু ডেলিভারি সম্পন্ন)
            </div>

            {/* Side-by-side on EXACT same horizontal line */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-3.5 sm:p-4 text-center">
                <div className="text-[11px] font-semibold text-[#5B6B82]">
                  বিক্রি হওয়া পণ্যের মোট ক্রয়মূল্য
                </div>
                <div className="mt-1.5 text-base sm:text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeDateMetrics.soldCogs)}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F8FB] border border-[#E5E9F0] p-3.5 sm:p-4 text-center">
                <div className="text-[11px] font-semibold text-[#5B6B82]">
                  মোট বিক্রয়মূল্য
                </div>
                <div className="mt-1.5 text-base sm:text-xl font-bold font-mono-num text-[#0F1F3A]">
                  {formatBDT(activeDateMetrics.netSales)}
                </div>
              </div>
            </div>

            {/* Directly underneath in the CENTER: মোট লাভ */}
            <div className="rounded-2xl bg-gradient-to-br from-[#0F1F3A] via-[#132647] to-[#0A1529] border border-[#C9A24B]/55 px-5 py-5 text-center shadow-md">
              <div className="text-[11px] uppercase tracking-widest text-[#E8C973] font-bold">
                মোট লাভ
              </div>
              <div
                className={`mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num ${
                  activeDateMetrics.netProfit >= 0 ? 'text-[#E8C973]' : 'text-rose-300'
                }`}
              >
                {activeDateMetrics.netProfit >= 0 ? '' : '-'}
                {formatBDT(Math.abs(activeDateMetrics.netProfit))}
              </div>
              {(activeDateMetrics.refundTotal > 0 || activeDateMetrics.returnExpenseTotal > 0) && (
                <div className="mt-2 text-[11px] text-[#C6D1E2] font-mono-num">
                  রিফান্ড সমন্বয়: {formatBDT(activeDateMetrics.refundTotal)} • রিটার্ন/কুরিয়ার খরচ:{' '}
                  {formatBDT(activeDateMetrics.returnExpenseTotal)}
                </div>
              )}
            </div>

            {/* Subtle Expand/Collapse for Sales & Return Details (collapsed by default) */}
            {(activeDateMetrics.matchedSales.length > 0 ||
              activeDateMetrics.matchedReturns.length > 0) && (
              <div className="border-t border-[#E5E9F0] pt-2">
                <button
                  type="button"
                  onClick={() => setSalesDetailExpanded((prev) => !prev)}
                  className="w-full py-1.5 flex items-center justify-center gap-1 text-[11px] font-bold text-[#5B6B82] hover:text-[#0F1F3A]"
                >
                  <span>
                    {salesDetailExpanded
                      ? 'বিস্তারিত লুকান'
                      : `বিক্রি ও সমন্বয়ের বিস্তারিত দেখুন (${toBengaliDigits(
                          activeDateMetrics.matchedSales.length +
                            activeDateMetrics.matchedReturns.length
                        )})`}
                  </span>
                  {salesDetailExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {salesDetailExpanded && (
                  <div className="mt-2 divide-y divide-[#E5E9F0] border border-[#E5E9F0] rounded-xl overflow-hidden text-xs">
                    {activeDateMetrics.matchedSales.map((s) => (
                      <div
                        key={s.allocationId}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#F7F8FB]/50"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F1F3A] truncate">
                            {s.productName}{' '}
                            <span className="text-[10px] font-mono-num text-[#5B6B82]">
                              ×{s.quantity}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#64748B] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>
                              {s.referenceCode} • {formatBanglaDate(s.saleDate)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#FAF5E6] text-[#8C6D14] font-semibold">
                              ব্যাচ: {formatBanglaDate(s.purchaseDate)}
                              {s.batchSupplier ? ` (${s.batchSupplier})` : ''}
                            </span>
                            {s.statusTag !== 'delivered' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                                {s.statusTag === 'partial_refund'
                                  ? 'আংশিক রিফান্ড'
                                  : s.statusTag === 'returned_damaged'
                                    ? 'রিটার্ন (নষ্ট)'
                                    : 'রিটার্ন'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div className="text-[#0F1F3A] font-semibold">
                            বিক্রি: {formatBDT(s.netSaleAmount)}
                          </div>
                          <div className="text-[10px] text-[#5B6B82]">
                            ক্রয়: {formatBDT(s.allocatedCogs)}
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              s.netProfit >= 0 ? 'text-[#0E6F4E]' : 'text-[#B42318]'
                            }`}
                          >
                            লাভ: {s.netProfit >= 0 ? '' : '-'}
                            {formatBDT(Math.abs(s.netProfit))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* 2. EXCEL-LIKE DATE-WISE PURCHASE REGISTER (NO top summary dashboard!) */
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden shadow-xs">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-[#5B6B82] text-xs font-semibold">
                <Loader2 className="w-4 h-4 animate-spin text-[#0F1F3A]" />
                <span>লোড হচ্ছে...</span>
              </div>
            ) : dateGroups.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-bold text-[#0F1F3A]">
                  {currentCatMeta.labelBn} ক্যাটাগরিতে কোনো ক্রয়ের হিসাব নেই
                </p>
                <button
                  type="button"
                  onClick={() => openNewPurchase()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0F1F3A] text-[#E8C973] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>নতুন ক্রয় যোগ করুন</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[460px]">
                  <thead>
                    <tr className="bg-[#0F1F3A] text-[#E8C973] text-[11px] sm:text-xs font-bold border-b border-[#C9A24B]/40">
                      <th className="py-3 px-3 sm:px-4 whitespace-nowrap border-r border-white/10">
                        তারিখ
                      </th>
                      <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                        মালের দাম
                      </th>
                      <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                        পার্সেল খরচ
                      </th>
                      <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap border-r border-white/10">
                        অন্যান্য খরচ
                      </th>
                      <th className="py-3 px-3 sm:px-4 text-center whitespace-nowrap">
                        ডকুমেন্ট
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E9F0] text-xs sm:text-sm">
                    {dateGroups.map((row, idx) => {
                      const dm = ledger.dateMetricsMap.get(`${selectedCategory}::${row.date}`);
                      const hasAdjustment = Boolean(
                        dm && (dm.refundTotal > 0 || dm.returnExpenseTotal > 0)
                      );
                      return (
                        <tr
                          key={row.date}
                          onClick={() => openDateDetail(row.date)}
                          className={`cursor-pointer transition hover:bg-[#FAF5E6]/55 ${
                            idx % 2 === 1 ? 'bg-[#F7F8FB]/70' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-3 sm:px-4 whitespace-nowrap border-r border-[#E5E9F0]">
                            <div className="flex items-center gap-1.5 font-bold text-[#0F1F3A]">
                              <span>{formatBanglaDate(row.date)}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#C9A24B]" />
                            </div>
                            {(row.batches.length > 1 || hasAdjustment) && (
                              <div className="flex items-center gap-1.5 mt-0.5 text-[10px]">
                                {row.batches.length > 1 && (
                                  <span className="text-[#5B6B82] font-semibold">
                                    {toBengaliDigits(row.batches.length)} ব্যাচ
                                  </span>
                                )}
                                {hasAdjustment && (
                                  <span className="text-[#B42318] font-bold">• রিটার্ন সমন্বিত</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num font-bold text-[#0F1F3A] whitespace-nowrap border-r border-[#E5E9F0]">
                            {formatBDT(row.productCost)}
                          </td>
                          <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[#334155] whitespace-nowrap border-r border-[#E5E9F0]">
                            {formatBDT(row.parcelCost)}
                          </td>
                          <td className="py-3.5 px-3 sm:px-4 text-right font-mono-num text-[#334155] whitespace-nowrap border-r border-[#E5E9F0]">
                            {formatBDT(row.otherCost)}
                          </td>
                          <td
                            className="py-3.5 px-3 sm:px-4 text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => setDocPurchaseId(row.batches[0].id)}
                              className="min-h-[30px] px-2.5 rounded-lg bg-[#0F1F3A]/8 hover:bg-[#0F1F3A] hover:text-[#E8C973] text-[#0F1F3A] text-[11px] font-bold inline-flex items-center gap-1 transition"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>
                                {row.documentCount > 0
                                  ? toBengaliDigits(row.documentCount)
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

          {/* Historical Costed Sales (Batchless — reliably matched from Sales Ledger / Product Costs) */}
          {activeHistoricalSummary.count > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5E9F0] overflow-hidden">
              <button
                type="button"
                onClick={() => setHistoricalExpanded((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F7F8FB] transition"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0F1F3A]">
                    পূর্ববর্তী ও সমন্বিত বিক্রি ({toBengaliDigits(activeHistoricalSummary.count)}টি)
                  </div>
                  <div className="text-[10px] text-[#5B6B82]">
                    ক্রয় ব্যাচ ছাড়া প্রোডাক্ট কস্ট/সেলস লেজার থেকে স্বয়ংক্রিয়ভাবে হিসাবকৃত ডেলিভার্ড বিক্রি
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8C6D14] shrink-0">
                  <span>{historicalExpanded ? 'লুকান' : 'দেখুন'}</span>
                  {historicalExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {historicalExpanded && (
                <div className="border-t border-[#E5E9F0] p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3 text-center">
                      <div className="text-[10px] text-[#5B6B82] font-semibold">
                        মোট ক্রয়মূল্য
                      </div>
                      <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-0.5">
                        {formatBDT(activeHistoricalSummary.soldCogs)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F7F8FB] border border-[#E5E9F0] p-3 text-center">
                      <div className="text-[10px] text-[#5B6B82] font-semibold">
                        মোট বিক্রয়মূল্য
                      </div>
                      <div className="text-sm sm:text-base font-bold font-mono-num text-[#0F1F3A] mt-0.5">
                        {formatBDT(activeHistoricalSummary.netSales)}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#0F1F3A] border border-[#C9A24B]/40 p-3 text-center">
                    <div className="text-[10px] text-[#E8C973] font-bold">মোট লাভ</div>
                    <div
                      className={`text-lg font-bold font-mono-num ${
                        activeHistoricalSummary.netProfit >= 0
                          ? 'text-[#E8C973]'
                          : 'text-rose-300'
                      }`}
                    >
                      {activeHistoricalSummary.netProfit >= 0 ? '' : '-'}
                      {formatBDT(Math.abs(activeHistoricalSummary.netProfit))}
                    </div>
                  </div>
                  <div className="divide-y divide-[#E5E9F0] border border-[#E5E9F0] rounded-xl overflow-hidden text-xs">
                    {activeHistoricalSummary.sales.map((s) => (
                      <div
                        key={s.allocationId}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#F7F8FB]/40"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0F1F3A] truncate">
                            {s.productName}{' '}
                            <span className="text-[10px] font-mono-num text-[#5B6B82]">
                              ×{s.quantity}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#64748B] flex flex-wrap items-center gap-1.5">
                            <span>
                              {s.referenceCode} • {formatBanglaDate(s.saleDate)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                              {s.costSource === 'sales_ledger'
                                ? 'সেলস লেজার কস্ট'
                                : 'প্রোডাক্ট কস্ট'}
                            </span>
                          </div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div className="text-[#0F1F3A] font-semibold">
                            বিক্রি: {formatBDT(s.netSaleAmount)}
                          </div>
                          <div className="text-[10px] text-[#5B6B82]">
                            ক্রয়: {formatBDT(s.allocatedCogs)}
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              s.netProfit >= 0 ? 'text-[#0E6F4E]' : 'text-[#B42318]'
                            }`}
                          >
                            লাভ: {s.netProfit >= 0 ? '' : '-'}
                            {formatBDT(Math.abs(s.netProfit))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Uncosted Historical Sales (ZERO Guessing — Flagged Clearly for Manual Fill!) */}
          {activeUncostedSales.length > 0 && (
            <div className="bg-[#FFFDF5] rounded-2xl border border-[#C9A24B]/55 overflow-hidden">
              <button
                type="button"
                onClick={() => setUncostedExpanded((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAF5E6]/70 transition"
              >
                <div className="min-w-0 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#8C6D14] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#8C6D14]">
                      ক্রয়মূল্য অজানা বিক্রি ({toBengaliDigits(activeUncostedSales.length)}টি — তথ্য পূরণ বাকি)
                    </div>
                    <div className="text-[10px] text-[#5B6B82]">
                      নির্ভরযোগ্য ক্রয়মূল্য না থাকায় এখানে অনুমান করে কোনো লাভ দেখানো হয়নি।
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8C6D14] shrink-0">
                  <span>{uncostedExpanded ? 'লুকান' : 'দেখুন'}</span>
                  {uncostedExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </span>
              </button>

              {uncostedExpanded && (
                <div className="border-t border-[#C9A24B]/30 divide-y divide-[#E5E9F0]">
                  {activeUncostedSales.map((u) => (
                    <div
                      key={u.saleKey}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-white/70"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#0F1F3A] truncate">
                          {u.productName}{' '}
                          <span className="text-[10px] font-mono-num text-[#5B6B82]">
                            ×{u.quantity}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#64748B] font-mono-num">
                          {u.referenceCode} • {formatBanglaDate(u.saleDate)} • বিক্রি:{' '}
                          {formatBDT(u.netSaleAmount)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openNewPurchase(u.saleDate, {
                            productId: u.productId || undefined,
                            productCode: u.productCode || undefined,
                            productName: u.productName,
                            mainCategory: u.mainCategory,
                            quantity: u.quantity,
                            date: u.saleDate,
                          })
                        }
                        className="min-h-[32px] px-3 rounded-lg bg-[#0F1F3A] text-[#E8C973] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>ক্রয়মূল্য যোগ</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activePendingOrdersCount > 0 && (
            <div className="text-center text-[11px] text-[#64748B] pt-1">
              চলমান/অ-ডেলিভার্ড {toBengaliDigits(activePendingOrdersCount)}টি অর্ডার সম্পন্ন বিক্রির হিসাবে যুক্ত হয়নি।
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {formOpen && (
        <PurchaseFormModal
          open={formOpen}
          defaultCategory={selectedCategory}
          defaultDate={formDefaultDate}
          editingPurchase={editingPurchase}
          preselectedItem={preselectedPurchaseItem}
          products={products}
          productCosts={productCosts}
          purchases={purchases}
          actor={actor}
          onClose={() => {
            setFormOpen(false);
            setEditingPurchase(null);
            setPreselectedPurchaseItem(null);
          }}
          onSaved={(msg, savedDate, savedCat) => {
            setNotice(msg);
            setSelectedCategory(savedCat);
            setSelectedDate(savedDate);
            setActiveSubView('register');
          }}
        />
      )}

      <PurchaseDocumentsModal
        purchase={docPurchase}
        actor={actor}
        onClose={() => setDocPurchaseId(null)}
      />

      {returnModalOpen && (
        <PurchaseReturnModal
          open={returnModalOpen}
          defaultCategory={selectedCategory}
          defaultPurchase={returnTargetPurchase}
          preselectedOrder={returnPreselectedOrder}
          editingReturn={editingReturn}
          orders={orders}
          existingReturns={returnRecords}
          actor={actor}
          onClose={() => {
            setReturnModalOpen(false);
            setEditingReturn(null);
            setReturnPreselectedOrder(null);
            setReturnTargetPurchase(null);
          }}
          onSaved={(msg) => setNotice(msg)}
        />
      )}
    </div>
  );
};
