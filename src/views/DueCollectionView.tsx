import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, Wallet } from 'lucide-react';
import { PaymentModal, type PaymentSubmitEntry } from '../components/PaymentModal';
import type { Invoice } from '../types/business';
import { formatBanglaDate } from '../utils/dhakaTime';
import { formatBDT, roundMoney } from '../utils/money';

interface DueCollectionViewProps {
  invoices: Invoice[];
  isOwner?: boolean;
  onSelectInvoice: (invoice: Invoice) => void;
  onAddPayments: (
    invoiceId: string,
    entries: PaymentSubmitEntry[],
    allowAdvance: boolean
  ) => Promise<void>;
}

export const DueCollectionView: React.FC<DueCollectionViewProps> = ({
  invoices,
  isOwner = false,
  onSelectInvoice,
  onAddPayments,
}) => {
  const [search, setSearch] = useState('');
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [toast, setToast] = useState('');

  const dueInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => inv.status !== 'cancelled' && inv.dueAmount > 0)
      .filter((inv) => {
        if (!q) return true;
        return (
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerPhone.toLowerCase().includes(q) ||
          inv.invoiceNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dueAmount - a.dueAmount);
  }, [invoices, search]);

  const totalDueSum = useMemo(
    () => roundMoney(dueInvoices.reduce((s, inv) => s + inv.dueAmount, 0)),
    [dueInvoices]
  );

  return (
    <div className="space-y-4">
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-bold text-[var(--theme-heading)]">বকেয়া আদায় (Due Collection)</h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
              মোট বকেয়া ইনভয়েস: {dueInvoices.length}টি
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">মোট পাওনা টাকা</div>
            <div className="text-xl font-bold text-[var(--theme-error)] tabular-nums">{formatBDT(totalDueSum)}</div>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="কাস্টমারের নাম, মোবাইল বা ইনভয়েস নম্বর লিখুন..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] pl-10 pr-4 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
          />
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-4 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
        {dueInvoices.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-bold text-[var(--theme-success)]">কোনো বকেয়া নেই!</p>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-1">সকল সক্রিয় ইনভয়েসের টাকা সম্পূর্ণ আদায় হয়েছে।</p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--theme-bg-soft)]">
            {dueInvoices.map((inv) => (
              <div
                key={inv.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[var(--theme-bg)]"
              >
                <button
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-sm font-bold text-[var(--theme-heading)] truncate">{inv.customerName}</div>
                  <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{inv.invoiceNumber}</span>
                    {inv.customerPhone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{inv.customerPhone}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatBanglaDate(inv.invoiceDate)}</span>
                  </div>
                  <div className="text-xs text-[var(--theme-text-secondary)] mt-1 tabular-nums">
                    মোট বিল {formatBDT(inv.grandTotal)} · জমা {formatBDT(inv.totalPaid)}
                  </div>
                </button>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <div className="text-[11px] text-[var(--theme-text-secondary)]">বকেয়া</div>
                    <div className="text-base font-bold text-[var(--theme-error)] tabular-nums">
                      {formatBDT(inv.dueAmount)}
                    </div>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setPayingInvoice(inv)}
                      className="min-h-[42px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)] whitespace-nowrap"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>Payment Update</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {isOwner && payingInvoice && (
        <PaymentModal
          invoice={payingInvoice}
          onClose={() => setPayingInvoice(null)}
          onSubmit={async (entries, allowAdvance) => {
            await onAddPayments(payingInvoice.id, entries, allowAdvance);
            setToast(`${payingInvoice.invoiceNumber}-এর পেমেন্ট সফলভাবে যুক্ত হয়েছে।`);
            setTimeout(() => setToast(''), 3500);
          }}
        />
      )}
    </div>
  );
};
