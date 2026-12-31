import React, { useRef, useState } from 'react';
import { AlertTriangle, Clock, Plus, Trash2, X } from 'lucide-react';
import type { Invoice, PaymentMethod } from '../types/business';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META, PAYMENT_METHODS_LIST, roundMoney, toPaisa } from '../utils/money';

interface PaymentDraftRow {
  key: string;
  method: PaymentMethod;
  amount: string;
  paymentDate: string;
  reference: string;
  note: string;
}

export interface PaymentSubmitEntry {
  amount: number;
  method: PaymentMethod;
  paymentDate: string;
  reference?: string;
  note?: string;
}

interface PaymentModalProps {
  invoice: Invoice;
  onClose: () => void;
  onSubmit: (entries: PaymentSubmitEntry[], allowAdvance: boolean) => Promise<void>;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({ invoice, onClose, onSubmit }) => {
  const todayDhaka = getDhakaDateString();
  const currentTimeDhaka = getDhakaTimeString();
  const submitLockRef = useRef(false);
  const [rows, setRows] = useState<PaymentDraftRow[]>([
    {
      key: 'row-1',
      method: 'cash',
      amount: invoice.dueAmount > 0 ? String(invoice.dueAmount) : '',
      paymentDate: todayDhaka,
      reference: '',
      note: '',
    },
  ]);
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const totalEntering = roundMoney(
    rows.reduce((sum, r) => {
      const n = parseFloat(r.amount);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0)
  );

  const remainingAfter = Math.max(0, roundMoney(invoice.dueAmount - totalEntering));
  const isOverpaying = toPaisa(totalEntering) > toPaisa(invoice.dueAmount);

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        method: 'bkash',
        amount: '',
        paymentDate: todayDhaka,
        reference: '',
        note: '',
      },
    ]);
  };

  const handleRemoveRow = (key: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.key !== key));
  };

  const handleChangeRow = (key: string, patch: Partial<PaymentDraftRow>) => {
    setError('');
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setError('');

    const validEntries: PaymentSubmitEntry[] = rows
      .map((r) => ({
        amount: roundMoney(parseFloat(r.amount)),
        method: r.method,
        paymentDate: r.paymentDate || todayDhaka,
        reference: r.reference.trim() || undefined,
        note: r.note.trim() || undefined,
      }))
      .filter((r) => Number.isFinite(r.amount) && r.amount > 0);

    if (validEntries.length === 0) {
      setError('কমপক্ষে একটি পেমেন্টের সঠিক পরিমাণ লিখুন।');
      return;
    }

    if (isOverpaying && !allowAdvance) {
      setError(`মোট বকেয়া ${formatBDT(invoice.dueAmount)}-এর বেশি টাকা নেওয়া যাবে না। অগ্রিম নিতে চাইলে নিচের অপশনটি চালু করুন।`);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(validEntries, allowAdvance);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পেমেন্ট সেভ করা যায়নি।');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#1C1C1C] shadow-2xl border border-[#332A1D] max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#332A1D]">
          <div>
            <h3 className="text-base font-bold text-[#F5F0E6]">পেমেন্ট আপডেট (Payment Update)</h3>
            <p className="text-xs text-[#B9B3A7] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="font-mono-num font-semibold text-[#D6B36A]">{invoice.invoiceNumber}</span>
              <span>· {invoice.customerName}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#B9B3A7] hover:bg-[#242424]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#111111] p-3 border border-[#332A1D] text-center">
            <div>
              <div className="text-[11px] text-[#B9B3A7]">মোট বিল</div>
              <div className="text-sm font-bold text-[#F5F0E6] tabular-nums">{formatBDT(invoice.grandTotal)}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#B9B3A7]">মোট জমা</div>
              <div className="text-sm font-bold text-[#68D391] tabular-nums">{formatBDT(invoice.totalPaid)}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#B9B3A7]">বর্তমান বকেয়া</div>
              <div className="text-sm font-bold text-[#F87171] tabular-nums">{formatBDT(invoice.dueAmount)}</div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#B9B3A7] bg-[#181818] border border-[#332A1D] rounded-xl px-3 py-2">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#D6B36A]" />
              <span>অটো তারিখ ও সময় (Asia/Dhaka)</span>
            </span>
            <span className="font-mono-num font-bold text-[#F5F0E6]">
              {todayDhaka} · {currentTimeDhaka}
            </span>
          </div>

          {/* Payment Method Rows */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F5F0E6]">পেমেন্ট মাধ্যম ও পরিমাণ</span>
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D6B36A] hover:text-[#E8CC8A] min-h-[36px] px-2.5 rounded-lg bg-[#D6B36A]/8"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>আরও মাধ্যম যোগ</span>
              </button>
            </div>

            {rows.map((row, idx) => (
              <div key={row.key} className="p-3.5 rounded-xl border border-[#332A1D] bg-[#181818] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#B9B3A7]">পেমেন্ট #{idx + 1}</span>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.key)}
                      className="text-xs text-[#F87171] hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>বাদ দিন</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#B9B3A7] mb-1">পেমেন্ট মাধ্যম</label>
                    <select
                      value={row.method}
                      onChange={(e) => handleChangeRow(row.key, { method: e.target.value as PaymentMethod })}
                      className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-medium text-[#F5F0E6] focus:outline-none focus:border-[#D6B36A]"
                    >
                      {PAYMENT_METHODS_LIST.map((m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_META[m].labelBn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#B9B3A7] mb-1">প্রাপ্ত টাকার পরিমাণ (৳)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="০"
                      value={row.amount}
                      onChange={(e) => handleChangeRow(row.key, { amount: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-bold text-[#F5F0E6] tabular-nums focus:outline-none focus:border-[#D6B36A]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#B9B3A7] mb-1">পেমেন্টের তারিখ</label>
                    <input
                      type="date"
                      value={row.paymentDate}
                      onChange={(e) => handleChangeRow(row.key, { paymentDate: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm text-[#F5F0E6] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#B9B3A7] mb-1">TrxID / রেফারেন্স (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      placeholder="যেমন: BH8723K9"
                      value={row.reference}
                      onChange={(e) => handleChangeRow(row.key, { reference: e.target.value })}
                      className="w-full min-h-[44px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm font-mono-num text-[#F5F0E6] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B9B3A7] mb-1">পেমেন্ট নোট / মন্তব্য (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="যেমন: ডেলিভারি ম্যানের মাধ্যমে সংগ্রহ / ব্যাংক রিসিপ্ট"
                    value={row.note}
                    onChange={(e) => handleChangeRow(row.key, { note: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-sm text-[#F5F0E6] focus:outline-none focus:border-[#D6B36A]"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Live Calculation Footer */}
          <div className="rounded-xl bg-[#D6B36A]/6 border border-[#D6B36A]/15 p-3.5 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#B9B3A7]">এখন জমা হচ্ছে</span>
              <strong className="text-[#D6B36A] tabular-nums">{formatBDT(totalEntering)}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-[#B9B3A7]">জমার পর অবশিষ্ট বকেয়া</span>
              <strong className={remainingAfter > 0 ? 'text-[#E8CC8A] tabular-nums' : 'text-[#68D391] tabular-nums'}>
                {formatBDT(remainingAfter)}
              </strong>
            </div>
          </div>

          {isOverpaying && (
            <div className="rounded-xl bg-[#D6B36A]/12 border border-[#D6B36A]/55 p-3 space-y-2 text-xs text-[#F5E0A8]">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 text-[#E8CC8A] shrink-0" />
                <span>সতর্কতা: বকেয়ার ({formatBDT(invoice.dueAmount)}) চেয়ে বেশি টাকা লেখা হয়েছে!</span>
              </div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowAdvance}
                  onChange={(e) => setAllowAdvance(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#D6B36A]"
                />
                <span>
                  <strong>অগ্রিম পেমেন্ট (Advance)</strong> হিসেবে অতিরিক্ত টাকা আলাদাভাবে রেকর্ড করতে চাই।
                </span>
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3.5 py-2.5 text-xs font-medium text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] text-sm font-semibold text-[#D6CFC2] hover:bg-[#242424]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[46px] rounded-xl bg-[#1C1812] text-sm font-semibold text-white hover:bg-[#241E14] disabled:opacity-60 transition"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'Submit Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
