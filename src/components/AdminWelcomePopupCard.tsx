import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  ImagePlus,
  Link2,
  Megaphone,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SaveWelcomePopupInput } from '../firebase/welcomePopupStore';
import type {
  ComboOffer,
  Product,
  StoreCategory,
  WelcomePopupDestinationType,
  WelcomePopupSettings,
} from '../types/business';
import { isComboCurrentlyActive } from '../utils/combos';
import { formatBDT } from '../utils/money';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { compressBannerImage } from '../utils/security';
import { resolveActiveStoreCategories } from '../utils/storeCategories';
import {
  getDefaultWelcomePopupSettings,
  getWelcomePopupDestinationLabel,
  MAX_POPUP_DELAY_SEC,
  MAX_POPUP_HEIGHT_PX,
  MAX_POPUP_REPEAT_DAYS,
  MAX_POPUP_WIDTH_PX,
  MIN_POPUP_DELAY_SEC,
  MIN_POPUP_HEIGHT_PX,
  MIN_POPUP_REPEAT_DAYS,
  MIN_POPUP_WIDTH_PX,
  resolveWelcomePopupAction,
  sanitizeWelcomePopupCustomUrl,
} from '../utils/welcomePopup';
import { WelcomePopupModal } from './WelcomePopupModal';

interface AdminWelcomePopupCardProps {
  settings: WelcomePopupSettings | null;
  combos: ComboOffer[];
  products: Product[];
  categories: StoreCategory[];
  shopName: string;
  onSave: (input: SaveWelcomePopupInput) => Promise<void>;
  onDelete: () => Promise<void>;
}

const SIZE_PRESETS: Array<{ label: string; w: number; h: number }> = [
  { label: 'স্কয়ার (480×480)', w: 480, h: 480 },
  { label: 'পোর্ট্রেট (420×560)', w: 420, h: 560 },
  { label: 'ল্যান্ডস্কেপ (640×380)', w: 640, h: 380 },
];

