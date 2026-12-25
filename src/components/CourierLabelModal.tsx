import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Printer, Save, Truck, X } from 'lucide-react';
import type { CourierProvider } from '../types/business';
import {
  COURIER_PROVIDER_LABELS,
  type CourierLabelData,
  OFFICIAL_LABEL_LOGO,
} from '../utils/courierLabel';
import { formatBDT } from '../utils/money';

export type LabelPrintSize = 'thermal-4x6' | 'thermal-80mm' | 'a4';

interface CourierLabelModalProps {
  data: CourierLabelData;
  onClose: () => void;
  onSaveMeta?: (meta: {
    provider: CourierProvider;
    instructions: string;
    consignmentId?: string;
    trackingCode?: string;
  }) => Promise<void>;
}

const SIZE_META: Record<
  LabelPrintSize,
  { label: string; desc: string; pageCss: string; widthClass: string; compact: boolean }
> = {
  'thermal-4x6': {
    label: 'Thermal 4×6" (100×150mm)',
    desc: 'Steadfast / Pathao স্ট্যান্ডার্ড লেবেল',
    pageCss: '@page { size: 100mm 150mm; margin: 2mm; }',
    widthClass: 'w-[378px] max-w-full',
    compact: false,
  },
  'thermal-80mm': {
    label: 'Thermal 80mm',
    desc: 'ছোট POS থার্মাল প্রিন্টার রোল',
    pageCss: '@page { size: 80mm auto; margin: 2mm; }',
    widthClass: 'w-[302px] max-w-full',
    compact: true,
  },
  a4: {
    label: 'A4 Paper',
    desc: 'সাধারণ A4 কাগজে কেটে নেওয়ার বর্ডারসহ',
    pageCss: '@page { size: A4 portrait; margin: 12mm; }',
    widthClass: 'w-[420px] max-w-full',
    compact: false,
  },
};

function generateBarcodeBars(code: string): number[] {
  const clean = (code || 'BAPARI').toUpperCase();
  const bars: number[] = [2, 1, 2, 1];
  for (let i = 0; i < clean.length && i < 18; i++) {
    const ch = clean.charCodeAt(i);
    bars.push((ch % 3) + 1, ((ch >> 2) % 2) + 1, ((ch >> 4) % 3) + 1);
  }
  bars.push(2, 1, 2);
  return bars;
}

