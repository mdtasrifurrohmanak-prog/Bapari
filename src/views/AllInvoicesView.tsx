import React, { useMemo, useState } from 'react';
import { Filter, Search, Trash2, Truck, X } from 'lucide-react';
import type { Invoice, InvoiceStatus } from '../types/business';
import { BENGALI_MONTHS, formatBanglaDate } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';

interface AllInvoicesViewProps {
  invoices: Invoice[];
  onSelectInvoice: (invoice: Invoice) => void;
  onPrintLabel?: (invoice: Invoice) => void;
  onArchiveInvoice?: (invoice: Invoice) => void;
}

export const AllInvoicesView: React.FC<AllInvoicesViewProps> = ({
  invoices,
  onSelectInvoice,
  onPrintLabel,
  onArchiveInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [dateMode, setDateMode] = useState<'all' | 'specific' | 'range' | 'month' | 'year'>('all');
  const [specificDate, setSpecificDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');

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
        // selectedMonth format YYYY-MM or MM
        if (selectedYear && inv.invoiceDate.slice(0, 7) !== `${selectedYear}-${selectedMonth}`) return false;
        if (!selectedYear && inv.invoiceDate.slice(5, 7) !== selectedMonth) return false;
      }
      if (dateMode === 'year' && selectedYear && !inv.invoiceDate.startsWith(selectedYear)) {
        return false;
      }

      return true;
    });
  }, [invoices, search, statusFilter, dateMode, specificDate, fromDate, toDate, selectedMonth, selectedYear]);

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
              onClick={() => setStatusFilter(tab.id as 'all' | InvoiceStatus)}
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

              return (
                <div
                  key={inv.id}
                  className="px-4 sm:px-5 py-3.5 hover:bg-[#F7F9F8] transition flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectInvoice(inv)}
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
                  {onArchiveInvoice && (
                    <button
                      type="button"
                      onClick={() => onArchiveInvoice(inv)}
                      title="Trash / Archive"
                      aria-label="Trash / Archive"
                      className="min-h-[36px] px-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
