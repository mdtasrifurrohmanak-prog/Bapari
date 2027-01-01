import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, ShieldAlert, Store } from 'lucide-react';
import { fetchSharedInvoiceByToken } from '../firebase/sharedInvoiceStore';
import type { BusinessSettings, Invoice, SharedInvoiceRecord } from '../types/business';
import { downloadBlob } from '../utils/exportPdfCsv';
import {
  DEFAULT_INVOICE_PAPER_CONFIG,
  generateSizedInvoicePdfBlob,
  getEffectiveInvoicePaperSize,
  getInvoicePdfFilename,
  INVOICE_PAPER_PRESETS,
  printSizedInvoiceElement,
  type InvoicePaperConfig,
} from '../utils/invoicePaper';
import { InvoicePrintableSheet } from './InvoicePrintableSheet';
import { InvoiceThermalReceipt } from './InvoiceThermalReceipt';

interface PublicSharedInvoiceViewProps {
  token: string;
}

/**
 * Customer-facing read-only invoice view reached via unique unguessable `?invoiceShare=<token>`.
 * Strictly contains NO purchase cost, NO profit, and NO admin-only data.
 */
export const PublicSharedInvoiceView: React.FC<PublicSharedInvoiceViewProps> = ({ token }) => {
  const [record, setRecord] = useState<SharedInvoiceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [paperConfig, setPaperConfig] = useState<InvoicePaperConfig>(DEFAULT_INVOICE_PAPER_CONFIG);
  const [busy, setBusy] = useState<'download' | 'print' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchSharedInvoiceByToken(token)
      .then((res) => {
        if (!cancelled) setRecord(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const invoiceObj: Invoice | null = useMemo(() => {
    if (!record) return null;
    return {
      id: record.invoiceId,
      invoiceNumber: record.invoiceNumber,
      invoiceType: record.invoiceType,
      customerId: '',
      customerName: record.customerName,
      customerPhone: record.customerPhone,
      invoiceDate: record.invoiceDate,
      invoiceTime: record.invoiceTime,
      items: record.items,
      simpleDescription: record.simpleDescription,
      subtotal: record.subtotal,
      discount: record.discount,
      deliveryCharge: record.deliveryCharge,
      otherCharges: record.otherCharges,
      grandTotal: record.grandTotal,
      payments: [],
      totalPaid: record.totalPaid,
      dueAmount: record.dueAmount,
      advanceAmount: record.advanceAmount,
      status: record.status,
      deliveryAddress: record.deliveryAddress,
      deliveryOption: record.deliveryOption,
      auditHistory: [],
      profitSynced: false,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }, [record]);

  const settingsObj: BusinessSettings | null = useMemo(() => {
    if (!record) return null;
    return {
      id: 'business',
      shopName: record.shopName,
      shopSubtitle: record.shopSubtitle,
      ownerName: '',
      address: record.shopAddress,
      phone: record.shopPhone,
      logoDataUrl: record.shopLogoDataUrl,
      invoiceFooter: record.invoiceFooter,
      invoicePrefix: '',
      nextInvoiceSeq: 1,
      pinEnabled: false,
      pinHash: '',
      lastBackupAt: null,
      updatedAt: record.updatedAt,
    };
  }, [record]);

  const { wMm, isThermal } = getEffectiveInvoicePaperSize(paperConfig);

  const handleDownload = async () => {
    if (!sheetRef.current || !invoiceObj) return;
    setErrorMsg('');
    setBusy('download');
    try {
      const blob = await generateSizedInvoicePdfBlob(sheetRef.current, paperConfig);
      downloadBlob(blob, getInvoicePdfFilename(invoiceObj.invoiceNumber, paperConfig));
    } catch {
      setErrorMsg('PDF তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = async () => {
    if (!sheetRef.current || !invoiceObj) return;
    setErrorMsg('');
    setBusy('print');
    try {
      await printSizedInvoiceElement(sheetRef.current, paperConfig, invoiceObj.invoiceNumber);
    } catch {
      setErrorMsg('প্রিন্ট ডায়ালগ খোলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--theme-bg)] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-[var(--theme-heading)]">
          <span className="h-8 w-8 rounded-full border-3 border-[var(--theme-btn-secondary)] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold">ইনভয়েস লোড হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (!record || !invoiceObj || !settingsObj) {
    return (
      <div className="min-h-dvh bg-[var(--theme-bg)] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[var(--theme-heading)]">ইনভয়েস লিংকটি পাওয়া যায়নি</h2>
          <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
            এই ইনভয়েস লিংকটি মেয়াদোত্তীর্ণ, বাতিল (Cancelled) অথবা অবৈধ হতে পারে। প্রয়োজনে দোকানের সাথে যোগাযোগ করুন।
          </p>
          <a
            href="/"
            className="inline-flex min-h-[42px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold items-center justify-center gap-1.5"
          >
            <Store className="w-4 h-4" />
            <span>হোমপেজে যান</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--theme-bg-soft)] py-5 px-3 sm:px-6 space-y-4">
      <div className="max-w-[820px] mx-auto bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {INVOICE_PAPER_PRESETS.filter((p) => p.id !== 'custom').map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                setPaperConfig({
                  presetId: preset.id,
                  widthMm: preset.widthMm,
                  heightMm: preset.heightMm,
                  orientation: 'portrait',
                })
              }
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-bold transition ${
                paperConfig.presetId === preset.id
                  ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                  : 'bg-[var(--theme-bg)] text-[var(--theme-heading)] border-[var(--theme-border)]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDownload}
            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{busy === 'download' ? 'তৈরি হচ্ছে...' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handlePrint}
            className="min-h-[38px] px-3.5 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Printer className="w-4 h-4" />
            <span>{busy === 'print' ? 'প্রস্তুত হচ্ছে...' : 'Print'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="max-w-[820px] mx-auto rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      <div className="overflow-x-auto pb-6">
        <div className="mx-auto shadow-md rounded-xl overflow-hidden bg-white" style={{ width: 'fit-content' }}>
          {isThermal ? (
            <InvoiceThermalReceipt
              invoice={invoiceObj}
              settings={settingsObj}
              widthMm={wMm}
              sheetRef={sheetRef}
            />
          ) : (
            <InvoicePrintableSheet
              invoice={invoiceObj}
              settings={settingsObj}
              sheetRef={sheetRef}
            />
          )}
        </div>
      </div>
    </div>
  );
};
