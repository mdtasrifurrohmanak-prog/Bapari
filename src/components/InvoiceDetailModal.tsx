import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  CheckCircle2,
  Download,
  Edit3,
  History,
  Plus,
  Printer,
  Share2,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { saveCourierMeta } from '../firebase/cloudStore';
import type { BusinessSettings, CustomerOrder, Invoice, UserRoleProfile } from '../types/business';
import { buildLabelDataFromInvoice } from '../utils/courierLabel';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { downloadBlob, generateElementPdfBlob, sharePdfBlob } from '../utils/exportPdfCsv';
import { formatBDT, mulMoney } from '../utils/money';
import { generateId } from '../utils/security';
import { CourierLabelModal } from './CourierLabelModal';
import { InvoicePrintableSheet } from './InvoicePrintableSheet';
import { PaymentModal, type PaymentSubmitEntry } from './PaymentModal';

interface InvoiceDetailModalProps {
  invoice: Invoice;
  linkedOrder?: CustomerOrder | null;
  settings: BusinessSettings;
  actor: UserRoleProfile;
  onClose: () => void;
  onAddPayments: (
    invoiceId: string,
    entries: PaymentSubmitEntry[],
    allowAdvance: boolean
  ) => Promise<void>;
  onUpdateInvoice: (input: {
    invoiceId: string;
    customerName: string;
    customerPhone: string;
    invoiceDate: string;
    invoiceTime: string;
    simpleTotalAmount?: number;
    simpleDescription?: string;
    items?: Array<{
      id?: string;
      productId?: string;
      productCode?: string;
      description: string;
      quantity: number;
      unitPrice: number;
    }>;
    discount: number;
    notes?: string;
  }) => Promise<void>;
  onCancelInvoice: (invoiceId: string, reason: string) => Promise<void>;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  invoice,
  linkedOrder,
  settings,
  actor,
  onClose,
  onAddPayments,
  onUpdateInvoice,
  onCancelInvoice,
}) => {
  const isOwner = actor.role === 'owner';
  const offscreenPdfRef = useRef<HTMLDivElement>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const [toast, setToast] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [showEditMode, setShowEditMode] = useState(false);

  // Edit form state (preserve productId/productCode for stock & profit sync!)
  const [editName, setEditName] = useState(invoice.customerName);
  const [editPhone, setEditPhone] = useState(invoice.customerPhone);
  const [editDate, setEditDate] = useState(invoice.invoiceDate);
  const [editTime, setEditTime] = useState(invoice.invoiceTime);
  const [editSimpleTotal, setEditSimpleTotal] = useState(String(invoice.subtotal));
  const [editSimpleDesc, setEditSimpleDesc] = useState(invoice.simpleDescription ?? '');
  const [editDiscount, setEditDiscount] = useState(String(invoice.discount));
  const [editNotes, setEditNotes] = useState(invoice.notes ?? '');
  const [editItems, setEditItems] = useState<
    Array<{
      id: string;
      productId?: string;
      productCode?: string;
      description: string;
      quantity: string;
      unitPrice: string;
    }>
  >(
    invoice.items.map((it) => ({
      id: it.id,
      productId: it.productId,
      productCode: it.productCode,
      description: it.description,
      quantity: String(it.quantity),
      unitPrice: String(it.unitPrice),
    }))
  );
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const showToastMessage = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleDownloadPdf = async () => {
    if (!offscreenPdfRef.current) return;
    setBusyAction('download');
    try {
      const blob = await generateElementPdfBlob(offscreenPdfRef.current);
      downloadBlob(blob, `${invoice.invoiceNumber}.pdf`);
      showToastMessage('PDF ডাউনলোড শুরু হয়েছে।');
    } catch {
      showToastMessage('PDF তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePdf = async () => {
    if (!offscreenPdfRef.current) return;
    setBusyAction('share');
    try {
      const blob = await generateElementPdfBlob(offscreenPdfRef.current);
      const result = await sharePdfBlob(
        blob,
        `${invoice.invoiceNumber}.pdf`,
        `${settings.shopName} - ${invoice.invoiceNumber}`,
        `${invoice.customerName}-এর ইনভয়েস (${invoice.invoiceNumber}), মোট: ${formatBDT(invoice.grandTotal)}`
      );
      if (result === 'downloaded') {
        showToastMessage('এই ব্রাউজারে সরাসরি PDF শেয়ার সমর্থিত নয় — ফাইল ডাউনলোড করা হয়েছে।');
      } else if (result === 'shared') {
        showToastMessage('PDF সফলভাবে শেয়ার করা হয়েছে।');
      }
    } catch {
      showToastMessage('PDF শেয়ার করা যায়নি।');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = () => {
    delete document.body.dataset.printMode;
    document.getElementById('bapari-dynamic-label-page-style')?.remove();
    window.print();
  };

  const handleConfirmCancel = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelError('অনুগ্রহ করে ইনভয়েস বাতিলের কারণ লিখুন।');
      return;
    }
    setCancelError('');
    setCancelling(true);
    try {
      await onCancelInvoice(invoice.id, trimmed);
      setShowCancelConfirm(false);
      setCancelReason('');
      showToastMessage('ইনভয়েস বাতিল (VOID) হয়েছে, স্টক ফেরত যোগ হয়েছে ও হিসাব আপডেট হয়েছে।');
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'ইনভয়েস বাতিল করা যায়নি।');
    } finally {
      setCancelling(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    setSavingEdit(true);
    try {
      await onUpdateInvoice({
        invoiceId: invoice.id,
        customerName: editName,
        customerPhone: editPhone,
        invoiceDate: editDate,
        invoiceTime: editTime,
        simpleTotalAmount: invoice.invoiceType === 'simple' ? parseFloat(editSimpleTotal) : undefined,
        simpleDescription: invoice.invoiceType === 'simple' ? editSimpleDesc : undefined,
        items:
          invoice.invoiceType === 'itemized'
            ? editItems.map((it) => ({
                id: it.id,
                productId: it.productId,
                productCode: it.productCode,
                description: it.description,
                quantity: parseFloat(it.quantity) || 0,
                unitPrice: parseFloat(it.unitPrice) || 0,
              }))
            : undefined,
        discount: parseFloat(editDiscount) || 0,
        notes: editNotes,
      });
      setShowEditMode(false);
      showToastMessage('ইনভয়েস, স্টক ও লাভ-ক্ষতি খতিয়ান সফলভাবে হালনাগাদ হয়েছে।');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'সংশোধন সংরক্ষণ করা যায়নি।');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <>
      {/* Hidden Print-Only Copy portaled to document.body so no .no-print ancestor hides it */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="hidden print-only-container">
            <InvoicePrintableSheet invoice={invoice} settings={settings} />
          </div>,
          document.body
        )}

      {/* Offscreen 794px Sheet for Pixel-Perfect PDF */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{ position: 'fixed', left: '-9999px', top: 0, width: '794px', zIndex: -1 }}
      >
        <InvoicePrintableSheet invoice={invoice} settings={settings} sheetRef={offscreenPdfRef} />
      </div>

      <div className="no-print fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4">
        <div className="w-full max-w-4xl h-[94dvh] sm:h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[#F7F9F8] shadow-2xl border border-[#E2E8E4] flex flex-col overflow-hidden">
          {/* Top Modal Header */}
          <div className="bg-[#0D3B26] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-mono-num text-base sm:text-lg font-bold truncate">{invoice.invoiceNumber}</h2>
                <span className="text-xs text-[#F2D779]">· {invoice.customerName}</span>
              </div>
              <p className="text-xs text-[#B8D4C5] truncate">
                {invoice.status === 'paid'
                  ? 'সম্পূর্ণ পরিশোধিত'
                  : invoice.status === 'partial'
                  ? `আংশিক পরিশোধিত · বকেয়া ${formatBDT(invoice.dueAmount)}`
                  : invoice.status === 'unpaid'
                  ? `অপরিশোধিত · বকেয়া ${formatBDT(invoice.dueAmount)}`
                  : 'বাতিলকৃত ইনভয়েস'}
                {invoice.createdByName ? ` · তৈরি করেছেন: ${invoice.createdByName}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Primary Actions Toolbar */}
          <div className="bg-white border-b border-[#E2E8E4] px-4 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={busyAction !== null}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#0D3B26] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#145335] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{busyAction === 'download' ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
            </button>

            <button
              type="button"
              onClick={handleSharePdf}
              disabled={busyAction !== null}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#C9A227] text-[#082819] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#d8b23b] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4" />
              <span>{busyAction === 'share' ? 'প্রস্তুত হচ্ছে...' : 'PDF শেয়ার'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F17] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>প্রিন্ট</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLabelModal(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-[#0D3B26]/30 bg-[#E7F4EC] text-[#0D3B26] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#D8EDE1] whitespace-nowrap shrink-0"
            >
              <Truck className="w-4 h-4" />
              <span>Print Label</span>
            </button>

            {isOwner && invoice.status !== 'cancelled' && invoice.dueAmount > 0 && (
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#166534] whitespace-nowrap shrink-0"
              >
                <Wallet className="w-4 h-4" />
                <span>Payment Update</span>
              </button>
            )}

            {isOwner && invoice.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setShowEditMode((v) => !v)}
                className="min-h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F17] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{showEditMode ? 'প্রিভিউ দেখুন' : 'সংশোধন / ফেরত'}</span>
              </button>
            )}

            {isOwner && invoice.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => {
                  setCancelError('');
                  setCancelReason('');
                  setShowCancelConfirm(true);
                }}
                className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-100 whitespace-nowrap shrink-0"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>ইনভয়েস বাতিল</span>
              </button>
            )}
          </div>

          {toast && (
            <div className="bg-[#ECFDF5] border-b border-[#A7F3D0] px-4 py-2 text-xs font-medium text-[#065F46] flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5">
            {showEditMode && isOwner ? (
              <form onSubmit={handleSaveEdit} className="bg-white rounded-2xl border border-[#E2E8E4] p-4 sm:p-6 space-y-4 max-w-2xl mx-auto">
                <div>
                  <h3 className="text-base font-bold text-[#0F1F17]">ইনভয়েস সংশোধন বা পণ্য ফেরত (Owner)</h3>
                  <p className="text-[11px] text-[#52665C] mt-0.5">
                    কোনো পণ্যের পরিমাণ কমালে বা বাদ দিলে স্টকে স্বয়ংক্রিয়ভাবে ফেরত যোগ হবে ও লাভ-ক্ষতি খতিয়ান আপডেট হবে।
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">কাস্টমারের নাম *</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">মোবাইল নম্বর</label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">ইনভয়েস তারিখ</label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">সময়</label>
                    <input
                      type="time"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                    />
                  </div>
                </div>

                {invoice.invoiceType === 'simple' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#52665C] mb-1">মোট বিক্রয় মূল্য (৳) *</label>
                      <input
                        type="number"
                        step="any"
                        required
                        value={editSimpleTotal}
                        onChange={(e) => setEditSimpleTotal(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#52665C] mb-1">বিবরণ (ঐচ্ছিক)</label>
                      <input
                        type="text"
                        value={editSimpleDesc}
                        onChange={(e) => setEditSimpleDesc(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#0F1F17]">পণ্যের তালিকা</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditItems((prev) => [
                            ...prev,
                            { id: generateId(), description: '', quantity: '1', unitPrice: '0' },
                          ])
                        }
                        className="text-xs font-semibold text-[#0D3B26] inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> পণ্য যোগ
                      </button>
                    </div>
                    {editItems.map((it, idx) => (
                      <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          placeholder={`পণ্য #${idx + 1}`}
                          value={it.description}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((row) => (row.id === it.id ? { ...row, description: e.target.value } : row))
                            )
                          }
                          className="col-span-5 min-h-[42px] rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
                        />
                        <input
                          type="number"
                          step="1"
                          min="1"
                          value={it.quantity}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((row) => (row.id === it.id ? { ...row, quantity: e.target.value } : row))
                            )
                          }
                          className="col-span-2 min-h-[42px] rounded-lg border border-[#CBD5E1] px-2 text-xs text-center tabular-nums"
                        />
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={it.unitPrice}
                          onChange={(e) =>
                            setEditItems((prev) =>
                              prev.map((row) => (row.id === it.id ? { ...row, unitPrice: e.target.value } : row))
                            )
                          }
                          className="col-span-3 min-h-[42px] rounded-lg border border-[#CBD5E1] px-2 text-xs text-right tabular-nums"
                        />
                        <div className="col-span-2 flex items-center justify-end gap-1 text-xs font-semibold tabular-nums">
                          <span>{formatBDT(mulMoney(parseFloat(it.quantity) || 0, parseFloat(it.unitPrice) || 0))}</span>
                          {editItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setEditItems((prev) => prev.filter((row) => row.id !== it.id))}
                              className="text-rose-600 p-1"
                              aria-label="পণ্য বাদ দিন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">ছাড় / ডিসকাউন্ট (৳)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={editDiscount}
                      onChange={(e) => setEditDiscount(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52665C] mb-1">নোট (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                    />
                  </div>
                </div>

                {editError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{editError}</div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditMode(false)}
                    className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] text-sm font-semibold"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#0D3B26] text-white text-sm font-semibold"
                  >
                    {savingEdit ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Responsive Scrollable Customer-Facing Sheet Preview (NO Purchase Cost / Profit) */}
                <div className="overflow-x-auto pb-2">
                  <div className="mx-auto w-[794px] shadow-md rounded-lg overflow-hidden">
                    <InvoicePrintableSheet invoice={invoice} settings={settings} />
                  </div>
                </div>

                {/* Cancellation Audit Record (Visible when invoice is VOID / Cancelled) */}
                {invoice.status === 'cancelled' && (
                  <div className="bg-rose-50 rounded-2xl border border-rose-200 p-4 max-w-[794px] mx-auto space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                      <Ban className="w-4 h-4" />
                      <span>বাতিলকৃত ইনভয়েস (VOID) অডিট তথ্য</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-rose-950">
                      <div>
                        <span className="text-rose-700">বাতিল করেছেন (Owner): </span>
                        <strong>{invoice.cancelledByName || 'মালিক (Owner)'}</strong>
                      </div>
                      <div>
                        <span className="text-rose-700">বাতিলের সময়: </span>
                        <strong>
                          {invoice.cancelledAt ? formatBanglaTimestamp(invoice.cancelledAt) : '—'}
                        </strong>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-rose-700">বাতিলের কারণ: </span>
                        <strong>{invoice.cancelReason || 'উল্লেখ করা হয়নি'}</strong>
                      </div>
                      {(invoice.reversedPaidAmount ?? 0) > 0 && (
                        <div className="sm:col-span-2 tabular-nums">
                          <span className="text-rose-700">রিভার্সকৃত পেমেন্ট: </span>
                          <strong>{formatBDT(invoice.reversedPaidAmount ?? 0)}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Audit Trail */}
                <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 max-w-[794px] mx-auto">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0D3B26] mb-3">
                    <History className="w-4 h-4" />
                    <span>অডিট ও পরিবর্তনের ইতিহাস</span>
                  </div>
                  <ul className="space-y-2">
                    {invoice.auditHistory.map((entry) => (
                      <li
                        key={entry.id}
                        className="text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-2 border-b border-[#F1F5F3] last:border-0 last:pb-0"
                      >
                        <span className="text-[#0F1F17] font-medium">{entry.summary}</span>
                        <span className="text-[#52665C] shrink-0">{formatBanglaTimestamp(entry.timestamp)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Cancel Invoice Confirmation Dialog (Owner only) */}
      {showCancelConfirm && isOwner && invoice.status !== 'cancelled' && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmCancel}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-[#E2E8E4] space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-rose-700">ইনভয়েস বাতিল (VOID) নিশ্চিত করুন</h3>
                <p className="text-[11px] text-[#52665C] mt-0.5">
                  ইনভয়েস: <strong className="font-mono-num text-[#0F1F17]">{invoice.invoiceNumber}</strong> ·{' '}
                  {invoice.customerName}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] p-3 text-xs text-[#374151] space-y-1.5 leading-relaxed">
              <p className="font-semibold text-[#0F1F17]">বাতিল করলে স্বয়ংক্রিয়ভাবে যা ঘটবে:</p>
              <ul className="list-disc pl-4 space-y-1 text-[#52665C]">
                <li>ইনভয়েসটি ডিলিট না হয়ে <strong>CANCELLED (VOID)</strong> হিসেবে সংরক্ষিত থাকবে।</li>
                <li>বিক্রয়মূল্য <strong className="tabular-nums">{formatBDT(invoice.grandTotal)}</strong> ড্যাশবোর্ড ও সকল রিপোর্টের মোট বিক্রয় থেকে বাদ যাবে।</li>
                {invoice.items.some((i) => i.productId) && (
                  <li>ইনভয়েসে থাকা পণ্যের পরিমাণ পুনরায় ইনভেন্টরি স্টকে যোগ হবে।</li>
                )}
                {invoice.totalPaid > 0 && (
                  <li>পরিশোধিত <strong className="tabular-nums">{formatBDT(invoice.totalPaid)}</strong> রিভার্স হবে।</li>
                )}
                {invoice.dueAmount > 0 && (
                  <li>বকেয়া <strong className="tabular-nums">{formatBDT(invoice.dueAmount)}</strong> সমন্বয় হয়ে ৳০ হবে।</li>
                )}
              </ul>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F1F17] mb-1">
                ইনভয়েস বাতিলের কারণ লিখুন *
              </label>
              <textarea
                rows={2}
                required
                placeholder="যেমন: ভুল এন্ট্রি, ভুল দাম বা কাস্টমার জুতা ফেরত দিয়েছে"
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  if (cancelError) setCancelError('');
                }}
                disabled={cancelling}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2.5 text-sm focus:outline-none focus:border-rose-600"
              />
            </div>

            {cancelError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {cancelError}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setShowCancelConfirm(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] text-sm font-semibold disabled:opacity-60"
              >
                ফিরে যান
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-60"
              >
                {cancelling ? 'বাতিল হচ্ছে...' : 'হ্যাঁ, বাতিল করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Entry Modal (Owner Only) */}
      {isOwner && showPaymentModal && (
        <PaymentModal
          invoice={invoice}
          onClose={() => setShowPaymentModal(false)}
          onSubmit={async (entries, allowAdvance) => {
            await onAddPayments(invoice.id, entries, allowAdvance);
            showToastMessage('পেমেন্ট সফলভাবে যুক্ত হয়েছে এবং স্ট্যাটাস আপডেট হয়েছে।');
          }}
        />
      )}

      {/* Courier Shipping Label Print Modal */}
      {showLabelModal && (
        <CourierLabelModal
          data={buildLabelDataFromInvoice({
            invoice,
            order: linkedOrder ?? null,
            shopName: settings.shopName,
            shopPhone: settings.phone,
            shopAddress: settings.address,
            logoUrl: settings.logoDataUrl,
          })}
          onClose={() => setShowLabelModal(false)}
          onSaveMeta={async (meta) => {
            await saveCourierMeta({
              invoiceId: invoice.id,
              orderId: invoice.orderId || undefined,
              provider: meta.provider,
              instructions: meta.instructions,
              consignmentId: meta.consignmentId,
              trackingCode: meta.trackingCode,
              actor,
            });
          }}
        />
      )}
    </>
  );
};