export const AdminWelcomePopupCard: React.FC<AdminWelcomePopupCardProps> = ({
  settings,
  combos,
  products,
  categories,
  shopName,
  onSave,
  onDelete,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const defaults = useMemo(() => getDefaultWelcomePopupSettings(), []);

  const [enabled, setEnabled] = useState<boolean>(settings?.enabled ?? defaults.enabled);
  const [imageDataUrl, setImageDataUrl] = useState<string>(settings?.imageDataUrl ?? '');
  const [widthPx, setWidthPx] = useState<number>(settings?.widthPx ?? defaults.widthPx);
  const [heightPx, setHeightPx] = useState<number>(settings?.heightPx ?? defaults.heightPx);
  const [destinationType, setDestinationType] = useState<WelcomePopupDestinationType>(
    settings?.destinationType ?? 'none'
  );
  const [destinationTargetId, setDestinationTargetId] = useState<string>(
    settings?.destinationTargetId ?? ''
  );
  const [customUrl, setCustomUrl] = useState<string>(settings?.customUrl ?? '');
  const [delaySeconds, setDelaySeconds] = useState<number>(
    settings?.delaySeconds ?? defaults.delaySeconds
  );
  const [repeatAfterDays, setRepeatAfterDays] = useState<number>(
    settings?.repeatAfterDays ?? defaults.repeatAfterDays
  );
  const [altText, setAltText] = useState<string>(settings?.altText ?? '');
  const [bumpRevision, setBumpRevision] = useState<boolean>(false);

  const [productSearch, setProductSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Keep form synced whenever the Firestore document itself updates (without wiping in-progress edits on unrelated re-renders)
  const lastSyncedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const syncKey = settings
      ? `${settings.revision}|${settings.updatedAt}|${settings.enabled}|${settings.imageDataUrl.length}`
      : 'empty';
    if (lastSyncedKeyRef.current === syncKey) return;
    lastSyncedKeyRef.current = syncKey;

    if (!settings) {
      setEnabled(false);
      setImageDataUrl('');
      setWidthPx(defaults.widthPx);
      setHeightPx(defaults.heightPx);
      setDestinationType('none');
      setDestinationTargetId('');
      setCustomUrl('');
      setDelaySeconds(defaults.delaySeconds);
      setRepeatAfterDays(defaults.repeatAfterDays);
      setAltText('');
      return;
    }
    setEnabled(settings.enabled);
    setImageDataUrl(settings.imageDataUrl);
    setWidthPx(settings.widthPx);
    setHeightPx(settings.heightPx);
    setDestinationType(settings.destinationType);
    setDestinationTargetId(settings.destinationTargetId);
    setCustomUrl(settings.customUrl);
    setDelaySeconds(settings.delaySeconds);
    setRepeatAfterDays(settings.repeatAfterDays);
    setAltText(settings.altText);
  }, [
    settings,
    defaults.delaySeconds,
    defaults.heightPx,
    defaults.repeatAfterDays,
    defaults.widthPx,
  ]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return activeProducts.slice(0, 80);
    return activeProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [activeProducts, productSearch]);

  const activeCategories = useMemo(
    () => resolveActiveStoreCategories(categories),
    [categories]
  );

  const sortedCombos = useMemo(
    () =>
      [...combos].sort((a, b) => {
        const aLive = isComboCurrentlyActive(a) ? 0 : 1;
        const bLive = isComboCurrentlyActive(b) ? 0 : 1;
        if (aLive !== bLive) return aLive - bLive;
        return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      }),
    [combos]
  );

  const draftSettings: WelcomePopupSettings = useMemo(
    () => ({
      enabled,
      imageDataUrl,
      widthPx,
      heightPx,
      destinationType,
      destinationTargetId,
      customUrl,
      delaySeconds,
      repeatAfterDays,
      altText,
      revision: settings?.revision ?? 1,
      updatedAt: settings?.updatedAt ?? '',
      updatedByUid: settings?.updatedByUid ?? '',
    }),
    [
      enabled,
      imageDataUrl,
      widthPx,
      heightPx,
      destinationType,
      destinationTargetId,
      customUrl,
      delaySeconds,
      repeatAfterDays,
      altText,
      settings?.revision,
      settings?.updatedAt,
      settings?.updatedByUid,
    ]
  );

  const previewAction = useMemo(
    () =>
      resolveWelcomePopupAction(draftSettings, {
        combos,
        products: [],
        categories: activeCategories,
      }),
    [draftSettings, combos, activeCategories]
  );

  const destinationSummary = useMemo(
    () =>
      getWelcomePopupDestinationLabel(draftSettings, {
        combos,
        products: activeProducts,
        categories: activeCategories,
      }),
    [draftSettings, combos, activeProducts, activeCategories]
  );

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setUploading(true);
    try {
      const compressed = await compressBannerImage(file);
      setImageDataUrl(compressed);
      // Automatically mark bumpRevision so returning visitors see the fresh banner image
      if (settings?.imageDataUrl && settings.imageDataUrl !== compressed) {
        setBumpRevision(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!imageDataUrl.trim()) {
      setError('অনুগ্রহ করে প্রথমে একটি Banner Image আপলোড করুন।');
      return;
    }

    if (destinationType === 'custom_url') {
      try {
        const clean = sanitizeWelcomePopupCustomUrl(customUrl);
        if (!clean) {
          setError('Custom URL নির্বাচন করলে একটি সঠিক লিঙ্ক লিখতে হবে।');
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'সঠিক URL লিখুন।');
        return;
      }
    } else if (destinationType !== 'none' && !destinationTargetId.trim()) {
      setError(
        destinationType === 'combo'
          ? 'একটি কম্বো অফার নির্বাচন করুন।'
          : destinationType === 'product'
          ? 'একটি নির্দিষ্ট পণ্য নির্বাচন করুন।'
          : 'একটি ক্যাটাগরি নির্বাচন করুন।'
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        enabled,
        imageDataUrl,
        widthPx,
        heightPx,
        destinationType,
        destinationTargetId,
        customUrl,
        delaySeconds,
        repeatAfterDays,
        altText,
        previousRevision: settings?.revision ?? 1,
        bumpRevision,
      });
      setBumpRevision(false);
      setSuccessMsg('Welcome Popup Banner সফলভাবে সেভ ও লাইভ আপডেট হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setError('');
    setSuccessMsg('');
    setDeleting(true);
    try {
      await onDelete();
      setConfirmDelete(false);
      setImageDataUrl('');
      setEnabled(false);
      setDestinationType('none');
      setDestinationTargetId('');
      setCustomUrl('');
      setAltText('');
      setBumpRevision(false);
      setSuccessMsg('Welcome Popup Banner সম্পূর্ণভাবে মুছে ফেলা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'মুছে ফেলা যায়নি।');
    } finally {
      setDeleting(false);
    }
  };

  const imageApproxKb = imageDataUrl ? Math.round((imageDataUrl.length * 0.75) / 1024) : 0;

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSave}
        className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-6 space-y-5"
      >
        {/* Header & Enable Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--theme-border)]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--theme-btn-primary)] text-[var(--theme-on-dark-accent)] flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--theme-heading)]">
                Welcome Popup Banner
              </h2>
              <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                কাস্টমার ওয়েবসাইটে ঢুকলে মাঝখানে পপআপ ব্যানার দেখাবে এবং ক্লিক করলে নির্ধারিত অফার বা পেজে নিয়ে যাবে।
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={() => {
              setEnabled((prev) => !prev);
              setSuccessMsg('');
            }}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2.5 shrink-0 transition cursor-pointer ${
              enabled
                ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-white'
                : 'bg-[var(--theme-bg-soft)] border-[var(--theme-border-strong)] text-[var(--theme-text-secondary)]'
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                enabled ? 'bg-[var(--theme-btn-secondary)]' : 'bg-slate-400'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                  enabled ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </span>
            <span>{enabled ? 'চালু (ON)' : 'বন্ধ (OFF)'}</span>
          </button>
        </div>

        {/* Status Feedback */}
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* 1. Banner Image Upload */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4 text-[var(--theme-heading)]" />
              <span>ব্যানার ছবি আপলোড *</span>
            </label>
            {imageDataUrl && (
              <span className="text-[11px] font-mono-num text-[var(--theme-text-secondary)]">
                আনুমানিক সাইজ: ~{imageApproxKb} KB
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleUploadImage}
            className="hidden"
          />

          {imageDataUrl ? (
            <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3 sm:p-4 flex flex-col sm:flex-row items-center gap-4">
              <div className="w-full sm:w-52 h-44 rounded-xl bg-[var(--theme-input-bg)] border border-[var(--theme-border)] flex items-center justify-center overflow-hidden p-2 shrink-0">
                <img
                  src={imageDataUrl}
                  alt={altText || 'Welcome Banner Preview'}
                  className="max-w-full max-h-full object-contain rounded-lg"
                />
              </div>
              <div className="flex-1 w-full space-y-2.5 text-xs">
                <p className="font-semibold text-[var(--theme-heading)]">
                  বর্তমান ব্যানার তৈরি আছে
                </p>
                <p className="text-[var(--theme-text-secondary)] leading-relaxed">
                  কাস্টমারের স্ক্রিনে ছবিটির কোনো অংশ কাটা যাবে না (<code className="font-mono-num">object-contain</code>)।
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? 'আপলোড হচ্ছে...' : 'ছবি পরিবর্তন করুন'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-border-strong)] bg-white hover:bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                    <span>Banner Preview</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="w-full min-h-[140px] rounded-2xl border-2 border-dashed border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)] bg-[var(--theme-bg)] hover:bg-[var(--theme-bg-soft)] p-6 flex flex-col items-center justify-center gap-2 text-center transition cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-7 h-7 text-[var(--theme-heading)]" />
              <span className="text-sm font-bold text-[var(--theme-heading)]">
                {uploading ? 'ছবি অপটিমাইজ হচ্ছে...' : 'ক্লিক করে ব্যানার ছবি নির্বাচন করুন'}
              </span>
              <span className="text-[11px] text-[var(--theme-text-secondary)]">
                JPG, PNG বা WebP · স্বয়ংক্রিয়ভাবে মোবাইল-ফ্রেন্ডলি সাইজে কম্প্রেস হবে
              </span>
            </button>
          )}
        </div>

        {/* 2. Width & Height Settings */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--theme-border)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-[var(--theme-heading)]">
              ব্যানারের Width ও Height (px)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SIZE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setWidthPx(preset.w);
                    setHeightPx(preset.h);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                    widthPx === preset.w && heightPx === preset.h
                      ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                      : 'bg-[var(--theme-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">
                সর্বোচ্চ Width ({MIN_POPUP_WIDTH_PX}–{MAX_POPUP_WIDTH_PX} px)
              </span>
              <input
                type="number"
                min={MIN_POPUP_WIDTH_PX}
                max={MAX_POPUP_WIDTH_PX}
                value={widthPx}
                onChange={(e) => setWidthPx(Number(e.target.value) || defaults.widthPx)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">
                সর্বোচ্চ Height ({MIN_POPUP_HEIGHT_PX}–{MAX_POPUP_HEIGHT_PX} px)
              </span>
              <input
                type="number"
                min={MIN_POPUP_HEIGHT_PX}
                max={MAX_POPUP_HEIGHT_PX}
                value={heightPx}
                onChange={(e) => setHeightPx(Number(e.target.value) || defaults.heightPx)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </label>
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)]">
            মোবাইলে স্ক্রিন ছোট হলে ব্যানারটি স্বয়ংক্রিয়ভাবে আনুপাতিক হারে ছোট হয়ে সম্পূর্ণ দেখাবে।
          </p>
        </div>

        {/* 3. Destination Selector */}
        <div className="space-y-3 pt-2 border-t border-[var(--theme-border)]">
          <label className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-[var(--theme-heading)]" />
            <span>ব্যানারে ক্লিক করলে কোথায় যাবে (Destination)</span>
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(
              [
                { id: 'combo', label: 'কম্বো অফার' },
                { id: 'product', label: 'নির্দিষ্ট পণ্য' },
                { id: 'category', label: 'ক্যাটাগরি' },
                { id: 'custom_url', label: 'Custom URL' },
                { id: 'none', label: 'কোনো লিঙ্ক নয়' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setDestinationType(opt.id);
                  if (opt.id === 'custom_url' || opt.id === 'none') {
                    setDestinationTargetId('');
                  } else if (opt.id !== destinationType) {
                    setDestinationTargetId('');
                  }
                }}
                className={`min-h-[38px] px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  destinationType === opt.id
                    ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                    : 'bg-[var(--theme-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {destinationType === 'combo' && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                বিদ্যমান Combo Offer নির্বাচন করুন *
              </label>
              <select
                value={destinationTargetId}
                onChange={(e) => setDestinationTargetId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              >
                <option value="">-- একটি কম্বো অফার বেছে নিন --</option>
                {sortedCombos.map((combo) => {
                  const live = isComboCurrentlyActive(combo);
                  return (
                    <option key={combo.id} value={combo.id}>
                      {combo.name} — {formatBDT(combo.fixedPrice)} {live ? '(লাইভ)' : '(বন্ধ/মেয়াদোত্তীর্ণ)'}
                    </option>
                  );
                })}
              </select>
              {sortedCombos.length === 0 && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  কোনো Combo Offer পাওয়া যায়নি। প্রথমে Combo Offer Management থেকে একটি অফার তৈরি করুন।
                </p>
              )}
            </div>
          )}

          {destinationType === 'product' && (
            <div className="space-y-2">
              <input
                type="search"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="পণ্য খুঁজুন (নাম বা SKU কোড)..."
                className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
              <select
                value={destinationTargetId}
                onChange={(e) => setDestinationTargetId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              >
                <option value="">-- একটি পণ্য বেছে নিন --</option>
                {filteredProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({product.code}) — {formatBDT(product.sellingPrice ?? 0)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {destinationType === 'category' && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                ক্যাটাগরি নির্বাচন করুন *
              </label>
              <select
                value={destinationTargetId}
                onChange={(e) => setDestinationTargetId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              >
                <option value="">-- একটি ক্যাটাগরি বেছে নিন --</option>
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nameBn || cat.nameEn}
                    {cat.nameBn && cat.nameEn ? ` (${cat.nameEn})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {destinationType === 'custom_url' && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                Custom URL লিখুন (`https://...` অথবা `/...`) *
              </label>
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://baparishop.vercel.app/... বা /combos"
                className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </div>
          )}

          <p className="text-[11px] text-[var(--theme-text-secondary)]">
            নির্বাচিত লক্ষ্য: <strong className="text-[var(--theme-heading)]">{destinationSummary}</strong>
          </p>
        </div>

        {/* 4. Timing Controls (Delay & Repeat Interval) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--theme-border)]">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-[var(--theme-heading)]">
              কতক্ষণ পর দেখাবে ({MIN_POPUP_DELAY_SEC}–{MAX_POPUP_DELAY_SEC} সেকেন্ড)
            </span>
            <input
              type="number"
              min={MIN_POPUP_DELAY_SEC}
              max={MAX_POPUP_DELAY_SEC}
              value={delaySeconds}
              onChange={(e) => setDelaySeconds(Number(e.target.value) || 0)}
              className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
            <span className="block text-[10.5px] text-[var(--theme-text-secondary)]">
              0 দিলে ওয়েবসাইটে ঢোকার সাথে সাথেই দেখাবে।
            </span>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-bold text-[var(--theme-heading)]">
              কতদিন পর পুনরায় দেখাবে ({MIN_POPUP_REPEAT_DAYS}–{MAX_POPUP_REPEAT_DAYS} দিন)
            </span>
            <input
              type="number"
              min={MIN_POPUP_REPEAT_DAYS}
              max={MAX_POPUP_REPEAT_DAYS}
              value={repeatAfterDays}
              onChange={(e) => setRepeatAfterDays(Number(e.target.value) || 0)}
              className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
            <span className="block text-[10.5px] text-[var(--theme-text-secondary)]">
              0 দিলে নতুন ভিজিট/ট্যাবে একবার দেখাবে; 1 দিলে বন্ধ করার ১ দিন পর দেখাবে।
            </span>
          </label>
        </div>

        {/* 5. Alt Text & Reset Option */}
        <div className="space-y-3 pt-2 border-t border-[var(--theme-border)]">
          <label className="space-y-1 text-xs block">
            <span className="font-semibold text-[var(--theme-text-secondary)]">
              ব্যানার বর্ণনা / Alt Text (ঐচ্ছিক, SEO ও অ্যাক্সেসিবিলিটি)
            </span>
            <input
              type="text"
              maxLength={160}
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="যেমন: ঈদ কম্বো অফার — সীমিত সময়ের ছাড়"
              className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
          </label>

          {settings && (
            <label className="flex items-start gap-2.5 text-xs text-[var(--theme-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={bumpRevision}
                onChange={(e) => setBumpRevision(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[var(--theme-btn-primary)]"
              />
              <span>
                <strong className="text-[var(--theme-heading)]">আগের কাস্টমারদের আবার দেখান</strong> (এটি চালু রাখলে যারা আগে ব্যানার বন্ধ করেছিলেন তারাও আপডেট করা ব্যানারটি নতুনভাবে দেখবেন।)
              </span>
            </label>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[var(--theme-border)]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving || uploading}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'সেভ হচ্ছে...' : settings ? 'আপডেট সেভ করুন' : 'ব্যানার সেভ করুন'}</span>
            </button>

            <button
              type="button"
              disabled={!imageDataUrl}
              onClick={() => setPreviewOpen(true)}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white hover:bg-[var(--theme-bg)] text-[var(--theme-heading)] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
            >
              <Eye className="w-4 h-4 text-[var(--theme-heading)]" />
              <span>Preview</span>
            </button>
          </div>

          {settings && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ব্যানার ডিলিট</span>
            </button>
          )}
        </div>

        {/* Inline Delete Confirmation */}
        {confirmDelete && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
            <span className="font-semibold text-rose-900">
              আপনি কি নিশ্চিতভাবে এই Welcome Popup Banner মুছে ফেলতে চান?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="min-h-[36px] px-3.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'মুছছে...' : 'হ্যাঁ, মুছে ফেলুন'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border-strong)] bg-white text-[var(--theme-text-secondary)] font-semibold cursor-pointer"
              >
                বাতিল
              </button>
            </div>
          </div>
        )}

        {settings?.updatedAt && (
          <p className="text-[11px] text-[var(--theme-text-secondary)] text-right">
            সর্বশেষ আপডেট: {formatBanglaTimestamp(settings.updatedAt)} · রিভিশন #{settings.revision}
          </p>
        )}
      </form>

      {/* Live Preview Modal */}
      <WelcomePopupModal
        open={previewOpen}
        settings={draftSettings}
        action={previewAction}
        shopName={shopName}
        onClose={() => setPreviewOpen(false)}
        onNavigateInternal={() => setPreviewOpen(false)}
        previewMode
      />
    </div>
  );
};
