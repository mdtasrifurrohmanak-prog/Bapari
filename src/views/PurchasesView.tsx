import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Calculator,
  Edit3,
  Loader2,
  Lock,
  Package,
  Paperclip,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { PurchaseDocumentsModal } from '../components/PurchaseDocumentsModal';
import { createPurchase, deletePurchase, updatePurchase } from '../firebase/purchaseStore';
import type { PurchaseFormInput, PurchaseRecord, UserRoleProfile } from '../types/business';
import { formatBanglaDate, getDhakaDateString, toBengaliDigits } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import {
  computePurchaseSummary,
  computePurchaseTotals,
  DEFAULT_PURCHASE_CATEGORIES,
} from '../utils/purchases';

interface PurchasesViewProps {
  purchases: PurchaseRecord[];
  actor: UserRoleProfile;
  loading?: boolean;
  loadError?: string;
}

const CUSTOM_CAT_OPTION = '__custom__';

function makeEmptyForm(): PurchaseFormInput {
  return {
    purchaseDate: getDhakaDateString(),
    supplierName: '',
    category: DEFAULT_PURCHASE_CATEGORIES[0],
    quantity: 1,
    productCost: 0,
    parcelCost: 0,
    transportCost: 0,
    foodCost: 0,
    otherCost: 0,
    extraCostNote: '',
  };
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  actor,
  loading = false,
  loadError = '',
}) => {
  const todayStr = getDhakaDateString();
  const currentMonthPrefix = todayStr.slice(0, 7);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Form Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRecord | null>(null);
  const [form, setForm] = useState<PurchaseFormInput>(() => makeEmptyForm());
  const [useCustomCategory, setUseCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pageNotice, setPageNotice] = useState('');

  // Delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Separate Document modal
  const [activeDocPurchaseId, setActiveDocPurchaseId] = useState<string | null>(null);

  const activeDocPurchase = useMemo(
    () => purchases.find((p) => p.id === activeDocPurchaseId) ?? null,
    [purchases, activeDocPurchaseId]
  );

  // Available categories (default + any custom ones previously saved)
  const categoryOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_PURCHASE_CATEGORIES);
    for (const p of purchases) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set);
  }, [purchases]);

  // Summary cards across all purchases
  const summary = useMemo(
    () => computePurchaseSummary(purchases, todayStr),
    [purchases, todayStr]
  );

  // Filtered purchase history
  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (fromDate && p.purchaseDate < fromDate) return false;
      if (toDate && p.purchaseDate > toDate) return false;
      if (q) {
        const hit =
          p.supplierName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.extraCostNote || '').toLowerCase().includes(q) ||
          p.purchaseDate.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [purchases, search, categoryFilter, fromDate, toDate]);

  // Live auto-calculated totals inside the form
  const liveTotals = useMemo(
    () =>
      computePurchaseTotals({
        quantity: form.quantity,
        productCost: form.productCost,
        parcelCost: form.parcelCost,
        transportCost: form.transportCost,
        foodCost: form.foodCost,
        otherCost: form.otherCost,
      }),
    [
      form.quantity,
      form.productCost,
      form.parcelCost,
      form.transportCost,
      form.foodCost,
      form.otherCost,
    ]
  );

  const openAddModal = () => {
    setEditingPurchase(null);
    setForm(makeEmptyForm());
    setUseCustomCategory(false);
    setCustomCategoryInput('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (purchase: PurchaseRecord) => {
    setEditingPurchase(purchase);
    setForm({
      purchaseDate: purchase.purchaseDate,
      supplierName: purchase.supplierName,
      category: purchase.category,
      quantity: purchase.quantity,
      productCost: purchase.productCost,
      parcelCost: purchase.parcelCost,
      transportCost: purchase.transportCost,
      foodCost: purchase.foodCost,
      otherCost: purchase.otherCost,
      extraCostNote: purchase.extraCostNote || '',
    });
    const inList = categoryOptions.includes(purchase.category);
    setUseCustomCategory(!inList);
    setCustomCategoryInput(inList ? '' : purchase.category);
    setFormError('');
    setFormOpen(true);
  };

  const handleNumberChange = (
    field: keyof Pick<
      PurchaseFormInput,
      'quantity' | 'productCost' | 'parcelCost' | 'transportCost' | 'foodCost' | 'otherCost'
    >,
    rawValue: string
  ) => {
    if (rawValue === '') {
      setForm((prev) => ({ ...prev, [field]: 0 }));
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setForm((prev) => ({
      ...prev,
      [field]: field === 'quantity' ? Math.floor(parsed) : parsed,
    }));
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setPageNotice('');

    const resolvedCategory = useCustomCategory
      ? customCategoryInput.trim()
      : form.category.trim();

    if (!form.purchaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(form.purchaseDate)) {
      setFormError('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
      return;
    }
    if (!form.supplierName.trim()) {
      setFormError('দোকান বা প্রতিষ্ঠানের নাম লিখুন।');
      return;
    }
    if (!resolvedCategory) {
      setFormError('পণ্যের ক্যাটাগরি নির্বাচন বা লিখুন।');
      return;
    }
    if (liveTotals.quantity <= 0) {
      setFormError('কত পিস মাল ক্রয় করেছেন তা কমপক্ষে ১ লিখুন।');
      return;
    }

    const payload: PurchaseFormInput = {
      ...form,
      category: resolvedCategory,
    };

    setSaving(true);
    try {
      if (editingPurchase) {
        await updatePurchase(editingPurchase.id, payload);
        setPageNotice('ক্রয়ের হিসাব সফলভাবে আপডেট করা হয়েছে।');
      } else {
        await createPurchase(payload, actor);
        setPageNotice('নতুন ক্রয়ের হিসাব সফলভাবে সংরক্ষণ করা হয়েছে।');
      }
      setFormOpen(false);
      setEditingPurchase(null);
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'ক্রয়ের হিসাব সংরক্ষণ করা যায়নি। অনুমতি ও ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePurchase = async (purchaseId: string) => {
    setDeletingId(purchaseId);
    setPageNotice('');
    try {
      await deletePurchase(purchaseId);
      setConfirmDeleteId(null);
      setPageNotice('ক্রয়ের হিসাব এবং সংযুক্ত ডকুমেন্ট মুছে ফেলা হয়েছে।');
    } catch {
      setPageNotice('ক্রয়ের হিসাব মুছে ফেলা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setDeletingId(null);
    }
  };

  const applyTodayFilter = () => {
    setFromDate(todayStr);
    setToDate(todayStr);
  };

  const applyThisMonthFilter = () => {
    setFromDate(`${currentMonthPrefix}-01`);
    setToDate(todayStr);
  };

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters = Boolean(search || categoryFilter !== 'all' || fromDate || toDate);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0D3B26] bg-[#0D3B26]/8 px-2.5 py-1 rounded-lg mb-1.5">
            <Lock className="w-3 h-3" />
            <span>ব্যক্তিগত • শুধুমাত্র মূল মালিকের জন্য</span>
          </div>
          <h2 className="text-xl font-bold text-[#0F1F17] flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-[#0D3B26]" />
            <span>ক্রয় হিসাব (Purchase Management)</span>
          </h2>
          <p className="text-xs text-[#52665C] mt-0.5">
            দোকানের মাল ক্রয়, পরিবহন, যাতায়াত, খাবার ও অন্যান্য খরচের আলাদা হিসাব এবং ক্যাশ মেমো সংরক্ষণ।
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-4 rounded-xl bg-[#0D3B26] hover:bg-[#082819] text-[#F2D779] text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 transition shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>নতুন ক্রয় যোগ করুন</span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4">
          <div className="flex items-center justify-between gap-2 text-[#52665C] text-xs font-semibold">
            <span>আজকের মোট ক্রয়</span>
            <CalendarDays className="w-4 h-4 text-[#0D3B26]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold font-mono-num text-[#0D3B26]">
            {formatBDT(summary.todayTotal)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">
            {formatBanglaDate(todayStr)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4">
          <div className="flex items-center justify-between gap-2 text-[#52665C] text-xs font-semibold">
            <span>এই মাসের মোট ক্রয়</span>
            <TrendingUp className="w-4 h-4 text-[#C9A227]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold font-mono-num text-[#0F1F17]">
            {formatBDT(summary.monthTotal)}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">চলতি মাস</div>
        </div>

        <div className="bg-[#0D3B26] rounded-2xl border border-[#0D3B26] p-4 text-white">
          <div className="flex items-center justify-between gap-2 text-[#C8DDD2] text-xs font-semibold">
            <span>সর্বমোট ক্রয় খরচ</span>
            <Wallet className="w-4 h-4 text-[#F2D779]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold font-mono-num text-[#F2D779]">
            {formatBDT(summary.grandTotal)}
          </div>
          <div className="text-[11px] text-[#C8DDD2] mt-0.5">
            মোট {toBengaliDigits(summary.count)}টি এন্ট্রি
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4">
          <div className="flex items-center justify-between gap-2 text-[#52665C] text-xs font-semibold">
            <span>মোট ক্রয়কৃত পিস</span>
            <Package className="w-4 h-4 text-[#0D3B26]" />
          </div>
          <div className="mt-2 text-lg sm:text-xl font-bold font-mono-num text-[#0F1F17]">
            {toBengaliDigits(summary.totalPieces)} পিস
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">সকল ক্যাটাগরি মিলিয়ে</div>
        </div>
      </div>

      {pageNotice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
          <span>{pageNotice}</span>
          <button
            type="button"
            onClick={() => setPageNotice('')}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800">
          ক্রয় হিসাব লোড করতে সমস্যা হয়েছে: {loadError}
        </div>
      )}

      {/* Search & Filter Panel */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0F1F17]">
            ক্রয়ের তালিকা ও ফিল্টার ({toBengaliDigits(filteredPurchases.length)})
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={applyTodayFilter}
              className="px-2.5 py-1 rounded-lg border border-[#E2E8E4] bg-[#F7F9F8] hover:border-[#0D3B26] text-[11px] font-bold text-[#0F1F17]"
            >
              আজকে
            </button>
            <button
              type="button"
              onClick={applyThisMonthFilter}
              className="px-2.5 py-1 rounded-lg border border-[#E2E8E4] bg-[#F7F9F8] hover:border-[#0D3B26] text-[11px] font-bold text-[#0F1F17]"
            >
              এই মাস
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-600 inline-flex items-center gap-1 hover:bg-rose-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>ফিল্টার মুছুন</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-5">
            <Search className="w-4 h-4 text-[#52665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="দোকানের নাম, ক্যাটাগরি বা বিবরণ দিয়ে খুঁজুন..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] pl-10 pr-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
            >
              <option value="all">সব ক্যাটাগরি</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 md:col-span-4">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="শুরুর তারিখ"
              className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-2.5 text-xs text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="শেষ তারিখ"
              className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-2.5 text-xs text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
            />
          </div>
        </div>
      </div>

      {/* Purchase History Table / Mobile Cards (NO document thumbnails/previews here!) */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-[#52665C] text-sm font-medium">
            <Loader2 className="w-5 h-5 animate-spin text-[#0D3B26]" />
            <span>ক্রয় হিসাব লোড হচ্ছে...</span>
          </div>
        ) : filteredPurchases.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ReceiptText className="w-9 h-9 text-[#94A3B8] mx-auto" />
            <p className="text-sm font-bold text-[#334155]">
              {purchases.length === 0
                ? 'এখনও কোনো ক্রয়ের হিসাব যোগ করা হয়নি'
                : 'ফিল্টারের সাথে মিলে এমন কোনো ক্রয়ের হিসাব পাওয়া যায়নি'}
            </p>
            <p className="text-xs text-[#64748B]">
              {purchases.length === 0
                ? 'উপরের “নতুন ক্রয় যোগ করুন” বাটনে ক্লিক করে প্রথম ক্রয় এন্ট্রি করুন।'
                : 'অন্য তারিখ, ক্যাটাগরি বা দোকানের নাম দিয়ে আবার চেষ্টা করুন।'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9F8] border-b border-[#E2E8E4] text-[11px] font-bold text-[#52665C]">
                    <th className="py-3 px-4">তারিখ</th>
                    <th className="py-3 px-4">দোকান / সাপ্লায়ার</th>
                    <th className="py-3 px-4">ক্যাটাগরি</th>
                    <th className="py-3 px-3 text-right">মোট পিস</th>
                    <th className="py-3 px-3 text-right">পণ্যের ক্রয়মূল্য</th>
                    <th className="py-3 px-3 text-right">অন্যান্য খরচ</th>
                    <th className="py-3 px-4 text-right">সর্বমোট খরচ</th>
                    <th className="py-3 px-4 text-center">অ্যাকশন / ডকুমেন্ট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E4] text-sm">
                  {filteredPurchases.map((p) => {
                    const isConfirming = confirmDeleteId === p.id;
                    const isDeleting = deletingId === p.id;
                    return (
                      <tr key={p.id} className="hover:bg-[#F7F9F8]/60 transition">
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold text-[#0F1F17]">
                          {formatBanglaDate(p.purchaseDate)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0F1F17]">{p.supplierName}</div>
                          {p.extraCostNote && (
                            <div className="text-[11px] text-[#64748B] truncate max-w-[220px]">
                              {p.extraCostNote}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-block px-2.5 py-1 rounded-lg bg-[#0D3B26]/8 text-[#0D3B26] text-xs font-bold">
                            {p.category}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-num font-semibold text-[#0F1F17] whitespace-nowrap">
                          {p.quantity}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-num text-[#334155] whitespace-nowrap">
                          {formatBDT(p.productCost)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono-num text-[#52665C] whitespace-nowrap">
                          {formatBDT(p.otherExpensesTotal)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="font-mono-num font-bold text-[#0D3B26]">
                            {formatBDT(p.totalCost)}
                          </div>
                          <div className="text-[10px] font-mono-num text-[#64748B]">
                            প্রতি পিস: {formatBDT(p.costPerPiece)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveDocPurchaseId(p.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#0D3B26] hover:bg-[#082819] text-[#F2D779] text-xs font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>Document</span>
                              {p.documentCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#C9A227] text-[#082819] text-[10px] font-mono-num leading-none">
                                  {p.documentCount}
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 text-[#0F1F17] flex items-center justify-center"
                              title="সম্পাদনা"
                              aria-label="সম্পাদনা"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isConfirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeletePurchase(p.id)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                                >
                                  {isDeleting ? '...' : 'মুছুন'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[34px] px-2 rounded-lg border border-[#CBD5E1] text-[11px] font-bold text-[#52665C]"
                                >
                                  না
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                className="min-h-[34px] min-w-[34px] rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center"
                                title="মুছে ফেলুন"
                                aria-label="মুছে ফেলুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden divide-y divide-[#E2E8E4]">
              {filteredPurchases.map((p) => {
                const isConfirming = confirmDeleteId === p.id;
                const isDeleting = deletingId === p.id;
                return (
                  <div key={p.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-[#0F1F17] truncate">
                          {p.supplierName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[11px] text-[#52665C] font-medium">
                            {formatBanglaDate(p.purchaseDate)}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#0D3B26]/8 text-[#0D3B26] text-[10px] font-bold">
                            {p.category}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-bold font-mono-num text-[#0D3B26]">
                          {formatBDT(p.totalCost)}
                        </div>
                        <div className="text-[10px] font-mono-num text-[#64748B]">
                          প্রতি পিস: {formatBDT(p.costPerPiece)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-[#F7F9F8] rounded-xl p-2.5 text-center border border-[#E2E8E4]">
                      <div>
                        <div className="text-[10px] text-[#64748B]">মোট পিস</div>
                        <div className="text-xs font-bold font-mono-num text-[#0F1F17]">
                          {p.quantity}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#64748B]">পণ্যের মূল্য</div>
                        <div className="text-xs font-bold font-mono-num text-[#0F1F17]">
                          {formatBDT(p.productCost)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#64748B]">অন্যান্য খরচ</div>
                        <div className="text-xs font-bold font-mono-num text-[#0F1F17]">
                          {formatBDT(p.otherExpensesTotal)}
                        </div>
                      </div>
                    </div>

                    {p.extraCostNote && (
                      <p className="text-[11px] text-[#52665C] bg-[#FAFBFB] rounded-lg px-2.5 py-1.5 border border-[#E2E8E4]">
                        {p.extraCostNote}
                      </p>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveDocPurchaseId(p.id)}
                        className="flex-1 min-h-[40px] rounded-xl bg-[#0D3B26] text-[#F2D779] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Document</span>
                        {p.documentCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#C9A227] text-[#082819] text-[10px] font-mono-num leading-none">
                            {p.documentCount}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F17] text-xs font-bold inline-flex items-center gap-1"
                        aria-label="সম্পাদনা"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeletePurchase(p.id)}
                            className="min-h-[40px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold"
                          >
                            {isDeleting ? '...' : 'মুছুন'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[40px] px-2.5 rounded-xl border border-[#CBD5E1] text-xs font-bold text-[#52665C]"
                          >
                            না
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1"
                          aria-label="মুছে ফেলুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Purchase Form Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#082819]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => !saving && setFormOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] bg-white rounded-3xl border border-[#E2E8E4] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0D3B26] text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-bold">
                  {editingPurchase ? 'ক্রয়ের হিসাব সম্পাদনা করুন' : 'নতুন ক্রয়ের হিসাব যোগ করুন'}
                </h3>
                <p className="text-[11px] text-[#C8DDD2]">
                  এই হিসাবটি বর্তমান স্টক, ইনভয়েস বা বিক্রয়ের হিসাবের সাথে মিশবে না।
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setFormOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSavePurchase}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F7F9F8]"
            >
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {formError}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    ক্রয়ের তারিখ *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.purchaseDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, purchaseDate: e.target.value }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    পণ্যের ক্যাটাগরি *
                  </label>
                  <select
                    value={useCustomCategory ? CUSTOM_CAT_OPTION : form.category}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === CUSTOM_CAT_OPTION) {
                        setUseCustomCategory(true);
                      } else {
                        setUseCustomCategory(false);
                        setForm((prev) => ({ ...prev, category: val }));
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value={CUSTOM_CAT_OPTION}>+ নতুন ক্যাটাগরি লিখুন</option>
                  </select>
                </div>

                {useCustomCategory && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                      নতুন ক্যাটাগরির নাম *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="যেমন: শার্ট, ব্যাগ, কসমেটিকস..."
                      value={customCategoryInput}
                      onChange={(e) => setCustomCategoryInput(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    দোকান বা প্রতিষ্ঠানের নাম (Supplier/Shop Name) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: মিরপুর পাইকারি ফুটওয়্যার, ইসলামপুর গার্মেন্টস..."
                    value={form.supplierName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, supplierName: e.target.value }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    কত পিস মাল ক্রয় করেছেন *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={form.quantity || ''}
                    onChange={(e) => handleNumberChange('quantity', e.target.value)}
                    placeholder="যেমন: 20"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    পণ্য ক্রয়ের মোট মূল্য (৳) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={form.productCost || ''}
                    onChange={(e) => handleNumberChange('productCost', e.target.value)}
                    placeholder="যেমন: 20000"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    পার্সেল বা কুরিয়ার খরচ (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.parcelCost || ''}
                    onChange={(e) => handleNumberChange('parcelCost', e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    যাতায়াত ভাড়া (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.transportCost || ''}
                    onChange={(e) => handleNumberChange('transportCost', e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    খাবার খরচ (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.foodCost || ''}
                    onChange={(e) => handleNumberChange('foodCost', e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    অন্যান্য খরচ (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.otherCost || ''}
                    onChange={(e) => handleNumberChange('otherCost', e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 text-sm font-mono-num text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                    অতিরিক্ত খরচের বিবরণ
                  </label>
                  <textarea
                    rows={2}
                    placeholder="যেমন: প্যাকিং টেপ, লেবার চার্জ বা অতিরিক্ত খরচের সংক্ষিপ্ত নোট..."
                    value={form.extraCostNote}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, extraCostNote: e.target.value }))
                    }
                    className="w-full rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] px-3 py-2 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                  />
                </div>
              </div>

              {/* Live Auto-Calculation Summary */}
              <div className="bg-[#0D3B26] text-white rounded-2xl p-4 space-y-2 border border-[#C9A227]/40">
                <div className="flex items-center gap-2 text-[#F2D779] text-xs font-bold">
                  <Calculator className="w-4 h-4" />
                  <span>স্বয়ংক্রিয় খরচের হিসাব</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div className="text-[#C8DDD2]">পণ্যের ক্রয়মূল্য:</div>
                  <div className="text-right font-mono-num font-semibold">
                    {formatBDT(liveTotals.productCost)}
                  </div>
                  <div className="text-[#C8DDD2]">
                    অন্যান্য মোট খরচ (পার্সেল+যাতায়াত+খাবার+অন্যান্য):
                  </div>
                  <div className="text-right font-mono-num font-semibold">
                    {formatBDT(liveTotals.otherExpensesTotal)}
                  </div>
                  <div className="border-t border-white/15 pt-1.5 text-sm font-bold text-[#F2D779]">
                    সর্বমোট খরচ:
                  </div>
                  <div className="border-t border-white/15 pt-1.5 text-right font-mono-num text-base font-bold text-[#F2D779]">
                    {formatBDT(liveTotals.totalCost)}
                  </div>
                  <div className="text-[#C8DDD2]">
                    প্রতি পিসের প্রকৃত ক্রয় খরচ ({liveTotals.quantity} পিস):
                  </div>
                  <div className="text-right font-mono-num font-bold text-white">
                    {formatBDT(liveTotals.costPerPiece)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-white text-sm font-bold text-[#52665C] hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-6 rounded-xl bg-[#0D3B26] hover:bg-[#082819] disabled:opacity-60 text-[#F2D779] text-sm font-bold inline-flex items-center gap-2 transition"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingPurchase ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Separate Document Upload / Preview / Download Modal */}
      <PurchaseDocumentsModal
        purchase={activeDocPurchase}
        actor={actor}
        onClose={() => setActiveDocPurchaseId(null)}
      />
    </div>
  );
};
