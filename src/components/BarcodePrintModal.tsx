import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Download,
  FileCode2,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { regenerateProductBarcode } from '../firebase/cloudStore';
import type { BusinessSettings, Product, UserRoleProfile } from '../types/business';
import {
  BARCODE_LABEL_PRESETS,
  DEFAULT_BARCODE_PRINT_CONFIG,
  downloadBarcodeLabelPng,
  downloadBarcodeSvg,
  generateUniqueBarcodeValue,
  getEffectiveLabelSize,
  getProductBarcodeValue,
  printBarcodeLabels,
  renderBarcodeLabelDataUrl,
  type BarcodeLabelPresetId,
  type BarcodePrintConfig,
} from '../utils/barcode';
import { formatBDT, parsePositivePrice } from '../utils/money';

interface BarcodePrintModalProps {
  /** Single product or multiple products for bulk printing */
  initialProducts: Product[];
  allProducts: Product[];
  settings: Pick<BusinessSettings, 'shopName' | 'logoDataUrl'>;
  actor: UserRoleProfile;
  onClose: () => void;
  onBarcodeRegenerated?: (productId: string, nextBarcode: string) => void;
}

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({
  initialProducts,
  allProducts,
  settings,
  actor,
  onClose,
  onBarcodeRegenerated,
}) => {
  const isOwner = actor.role === 'owner';
  const [config, setConfig] = useState<BarcodePrintConfig>(DEFAULT_BARCODE_PRINT_CONFIG);
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    initialProducts.forEach((p) => {
      map[p.id] = 1;
    });
    return map;
  });
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [printing, setPrinting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  // Keep local barcode overrides in sync after regenerate without waiting for snapshot
  const [localBarcodes, setLocalBarcodes] = useState<Record<string, string>>({});

  const effectiveProducts = useMemo(
    () =>
      initialProducts.map((p) =>
        localBarcodes[p.id] ? { ...p, barcodeValue: localBarcodes[p.id] } : p
      ),
    [initialProducts, localBarcodes]
  );

  const previewProduct = effectiveProducts[Math.min(previewIdx, effectiveProducts.length - 1)];
  const totalLabels = effectiveProducts.reduce((sum, p) => sum + Math.max(0, quantities[p.id] ?? 0), 0);
  const { wMm, hMm } = getEffectiveLabelSize(config);

  useEffect(() => {
    let cancelled = false;
    if (!previewProduct) return;
    void renderBarcodeLabelDataUrl(previewProduct, settings, config, 220)
      .then((url) => {
        if (!cancelled) setPreviewDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [previewProduct, settings, config]);

  const handleSelectPreset = (presetId: BarcodeLabelPresetId) => {
    const preset = BARCODE_LABEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (presetId === 'custom') {
      setConfig((c) => ({ ...c, presetId }));
    } else {
      setConfig((c) => ({
        ...c,
        presetId,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
      }));
    }
  };

  const handleRegenerate = async () => {
    if (!isOwner || !previewProduct || regenerating) return;
    setError('');
    setStatusMsg('');
    setRegenerating(true);
    try {
      const nextVal = generateUniqueBarcodeValue(previewProduct, allProducts);
      const saved = await regenerateProductBarcode(
        previewProduct.id,
        nextVal,
        allProducts,
        actor
      );
      setLocalBarcodes((prev) => ({ ...prev, [previewProduct.id]: saved }));
      onBarcodeRegenerated?.(previewProduct.id, saved);
      setStatusMsg(`নতুন বারকোড তৈরি ও সংরক্ষিত হয়েছে: ${saved}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বারকোড পরিবর্তন করা যায়নি।');
    } finally {
      setRegenerating(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!previewProduct || downloading) return;
    setError('');
    setDownloading(true);
    try {
      await downloadBarcodeLabelPng(previewProduct, settings, config);
      setStatusMsg('বারকোড লেবেল PNG ডাউনলোড হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ডাউনলোড ব্যর্থ হয়েছে।');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadSvg = () => {
    if (!previewProduct) return;
    downloadBarcodeSvg(previewProduct);
    setStatusMsg('কোড-১২৮ বারকোড SVG ডাউনলোড হয়েছে।');
  };

  const handlePrint = async () => {
    if (printing) return;
    setError('');
    setStatusMsg('');
    setPrinting(true);
    try {
      const queue = effectiveProducts
        .map((product) => ({
          product,
          quantity: Math.max(0, Math.floor(quantities[product.id] ?? 0)),
        }))
        .filter((q) => q.quantity > 0);
      await printBarcodeLabels(queue, settings, config);
      setStatusMsg(`${totalLabels}টি বারকোড লেবেল প্রিন্ট ডায়ালগে পাঠানো হয়েছে।`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'প্রিন্ট করা যায়নি।');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !printing && onClose()}
    >
      <div
        className="w-full max-w-4xl max-h-[94dvh] rounded-t-3xl sm:rounded-2xl bg-[#1C1C1C] border border-[#332A1D] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#111111] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1C1812] border border-[#D6B36A]/45 flex items-center justify-center shrink-0">
              <Barcode className="w-4 h-4 text-[#E8CC8A]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                {effectiveProducts.length === 1
                  ? `বারকোড ও প্রিন্ট — ${previewProduct.name}`
                  : `একাধিক বারকোড প্রিন্ট (${effectiveProducts.length}টি পণ্য)`}
              </h3>
              <p className="text-[11px] text-[#B9B3A7] truncate">
                Code 128 · শুধুমাত্র ইউনিক SKU সংরক্ষিত (বিক্রয়মূল্য লাইভ ডেটাবেস থেকে নেওয়া হয়, ক্রয়মূল্য কখনো দেখায় না)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Live Label Preview & Quick Actions */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-2xl bg-[#F3F5F4] border border-[#332A1D] p-5 flex flex-col items-center justify-center gap-3 min-h-[250px]">
              <div className="text-[11px] font-bold text-[#B9B3A7]">
                লাইভ প্রিন্ট প্রিভিউ ({wMm} × {hMm} mm · {config.orientation === 'landscape' ? 'Landscape' : 'Portrait'})
              </div>

              {previewDataUrl ? (
                <div
                  className="bg-white rounded-md shadow-md border border-[#CBD5E1] overflow-hidden flex items-center justify-center"
                  style={{
                    maxWidth: '100%',
                    width: wMm >= hMm ? '300px' : '200px',
                  }}
                >
                  <img
                    src={previewDataUrl}
                    alt={`Barcode preview ${previewProduct?.code}`}
                    className="w-full h-auto block"
                  />
                </div>
              ) : (
                <div className="text-xs text-[#B9B3A7]">প্রিভিউ তৈরি হচ্ছে...</div>
              )}

              {previewProduct && (
                <div className="text-[11px] text-[#B9B3A7] text-center space-y-0.5">
                  <div>
                    SKU: <span className="font-mono-num font-bold text-[#D6B36A]">{previewProduct.code}</span>
                    {' · '}
                    বারকোড: <span className="font-mono-num font-bold text-[#F5F0E6]">{getProductBarcodeValue(previewProduct)}</span>
                  </div>
                  {parsePositivePrice(previewProduct.sellingPrice) !== undefined && (
                    <div>
                      বিক্রয়মূল্য: <strong className="text-[#D6B36A]">{formatBDT(parsePositivePrice(previewProduct.sellingPrice)!)}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3.5 py-2.5 text-xs font-semibold text-[#FCA5A5]">
                {error}
              </div>
            )}
            {statusMsg && (
              <div className="rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 px-3.5 py-2.5 text-xs font-semibold text-[#68D391]">
                {statusMsg}
              </div>
            )}

            {/* Quick Single-Label Actions */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPng}
                className="min-h-[40px] px-3 rounded-xl border border-[#4A3A24] bg-[#1C1C1C] hover:bg-[#242424] text-xs font-bold text-[#F5F0E6] inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG ডাউনলোড</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="min-h-[40px] px-3 rounded-xl border border-[#4A3A24] bg-[#1C1C1C] hover:bg-[#242424] text-xs font-bold text-[#F5F0E6] inline-flex items-center justify-center gap-1.5"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>SVG বারকোড</span>
              </button>
              {isOwner && effectiveProducts.length === 1 && (
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={handleRegenerate}
                  className="col-span-2 sm:col-span-1 min-h-[40px] px-3 rounded-xl border border-amber-300 bg-[#D6B36A]/12 hover:bg-amber-100 text-xs font-bold text-[#F5E0A8] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                  <span>নতুন কোড</span>
                </button>
              )}
            </div>

            <div className="rounded-xl bg-[#F6FAF7] border border-[#332A1D] p-3 text-[11px] text-[#B9B3A7] leading-relaxed">
              <strong>USB / Bluetooth থার্মাল প্রিন্টার:</strong> ব্রাউজার প্রিন্ট ডায়ালগের মাধ্যমে থার্মাল ও সাধারণ উভয় প্রিন্টারেই প্রিন্ট করা যাবে। সরাসরি USB/Bluetooth ড্রাইভার না থাকলে ডায়ালগ থেকে আপনার প্রিন্টার নির্বাচন করে "Scale: 100%" / "Margins: None" সেট করুন।
            </div>
          </div>

          {/* Right: Label Size, Printer Settings & Quantities */}
          <div className="lg:col-span-6 space-y-4 text-xs">
            {/* Label Size Presets */}
            <div className="space-y-2">
              <div className="font-bold text-[#F5F0E6]">লেবেল সাইজ নির্বাচন করুন</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BARCODE_LABEL_PRESETS.map((preset) => {
                  const active = config.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`min-h-[38px] px-2 rounded-xl border font-bold transition ${
                        active
                          ? 'bg-[#141414] text-white border-[#D6B36A]'
                          : 'bg-[#1C1C1C] text-[#F5F0E6] border-[#4A3A24] hover:bg-[#242424]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {config.presetId === 'custom' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#B9B3A7]">প্রস্থ / Width (mm)</span>
                    <input
                      type="number"
                      min={20}
                      max={200}
                      value={config.widthMm}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, widthMm: Math.max(20, Number(e.target.value) || 50) }))
                      }
                      className="w-full min-h-[38px] rounded-xl border border-[#4A3A24] px-3 text-sm font-mono-num"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#B9B3A7]">উচ্চতা / Height (mm)</span>
                    <input
                      type="number"
                      min={15}
                      max={200}
                      value={config.heightMm}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, heightMm: Math.max(15, Number(e.target.value) || 30) }))
                      }
                      className="w-full min-h-[38px] rounded-xl border border-[#4A3A24] px-3 text-sm font-mono-num"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Orientation & Margin */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="font-bold text-[#F5F0E6]">লেআউট (Orientation)</div>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F0F4F1] border border-[#332A1D]">
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, orientation: 'landscape' }))}
                    className={`min-h-[32px] rounded-lg font-bold text-[11px] ${
                      config.orientation === 'landscape'
                        ? 'bg-[#141414] text-white'
                        : 'text-[#B9B3A7]'
                    }`}
                  >
                    Landscape
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, orientation: 'portrait' }))}
                    className={`min-h-[32px] rounded-lg font-bold text-[11px] ${
                      config.orientation === 'portrait'
                        ? 'bg-[#141414] text-white'
                        : 'text-[#B9B3A7]'
                    }`}
                  >
                    Portrait
                  </button>
                </div>
              </div>

              <label className="space-y-1.5">
                <div className="font-bold text-[#F5F0E6]">মার্জিন (mm)</div>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={8}
                  value={config.marginMm}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      marginMm: Math.max(0.5, Math.min(8, Number(e.target.value) || 1.5)),
                    }))
                  }
                  className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] px-3 text-sm font-mono-num"
                />
              </label>
            </div>

            {/* Show / Hide Fields */}
            <div className="space-y-2">
              <div className="font-bold text-[#F5F0E6]">লেবেলে যা দেখাবে (Show / Hide)</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['showLogo', 'Bapari Shop Logo'],
                    ['showShopName', 'Shop Name'],
                    ['showProductName', 'Product Name'],
                    ['showSellingPrice', 'Selling Price (MRP)'],
                    ['showSkuText', 'SKU / Code'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 rounded-xl border border-[#332A1D] bg-[#181818] px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={config[key]}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, [key]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#D6B36A]"
                    />
                    <span className="font-semibold text-[#F5F0E6]">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Print Quantities */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#F5F0E6]">
                  প্রিন্ট সংখ্যা (মোট {totalLabels}টি লেবেল)
                </span>
                {effectiveProducts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, number> = {};
                      effectiveProducts.forEach((p) => {
                        next[p.id] = Math.max(1, Math.min(20, p.stockQuantity || 1));
                      });
                      setQuantities(next);
                    }}
                    className="text-[11px] font-bold text-[#D6B36A] hover:underline"
                  >
                    স্টক অনুযায়ী সেট করুন
                  </button>
                )}
              </div>

              <div className="max-h-40 overflow-y-auto rounded-xl border border-[#332A1D] divide-y divide-[#F1F5F3]">
                {effectiveProducts.map((prod, idx) => (
                  <div
                    key={prod.id}
                    onClick={() => setPreviewIdx(idx)}
                    className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                      idx === previewIdx ? 'bg-[#278A57]/15' : 'bg-[#1C1C1C] hover:bg-[#242424]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#F5F0E6] truncate">{prod.name}</div>
                      <div className="text-[10.5px] font-mono-num text-[#B9B3A7]">
                        {getProductBarcodeValue(prod)} · স্টক: {prod.stockQuantity}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      value={quantities[prod.id] ?? 1}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setQuantities((prev) => ({
                          ...prev,
                          [prod.id]: Math.max(0, Math.min(200, parseInt(e.target.value, 10) || 0)),
                        }))
                      }
                      className="w-16 min-h-[34px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-2 text-center font-mono-num font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={printing || totalLabels === 0}
              onClick={handlePrint}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#141414] hover:bg-[#221D14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
            >
              <Printer className="w-4 h-4 text-[#D6B36A]" />
              <span>
                {printing ? 'প্রিন্ট তৈরি হচ্ছে...' : `${totalLabels}টি বারকোড লেবেল প্রিন্ট করুন`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
