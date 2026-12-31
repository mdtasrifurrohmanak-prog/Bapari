import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  Lock,
  Package,
  Search,
  X,
} from 'lucide-react';
import type { Invoice, MainCategory, Product, SalesProfitLedgerEntry } from '../types/business';
import {
  getCategoryMeta,
  inferEntryMainCategory,
  MAIN_CATEGORIES,
} from '../utils/categories';
import {
  BENGALI_MONTHS,
  formatBanglaDate,
  formatTime12h,
  getDhakaDateString,
  getDhakaMonthYear,
} from '../utils/dhakaTime';
import { exportProfitLedgerCsv } from '../utils/exportPdfCsv';
import { formatBDT, roundMoney } from '../utils/money';

interface ProfitLedgerViewProps {
  entries: SalesProfitLedgerEntry[];
  invoices: Invoice[];
  products: Product[];
  onSelectInvoice: (invoice: Invoice) => void;
}

function getPaymentStatusDisplay(inv: Invoice | undefined, entryStatus: 'active' | 'cancelled') {
  if (entryStatus === 'cancelled' || inv?.status === 'cancelled') {
    return { label: 'বাতিলকৃত (CANCELLED)', cls: 'text-[#B9B3A7]' };
  }
  if (!inv) {
    return { label: 'অজানা', cls: 'text-[#B9B3A7]' };
  }
  if (inv.status === 'paid') {
    return { label: 'পরিশোধিত (PAID)', cls: 'text-[#68D391]' };
  }
  if (inv.status === 'partial') {
    return { label: 'আংশিক পরিশোধিত (PARTIAL)', cls: 'text-[#E8CC8A]' };
  }
  return { label: 'অপরিশোধিত (UNPAID)', cls: 'text-[#F87171]' };
}