const ShippingLabelSheet: React.FC<{
  data: CourierLabelData;
  instructions: string;
  provider: CourierProvider;
  consignmentId: string;
  trackingCode: string;
  sizeMode: LabelPrintSize;
}> = ({ data, instructions, provider, consignmentId, trackingCode, sizeMode }) => {
  const compact = SIZE_META[sizeMode].compact;
  const barcodeText = trackingCode || data.orderNumber || data.invoiceNumber || 'BAPARI';
  const bars = useMemo(() => generateBarcodeBars(barcodeText), [barcodeText]);
  const totalUnits = bars.reduce((s, w) => s + w, 0);
  const locationParts = [data.villageArea, data.upazila, data.district].filter(Boolean).join(', ');
  const isPaid = data.codAmount <= 0;

  return (
    <div
      className={`bg-white text-black border-2 border-black mx-auto font-sans break-inside-avoid ${
        sizeMode === 'a4' ? 'border-dashed p-3' : ''
      }`}
      style={{
        width:
          sizeMode === 'thermal-4x6'
            ? '96mm'
            : sizeMode === 'thermal-80mm'
              ? '76mm'
              : '112mm',
        boxSizing: 'border-box',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }}
    >
      <div className={sizeMode === 'a4' ? 'border-2 border-black' : ''}>
        {/* Brand Header */}
        <div className="border-b-2 border-black px-3 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={data.logoUrl || OFFICIAL_LABEL_LOGO}
              alt="Bapari Shop"
              className={`${compact ? 'w-8 h-8' : 'w-10 h-10'} object-contain rounded border border-black/20 bg-white shrink-0`}
            />
            <div className="min-w-0 leading-tight">
              <div
                className={`font-display font-normal tracking-wide truncate ${compact ? 'text-[15px]' : 'text-[17px]'}`}
                style={{
                  fontFamily: '"Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif',
                  fontWeight: 400,
                  fontSynthesis: 'none',
                }}
              >
                {data.shopName || 'Bapari Shop'}
              </div>
              {data.shopPhone && (
                <div className="text-[10px] font-bold font-mono-num">Tel: {data.shopPhone}</div>
              )}
              {data.shopAddress && !compact && (
                <div className="text-[9px] text-neutral-700 truncate">{data.shopAddress}</div>
              )}
            </div>
          </div>
          <div className="text-right shrink-0 leading-tight">
            <div className="text-[9px] font-extrabold uppercase border border-black px-1.5 py-0.5 inline-block">
              {COURIER_PROVIDER_LABELS[provider]}
            </div>
            {data.dateStr && <div className="text-[9px] font-mono-num mt-0.5">{data.dateStr}</div>}
          </div>
        </div>

        {/* Order & Invoice Metadata + Barcode */}
        <div className="border-b-2 border-black px-3 py-1.5 space-y-1">
          <div className="grid grid-cols-2 gap-1 text-[10px] leading-tight">
            <div>
              <span className="text-neutral-600 uppercase block text-[8px] font-bold">Order ID</span>
              <span className="font-mono-num font-extrabold">{data.orderNumber || data.orderId || '—'}</span>
            </div>
            <div className="text-right">
              <span className="text-neutral-600 uppercase block text-[8px] font-bold">Invoice No</span>
              <span className="font-mono-num font-extrabold">{data.invoiceNumber || '—'}</span>
            </div>
          </div>

          <div className="pt-0.5 text-center">
            <svg
              viewBox={`0 0 ${totalUnits} 26`}
              className="w-full h-7 mx-auto"
              preserveAspectRatio="none"
              aria-label={`Barcode ${barcodeText}`}
            >
              {(() => {
                let x = 0;
                return bars.map((w, idx) => {
                  const rect =
                    idx % 2 === 0 ? (
                      <rect key={idx} x={x} y={0} width={w} height={26} fill="#000" />
                    ) : null;
                  x += w;
                  return rect;
                });
              })()}
            </svg>
            <div className="font-mono-num text-[9px] font-bold tracking-widest mt-0.5">{barcodeText}</div>
          </div>

          {(consignmentId || trackingCode) && (
            <div className="flex justify-between gap-2 text-[9px] font-mono-num border-t border-black/20 pt-1">
              {consignmentId && <span>CID: <strong>{consignmentId}</strong></span>}
              {trackingCode && <span>TRK: <strong>{trackingCode}</strong></span>}
            </div>
          )}
        </div>

        {/* Recipient (Customer) Info */}
        <div className="border-b-2 border-black px-3 py-2 space-y-0.5">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-neutral-700">
            Deliver To (প্রাপকের তথ্য)
          </div>
          <div className={`${compact ? 'text-sm' : 'text-base'} font-extrabold leading-snug`}>
            {data.customerName}
          </div>
          <div className={`${compact ? 'text-sm' : 'text-base'} font-mono-num font-extrabold tracking-wide`}>
            Phone: {data.customerPhone || '—'}
          </div>
          <div className={`${compact ? 'text-[10.5px]' : 'text-xs'} leading-snug font-medium pt-0.5`}>
            {data.fullAddress}
          </div>
          {locationParts && (
            <div className="text-[10px] font-bold pt-0.5">
              Area / District: {locationParts}
            </div>
          )}
        </div>

        {/* Product & Quantity */}
        <div className="border-b-2 border-black px-3 py-1.5 space-y-1 text-[10.5px]">
          <div className="flex justify-between gap-2 font-bold">
            <span>Product Details</span>
            <span>Qty: {data.totalQuantity}</span>
          </div>
          <div className="leading-snug text-neutral-900">{data.itemsSummary}</div>
          <div className="flex justify-between text-[10px] pt-1 border-t border-black/20 font-mono-num">
            <span>Delivery Charge:</span>
            <span className="font-bold">{formatBDT(data.deliveryCharge)}</span>
          </div>
        </div>

        {/* Prominent COD Amount Box */}
        <div className="border-b-2 border-black px-3 py-2 flex items-center justify-between gap-2 bg-neutral-100">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider">
              {isPaid ? 'Payment Status' : 'COD Amount (Collect)'}
            </div>
            <div className="text-[9px] text-neutral-700">
              {isPaid ? 'সম্পূর্ণ পরিশোধিত' : `মোট বিল: ${formatBDT(data.grandTotal)} · জমা: ${formatBDT(data.totalPaid)}`}
            </div>
          </div>
          <div className={`${compact ? 'text-lg' : 'text-2xl'} font-mono-num font-black tracking-tight`}>
            {isPaid ? 'PAID ৳0' : formatBDT(data.codAmount)}
          </div>
        </div>

        {/* Delivery Instructions */}
        <div className="px-3 py-1.5 text-[10px] space-y-0.5">
          <div className="font-extrabold uppercase text-[8.5px] tracking-wider text-neutral-700">
            Delivery Instructions
          </div>
          <div className="leading-snug font-medium">
            {instructions || 'ডেলিভারির আগে কাস্টমারকে কল করুন।'}
          </div>
          <div className="pt-1.5 text-center text-[8.5px] font-bold tracking-wider uppercase border-t border-black/20 mt-1.5">
            Thank You For Shopping With{' '}
            <span
              className="font-display font-normal normal-case tracking-wide text-[9.5px]"
              style={{
                fontFamily: '"Abril Fatface", "Hind Siliguri", "Noto Sans Bengali", "Kohinoor Bangla", "Bangla Sangam MN", serif',
                fontWeight: 400,
                fontSynthesis: 'none',
              }}
            >
              {data.shopName || 'Bapari Shop'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const CourierLabelModal: React.FC<CourierLabelModalProps> = ({
  data,
  onClose,
  onSaveMeta,
}) => {
  const [sizeMode, setSizeMode] = useState<LabelPrintSize>('thermal-4x6');
  const [provider, setProvider] = useState<CourierProvider>(data.provider || 'manual');
  const [instructions, setInstructions] = useState(
    data.instructions || 'ডেলিভারির আগে কাস্টমারকে কল করুন।'
  );
  const [consignmentId, setConsignmentId] = useState(data.consignmentId || '');
  const [trackingCode, setTrackingCode] = useState(data.trackingCode || '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [saveError, setSaveError] = useState('');
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      delete document.body.dataset.printMode;
      document.getElementById('bapari-dynamic-label-page-style')?.remove();
    };
  }, []);

  const handleSaveMeta = async () => {
    if (!onSaveMeta || saving) return;
    setSaving(true);
    setSavedMsg('');
    setSaveError('');
    try {
      await onSaveMeta({
        provider,
        instructions: instructions.trim(),
        consignmentId: consignmentId.trim() || undefined,
        trackingCode: trackingCode.trim() || undefined,
      });
      setSavedMsg('কুরিয়ার ও ডেলিভারি নির্দেশনা সংরক্ষণ হয়েছে।');
      window.setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setSaveError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'কুরিয়ার তথ্য সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePrintLabel = () => {
    cleanupRef.current?.();

    const styleId = 'bapari-dynamic-label-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { ${SIZE_META[sizeMode].pageCss} }`;

    document.body.dataset.printMode = 'label';

    const mediaQuery = window.matchMedia?.('print');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (!e.matches) {
        cleanup();
      }
    };

    const cleanup = () => {
      delete document.body.dataset.printMode;
      document.getElementById(styleId)?.remove();
      window.removeEventListener('afterprint', cleanup);
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', handleMediaChange);
        }
      }
      cleanupRef.current = null;
    };

    cleanupRef.current = cleanup;
    window.addEventListener('afterprint', cleanup);
    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    }

    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <>
      {/* Isolated Print-Only Label Sheet portaled directly to document.body so no .no-print ancestor hides it */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="hidden print-label-only">
            <ShippingLabelSheet
              data={data}
              instructions={instructions}
              provider={provider}
              consignmentId={consignmentId}
              trackingCode={trackingCode}
              sizeMode={sizeMode}
            />
          </div>,
          document.body
        )}

      {/* Screen Modal */}
      <div
        className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-4xl max-h-[94dvh] rounded-t-3xl sm:rounded-2xl bg-[#F7F9F8] shadow-2xl border border-[#E2E8E4] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-[#0D3B26] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold flex items-center gap-2 truncate">
                <Truck className="w-4 h-4 text-[#E5C158] shrink-0" />
                <span>কুরিয়ার শিপিং লেবেল (Print Label)</span>
              </h3>
              <p className="text-[11px] text-[#C8DDD2] truncate font-mono-num">
                {data.orderNumber || data.invoiceNumber} · {data.customerName}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Controls Column */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3">
                <div className="text-xs font-bold text-[#0F1F17]">প্রিন্ট পেপার সাইজ নির্বাচন করুন</div>
                <div className="space-y-2">
                  {(Object.keys(SIZE_META) as LabelPrintSize[]).map((key) => {
                    const meta = SIZE_META[key];
                    const active = sizeMode === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSizeMode(key)}
                        className={`w-full p-2.5 rounded-xl border text-left transition ${
                          active
                            ? 'bg-[#E7F4EC] border-[#0D3B26] ring-1 ring-[#0D3B26]/20'
                            : 'bg-[#FAFBFB] border-[#DCE5DF] hover:border-[#0D3B26]/50'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#0F1F17]">{meta.label}</div>
                        <div className="text-[11px] text-[#52665C]">{meta.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3 text-xs">
                <div className="font-bold text-[#0F1F17]">কুরিয়ার ও ডেলিভারি তথ্য (প্রিন্টের আগে সম্পাদনাযোগ্য)</div>

                <label className="block space-y-1">
                  <span className="font-semibold text-[#52665C]">কুরিয়ার সার্ভিস</span>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as CourierProvider)}
                    className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-sm font-medium"
                  >
                    {(Object.keys(COURIER_PROVIDER_LABELS) as CourierProvider[]).map((p) => (
                      <option key={p} value={p}>
                        {COURIER_PROVIDER_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#52665C]">Consignment ID</span>
                    <input
                      type="text"
                      placeholder="ঐচ্ছিক"
                      value={consignmentId}
                      onChange={(e) => setConsignmentId(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] px-2.5 text-xs font-mono-num"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#52665C]">Tracking Code</span>
                    <input
                      type="text"
                      placeholder="ঐচ্ছিক"
                      value={trackingCode}
                      onChange={(e) => setTrackingCode(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] px-2.5 text-xs font-mono-num"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-[#52665C]">ডেলিভারি নির্দেশনা</span>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="যেমন: ডেলিভারির আগে কল দিন / সাবধানে বহন করুন"
                    className="w-full rounded-xl border border-[#CBD5E1] p-2.5 text-xs"
                  />
                </label>

                {savedMsg && (
                  <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-[11px] font-semibold text-[#065F46] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{savedMsg}</span>
                  </div>
                )}

                {saveError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-800">
                    {saveError}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  {onSaveMeta && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveMeta}
                      className="min-h-[42px] px-3 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F7F9F8] text-[#0F1F17] font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'সেভ হচ্ছে...' : 'তথ্য সেভ'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePrintLabel}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4 text-[#E5C158]" />
                    <span>Print Label</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Live Preview Column */}
            <div className="lg:col-span-7 flex flex-col items-center justify-start bg-[#EAEFEA] rounded-2xl border border-[#DCE5DF] p-4 overflow-x-auto">
              <div className="text-[11px] font-bold text-[#52665C] mb-3">
                প্রিন্ট প্রিভিউ — {SIZE_META[sizeMode].label}
              </div>
              <div className="shadow-lg bg-white">
                <ShippingLabelSheet
                  data={data}
                  instructions={instructions}
                  provider={provider}
                  consignmentId={consignmentId}
                  trackingCode={trackingCode}
                  sizeMode={sizeMode}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
