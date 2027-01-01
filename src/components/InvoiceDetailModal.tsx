import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  History,
  Link2,
  MessageCircle,
  Plus,
  Printer,
  Send,
  Share2,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { saveCourierMeta } from '../firebase/cloudStore';
import { getOrCreateSharedInvoiceLink } from '../firebase/sharedInvoiceStore';
import type { BusinessSettings, CustomerOrder, Invoice, UserRoleProfile } from '../types/business';
import { buildLabelDataFromInvoice } from '../utils/courierLabel';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { downloadBlob, sharePdfBlob } from '../utils/exportPdfCsv';
import {
  DEFAULT_INVOICE_PAPER_CONFIG,
  INVOICE_PAPER_PRESETS,
  buildInvoiceShareMessage,
  buildMessengerShareUrl,
  buildWhatsAppInvoiceUrl,
  formatBangladeshWhatsAppPhone,
  generateSizedInvoicePdfBlob,
  getEffectiveInvoicePaperSize,
  getInvoicePdfFilename,
  printSizedInvoiceElement,
  type InvoiceOrientation,
  type InvoicePaperConfig,
  type InvoicePaperPresetId,
} from '../utils/invoicePaper';
import { formatBDT, mulMoney } from '../utils/money';
import { generateId } from '../utils/security';
import { CourierLabelModal } from './CourierLabelModal';
import { InvoicePrintableSheet } from './InvoicePrintableSheet';
import { InvoiceThermalReceipt } from './InvoiceThermalReceipt';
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
  const [busyAction, setBusyAction] = useState<'download' | 'print' | 'whatsapp' | 'messenger' | 'attach-pdf' | null>(null);
  const [toast, setToast] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [showEditMode, setShowEditMode] = useState(false);

  // Smart Print / PDF Paper Size state
  const [paperConfig, setPaperConfig] = useState<InvoicePaperConfig>(DEFAULT_INVOICE_PAPER_CONFIG);
  const effectivePaper = getEffectiveInvoicePaperSize(paperConfig);
  const activePreset =
    INVOICE_PAPER_PRESETS.find((p) => p.id === paperConfig.presetId) ?? INVOICE_PAPER_PRESETS[0];
  const offscreenWidthPx = effectivePaper.isThermal
    ? effectivePaper.wMm <= 62
      ? 290
      : 380
    : 794;

  // Smart Share Dialog state (official WhatsApp wa.me / Messenger share links + Web Share PDF)
  const [shareModal, setShareModal] = useState<{
    mode: 'whatsapp' | 'messenger';
    shareUrl: string;
    message: string;
    waUrl: string;
    messengerUrl: string;
    waPhone: string | null;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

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
    setTimeout(() => setToast(''), 3800);
  };

  const handleSelectPreset = (presetId: InvoicePaperPresetId) => {
    const preset = INVOICE_PAPER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPaperConfig((prev) => ({
      presetId: preset.id,
      widthMm: preset.id === 'custom' ? (prev.presetId === 'custom' ? prev.widthMm : preset.widthMm) : preset.widthMm,
      heightMm: preset.id === 'custom' ? (prev.presetId === 'custom' ? prev.heightMm : preset.heightMm) : preset.heightMm,
      orientation: preset.supportsOrientation ? prev.orientation : 'portrait',
    }));
  };

  const handleSetOrientation = (orientation: InvoiceOrientation) => {
    setPaperConfig((prev) => ({ ...prev, orientation }));
  };

  const handleDownloadPdf = async () => {
    if (!offscreenPdfRef.current) return;
    setBusyAction('download');
    try {
      const blob = await generateSizedInvoicePdfBlob(offscreenPdfRef.current, paperConfig);
      const filename = getInvoicePdfFilename(invoice.invoiceNumber, paperConfig);
      downloadBlob(blob, filename);
      showToastMessage(`${filename} ডাউনলোড শুরু হয়েছে।`);
    } catch {
      showToastMessage('PDF তৈরি করতে সমস্যা হয়েছে।');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = async () => {
    if (!offscreenPdfRef.current) return;
    setBusyAction('print');
    try {
      await printSizedInvoiceElement(
        offscreenPdfRef.current,
        paperConfig,
        `${invoice.invoiceNumber} - ${settings.shopName}`
      );
    } catch (err) {
      showToastMessage(err instanceof Error ? err.message : 'প্রিন্ট করা যায়নি।');
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenShare = async (mode: 'whatsapp' | 'messenger') => {
    setBusyAction(mode);
    try {
      const { url: shareUrl } = await getOrCreateSharedInvoiceLink(invoice, settings, actor);
      const waPhone = formatBangladeshWhatsAppPhone(invoice.customerPhone);
      const message = buildInvoiceShareMessage(invoice, settings.shopName, shareUrl);
      const waUrl = buildWhatsAppInvoiceUrl(waPhone, message);
      const messengerUrl = buildMessengerShareUrl(shareUrl);
      setCopiedLink(false);
      setShareModal({
        mode,
        shareUrl,
        message,
        waUrl,
        messengerUrl,
        waPhone,
      });
    } catch {
      // Fallback: even if offline/Firestore write fails, still allow sharing text summary via WhatsApp
      if (mode === 'whatsapp') {
        const waPhone = formatBangladeshWhatsAppPhone(invoice.customerPhone);
        const message = buildInvoiceShareMessage(invoice, settings.shopName);
        setCopiedLink(false);
        setShareModal({
          mode: 'whatsapp',
          shareUrl: '',
          message,
          waUrl: buildWhatsAppInvoiceUrl(waPhone, message),
          messengerUrl: '',
          waPhone,
        });
        showToastMessage('সিকিউর লিংক তৈরি হয়নি — শুধু ইনভয়েস তথ্যসহ WhatsApp প্রস্তুত হয়েছে।');
      } else {
        showToastMessage('সিকিউর শেয়ার লিংক তৈরি করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyShareLink = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(true);
      showToastMessage('সিকিউর ইনভয়েস লিংক কপি হয়েছে।');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToastMessage('লিংক কপি করা যায়নি — অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const handleAttachPdfViaWebShare = async () => {
    if (!offscreenPdfRef.current) return;
    setBusyAction('attach-pdf');
    try {
      const blob = await generateSizedInvoicePdfBlob(offscreenPdfRef.current, paperConfig);
      const filename = getInvoicePdfFilename(invoice.invoiceNumber, paperConfig);
      const result = await sharePdfBlob(
        blob,
        filename,
        `${settings.shopName} - ${invoice.invoiceNumber}`,
        `${invoice.customerName}-এর ইনভয়েস (${invoice.invoiceNumber}), মোট: ${formatBDT(invoice.grandTotal)}`
      );
      if (result === 'downloaded') {
        showToastMessage('এই ব্রাউজারে সরাসরি PDF এটাচ সমর্থিত নয় — ফাইল ডাউনলোড করা হয়েছে, চ্যাটে ম্যানুয়ালি এটাচ করুন।');
      } else if (result === 'shared') {
        showToastMessage('PDF সফলভাবে শেয়ার করা হয়েছে।');
      }
    } catch {
      showToastMessage('PDF শেয়ার করা যায়নি।');
    } finally {
      setBusyAction(null);
    }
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
            {effectivePaper.isThermal ? (
              <InvoiceThermalReceipt
                invoice={invoice}
                settings={settings}
                widthMm={effectivePaper.wMm}
              />
            ) : (
              <InvoicePrintableSheet invoice={invoice} settings={settings} />
            )}
          </div>,
          document.body
        )}

      {/* Offscreen Sheet / Thermal Receipt sized to selected paper for crisp PDF & iframe print */}
      <div
        aria-hidden="true"
        className="no-print"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: `${offscreenWidthPx}px`,
          zIndex: -1,
          backgroundColor: '#ffffff',
        }}
      >
        {effectivePaper.isThermal ? (
          <InvoiceThermalReceipt
            invoice={invoice}
            settings={settings}
            widthMm={effectivePaper.wMm}
            sheetRef={offscreenPdfRef}
          />
        ) : (
          <InvoicePrintableSheet invoice={invoice} settings={settings} sheetRef={offscreenPdfRef} />
        )}
      </div>

      <div className="no-print fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4">
        <div className="w-full max-w-4xl h-[94dvh] sm:h-[90dvh] rounded-t-3xl sm:rounded-2xl bg-[var(--theme-bg)] shadow-2xl border border-[var(--theme-border)] flex flex-col overflow-hidden">
          {/* Top Modal Header */}
          <div className="bg-[var(--theme-btn-primary)] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-mono-num text-base sm:text-lg font-bold truncate">{invoice.invoiceNumber}</h2>
                <span className="text-xs text-[var(--theme-on-dark-accent)]">· {invoice.customerName}</span>
              </div>
              <p className="text-xs text-[var(--theme-sidebar-text-muted)] truncate">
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

          {/* Primary 4-Button Smart Action Toolbar + Existing Invoice Management Actions */}
          <div className="bg-white border-b border-[var(--theme-border)] px-3 sm:px-4 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={busyAction !== null}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyAction === 'download' ? 'তৈরি হচ্ছে...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={busyAction !== null}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg)] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{busyAction === 'print' ? 'প্রস্তুত হচ্ছে...' : 'Print Invoice'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenShare('whatsapp')}
              disabled={busyAction !== null}
              className="min-h-[38px] px-3 rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-success)] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{busyAction === 'whatsapp' ? 'লিংক তৈরি...' : 'WhatsApp Share'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenShare('messenger')}
              disabled={busyAction !== null}
              className="min-h-[38px] px-3 rounded-xl bg-[#2563EB] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{busyAction === 'messenger' ? 'লিংক তৈরি...' : 'Messenger Share'}</span>
            </button>

            <div className="h-5 w-px bg-[var(--theme-border)] shrink-0 mx-0.5" />

            <button
              type="button"
              onClick={() => setShowLabelModal(true)}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg-soft)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Print Label</span>
            </button>

            {isOwner && invoice.status !== 'cancelled' && invoice.dueAmount > 0 && (
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-secondary)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-secondary)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Payment Update</span>
              </button>
            )}

            {isOwner && invoice.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setShowEditMode((v) => !v)}
                className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg)] whitespace-nowrap shrink-0 cursor-pointer"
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
                className="min-h-[38px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>ইনভয়েস বাতিল</span>
              </button>
            )}
          </div>

          {/* Print Size & Orientation Selector Bar */}
          {!showEditMode && (
            <div className="bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-bold text-[var(--theme-heading)] whitespace-nowrap mr-1">
                  Print Size:
                </span>
                {INVOICE_PAPER_PRESETS.map((preset) => {
                  const active = paperConfig.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 cursor-pointer border ${
                        active
                          ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)] shadow-xs'
                          : 'bg-white text-[var(--theme-text-primary)] border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]/50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {paperConfig.presetId === 'custom' && (
                  <div className="flex items-center gap-1 text-[11px] text-[var(--theme-text-primary)]">
                    <input
                      type="number"
                      min={40}
                      max={420}
                      aria-label="Custom width mm"
                      value={paperConfig.widthMm}
                      onChange={(e) =>
                        setPaperConfig((prev) => ({
                          ...prev,
                          widthMm: Number(e.target.value) || 40,
                        }))
                      }
                      className="w-14 h-7 rounded-md border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-1.5 text-center tabular-nums text-[11px]"
                    />
                    <span>×</span>
                    <input
                      type="number"
                      min={60}
                      max={600}
                      aria-label="Custom height mm"
                      value={paperConfig.heightMm}
                      onChange={(e) =>
                        setPaperConfig((prev) => ({
                          ...prev,
                          heightMm: Number(e.target.value) || 60,
                        }))
                      }
                      className="w-14 h-7 rounded-md border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-1.5 text-center tabular-nums text-[11px]"
                    />
                    <span className="text-[var(--theme-text-secondary)]">mm</span>
                  </div>
                )}

                {activePreset.supportsOrientation && !effectivePaper.isThermal && (
                  <div className="inline-flex rounded-lg border border-[var(--theme-border-strong)] bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleSetOrientation('portrait')}
                      className={`px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                        paperConfig.orientation === 'portrait'
                          ? 'bg-[var(--theme-btn-primary)] text-white'
                          : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-soft)]'
                      }`}
                    >
                      Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetOrientation('landscape')}
                      className={`px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                        paperConfig.orientation === 'landscape'
                          ? 'bg-[var(--theme-btn-primary)] text-white'
                          : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-soft)]'
                      }`}
                    >
                      Landscape
                    </button>
                  </div>
                )}

                <span className="text-[10px] font-semibold text-[var(--theme-text-secondary)] tabular-nums">
                  {effectivePaper.isThermal
                    ? `${effectivePaper.wMm}mm Thermal`
                    : `${effectivePaper.wMm} × ${effectivePaper.hMm} mm`}
                </span>
              </div>
            </div>
          )}

          {toast && (
            <div className="bg-[var(--theme-success-bg)] border-b border-[var(--theme-success-border)] px-4 py-2 text-xs font-medium text-[var(--theme-success)] flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5">
            {showEditMode && isOwner ? (
              <form onSubmit={handleSaveEdit} className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-6 space-y-4 max-w-2xl mx-auto">
                <div>
                  <h3 className="text-base font-bold text-[var(--theme-heading)]">ইনভয়েস সংশোধন বা পণ্য ফেরত (Owner)</h3>
                  <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
                    কোনো পণ্যের পরিমাণ কমালে বা বাদ দিলে স্টকে স্বয়ংক্রিয়ভাবে ফেরত যোগ হবে ও লাভ-ক্ষতি খতিয়ান আপডেট হবে।
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">কাস্টমারের নাম *</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">মোবাইল নম্বর</label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">ইনভয়েস তারিখ</label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">সময়</label>
                    <input
                      type="time"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </div>
                </div>

                {invoice.invoiceType === 'simple' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">মোট বিক্রয় মূল্য (৳) *</label>
                      <input
                        type="number"
                        step="any"
                        required
                        value={editSimpleTotal}
                        onChange={(e) => setEditSimpleTotal(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">বিবরণ (ঐচ্ছিক)</label>
                      <input
                        type="text"
                        value={editSimpleDesc}
                        onChange={(e) => setEditSimpleDesc(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--theme-heading)]">পণ্যের তালিকা</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditItems((prev) => [
                            ...prev,
                            { id: generateId(), description: '', quantity: '1', unitPrice: '0' },
                          ])
                        }
                        className="text-xs font-semibold text-[var(--theme-heading)] inline-flex items-center gap-1"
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
                          className="col-span-5 min-h-[42px] rounded-lg border border-[var(--theme-border-strong)] px-2.5 text-xs"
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
                          className="col-span-2 min-h-[42px] rounded-lg border border-[var(--theme-border-strong)] px-2 text-xs text-center tabular-nums"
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
                          className="col-span-3 min-h-[42px] rounded-lg border border-[var(--theme-border-strong)] px-2 text-xs text-right tabular-nums"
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
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">ছাড় / ডিসকাউন্ট (৳)</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={editDiscount}
                      onChange={(e) => setEditDiscount(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--theme-text-secondary)] mb-1">নোট (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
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
                    className="flex-1 min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="flex-1 min-h-[44px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-semibold"
                  >
                    {savingEdit ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* Live Print Preview matching selected paper size (NO Purchase Cost / Profit) */}
                <div className="overflow-x-auto pb-2">
                  {effectivePaper.isThermal ? (
                    <div
                      className="mx-auto shadow-md rounded-lg overflow-hidden border border-[var(--theme-border)] bg-white"
                      style={{ width: `${offscreenWidthPx}px` }}
                    >
                      <InvoiceThermalReceipt
                        invoice={invoice}
                        settings={settings}
                        widthMm={effectivePaper.wMm}
                      />
                    </div>
                  ) : (
                    <div className="mx-auto w-[794px] shadow-md rounded-lg overflow-hidden bg-white">
                      <InvoicePrintableSheet invoice={invoice} settings={settings} />
                    </div>
                  )}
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
                <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 max-w-[794px] mx-auto">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--theme-heading)] mb-3">
                    <History className="w-4 h-4" />
                    <span>অডিট ও পরিবর্তনের ইতিহাস</span>
                  </div>
                  <ul className="space-y-2">
                    {invoice.auditHistory.map((entry) => (
                      <li
                        key={entry.id}
                        className="text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-2 border-b border-[var(--theme-bg-soft)] last:border-0 last:pb-0"
                      >
                        <span className="text-[var(--theme-heading)] font-medium">{entry.summary}</span>
                        <span className="text-[var(--theme-text-secondary)] shrink-0">{formatBanglaTimestamp(entry.timestamp)}</span>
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
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] p-5 shadow-2xl border border-[var(--theme-border)] space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-rose-700">ইনভয়েস বাতিল (VOID) নিশ্চিত করুন</h3>
                <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
                  ইনভয়েস: <strong className="font-mono-num text-[var(--theme-heading)]">{invoice.invoiceNumber}</strong> ·{' '}
                  {invoice.customerName}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3 text-xs text-[var(--theme-text-primary)] space-y-1.5 leading-relaxed">
              <p className="font-semibold text-[var(--theme-heading)]">বাতিল করলে স্বয়ংক্রিয়ভাবে যা ঘটবে:</p>
              <ul className="list-disc pl-4 space-y-1 text-[var(--theme-text-secondary)]">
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
              <label className="block text-xs font-bold text-[var(--theme-heading)] mb-1">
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
                className="w-full rounded-xl border border-[var(--theme-border-strong)] px-3 py-2.5 text-sm focus:outline-none focus:border-rose-600"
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
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold disabled:opacity-60"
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
      {/* WhatsApp & Messenger Official Share Modal (NO window.open, NO false account verification) */}
      {shareModal && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="bg-[var(--theme-btn-primary)] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {shareModal.mode === 'whatsapp' ? (
                  <MessageCircle className="w-5 h-5 text-[#4ADE80] shrink-0" />
                ) : (
                  <Send className="w-5 h-5 text-[#60A5FA] shrink-0" />
                )}
                <h3 className="text-sm font-bold truncate">
                  {shareModal.mode === 'whatsapp' ? 'WhatsApp-এ ইনভয়েস শেয়ার' : 'Messenger-এ ইনভয়েস শেয়ার'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModal(null)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] p-3 text-xs text-[var(--theme-heading)] space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">ইনভয়েস নং:</span>
                  <strong className="font-mono-num">{invoice.invoiceNumber}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">কাস্টমার:</span>
                  <strong>{invoice.customerName}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">মোট বিল:</span>
                  <strong className="tabular-nums text-[var(--theme-heading)]">{formatBDT(invoice.grandTotal)}</strong>
                </div>
                {shareModal.mode === 'whatsapp' && (
                  <div className="flex justify-between gap-2 pt-1 border-t border-[var(--theme-border)]">
                    <span className="text-[var(--theme-text-secondary)]">মোবাইল নম্বর:</span>
                    <strong className="font-mono-num">
                      {shareModal.waPhone ? `+${shareModal.waPhone}` : 'পাওয়া যায়নি / সঠিক নয়'}
                    </strong>
                  </div>
                )}
              </div>

              {shareModal.shareUrl && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-[var(--theme-heading)] flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                    <span>সিকিউর কাস্টমার ইনভয়েস লিংক</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareModal.shareUrl}
                      className="flex-1 min-w-0 h-9 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-[11px] text-[var(--theme-text-primary)] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(shareModal.shareUrl)}
                      className="h-9 px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-semibold inline-flex items-center gap-1 hover:bg-[var(--theme-btn-primary-hover)] shrink-0 cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'কপিড' : 'কপি'}</span>
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--theme-text-secondary)]">
                    এই লিংকে কোনো ক্রয়মূল্য বা অ্যাডমিন তথ্য নেই। ইনভয়েস বাতিল করলে লিংকটি স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যাবে।
                  </p>
                </div>
              )}

              {shareModal.mode === 'whatsapp' && (
                <p className="text-[11px] text-[var(--theme-text-secondary)] bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {shareModal.waPhone
                    ? 'বাটনে ক্লিক করলে অফিসিয়াল WhatsApp চ্যাট খুলবে — মেসেজটি নিজে যাচাই করে Send করুন। (এই নম্বরে WhatsApp অ্যাকাউন্ট আছে কি না তা স্বয়ংক্রিয়ভাবে যাচাই করা হয় না।)'
                    : 'কাস্টমারের সঠিক ফোন নম্বর সংরক্ষিত নেই। বাটনে ক্লিক করলে WhatsApp খুলবে, যেখানে আপনি কাস্টমার বেছে নিয়ে মেসেজ পাঠাতে পারবেন।'}
                </p>
              )}

              {shareModal.mode === 'messenger' && (
                <p className="text-[11px] text-[var(--theme-text-secondary)] bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                  অফিসিয়াল শেয়ার ডায়ালগ খুলবে অথবা উপরের লিংকটি কপি করে কাস্টমারের Messenger ইনবক্সে পেস্ট করুন।
                </p>
              )}

              <div className="flex flex-col gap-2">
                {shareModal.mode === 'whatsapp' ? (
                  <a
                    href={shareModal.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] rounded-xl bg-[#16A34A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-success)]"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>WhatsApp চ্যাট খুলুন</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                ) : (
                  <a
                    href={shareModal.messengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] rounded-xl bg-[#2563EB] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#1D4ED8]"
                  >
                    <Send className="w-4 h-4" />
                    <span>Messenger / Facebook শেয়ার</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleAttachPdfViaWebShare}
                  disabled={busyAction !== null}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-bg)] disabled:opacity-60 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'attach-pdf'
                      ? 'PDF তৈরি হচ্ছে...'
                      : `PDF ফাইল শেয়ার / ডাউনলোড (${activePreset.label})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