export const ProfitLedgerView: React.FC<ProfitLedgerViewProps> = ({
  entries,
  invoices,
  products,
  onSelectInvoice,
}) => {
  const todayDhaka = getDhakaDateString();
  const { year: curYear, month: curMonth } = getDhakaMonthYear();

  const [periodMode, setPeriodMode] = useState<'all' | 'daily' | 'monthly' | 'range'>('all');
  const [filterDate, setFilterDate] = useState(todayDhaka);
  const [filterFromDate, setFilterFromDate] = useState(todayDhaka);
  const [filterToDate, setFilterToDate] = useState(todayDhaka);
  const [filterMonth, setFilterMonth] = useState(curMonth);
  const [filterYear, setFilterYear] = useState(curYear);
  const [selectedMainCategory, setSelectedMainCategory] = useState<MainCategory | 'all'>('all');
  const [selectedProductKey, setSelectedProductKey] = useState('all');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);

  const invoiceMap = useMemo(() => new Map(invoices.map((i) => [i.id, i])), [invoices]);
  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const productImages = useMemo(() => {
    const byId = new Map<string, string>();
    const byCode = new Map<string, string>();
    for (const p of products) {
      if (p.imageDataUrl) {
        byId.set(p.id, p.imageDataUrl);
        if (p.code) byCode.set(p.code.trim().toUpperCase(), p.imageDataUrl);
      }
    }
    return { byId, byCode };
  }, [products]);

  const yearOptions = useMemo(() => {
    const s = new Set<number>([curYear - 1, curYear, curYear + 1]);
    for (const e of entries) {
      const y = Number(e.saleDate.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) s.add(y);
    }
    return Array.from(s).sort((a, b) => b - a);
  }, [entries, curYear]);

  // Unique product options for Product Filter dropdown
  const productFilterOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string }>();
    for (const e of entries) {
      const key = e.productId || e.productCode || e.productName;
      if (!map.has(key)) {
        const label =
          e.productCode && e.productCode !== 'SIMPLE' && e.productCode !== 'CUSTOM'
            ? `${e.productName} (${e.productCode})`
            : e.productName;
        map.set(key, { key, label });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'bn'));
  }, [entries]);

  // Unique customer options for Customer Filter dropdown
  const customerFilterOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string }>();
    for (const e of entries) {
      const key = `${e.customerName.trim()}||${e.customerPhone.trim()}`;
      if (!map.has(key)) {
        const label = e.customerPhone ? `${e.customerName} (${e.customerPhone})` : e.customerName;
        map.set(key, { key, label });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'bn'));
  }, [entries]);

  const periodFiltered = useMemo(() => {
    const monthPrefix = `${filterYear}-${String(filterMonth).padStart(2, '0')}`;
    return entries.filter((e) => {
      if (!includeCancelled && e.status === 'cancelled') return false;
      if (periodMode === 'daily' && e.saleDate !== filterDate) return false;
      if (periodMode === 'monthly' && !e.saleDate.startsWith(monthPrefix)) return false;
      if (periodMode === 'range') {
        if (filterFromDate && e.saleDate < filterFromDate) return false;
        if (filterToDate && e.saleDate > filterToDate) return false;
      }
      return true;
    });
  }, [entries, includeCancelled, periodMode, filterDate, filterFromDate, filterToDate, filterMonth, filterYear]);

  const categoryBreakdown = useMemo(() => {
    const stats: Record<MainCategory, { sales: number; cost: number; profit: number; qty: number }> = {
      shoes: { sales: 0, cost: 0, profit: 0, qty: 0 },
      panjabi: { sales: 0, cost: 0, profit: 0, qty: 0 },
      'three-piece': { sales: 0, cost: 0, profit: 0, qty: 0 },
    };
    for (const e of periodFiltered) {
      if (e.status !== 'active' || e.productId === 'simple_sale') continue;
      const cat = inferEntryMainCategory(e, productsById);
      stats[cat].sales = roundMoney(stats[cat].sales + e.totalSellingAmount);
      stats[cat].cost = roundMoney(stats[cat].cost + e.totalPurchaseCost);
      stats[cat].profit = roundMoney(stats[cat].profit + e.grossProfit);
      stats[cat].qty += e.quantity;
    }
    return stats;
  }, [periodFiltered, productsById]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    return periodFiltered.filter((e) => {
      if (selectedMainCategory !== 'all') {
        if (e.productId === 'simple_sale') return false;
        if (inferEntryMainCategory(e, productsById) !== selectedMainCategory) return false;
      }

      if (selectedProductKey !== 'all') {
        const pKey = e.productId || e.productCode || e.productName;
        if (pKey !== selectedProductKey) return false;
      }

      if (selectedCustomerKey !== 'all') {
        const cKey = `${e.customerName.trim()}||${e.customerPhone.trim()}`;
        if (cKey !== selectedCustomerKey) return false;
      }

      if (q) {
        const hit =
          e.invoiceNumber.toLowerCase().includes(q) ||
          e.customerName.toLowerCase().includes(q) ||
          e.customerPhone.toLowerCase().includes(q) ||
          e.productName.toLowerCase().includes(q) ||
          e.productCode.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    periodFiltered,
    selectedMainCategory,
    productsById,
    selectedProductKey,
    selectedCustomerKey,
    searchText,
  ]);

  const summary = useMemo(() => {
    const active = filtered.filter((e) => e.status === 'active');
    const totalSales = roundMoney(active.reduce((s, e) => s + e.totalSellingAmount, 0));
    const totalPurchaseCost = roundMoney(active.reduce((s, e) => s + e.totalPurchaseCost, 0));
    const totalProfitOnly = roundMoney(
      active.reduce((s, e) => (e.grossProfit > 0 ? s + e.grossProfit : s), 0)
    );
    const totalLossOnly = roundMoney(
      active.reduce((s, e) => (e.grossProfit < 0 ? s + Math.abs(e.grossProfit) : s), 0)
    );
    const grossProfit = roundMoney(active.reduce((s, e) => s + e.grossProfit, 0));
    const totalDiscounts = roundMoney(active.reduce((s, e) => s + e.invoiceDiscount, 0));
    const totalProductsSold = active.reduce((s, e) => s + e.quantity, 0);
    const netProfitAfterDiscount = roundMoney(grossProfit - totalDiscounts);

    // Separate invoice-level cash collection & outstanding dues from sales profit
    const uniqueInvoiceIds = new Set(active.map((e) => e.invoiceId));
    let invoicedGrandTotal = 0;
    let totalCollected = 0;
    let totalDue = 0;
    for (const invId of uniqueInvoiceIds) {
      const inv = invoiceMap.get(invId);
      if (inv && inv.status !== 'cancelled') {
        invoicedGrandTotal = roundMoney(invoicedGrandTotal + inv.grandTotal);
        totalCollected = roundMoney(totalCollected + inv.totalPaid);
        totalDue = roundMoney(totalDue + inv.dueAmount);
      }
    }

    return {
      totalSales,
      totalPurchaseCost,
      totalProfitOnly,
      totalLossOnly,
      grossProfit,
      totalDiscounts,
      totalProductsSold,
      netProfitAfterDiscount,
      invoiceCount: uniqueInvoiceIds.size,
      invoicedGrandTotal,
      totalCollected,
      totalDue,
    };
  }, [filtered, invoiceMap]);

  const toggleExpand = (id: string) => {
    setExpandedEntryId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-4">
      {/* Header & Filters */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#9A7815]">
              <Lock className="w-3.5 h-3.5" />
              <span>শুধুমাত্র অ্যাডমিন — গোপনীয় হিসাব</span>
            </div>
            <h2 className="text-lg font-bold text-[#F5F0E6] mt-0.5">
              বিক্রয় ও লাভ-ক্ষতি খতিয়ান (Sales &amp; Profit Ledger)
            </h2>
          </div>

          <button
            type="button"
            onClick={() => exportProfitLedgerCsv(filtered)}
            className="min-h-[42px] px-4 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#241E14] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>CSV এক্সপোর্ট</span>
          </button>
        </div>

        {/* Date & Month Period Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap p-1 rounded-xl bg-[#181818] border border-[#332A1D]">
            {[
              { id: 'all', label: 'সর্বমোট' },
              { id: 'daily', label: 'দৈনিক' },
              { id: 'monthly', label: 'মাসিক' },
              { id: 'range', label: 'তারিখের সীমা' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id as typeof periodMode)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap ${
                  periodMode === tab.id ? 'bg-[#1C1812] text-white' : 'text-[#B9B3A7]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {periodMode === 'daily' && (
            <input
              type="date"
              aria-label="তারিখ নির্বাচন"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-xs font-semibold"
            />
          )}

          {periodMode === 'range' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="শুরুর তারিখ"
                value={filterFromDate}
                onChange={(e) => setFilterFromDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-xs font-semibold"
              />
              <span className="text-xs text-[#B9B3A7] font-semibold">থেকে</span>
              <input
                type="date"
                aria-label="শেষের তারিখ"
                value={filterToDate}
                onChange={(e) => setFilterToDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-xs font-semibold"
              />
            </div>
          )}

          {periodMode === 'monthly' && (
            <div className="flex gap-2">
              <select
                aria-label="মাস নির্বাচন"
                value={filterMonth}
                onChange={(e) => setFilterMonth(Number(e.target.value))}
                className="min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-semibold"
              >
                {BENGALI_MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="বছর নির্বাচন"
                value={filterYear}
                onChange={(e) => setFilterYear(Number(e.target.value))}
                className="min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-semibold font-mono-num"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 text-xs text-[#B9B3A7] ml-auto cursor-pointer">
            <input
              type="checkbox"
              checked={includeCancelled}
              onChange={(e) => setIncludeCancelled(e.target.checked)}
              className="h-4 w-4 accent-[#D6B36A]"
            />
            <span>বাতিলকৃত দেখান</span>
          </label>
        </div>

        {/* Product Filter, Customer Filter & Quick Search */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            aria-label="পণ্য অনুযায়ী ফিল্টার"
            value={selectedProductKey}
            onChange={(e) => setSelectedProductKey(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-xs font-semibold text-[#F5F0E6]"
          >
            <option value="all">সব পণ্য ({productFilterOptions.length})</option>
            {productFilterOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="কাস্টমার অনুযায়ী ফিল্টার"
            value={selectedCustomerKey}
            onChange={(e) => setSelectedCustomerKey(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-xs font-semibold text-[#F5F0E6]"
          >
            <option value="all">সব কাস্টমার ({customerFilterOptions.length})</option>
            {customerFilterOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-4 h-4 text-[#B9B3A7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="ইনভয়েস নং, পণ্যের নাম/কোড, কাস্টমার..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] pl-9 pr-8 text-xs sm:text-sm"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="খোঁজা মুছুন"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#B9B3A7]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Main 3-Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <button
            type="button"
            onClick={() => setSelectedMainCategory('all')}
            className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition ${
              selectedMainCategory === 'all'
                ? 'bg-[#1C1812] text-white border-[#D6B36A]'
                : 'bg-[#111111] text-[#F5F0E6] border-[#332A1D]'
            }`}
          >
            সব ক্যাটাগরি
          </button>
          {MAIN_CATEGORIES.map((mc) => (
            <button
              key={mc.id}
              type="button"
              onClick={() => setSelectedMainCategory(mc.id)}
              className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition ${
                selectedMainCategory === mc.id
                  ? 'bg-[#1C1812] text-white border-[#D6B36A]'
                  : 'bg-[#111111] text-[#F5F0E6] border-[#332A1D]'
              }`}
            >
              {mc.labelBn} ({mc.labelEn})
            </button>
          ))}
        </div>
      </div>

      {/* Category-Wise Separate Sales & Profit Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {MAIN_CATEGORIES.map((mc) => {
          const st = categoryBreakdown[mc.id];
          const isSelected = selectedMainCategory === mc.id;
          return (
            <button
              key={mc.id}
              type="button"
              onClick={() => setSelectedMainCategory(isSelected ? 'all' : mc.id)}
              className={`rounded-2xl border p-3.5 text-left transition ${
                isSelected
                  ? 'bg-[#1C1812] text-white border-[#D6B36A]'
                  : 'bg-[#1C1C1C] text-[#F5F0E6] border-[#332A1D] hover:border-[#D6B36A]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{getCategoryMeta(mc.id).fullLabel}</span>
                <span
                  className={`text-[11px] font-semibold tabular-nums ${
                    isSelected ? 'text-[#E8CC8A]' : 'text-[#B9B3A7]'
                  }`}
                >
                  {st.qty}টি বিক্রি
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-base font-bold">{formatBDT(st.sales)}</span>
                <span
                  className={`text-xs font-bold ${
                    isSelected
                      ? 'text-[#E8CC8A]'
                      : st.profit >= 0
                        ? 'text-[#68D391]'
                        : 'text-[#F87171]'
                  }`}
                >
                  লাভ: {formatBDT(st.profit)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Profit & Loss Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3">
          <div className="text-[11px] text-[#B9B3A7]">মোট বিক্রয় (পণ্য)</div>
          <div className="text-base sm:text-lg font-bold text-[#D6B36A] mt-0.5 tabular-nums">
            {formatBDT(summary.totalSales)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">{summary.totalProductsSold}টি পণ্য</div>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3">
          <div className="text-[11px] text-[#B9B3A7]">মোট ক্রয়মূল্য</div>
          <div className="text-base sm:text-lg font-bold text-[#F5F0E6] mt-0.5 tabular-nums">
            {formatBDT(summary.totalPurchaseCost)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">রেকর্ড: {filtered.length}টি</div>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3">
          <div className="text-[11px] text-[#B9B3A7]">মোট লাভ</div>
          <div className="text-base sm:text-lg font-bold text-[#68D391] mt-0.5 tabular-nums">
            {formatBDT(summary.totalProfitOnly)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">লাভজনক বিক্রয়</div>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3">
          <div className="text-[11px] text-[#B9B3A7]">মোট লোকসান</div>
          <div
            className={`text-base sm:text-lg font-bold mt-0.5 tabular-nums ${
              summary.totalLossOnly > 0 ? 'text-[#F87171]' : 'text-[#B9B3A7]'
            }`}
          >
            {summary.totalLossOnly > 0 ? `-${formatBDT(summary.totalLossOnly)}` : formatBDT(0)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">ক্রয়মূল্যের নিচে</div>
        </div>
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3">
          <div className="text-[11px] text-[#B9B3A7]">মোট ডিসকাউন্ট</div>
          <div className="text-base sm:text-lg font-bold text-[#E8CC8A] mt-0.5 tabular-nums">
            {formatBDT(summary.totalDiscounts)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">{summary.invoiceCount}টি ইনভয়েস</div>
        </div>
        <div
          className={`rounded-2xl border p-3 ${
            summary.netProfitAfterDiscount >= 0
              ? 'bg-[#278A57]/15 border-[#278A57]/45'
              : 'bg-[#D64545]/15 border-[#D64545]/45'
          }`}
        >
          <div className="text-[11px] font-semibold text-[#F5F0E6]">
            {summary.netProfitAfterDiscount >= 0 ? 'নিট লাভ' : 'নিট ক্ষতি'}
          </div>
          <div
            className={`text-base sm:text-lg font-bold mt-0.5 tabular-nums ${
              summary.netProfitAfterDiscount >= 0 ? 'text-[#68D391]' : 'text-[#F87171]'
            }`}
          >
            {formatBDT(summary.netProfitAfterDiscount)}
          </div>
          <div className="text-[11px] text-[#B9B3A7]">ডিসকাউন্ট ও ক্ষতি বাদে</div>
        </div>
      </div>

      {/* Separate Cash Collected vs Outstanding Dues Strip */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#B9B3A7]">
          <strong className="text-[#F5F0E6]">আদায় ও বকেয়া পৃথক হিসাব:</strong> প্রতিটি সারিতে ক্লিক/ট্যাপ করলে বিস্তারিত ও কাস্টমারের তথ্য দেখাবে।
        </span>
        <div className="flex flex-wrap items-center gap-3.5 tabular-nums">
          <span>
            বিল: <strong className="text-[#F5F0E6]">{formatBDT(summary.invoicedGrandTotal)}</strong>
          </span>
          <span>
            আদায়: <strong className="text-[#68D391]">{formatBDT(summary.totalCollected)}</strong>
          </span>
          <span>
            বকেয়া: <strong className="text-[#F87171]">{formatBDT(summary.totalDue)}</strong>
          </span>
        </div>
      </div>

      {/* Compact Line-by-Line Scrollable Sales & Profit Table */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] overflow-hidden">
        {/* Compact Column Header */}
        <div className="bg-[#1C1812] text-white px-2.5 sm:px-4 py-2.5 grid grid-cols-[minmax(0,1.65fr)_minmax(54px,0.75fr)_minmax(54px,0.75fr)_minmax(74px,0.9fr)] items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs font-bold">
          <div className="truncate">পণ্য</div>
          <div className="text-right">ক্রয়</div>
          <div className="text-right">বিক্রয়</div>
          <div className="text-right pr-4">লাভ / ক্ষতি</div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#B9B3A7]">কোনো বিক্রয় রেকর্ড পাওয়া যায়নি।</div>
        ) : (
          <div className="max-h-[62vh] overflow-y-auto divide-y divide-[#2F271B]">
            {filtered.map((entry) => {
              const inv = invoiceMap.get(entry.invoiceId);
              const isExpanded = expandedEntryId === entry.id;
              const unitProfit =
                entry.unitProfit ??
                roundMoney(entry.finalSellingPricePerUnit - entry.purchaseCostPerUnit);
              const isLoss = entry.grossProfit < 0;
              const thumbUrl =
                productImages.byId.get(entry.productId) ||
                (entry.productCode
                  ? productImages.byCode.get(entry.productCode.trim().toUpperCase())
                  : undefined);
              const payStatus = getPaymentStatusDisplay(inv, entry.status);

              return (
                <div
                  key={entry.id}
                  className={entry.status === 'cancelled' ? 'opacity-65' : ''}
                >
                  {/* Collapsed Compact Row (NO customer details visible by default) */}
                  <button
                    type="button"
                    onClick={() => toggleExpand(entry.id)}
                    aria-expanded={isExpanded}
                    className={`w-full min-h-[48px] px-2.5 sm:px-4 py-2 text-left grid grid-cols-[minmax(0,1.65fr)_minmax(54px,0.75fr)_minmax(54px,0.75fr)_minmax(74px,0.9fr)] items-center gap-1.5 sm:gap-3 transition ${
                      isExpanded ? 'bg-[#F0F7F3]' : 'bg-[#1C1C1C] hover:bg-[#181818] active:bg-[#F2F6F4]'
                    }`}
                  >
                    {/* Thumbnail + Product Name */}
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-md bg-[#181818] border border-[#332A1D] overflow-hidden shrink-0 flex items-center justify-center">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={entry.productName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-3.5 h-3.5 text-[#B9B3A7]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-[#F5F0E6] truncate">
                          {entry.productName}
                          {entry.quantity > 1 && (
                            <span className="font-mono-num text-[11px] font-bold text-[#D6B36A] ml-1">
                              ×{entry.quantity}
                            </span>
                          )}
                          {entry.status === 'cancelled' && (
                            <span className="text-[10px] font-bold text-[#F87171] ml-1">
                              (বাতিল)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Purchase Cost */}
                    <div className="text-right text-[11px] sm:text-xs font-medium text-[#D6CFC2] tabular-nums truncate">
                      {formatBDT(entry.totalPurchaseCost)}
                    </div>

                    {/* Final Selling Price */}
                    <div className="text-right text-[11px] sm:text-xs font-semibold text-[#F5F0E6] tabular-nums truncate">
                      {formatBDT(entry.totalSellingAmount)}
                    </div>

                    {/* Profit or Loss + Expand Indicator */}
                    <div className="flex items-center justify-end gap-1 tabular-nums">
                      <span
                        className={`text-[11px] sm:text-xs font-bold truncate ${
                          !isLoss ? 'text-[#68D391]' : 'text-[#F87171]'
                        }`}
                      >
                        {entry.grossProfit > 0 ? `+${formatBDT(entry.grossProfit)}` : formatBDT(entry.grossProfit)}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#D6B36A] shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#948D80] shrink-0" />
                      )}
                    </div>
                  </button>

                  {/* Expanded Sales Details Panel */}
                  {isExpanded && (
                    <div className="bg-[#111111] border-t border-[#332A1D] px-3 sm:px-5 py-3.5 space-y-3.5">
                      {/* Full Product Identity */}
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-[#1C1C1C] border border-[#332A1D] overflow-hidden shrink-0 flex items-center justify-center">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={entry.productName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-[#B9B3A7]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#F5F0E6] leading-snug">
                            {entry.productName}
                          </div>
                          <div className="text-xs text-[#B9B3A7] mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span>
                              কোড:{' '}
                              <strong className="font-mono-num text-[#D6B36A]">
                                {entry.productCode || 'N/A'}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              পরিমাণ: <strong className="tabular-nums">{entry.quantity}টি</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>বিক্রেতা: {entry.soldByName}</span>
                          </div>
                        </div>
                      </div>

                      {/* Unit & Total Financials Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-[#1C1C1C] rounded-xl border border-[#332A1D] p-3 text-xs tabular-nums">
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">ক্রয়মূল্য (একক)</div>
                          <div className="font-bold text-[#F5F0E6] mt-0.5">
                            {formatBDT(entry.purchaseCostPerUnit)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">চূড়ান্ত বিক্রয়মূল্য (একক)</div>
                          <div className="font-bold text-[#D6B36A] mt-0.5">
                            {formatBDT(entry.finalSellingPricePerUnit)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">
                            {unitProfit >= 0 ? 'একক লাভ' : 'একক ক্ষতি'}
                          </div>
                          <div
                            className={`font-bold mt-0.5 ${
                              unitProfit >= 0 ? 'text-[#68D391]' : 'text-[#F87171]'
                            }`}
                          >
                            {unitProfit > 0 ? `+${formatBDT(unitProfit)}` : formatBDT(unitProfit)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">মোট ক্রয়মূল্য</div>
                          <div className="font-bold text-[#F5F0E6] mt-0.5">
                            {formatBDT(entry.totalPurchaseCost)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">মোট বিক্রয়মূল্য</div>
                          <div className="font-bold text-[#D6B36A] mt-0.5">
                            {formatBDT(entry.totalSellingAmount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">
                            {!isLoss ? 'মোট লাভ' : 'মোট লোকসান'}
                          </div>
                          <div
                            className={`font-bold mt-0.5 ${
                              !isLoss ? 'text-[#68D391]' : 'text-[#F87171]'
                            }`}
                          >
                            {entry.grossProfit > 0
                              ? `+${formatBDT(entry.grossProfit)}`
                              : formatBDT(entry.grossProfit)}
                          </div>
                        </div>
                      </div>

                      {/* Linked Customer, Invoice & Payment Details */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-[#1C1C1C] rounded-xl border border-[#332A1D] p-3 text-xs">
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">কাস্টমারের নাম</div>
                          <div className="font-bold text-[#F5F0E6] mt-0.5">
                            {inv?.customerName || entry.customerName}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">মোবাইল নম্বর</div>
                          <div className="font-mono-num font-semibold text-[#F5F0E6] mt-0.5">
                            {inv?.customerPhone || entry.customerPhone || 'দেওয়া হয়নি'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">ইনভয়েস নম্বর</div>
                          <div className="font-mono-num font-bold text-[#D6B36A] mt-0.5">
                            {entry.invoiceNumber}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">বিক্রয়ের তারিখ ও সময়</div>
                          <div className="font-medium text-[#F5F0E6] mt-0.5">
                            {formatBanglaDate(entry.saleDate)} · {formatTime12h(entry.saleTime)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#B9B3A7]">পেমেন্ট স্ট্যাটাস</div>
                          <div className={`font-bold mt-0.5 ${payStatus.cls}`}>
                            {payStatus.label}
                          </div>
                        </div>
                        <div className="tabular-nums">
                          <div className="text-[11px] text-[#B9B3A7]">জমা ও বকেয়া</div>
                          <div className="mt-0.5 font-semibold text-[#F5F0E6]">
                            জমা:{' '}
                            <span className="text-[#68D391]">
                              {inv ? formatBDT(inv.totalPaid) : '—'}
                            </span>
                            {' · '}
                            বাকি:{' '}
                            <span className="text-[#F87171]">
                              {inv ? formatBDT(inv.dueAmount) : '—'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* View Original Customer Invoice Button */}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {entry.invoiceDiscount > 0 ? (
                          <span className="text-[11px] text-[#E8CC8A] font-medium tabular-nums">
                            ইনভয়েস ডিসকাউন্ট: {formatBDT(entry.invoiceDiscount)}
                          </span>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          disabled={!inv}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (inv) onSelectInvoice(inv);
                          }}
                          className="min-h-[44px] px-4 rounded-xl bg-[#1C1812] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#241E14] disabled:opacity-50 whitespace-nowrap"
                        >
                          <Eye className="w-4 h-4 text-[#D6B36A]" />
                          <span>ইনভয়েস দেখুন (View Invoice)</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
