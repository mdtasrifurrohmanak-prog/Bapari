import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Invoice, PaymentMethod } from '../types/business';
import { addDaysToDateString, formatBanglaDate, getDhakaDateString } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META, PAYMENT_METHODS_LIST, roundMoney } from '../utils/money';

interface DailyReportViewProps {
  invoices: Invoice[];
  onSelectInvoice: (invoice: Invoice) => void;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({ invoices, onSelectInvoice }) => {
  const todayDhaka = getDhakaDateString();
  const [selectedDate, setSelectedDate] = useState(todayDhaka);
  const [activeTab, setActiveTab] = useState<'invoices' | 'collections'>('invoices');

  const report = useMemo(() => {
    const dayAllInvoices = invoices.filter((inv) => inv.invoiceDate === selectedDate);
    const activeDayInvoices = dayAllInvoices.filter((inv) => inv.status !== 'cancelled');
    const cancelledCount = dayAllInvoices.filter((inv) => inv.status === 'cancelled').length;

    const totalInvoicedSales = roundMoney(activeDayInvoices.reduce((s, inv) => s + inv.grandTotal, 0));
    const totalDiscounts = roundMoney(activeDayInvoices.reduce((s, inv) => s + inv.discount, 0));
    const totalOutstandingFromDay = roundMoney(activeDayInvoices.reduce((s, inv) => s + inv.dueAmount, 0));

    // Payments received ON selectedDate (by paymentDate across ALL active invoices)
    const collectionsOnDate: Array<{
      invoice: Invoice;
      amount: number;
      method: PaymentMethod;
      reference?: string;
      paymentId: string;
    }> = [];

    const methodTotals: Record<PaymentMethod, number> = {
      cash: 0,
      bkash: 0,
      nagad: 0,
      bank: 0,
      rocket: 0,
      other: 0,
    };

    for (const inv of invoices) {
      if (inv.status === 'cancelled') continue;
      for (const p of inv.payments) {
        if (p.paymentDate === selectedDate) {
          collectionsOnDate.push({
            invoice: inv,
            amount: p.amount,
            method: p.method,
            reference: p.reference,
            paymentId: p.id,
          });
          methodTotals[p.method] = roundMoney(methodTotals[p.method] + p.amount);
        }
      }
    }

    const totalPaymentsReceived = roundMoney(collectionsOnDate.reduce((s, c) => s + c.amount, 0));

    return {
      dayAllInvoices,
      activeCount: activeDayInvoices.length,
      cancelledCount,
      totalInvoicedSales,
      totalDiscounts,
      totalOutstandingFromDay,
      totalPaymentsReceived,
      collectionsOnDate,
      methodTotals,
    };
  }, [invoices, selectedDate]);

  return (
    <div className="space-y-5">
      {/* Date Selector Bar */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#F5F0E6]">দৈনিক বিক্রয় ও আদায় রিপোর্ট</h2>
          <p className="text-xs text-[#B9B3A7] mt-0.5">{formatBanglaDate(selectedDate)}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateString(d, -1))}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#4A3A24] hover:bg-[#242424]"
            aria-label="আগের দিন"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm font-semibold text-[#F5F0E6]"
          />

          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateString(d, 1))}
            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#4A3A24] hover:bg-[#242424]"
            aria-label="পরের দিন"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {selectedDate !== todayDhaka && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayDhaka)}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#1C1812] text-white text-xs font-bold"
            >
              আজ
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4">
          <div className="text-xs text-[#B9B3A7]">মোট ইনভয়েস বিক্রয়</div>
          <div className="text-xl font-bold text-[#D6B36A] mt-1 tabular-nums">
            {formatBDT(report.totalInvoicedSales)}
          </div>
          <div className="text-[11px] text-[#B9B3A7] mt-1">সক্রিয় চালান: {report.activeCount}টি</div>
        </div>

        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4">
          <div className="text-xs text-[#B9B3A7]">ঐ তারিখে মোট আদায়</div>
          <div className="text-xl font-bold text-[#68D391] mt-1 tabular-nums">
            {formatBDT(report.totalPaymentsReceived)}
          </div>
          <div className="text-[11px] text-[#B9B3A7] mt-1">পুরনো বকেয়া আদায়সহ</div>
        </div>

        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4">
          <div className="text-xs text-[#B9B3A7]">ঐ তারিখের বিল থেকে বকেয়া</div>
          <div className="text-xl font-bold text-[#F87171] mt-1 tabular-nums">
            {formatBDT(report.totalOutstandingFromDay)}
          </div>
          <div className="text-[11px] text-[#B9B3A7] mt-1">অপরিশোধিত অংশ</div>
        </div>

        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4">
          <div className="text-xs text-[#B9B3A7]">মোট ছাড় (ডিসকাউন্ট)</div>
          <div className="text-lg font-bold text-[#E8CC8A] mt-1 tabular-nums">
            {formatBDT(report.totalDiscounts)}
          </div>
        </div>

        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4">
          <div className="text-xs text-[#B9B3A7]">বাতিলকৃত চালান (VOID)</div>
          <div className="text-lg font-bold text-[#B9B3A7] mt-1 tabular-nums">
            {report.cancelledCount}টি
          </div>
        </div>

        <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 col-span-2 lg:col-span-1">
          <div className="text-xs font-semibold text-[#B9B3A7] mb-1.5">মাধ্যম অনুযায়ী আদায়</div>
          <div className="space-y-1 text-xs">
            {PAYMENT_METHODS_LIST.map((m) => (
              <div key={m} className="flex justify-between">
                <span className="text-[#B9B3A7]">{PAYMENT_METHOD_META[m].shortLabel}</span>
                <strong className="tabular-nums text-[#F5F0E6]">{formatBDT(report.methodTotals[m])}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs: Invoices created on date vs Payments received on date */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] overflow-hidden">
        <div className="p-2 border-b border-[#332A1D] flex gap-1.5 bg-[#181818]">
          <button
            type="button"
            onClick={() => setActiveTab('invoices')}
            className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold transition ${
              activeTab === 'invoices' ? 'bg-[#1C1812] text-white' : 'text-[#B9B3A7]'
            }`}
          >
            ঐ তারিখের ইনভয়েস ({report.dayAllInvoices.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('collections')}
            className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold transition ${
              activeTab === 'collections' ? 'bg-[#1C1812] text-white' : 'text-[#B9B3A7]'
            }`}
          >
            ঐ তারিখের পেমেন্ট আদায় ({report.collectionsOnDate.length})
          </button>
        </div>

        {activeTab === 'invoices' ? (
          report.dayAllInvoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#B9B3A7]">
              এই তারিখে কোনো ইনভয়েস তৈরি হয়নি।
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F3]">
              {report.dayAllInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[#242424] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#F5F0E6] truncate">{inv.customerName}</div>
                    <div className="text-xs text-[#B9B3A7] mt-0.5">
                      <span className="font-mono-num font-semibold text-[#D6B36A]">{inv.invoiceNumber}</span>
                      {' · '}
                      <span>
                        {inv.status === 'paid'
                          ? 'PAID'
                          : inv.status === 'partial'
                          ? 'PARTIAL PAID'
                          : inv.status === 'unpaid'
                          ? 'UNPAID'
                          : 'CANCELLED'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        inv.status === 'cancelled' ? 'text-[#948D80] line-through' : ''
                      }`}
                    >
                      {formatBDT(inv.grandTotal)}
                    </div>
                    {inv.status === 'cancelled' ? (
                      <div className="text-[11px] font-semibold text-[#B9B3A7]">বাতিল (VOID)</div>
                    ) : (
                      inv.dueAmount > 0 && (
                        <div className="text-[11px] font-semibold text-[#F87171] tabular-nums">
                          বাকি {formatBDT(inv.dueAmount)}
                        </div>
                      )
                    )}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : report.collectionsOnDate.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#B9B3A7]">
            এই তারিখে কোনো পেমেন্ট জমা হয়নি।
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F3]">
            {report.collectionsOnDate.map((c) => (
              <button
                key={c.paymentId}
                type="button"
                onClick={() => onSelectInvoice(c.invoice)}
                className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-[#242424] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#F5F0E6] truncate">{c.invoice.customerName}</div>
                  <div className="text-xs text-[#B9B3A7] mt-0.5">
                    <span className="font-mono-num font-semibold text-[#D6B36A]">{c.invoice.invoiceNumber}</span>
                    {' · '}
                    <span>{PAYMENT_METHOD_META[c.method].labelBn}</span>
                    {c.reference && ` · ${c.reference}`}
                  </div>
                </div>
                <div className="text-sm font-bold text-[#68D391] tabular-nums shrink-0">
                  +{formatBDT(c.amount)}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
