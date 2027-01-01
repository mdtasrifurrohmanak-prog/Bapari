import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { BusinessSettings, Invoice, PaymentMethod } from '../types/business';
import { BENGALI_MONTHS, formatBanglaDate, getDhakaMonthYear, getMonthDateRange, toBengaliDigits } from '../utils/dhakaTime';
import { downloadBlob, downloadCsvFile, generateElementPdfBlob } from '../utils/exportPdfCsv';
import { formatBDT, PAYMENT_METHOD_META, PAYMENT_METHODS_LIST, roundMoney } from '../utils/money';
import { BRAND_DISPLAY_STYLE, FONT_FAMILY_SANS } from '../utils/typography';

interface MonthlyReportViewProps {
  invoices: Invoice[];
  settings: BusinessSettings;
  onSelectInvoice: (invoice: Invoice) => void;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  invoices,
  settings,
  onSelectInvoice,
}) => {
  const initial = getDhakaMonthYear();
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [exportingPdf, setExportingPdf] = useState(false);
  const pdfRef = useRef<HTMLDivElement>(null);

  const yearOptions = useMemo(() => {
    const set = new Set<number>([initial.year - 1, initial.year, initial.year + 1]);
    for (const inv of invoices) {
      const y = Number(inv.invoiceDate.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [invoices, initial.year]);

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const data = useMemo(() => {
    const monthAllInvoices = invoices.filter((inv) => inv.invoiceDate.startsWith(monthPrefix));
    const activeInvoices = monthAllInvoices.filter((inv) => inv.status !== 'cancelled');
    const cancelledCount = monthAllInvoices.filter((inv) => inv.status === 'cancelled').length;

    const totalMonthlySales = roundMoney(activeInvoices.reduce((s, inv) => s + inv.grandTotal, 0));
    const totalDiscounts = roundMoney(activeInvoices.reduce((s, inv) => s + inv.discount, 0));
    const totalOutstandingDues = roundMoney(activeInvoices.reduce((s, inv) => s + inv.dueAmount, 0));

    // Payments collected during this month (by paymentDate across ALL active invoices)
    let totalCollectedInMonth = 0;
    const methodTotals: Record<PaymentMethod, number> = {
      cash: 0,
      bkash: 0,
      nagad: 0,
      bank: 0,
      rocket: 0,
      other: 0,
    };

    const dailyMap = new Map<
      string,
      { date: string; invoiceCount: number; sales: number; collected: number; dueFromInvoices: number }
    >();

    const ensureDay = (dateStr: string) => {
      let entry = dailyMap.get(dateStr);
      if (!entry) {
        entry = { date: dateStr, invoiceCount: 0, sales: 0, collected: 0, dueFromInvoices: 0 };
        dailyMap.set(dateStr, entry);
      }
      return entry;
    };

    for (const inv of activeInvoices) {
      const d = ensureDay(inv.invoiceDate);
      d.invoiceCount += 1;
      d.sales = roundMoney(d.sales + inv.grandTotal);
      d.dueFromInvoices = roundMoney(d.dueFromInvoices + inv.dueAmount);
    }

    for (const inv of invoices) {
      if (inv.status === 'cancelled') continue;
      for (const p of inv.payments) {
        if (p.paymentDate.startsWith(monthPrefix)) {
          totalCollectedInMonth = roundMoney(totalCollectedInMonth + p.amount);
          methodTotals[p.method] = roundMoney(methodTotals[p.method] + p.amount);
          const d = ensureDay(p.paymentDate);
          d.collected = roundMoney(d.collected + p.amount);
        }
      }
    }

    const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const { daysInMonth } = getMonthDateRange(year, month);

    return {
      monthAllInvoices,
      activeInvoices,
      cancelledCount,
      totalMonthlySales,
      totalDiscounts,
      totalOutstandingDues,
      totalCollectedInMonth,
      methodTotals,
      dailyBreakdown,
      daysInMonth,
    };
  }, [invoices, monthPrefix, year, month]);

  const monthLabel = `${BENGALI_MONTHS[month - 1]} ${toBengaliDigits(year)}`;

  const handleExportPdf = async () => {
    if (!pdfRef.current) return;
    setExportingPdf(true);
    try {
      const blob = await generateElementPdfBlob(pdfRef.current);
      downloadBlob(blob, `bapari-monthly-${monthPrefix}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    const summaryRows: Array<Array<string | number>> = [
      ['Bapari Shop — মাসিক বিক্রয় রিপোর্ট', monthLabel],
      ['মোট ইনভয়েস বিক্রয় (৳)', data.totalMonthlySales],
      ['সক্রিয় ইনভয়েস সংখ্যা', data.activeInvoices.length],
      ['বাতিল ইনভয়েস সংখ্যা', data.cancelledCount],
      ['মাসে মোট আদায় (৳)', data.totalCollectedInMonth],
      ['মাসের ইনভয়েস থেকে বকেয়া (৳)', data.totalOutstandingDues],
      ['মোট ডিসকাউন্ট (৳)', data.totalDiscounts],
      [],
      ['দৈনিক সারসংক্ষেপ'],
      ['তারিখ', 'ইনভয়েস সংখ্যা', 'মোট বিক্রয় (৳)', 'মোট আদায় (৳)', 'নতুন বকেয়া (৳)'],
      ...data.dailyBreakdown.map((d) => [d.date, d.invoiceCount, d.sales, d.collected, d.dueFromInvoices]),
      [],
      ['মাসিক ইনভয়েস তালিকা'],
      ['ইনভয়েস নং', 'তারিখ', 'কাস্টমার', 'মোবাইল', 'সর্বমোট (৳)', 'জমা (৳)', 'বকেয়া (৳)', 'স্ট্যাটাস'],
      ...data.monthAllInvoices.map((inv) => [
        inv.invoiceNumber,
        inv.invoiceDate,
        inv.customerName,
        inv.customerPhone,
        inv.grandTotal,
        inv.totalPaid,
        inv.dueAmount,
        inv.status.toUpperCase(),
      ]),
    ];
    downloadCsvFile(summaryRows, `bapari-shoes-monthly-report-${monthPrefix}.csv`);
  };

  return (
    <div className="space-y-5">
      {/* Offscreen HEX-safe Monthly Report Printable Sheet for PDF Export */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{ position: 'fixed', left: '-9999px', top: 0, width: '794px', zIndex: -1 }}
      >
        <div
          ref={pdfRef}
          style={{
            width: '794px',
            backgroundColor: '#FFFFFF',
            color: '#202020',
            padding: '32px',
            fontFamily: FONT_FAMILY_SANS,
            boxSizing: 'border-box',
          }}
        >
          <div style={{ borderBottom: '2.5px solid #202020', paddingBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div>
              <h1 style={{ margin: 0, ...BRAND_DISPLAY_STYLE, fontSize: '22px', letterSpacing: '0.02em', color: '#202020' }}>{settings.shopName}</h1>
              <div style={{ fontSize: '12px', color: '#68645F', marginTop: '2px' }}>
                {settings.ownerName} {settings.phone ? `· ${settings.phone}` : ''}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, color: '#202020' }}>মাসিক বিক্রয় ও আদায় রিপোর্ট</div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#A93B26' }}>{monthLabel}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginTop: '18px' }}>
            <div style={{ padding: '12px', backgroundColor: '#F8F7F4', border: '1px solid #E5E1DA', borderRadius: '8px' }}>
              <div style={{ fontSize: '11px', color: '#68645F' }}>মোট মাসিক বিক্রয়</div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#202020', marginTop: '4px' }}>{formatBDT(data.totalMonthlySales)}</div>
            </div>
            <div style={{ padding: '12px', backgroundColor: '#F8F7F4', border: '1px solid #E5E1DA', borderRadius: '8px' }}>
              <div style={{ fontSize: '11px', color: '#68645F' }}>মাসে মোট আদায় (নগদ/ডিজিটাল)</div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#166534', marginTop: '4px' }}>{formatBDT(data.totalCollectedInMonth)}</div>
            </div>
            <div style={{ padding: '12px', backgroundColor: '#F8F7F4', border: '1px solid #E5E1DA', borderRadius: '8px' }}>
              <div style={{ fontSize: '11px', color: '#68645F' }}>মাসের ইনভয়েস থেকে বকেয়া</div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#B42318', marginTop: '4px' }}>{formatBDT(data.totalOutstandingDues)}</div>
            </div>
          </div>

          <div style={{ marginTop: '16px', fontSize: '12.5px', display: 'flex', gap: '20px', color: '#292929' }}>
            <span>সক্রিয় ইনভয়েস: <strong>{data.activeInvoices.length}টি</strong></span>
            <span>মোট ডিসকাউন্ট: <strong>{formatBDT(data.totalDiscounts)}</strong></span>
            <span>বাতিলকৃত: <strong>{data.cancelledCount}টি</strong></span>
          </div>

          <h3 style={{ marginTop: '20px', marginBottom: '8px', fontSize: '13.5px', color: '#202020' }}>দৈনিক বিক্রয় ও আদায় বিবরণী</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ backgroundColor: '#202020', color: '#FFFFFF' }}>
                <th style={{ padding: '7px 8px', textAlign: 'left' }}>তারিখ</th>
                <th style={{ padding: '7px 8px', textAlign: 'center' }}>ইনভয়েস</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>বিক্রয়</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>মোট আদায়</th>
                <th style={{ padding: '7px 8px', textAlign: 'right' }}>বকেয়া</th>
              </tr>
            </thead>
            <tbody>
              {data.dailyBreakdown.map((row) => (
                <tr key={row.date} style={{ borderBottom: '1px solid #E5E1DA' }}>
                  <td style={{ padding: '6px 8px' }}>{formatBanglaDate(row.date)}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'center' }}>{row.invoiceCount}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{formatBDT(row.sales)}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', color: '#166534', fontWeight: 700 }}>{formatBDT(row.collected)}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', color: '#B42318' }}>{formatBDT(row.dueFromInvoices)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Controls Header */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--theme-heading)]">মাসিক বিক্রয় রিপোর্ট</h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">{monthLabel}</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm font-semibold"
            >
              {BENGALI_MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>

            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm font-semibold font-mono-num"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)]"
            >
              <Download className="w-4 h-4" />
              <span>{exportingPdf ? 'তৈরি হচ্ছে...' : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg)]"
            >
              <FileSpreadsheet className="w-4 h-4 text-[var(--theme-heading)]" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4">
          <div className="text-xs text-[var(--theme-text-secondary)]">মাসের মোট ইনভয়েস বিক্রয়</div>
          <div className="text-xl font-bold text-[var(--theme-heading)] mt-1 tabular-nums">
            {formatBDT(data.totalMonthlySales)}
          </div>
          <div className="text-[11px] text-[var(--theme-text-secondary)] mt-1">
            সক্রিয় বিল: {data.activeInvoices.length}টি · বাতিল: {data.cancelledCount}টি
          </div>
        </div>

        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4">
          <div className="text-xs text-[var(--theme-text-secondary)]">এই মাসে মোট আদায়কৃত টাকা</div>
          <div className="text-xl font-bold text-[var(--theme-success)] mt-1 tabular-nums">
            {formatBDT(data.totalCollectedInMonth)}
          </div>
          <div className="text-[11px] text-[var(--theme-text-secondary)] mt-1">পেমেন্ট তারিখ অনুযায়ী প্রকৃত আদায়</div>
        </div>

        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4">
          <div className="text-xs text-[var(--theme-text-secondary)]">এই মাসের ইনভয়েস থেকে বকেয়া</div>
          <div className="text-xl font-bold text-[var(--theme-error)] mt-1 tabular-nums">
            {formatBDT(data.totalOutstandingDues)}
          </div>
          <div className="text-[11px] text-[var(--theme-text-secondary)] mt-1">মোট ডিসকাউন্ট: {formatBDT(data.totalDiscounts)}</div>
        </div>
      </div>

      {/* Method Breakdown */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4">
        <h3 className="text-xs font-bold text-[var(--theme-text-secondary)] mb-3">মাধ্যম অনুযায়ী মাসিক আদায়</h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {PAYMENT_METHODS_LIST.map((m) => (
            <div key={m} className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3">
              <div className="text-[11px] text-[var(--theme-text-secondary)]">{PAYMENT_METHOD_META[m].shortLabel}</div>
              <div className="text-sm font-bold text-[var(--theme-heading)] mt-1 tabular-nums">
                {formatBDT(data.methodTotals[m])}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Daily Breakdown Table */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--theme-border)]">
          <h3 className="text-sm font-bold text-[var(--theme-heading)]">দিনভিত্তিক বিক্রয় ও আদায়</h3>
        </div>
        {data.dailyBreakdown.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--theme-text-secondary)]">এই মাসে কোনো লেনদেন পাওয়া যায়নি।</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-[var(--theme-bg)] text-[var(--theme-text-secondary)] border-b border-[var(--theme-border)]">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">তারিখ</th>
                  <th className="px-3 py-2.5 text-center font-semibold">বিল</th>
                  <th className="px-3 py-2.5 text-right font-semibold">বিক্রয়</th>
                  <th className="px-3 py-2.5 text-right font-semibold">আদায়</th>
                  <th className="px-4 py-2.5 text-right font-semibold">বকেয়া</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--theme-bg-soft)]">
                {data.dailyBreakdown.map((row) => (
                  <tr key={row.date} className="hover:bg-[var(--theme-bg)]">
                    <td className="px-4 py-2.5 font-medium text-[var(--theme-heading)] whitespace-nowrap">
                      {formatBanglaDate(row.date)}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">{row.invoiceCount}</td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[var(--theme-heading)]">
                      {formatBDT(row.sales)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[var(--theme-success)]">
                      {formatBDT(row.collected)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[var(--theme-error)]">
                      {formatBDT(row.dueFromInvoices)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Monthly Invoices List */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--theme-border)]">
          <h3 className="text-sm font-bold text-[var(--theme-heading)]">
            এই মাসের সকল ইনভয়েস ({data.monthAllInvoices.length})
          </h3>
        </div>
        {data.monthAllInvoices.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--theme-text-secondary)]">এই মাসে কোনো ইনভয়েস নেই।</div>
        ) : (
          <div className="divide-y divide-[var(--theme-bg-soft)]">
            {data.monthAllInvoices.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => onSelectInvoice(inv)}
                className="w-full px-4 py-3 text-left hover:bg-[var(--theme-bg)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--theme-heading)] truncate">{inv.customerName}</div>
                  <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                    <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{inv.invoiceNumber}</span>
                    {' · '}
                    <span>{formatBanglaDate(inv.invoiceDate)}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      inv.status === 'cancelled' ? 'text-slate-400 line-through' : ''
                    }`}
                  >
                    {formatBDT(inv.grandTotal)}
                  </div>
                  <div className="text-[11px] tabular-nums text-[var(--theme-text-secondary)]">
                    {inv.status === 'cancelled' ? 'বাতিল (VOID)' : `জমা ${formatBDT(inv.totalPaid)}`}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
