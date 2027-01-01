import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomerInvoiceTrashEntry } from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import {
  formatTrashRemainingBn,
  getTrashExpiresAtMillis,
  getTrashRemainingMs,
  isTrashExpired,
} from '../utils/invoiceTrash';
import { formatBDT } from '../utils/money';

interface CustomerInvoiceTrashModalProps {
  entries: CustomerInvoiceTrashEntry[];
  nowMs: number;
  onClose: () => void;
  onRecover: (entry: CustomerInvoiceTrashEntry) => Promise<void>;
  onPermanentDelete: (entry: CustomerInvoiceTrashEntry) => Promise<void>;
}

export const CustomerInvoiceTrashModal: React.FC<CustomerInvoiceTrashModalProps> = ({
  entries,
  nowMs,
  onClose,
  onRecover,
  onPermanentDelete,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmPermanent, setConfirmPermanent] = useState<CustomerInvoiceTrashEntry | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const recoverableEntries = useMemo(
    () =>
      entries.filter(
        (e) =>
          e.kind === 'confirmed_trash' &&
          e.status === 'trashed' &&
          !isTrashExpired(e, nowMs)
      ),
    [entries, nowMs]
  );

  const deletedHistoryEntries = useMemo(
    () => entries.filter((e) => e.status === 'permanently_deleted'),
    [entries]
  );

  const handleRecoverClick = async (entry: CustomerInvoiceTrashEntry) => {
    if (busyId) return;
    if (isTrashExpired(entry, Date.now())) {
      setFeedback({
        type: 'err',
        msg: '৭ দিনের পুনরুদ্ধারের সময়সীমা শেষ হয়ে গেছে। এই ইনভয়েসটি আর রিকভার করা যাবে না।',
      });
      return;
    }
    setBusyId(entry.id);
    setFeedback(null);
    try {
      await onRecover(entry);
      setFeedback({
        type: 'ok',
        msg: `ইনভয়েস (${entry.invoiceNumber}) সফলভাবে Invoice History-তে ফিরিয়ে আনা হয়েছে।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'ইনভয়েস পুনরুদ্ধার করা যায়নি। ৭ দিনের সময়সীমা শেষ হয়ে থাকতে পারে।',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!confirmPermanent || busyId) return;
    const target = confirmPermanent;
    setBusyId(target.id);
    setFeedback(null);
    try {
      await onPermanentDelete(target);
      setConfirmPermanent(null);
      setFeedback({
        type: 'ok',
        msg: `ইনভয়েস (${target.invoiceNumber}) স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'স্থায়ীভাবে মুছে ফেলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !busyId && onClose()}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-[var(--theme-badge)] shrink-0" />
              <span>মুছে ফেলা ইনভয়েস (Recycle Bin)</span>
            </h3>
            <p className="text-[11px] text-[var(--theme-sidebar-text-muted)]">
              কনফার্মড ইনভয়েস ৭ দিন পর্যন্ত পুনরুদ্ধার করা যাবে
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyId)}
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 font-semibold ${
                feedback.type === 'ok'
                  ? 'bg-[var(--theme-success-bg)] border-[var(--theme-success-border)] text-[var(--theme-success)]'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {/* Recoverable 7-Day Confirmed Invoices */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-[var(--theme-heading)]">
                পুনরুদ্ধারযোগ্য ইনভয়েস ({recoverableEntries.length})
              </h4>
              <span className="text-[10.5px] font-semibold text-[var(--theme-heading)]">
                ৭ দিনের সময়সীমা
              </span>
            </div>

            {recoverableEntries.length === 0 ? (
              <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-4 text-center text-[var(--theme-text-secondary)]">
                রিসাইকেল বিনে কোনো কনফার্মড ইনভয়েস নেই।
              </div>
            ) : (
              <div className="space-y-2.5">
                {recoverableEntries.map((entry) => {
                  const remMs = getTrashRemainingMs(entry, nowMs);
                  const deadlineMs = getTrashExpiresAtMillis(entry);
                  const isBusy = busyId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-mono-num font-bold text-[var(--theme-heading)] text-xs">
                            {entry.invoiceNumber}
                          </div>
                          <div className="font-bold text-[var(--theme-heading)] truncate">
                            {entry.productName}
                          </div>
                          {entry.totalAmount > 0 && (
                            <div className="text-[11px] font-mono-num text-[var(--theme-text-secondary)]">
                              মূল্য: {formatBDT(entry.totalAmount)}
                            </div>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px] font-bold shrink-0 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTrashRemainingBn(remMs)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10.5px] text-[var(--theme-text-secondary)]">
                        <div>মুছে ফেলার তারিখ: {formatBanglaTimestamp(entry.deletedAt)}</div>
                        {deadlineMs !== null && (
                          <div>
                            শেষ সময়: {formatBanglaTimestamp(new Date(deadlineMs).toISOString())}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={() => handleRecoverClick(entry)}
                          className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'হচ্ছে...' : 'Recover করুন'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyId)}
                          onClick={() => setConfirmPermanent(entry)}
                          className="min-h-[38px] px-3 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>স্থায়ীভাবে মুছুন</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Minimal Permanently Deleted History */}
          {deletedHistoryEntries.length > 0 && (
            <section className="pt-3 border-t border-[var(--theme-border)] space-y-2">
              <h4 className="font-bold text-[var(--theme-text-secondary)]">
                স্থায়ীভাবে মুছে ফেলা ইতিহাস ({deletedHistoryEntries.length})
              </h4>
              <p className="text-[10.5px] text-[var(--theme-text-secondary)]">
                নিরাপত্তার স্বার্থে ৭ দিন পর বা স্থায়ীভাবে মুছে ফেলার পর শুধু ন্যূনতম তথ্য (ইনভয়েস নম্বর, পণ্যের নাম ও তারিখ) রাখা হয়।
              </p>
              <div className="divide-y divide-[var(--theme-bg-soft)] rounded-xl border border-[var(--theme-border)] overflow-hidden">
                {deletedHistoryEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-mono-num font-bold text-[var(--theme-text-primary)] text-[11px]">
                        {entry.invoiceNumber}
                      </div>
                      <div className="text-[11px] text-[var(--theme-heading)] truncate">
                        {entry.productName}
                      </div>
                      <div className="text-[10px] text-[var(--theme-text-secondary)]">
                        মুছে ফেলা: {formatBanglaTimestamp(entry.deletedAt)}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-bold shrink-0">
                      স্থায়ীভাবে মুছে ফেলা
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Inline Permanent Delete Confirmation */}
        {confirmPermanent && (
          <div className="border-t border-rose-200 bg-rose-50 p-4 space-y-3 shrink-0">
            <div className="flex items-start gap-2 text-xs text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong>{confirmPermanent.invoiceNumber}</strong> স্থায়ীভাবে মুছে ফেললে এটি আর ফিরিয়ে আনা যাবে না।
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setConfirmPermanent(null)}
                className="min-h-[38px] rounded-xl bg-white border border-[var(--theme-border-strong)] text-[var(--theme-heading)] font-bold text-xs"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={handleConfirmPermanentDelete}
                className="min-h-[38px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs disabled:opacity-60"
              >
                {busyId === confirmPermanent.id ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
