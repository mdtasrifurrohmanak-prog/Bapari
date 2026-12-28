import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Filter,
  Search,
  Square,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { Invoice, InvoiceStatus } from '../types/business';
import { BENGALI_MONTHS, formatBanglaDate } from '../utils/dhakaTime';
import { filterSelectableIds } from '../utils/invoiceTrash';
import { formatBDT } from '../utils/money';

interface AllInvoicesViewProps {
  invoices: Invoice[];
  isOwner?: boolean;
  onSelectInvoice: (invoice: Invoice) => void;
  onPrintLabel?: (invoice: Invoice) => void;
  onBulkDeleteCancelled?: (
    invoiceIds: string[]
  ) => Promise<{ deletedCount: number; skippedCount: number }>;
}

const LONG_PRESS_MS = 420;

export const AllInvoicesView: React.FC<AllInvoicesViewProps> = ({
  invoices,
  isOwner = false,
  onSelectInvoice,
  onPrintLabel,
  onBulkDeleteCancelled,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [dateMode, setDateMode] = useState<'all' | 'specific' | 'range' | 'month' | 'year'>('all');
  const [specificDate, setSpecificDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');

  // Multi-select bulk delete state (STRICTLY for cancelled tab & Owner only)
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  const canBulkDelete = Boolean(isOwner && onBulkDeleteCancelled && statusFilter === 'cancelled');

  useEffect(() => {
    if (statusFilter !== 'cancelled') {
      setMultiSelectMode(false);
      setSelectedIds([]);
      setConfirmOpen(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) {
        window.clearTimeout(pressTimerRef.current);
      }
    };
  }, []);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const inv of invoices) {
      years.add(inv.invoiceDate.slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (q) {
        const hit =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerPhone.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;

      if (dateMode === 'specific' && specificDate && inv.invoiceDate !== specificDate) return false;
      if (dateMode === 'range') {
        if (fromDate && inv.invoiceDate < fromDate) return false;
        if (toDate && inv.invoiceDate > toDate) return false;
      }
      if (dateMode === 'month' && selectedMonth) {
        if (selectedYear && inv.invoiceDate.slice(0, 7) !== `${selectedYear}-${selectedMonth}`) return false;
        if (!selectedYear && inv.invoiceDate.slice(5, 7) !== selectedMonth) return false;
      }
      if (dateMode === 'year' && selectedYear && !inv.invoiceDate.startsWith(selectedYear)) {
        return false;
      }

      return true;
    });
  }, [invoices, search, statusFilter, dateMode, specificDate, fromDate, toDate, selectedMonth, selectedYear]);

  const cancelledFilteredIds = useMemo(
    () => filtered.filter((inv) => inv.status === 'cancelled').map((inv) => inv.id),
    [filtered]
  );

  const cancelledIdSet = useMemo(() => new Set(cancelledFilteredIds), [cancelledFilteredIds]);

  const validSelectedIds = useMemo(
    () => filterSelectableIds(selectedIds, cancelledIdSet),
    [selectedIds, cancelledIdSet]
  );

  const allSelected =
    cancelledFilteredIds.length > 0 && validSelectedIds.length === cancelledFilteredIds.length;

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setDateMode('all');
    setSpecificDate('');
    setFromDate('');
    setToDate('');
    setSelectedMonth('');
    setSelectedYear('');
  };

  const toggleSelectId = (id: string) => {
    if (!cancelledIdSet.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cancelledFilteredIds);
    }
  };

  const exitMultiSelect = () => {
    setMultiSelectMode(false);
    setSelectedIds([]);
    setConfirmOpen(false);
  };

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const startLongPress = (inv: Invoice) => {
    if (!canBulkDelete || inv.status !== 'cancelled') return;
    longPressedRef.current = false;
    clearPressTimer();
    pressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      setMultiSelectMode(true);
      setSelectedIds((prev) => (prev.includes(inv.id) ? prev : [...prev, inv.id]));
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore vibration error
        }
      }
    }, LONG_PRESS_MS);
  };

  const handleConfirmDelete = async () => {
    if (!onBulkDeleteCancelled || validSelectedIds.length === 0 || deleting) return;
    setDeleting(true);
    setDeleteFeedback(null);
    try {
      const result = await onBulkDeleteCancelled(validSelectedIds);
      exitMultiSelect();
      setDeleteFeedback({
        type: 'ok',
        msg:
          result.skippedCount > 0
            ? `${result.deletedCount}টি বাতিলকৃত ইনভয়েস স্থায়ীভাবে মুছে ফেলা হয়েছে (${result.skippedCount}টি বাদ দেওয়া হয়েছে)। স্টক, অর্ডার ও হিসাব সম্পূর্ণ অপরিবর্তিত রয়েছে।`
            : `${result.deletedCount}টি বাতিলকৃত ইনভয়েস স্থায়ীভাবে মুছে ফেলা হয়েছে। স্টক, অর্ডার ও হিসাব সম্পূর্ণ অপরিবর্তিত রয়েছে।`,
      });
    } catch (err) {
      setDeleteFeedback({
        type: 'err',
        msg:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'বাতিলকৃত ইনভয়েস মুছে ফেলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#0F1F17]">সব ইনভয়েস ({filtered.length})</h2>
          {(search || statusFilter !== 'all' || dateMode !== 'all') && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-rose-600 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>ফিল্টার মুছুন</span>
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[#52665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="ইনভয়েস নম্বর, কাস্টমারের নাম বা মোবাইল নম্বর দিয়ে খুঁজুন..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] pl-10 pr-4 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
          />
        </div>

        {/* Status Filter Segmented Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'all', label: 'সবগুলো' },
            { id: 'paid', label: 'PAID' },
            { id: 'partial', label: 'PARTIAL PAID' },
            { id: 'unpaid', label: 'UNPAID' },
            { id: 'cancelled', label: 'বাতিলকৃত' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id as 'all' | InvoiceStatus);
                setDeleteFeedback(null);
              }}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-[#0D3B26] text-white'
                  : 'bg-[#F0F4F1] text-[#52665C] hover:text-[#0F1F17]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Cancelled Bulk Delete Helper / Action Bar */}
        {canBulkDelete && cancelledFilteredIds.length > 0 && (
          <div className="pt-2 border-t border-[#F1F5F3]">
            {!multiSelectMode ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAFBFB] border border-[#DCE5DF] px-3 py-2 text-xs text-[#52665C]">
                <span>
                  একসঙ্গে একাধিক বাতিল ইনভয়েস মুছতে যেকোনোটিতে <strong>দীর্ঘক্ষণ চাপ দিন</strong> বা ডানপাশের বাটনে ক্লিক করুন।
                </span>
                <button
                  type="button"
                  onClick={() => setMultiSelectMode(true)}
                  className="min-h-[34px] px-3 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>একাধিক সিলেক্ট</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="min-h-[34px] px-3 rounded-lg bg-white border border-rose-200 text-rose-900 font-bold inline-flex items-center gap-1.5"
                  >
                    {allSelected ? (
                      <CheckSquare className="w-3.5 h-3.5 text-rose-700" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-rose-600" />
                    )}
                    <span>{allSelected ? 'সব আনসিলেক্ট' : 'সব সিলেক্ট করুন'}</span>
                  </button>
                  <span className="font-bold text-rose-900 font-mono-num">
                    নির্বাচিত: {validSelectedIds.length} / {cancelledFilteredIds.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={exitMultiSelect}
                    className="min-h-[34px] px-3 rounded-lg bg-white border border-[#CBD5E1] text-[#52665C] font-bold"
                  >
                    বাতিল
                  </button>
                  <button
                    type="button"
                    disabled={validSelectedIds.length === 0}
                    onClick={() => setConfirmOpen(true)}
                    className="min-h-[34px] px-3.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>স্থায়ীভাবে মুছুন ({validSelectedIds.length})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {deleteFeedback && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              deleteFeedback.type === 'ok'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {deleteFeedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{deleteFeedback.msg}</span>
          </div>
        )}

        {/* Date Filter Mode */}
        <div className="pt-2 border-t border-[#F1F5F3] space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#52665C]">
              <Filter className="w-3.5 h-3.5" /> তারিখ ফিল্টার:
            </span>
            <select
              value={dateMode}
              onChange={(e) => setDateMode(e.target.value as typeof dateMode)}
              className="min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F1F17]"
            >
              <option value="all">সকল তারিখ</option>
              <option value="specific">নির্দিষ্ট তারিখ</option>
              <option value="range">তারিখের রেঞ্জ</option>
              <option value="month">মাস অনুযায়ী</option>
              <option value="year">বছর অনুযায়ী</option>
            </select>
          </div>

          {dateMode === 'specific' && (
            <input
              type="date"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
              className="w-full sm:w-auto min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
            />
          )}

          {dateMode === 'range' && (
            <div className="grid grid-cols-2 gap-2 sm:max-w-md">
              <div>
                <label className="block text-[11px] text-[#52665C] mb-1">শুরু</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#52665C] mb-1">শেষ</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-xs"
                />
              </div>
            </div>
          )}

          {dateMode === 'month' && (
            <div className="grid grid-cols-2 gap-2 sm:max-w-md">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs"
              >
                <option value="">মাস নির্বাচন করুন</option>
                {BENGALI_MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1).padStart(2, '0')}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs"
              >
                <option value="">সকল বছর</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {dateMode === 'year' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs"
            >
              <option value="">বছর নির্বাচন করুন</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Invoice List */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#52665C]">
            কোনো ইনভয়েস পাওয়া যায়নি।
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F3]">
            {filtered.map((inv) => {
              const statusLabel =
                inv.status === 'paid'
                  ? '✓ PAID'
                  : inv.status === 'partial'
                  ? 'PARTIAL PAID'
                  : inv.status === 'unpaid'
                  ? 'UNPAID'
                  : 'CANCELLED';
              const statusColor =
                inv.status === 'paid'
                  ? 'text-[#15803D]'
                  : inv.status === 'partial'
                  ? 'text-[#B45309]'
                  : inv.status === 'unpaid'
                  ? 'text-[#B91C1C]'
                  : 'text-slate-500';
              const isSelected = multiSelectMode && validSelectedIds.includes(inv.id);

              return (
                <div
                  key={inv.id}
                  onPointerDown={() => startLongPress(inv)}
                  onPointerUp={clearPressTimer}
                  onPointerCancel={clearPressTimer}
                  onPointerLeave={clearPressTimer}
                  className={`px-4 sm:px-5 py-3.5 transition flex items-center justify-between gap-3 select-none ${
                    isSelected ? 'bg-rose-50/70' : 'hover:bg-[#F7F9F8]'
                  }`}
                >
                  {canBulkDelete && multiSelectMode && inv.status === 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => toggleSelectId(inv.id)}
                      aria-label={isSelected ? 'সিলেকশন বাদ দিন' : 'সিলেক্ট করুন'}
                      className="shrink-0 p-1 rounded-lg hover:bg-rose-100 transition"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-5 h-5 text-rose-700" />
                      ) : (
                        <Square className="w-5 h-5 text-[#94A3B8]" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (longPressedRef.current) {
                        longPressedRef.current = false;
                        return;
                      }
                      if (canBulkDelete && multiSelectMode && inv.status === 'cancelled') {
                        toggleSelectId(inv.id);
                        return;
                      }
                      onSelectInvoice(inv);
                    }}
                    className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#0F1F17] truncate">{inv.customerName}</span>
                        {inv.customerPhone && (
                          <span className="text-xs text-[#52665C] font-mono-num hidden sm:inline">
                            · {inv.customerPhone}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#52665C] mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono-num font-semibold text-[#0D3B26]">{inv.invoiceNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBanglaDate(inv.invoiceDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-bold ${statusColor}`}>{statusLabel}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          inv.status === 'cancelled' ? 'text-slate-400 line-through' : 'text-[#0F1F17]'
                        }`}
                      >
                        {formatBDT(inv.grandTotal)}
                      </div>
                      <div className="text-[11px] tabular-nums text-[#52665C]">
                        {inv.status === 'cancelled' ? (
                          <span className="text-rose-700 font-semibold">বাতিল (VOID)</span>
                        ) : (
                          <>
                            জমা {formatBDT(inv.totalPaid)}
                            {inv.dueAmount > 0 && (
                              <span className="text-[#B91C1C] font-semibold"> · বাকি {formatBDT(inv.dueAmount)}</span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                  {onPrintLabel && inv.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onPrintLabel(inv)}
                      title="Print Shipping Label"
                      aria-label="Print Shipping Label"
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#0D3B26]/25 bg-[#E7F4EC] hover:bg-[#D8EDE1] text-[#0D3B26] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Label</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Permanent Delete Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !deleting && setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold">
                  বাতিলকৃত ইনভয়েস স্থায়ীভাবে মুছুন
                </h3>
                <p className="text-[11px] text-rose-100 font-mono-num">
                  নির্বাচিত: {validSelectedIds.length}টি ইনভয়েস
                </p>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-[#374151]">
              <p className="leading-relaxed">
                আপনি কি নিশ্চিত যে নির্বাচিত <strong>{validSelectedIds.length}টি বাতিলকৃত ইনভয়েস</strong> ডাটাবেস থেকে স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="rounded-xl bg-[#F3F8F5] border border-[#CBE0D3] p-3 text-xs text-[#0D3B26]">
                <strong>নিরাপত্তা নিশ্চয়তা:</strong> এতে কোনো প্রোডাক্টের স্টক, অর্ডার, পেমেন্ট বা লাভ-ক্ষতির হিসাব পরিবর্তন হবে না।
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmOpen(false)}
                  className="min-h-[42px] rounded-xl bg-[#EEF2EF] text-[#0F1F17] text-xs font-bold hover:bg-[#E2E8E4]"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="min-h-[42px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deleting ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
