import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Monitor,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  SunMedium,
  MoonStar,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type { LoginPageSettings, SaveLoginPageSettingsInput } from '../types/loginPage';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import {
  compressLoginBgImage,
  DEFAULT_LOGIN_DESKTOP_BG_URL,
  DEFAULT_LOGIN_MOBILE_BG_URL,
  estimateDataUrlKb,
  getDefaultLoginPageSettings,
  loginPageSettingsEqual,
  toSaveLoginPageInput,
} from '../utils/loginPageSettings';
import { getContrastRatio, HEX_COLOR_RE, hexToRgba, isDarkColor, mixHex } from '../utils/themeSettings';
import { LoginPageBackdrop } from './LoginPageBackdrop';

interface AdminLoginPageSettingsCardProps {
  loginPageSettings: LoginPageSettings;
  shopName?: string;
  onSaveLoginPageSettings: (next: SaveLoginPageSettingsInput) => Promise<void>;
  onResetLoginPageSettings: () => Promise<void>;
}

const OFFICIAL_LOGIN_LOGO = '/assets/aistudio/AK.BD_48c37c9e.png';

interface ColorInputRowProps {
  labelEn: string;
  labelBn: string;
  hintBn: string;
  value: string;
  defaultValue: string;
  onChange: (nextHex: string) => void;
  onReset: () => void;
}

const ColorInputRow: React.FC<ColorInputRowProps> = ({
  labelEn,
  labelBn,
  hintBn,
  value,
  defaultValue,
  onChange,
  onReset,
}) => {
  const [hexDraft, setHexDraft] = useState(value.toUpperCase());

  useEffect(() => {
    setHexDraft(value.toUpperCase());
  }, [value]);

  const isInvalid = !HEX_COLOR_RE.test(hexDraft.trim());
  const isModified = value.toUpperCase() !== defaultValue.toUpperCase();

  const handleTextChange = (raw: string) => {
    let clean = raw.toUpperCase().replace(/[^#0-9A-F]/g, '');
    if (clean && !clean.startsWith('#')) {
      clean = '#' + clean;
    }
    clean = clean.slice(0, 7);
    setHexDraft(clean);
    if (HEX_COLOR_RE.test(clean)) {
      onChange(clean);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-3 border-b border-[var(--theme-border)] last:border-b-0">
      <div className="min-w-0 flex-1 pr-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-bold text-[var(--theme-heading)] truncate">{labelEn}</span>
          {isModified && (
            <span className="text-[10px] font-bold text-[var(--theme-accent-soft-text)] shrink-0">
              পরিবর্তিত
            </span>
          )}
        </div>
        <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 leading-snug">
          {labelBn} · {hintBn}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <label
          className="relative w-10 h-10 rounded-xl border border-[var(--theme-border-strong)] overflow-hidden cursor-pointer shrink-0 shadow-xs"
          style={{ backgroundColor: value }}
          title={`${labelEn} নির্বাচন করুন`}
        >
          <input
            type="color"
            value={HEX_COLOR_RE.test(value) ? value : defaultValue}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
            aria-label={`${labelEn} Color Picker`}
          />
        </label>

        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={() => {
            if (!HEX_COLOR_RE.test(hexDraft.trim())) {
              setHexDraft(value.toUpperCase());
            }
          }}
          spellCheck={false}
          maxLength={7}
          aria-label={`${labelEn} HEX Code`}
          className={`w-[92px] min-h-[40px] px-2.5 rounded-xl border font-mono-num text-xs font-bold uppercase bg-[var(--theme-input-bg)] text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 ${
            isInvalid
              ? 'border-[var(--theme-error)] focus:ring-[var(--theme-error-border)]'
              : 'border-[var(--theme-border)] focus:border-[var(--theme-btn-primary)] focus:ring-[var(--theme-accent-soft)]'
          }`}
        />

        <button
          type="button"
          onClick={onReset}
          disabled={!isModified}
          title="ডিফল্ট কালার ফিরিয়ে আনুন"
          aria-label={`Reset ${labelEn}`}
          className={`min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center transition shrink-0 ${
            isModified
              ? 'border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] cursor-pointer'
              : 'border-transparent text-[var(--theme-text-muted)] opacity-35 cursor-not-allowed'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface SliderRowProps {
  id: string;
  labelEn: string;
  labelBn: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  defaultValue: number;
  onChange: (next: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  id,
  labelEn,
  labelBn,
  value,
  min,
  max,
  step = 1,
  unit,
  defaultValue,
  onChange,
}) => {
  const isModified = value !== defaultValue;
  return (
    <div className="space-y-2 py-3 border-b border-[var(--theme-border)] last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="min-w-0">
          <div className="text-[13px] font-bold text-[var(--theme-heading)] truncate">{labelEn}</div>
          <div className="text-[11px] text-[var(--theme-text-secondary)]">{labelBn}</div>
        </label>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono-num text-xs font-bold text-[var(--theme-heading)] bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] rounded-lg px-2 py-1 min-w-[56px] text-center">
            {value}
            {unit}
          </span>
          {isModified && (
            <button
              type="button"
              onClick={() => onChange(defaultValue)}
              title="ডিফল্ট মানে ফিরুন"
              className="w-7 h-7 rounded-lg border border-[var(--theme-border)] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#15332F] bg-[var(--theme-bg-soft)] border border-[var(--theme-border)]"
      />
    </div>
  );
};

interface ImageSlotProps {
  title: string;
  sizeText: string;
  ratioText: string;
  icon: React.ComponentType<{ className?: string }>;
  customDataUrl: string;
  fallbackUrl: string;
  removed: boolean;
  uploading: boolean;
  onUploadFile: (file: File | undefined) => void;
  onClearCustom: () => void;
}

const ImageUploadSlot: React.FC<ImageSlotProps> = ({
  title,
  sizeText,
  ratioText,
  icon: Icon,
  customDataUrl,
  fallbackUrl,
  removed,
  uploading,
  onUploadFile,
  onClearCustom,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const previewUrl = removed ? '' : customDataUrl || fallbackUrl;
  const hasCustom = Boolean(customDataUrl);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onUploadFile(e.dataTransfer.files?.[0]);
      }}
      className={`rounded-2xl border-2 border-dashed p-3.5 transition flex flex-col gap-3 ${
        dragging
          ? 'border-[#E6531B] bg-[#E6531B]/5'
          : 'border-[var(--theme-border-strong)] bg-[var(--theme-bg)]/55'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-4 h-4 text-[var(--theme-heading)] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--theme-heading)] truncate">{title}</div>
            <div className="text-[10.5px] font-mono-num text-[var(--theme-text-secondary)]">
              {sizeText} · Ratio {ratioText}
            </div>
          </div>
        </div>
        <span className="text-[10px] font-semibold text-[var(--theme-text-muted)] shrink-0">
          JPG, PNG, WebP
        </span>
      </div>

      <div className="flex items-center gap-3">
        <div className="w-[82px] h-[72px] rounded-xl overflow-hidden border border-[var(--theme-border)] bg-[#15332F] shrink-0 flex items-center justify-center">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-[9px] font-semibold text-white/80 text-center px-1">
              No Image
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="text-[11px] font-semibold text-[var(--theme-heading)] truncate">
            {removed
              ? 'ছবি সরানো হয়েছে'
              : hasCustom
                ? `কাস্টম ছবি (${estimateDataUrlKb(customDataUrl)} KB)`
                : 'ডিফল্ট AI ফ্যাশন ছবি সক্রিয়'}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              onUploadFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-[var(--theme-btn-text)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <RefreshCw className="w-3 h-3 animate-spin" />
              ) : (
                <Upload className="w-3 h-3" />
              )}
              <span>{hasCustom ? 'Replace' : 'Upload'}</span>
            </button>
            {hasCustom && (
              <button
                type="button"
                disabled={uploading}
                onClick={onClearCustom}
                className="min-h-[34px] px-2.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-card)] text-[11px] font-semibold text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] cursor-pointer"
              >
                AI Default
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AdminLoginPageSettingsCard: React.FC<AdminLoginPageSettingsCardProps> = ({
  loginPageSettings,
  shopName = 'BAPARI SHOP',
  onSaveLoginPageSettings,
  onResetLoginPageSettings,
}) => {
  const defaults = useMemo(() => getDefaultLoginPageSettings(), []);
  const [draft, setDraft] = useState<LoginPageSettings>(loginPageSettings);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('mobile');
  const [positionTab, setPositionTab] = useState<'desktop' | 'mobile'>('mobile');
  const [uploadingSlot, setUploadingSlot] = useState<'mobile' | 'desktop' | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const dirty = useMemo(
    () => !loginPageSettingsEqual(draft, loginPageSettings),
    [draft, loginPageSettings]
  );

  useEffect(() => {
    if (!dirty) {
      setDraft(loginPageSettings);
    }
  }, [loginPageSettings, dirty]);

  const btnContrast = useMemo(
    () => getContrastRatio(draft.buttonColor, draft.buttonTextColor),
    [draft.buttonColor, draft.buttonTextColor]
  );

  const flashSuccess = (text: string) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 4200);
  };

  const updateField = <K extends keyof SaveLoginPageSettingsInput>(
    key: K,
    value: SaveLoginPageSettingsInput[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setError('');
  };

  const handleSlotUpload = async (slot: 'mobile' | 'desktop', file: File | undefined) => {
    if (!file) return;
    setError('');
    setMessage('');
    setUploadingSlot(slot);
    try {
      const compressed = await compressLoginBgImage(file);
      if (slot === 'mobile') {
        setDraft((prev) => ({
          ...prev,
          bgMobileImageDataUrl: compressed,
          bgImageRemoved: false,
        }));
        setPreviewViewport('mobile');
        setPositionTab('mobile');
      } else {
        setDraft((prev) => ({
          ...prev,
          bgImageDataUrl: compressed,
          bgImageRemoved: false,
        }));
        setPreviewViewport('desktop');
        setPositionTab('desktop');
      }
      flashSuccess(
        `${slot === 'mobile' ? 'Mobile (9:16)' : 'Desktop (16:9)'} ছবি অটো-কম্প্রেস (${estimateDataUrlKb(
          compressed
        )} KB) হয়ে স্বয়ংক্রিয় Blur, Overlay ও Gradient সহ প্রিভিউতে বসেছে।`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveAllImages = () => {
    setDraft((prev) => ({
      ...prev,
      bgImageDataUrl: '',
      bgMobileImageDataUrl: '',
      bgImageRemoved: true,
    }));
    setError('');
    flashSuccess('ব্যাকগ্রাউন্ড ছবি সরানো হয়েছে। এখন শুধু সফট গ্রেডিয়েন্ট ব্যাকগ্রাউন্ড দেখাবে।');
  };

  const handleRestoreAiDefaults = () => {
    setDraft((prev) => ({
      ...prev,
      bgImageDataUrl: '',
      bgMobileImageDataUrl: '',
      bgImageRemoved: false,
    }));
    setError('');
    flashSuccess('ডিফল্ট AI পাঞ্জাবি, থ্রি-পিস ও জুতার ব্যাকগ্রাউন্ড ফিরিয়ে আনা হয়েছে।');
  };

  const applyPositionPreset = (x: number, y: number) => {
    if (positionTab === 'desktop') {
      setDraft((prev) => ({ ...prev, bgDesktopPositionX: x, bgDesktopPositionY: y }));
    } else {
      setDraft((prev) => ({ ...prev, bgMobilePositionX: x, bgMobilePositionY: y }));
    }
  };

  const handleSave = async () => {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await onSaveLoginPageSettings(toSaveLoginPageInput(draft));
      flashSuccess('Login Page ডিজাইন সফলভাবে সেভ হয়েছে! সব ডিভাইসে আপডেটেড ডিজাইন দেখা যাবে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Page সেটিংস সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaultAndSave = async () => {
    setError('');
    setMessage('');
    setResetting(true);
    try {
      await onResetLoginPageSettings();
      setDraft(getDefaultLoginPageSettings());
      setConfirmReset(false);
      flashSuccess('Login Page সফলভাবে Default ফ্যাশন ডিজাইনে রিসেট হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ডিফল্ট রিসেট করা যায়নি।');
    } finally {
      setResetting(false);
    }
  };

  const activePosX =
    positionTab === 'desktop' ? draft.bgDesktopPositionX : draft.bgMobilePositionX;
  const activePosY =
    positionTab === 'desktop' ? draft.bgDesktopPositionY : draft.bgMobilePositionY;

  return (
    <div className="space-y-5">
      {/* Header Status Card */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <ImageIcon className="w-4 h-4 text-[var(--theme-icon)] shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
              Login Page Background Customization
            </h3>
            {dirty && (
              <span className="text-[11px] font-bold text-[var(--theme-warning)]">
                · Unsaved Changes
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--theme-text-secondary)]">
            যেকোনো নতুন ছবি আপলোড করলেই স্বয়ংক্রিয়ভাবে Soft Blur, Overlay ও Smooth Gradient প্রয়োগ হবে — আলাদা এডিট ছাড়াই।
          </p>
          {loginPageSettings.updatedAt && (
            <p className="text-[11px] text-[var(--theme-text-muted)]">
              সর্বশেষ আপডেট: {formatBanglaTimestamp(loginPageSettings.updatedAt)}
            </p>
          )}
        </div>
        <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)] shrink-0">
          Firebase Spark Plan · ফ্রি
        </span>
      </div>

      {message && (
        <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-4 py-3 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-[var(--theme-error-bg)] border border-[var(--theme-error-border)] px-4 py-3 text-xs font-semibold text-[var(--theme-error)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Split: Controls (Left) + Live Preview (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* 1. Background Image Upload Box (Mobile 9:16 + Desktop 16:9) */}
          <section className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                  Background Image Upload
                </h4>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  Recommended: Mobile 1080 × 1920 px (9:16) · Desktop 1920 × 1080 px (16:9) · JPG, PNG, WebP
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!draft.bgImageRemoved ? (
                  <button
                    type="button"
                    onClick={handleRemoveAllImages}
                    disabled={Boolean(uploadingSlot)}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] text-[var(--theme-error)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove Image</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRestoreAiDefaults}
                    disabled={Boolean(uploadingSlot)}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-card)] text-[var(--theme-heading)] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>AI Default ছবি ফেরান</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <ImageUploadSlot
                title="Mobile Background"
                sizeText="1080 × 1920 px"
                ratioText="9:16"
                icon={Smartphone}
                customDataUrl={draft.bgMobileImageDataUrl}
                fallbackUrl={draft.bgImageDataUrl || DEFAULT_LOGIN_MOBILE_BG_URL}
                removed={draft.bgImageRemoved}
                uploading={uploadingSlot === 'mobile'}
                onUploadFile={(f) => handleSlotUpload('mobile', f)}
                onClearCustom={() => updateField('bgMobileImageDataUrl', '')}
              />

              <ImageUploadSlot
                title="Desktop Background"
                sizeText="1920 × 1080 px"
                ratioText="16:9"
                icon={Monitor}
                customDataUrl={draft.bgImageDataUrl}
                fallbackUrl={DEFAULT_LOGIN_DESKTOP_BG_URL}
                removed={draft.bgImageRemoved}
                uploading={uploadingSlot === 'desktop'}
                onUploadFile={(f) => handleSlotUpload('desktop', f)}
                onClearCustom={() => updateField('bgImageDataUrl', '')}
              />
            </div>
          </section>

          {/* 2. Automatic Blur, Dark/Light Overlay, Gradient, Brightness & Opacity */}
          <section className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                  Automatic Blur & Effects
                </h4>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  ছবি বদলালেও এই ইফেক্টগুলো স্বয়ংক্রিয়ভাবে নতুন ছবিতে প্রয়োগ হবে
                </p>
              </div>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] shrink-0">
                <button
                  type="button"
                  onClick={() => updateField('bgOverlayTone', 'dark')}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    draft.bgOverlayTone === 'dark'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <MoonStar className="w-3 h-3" />
                  <span>Dark Overlay</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateField('bgOverlayTone', 'light')}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    draft.bgOverlayTone === 'light'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <SunMedium className="w-3 h-3" />
                  <span>Light Overlay</span>
                </button>
              </div>
            </div>
            <div className="px-4">
              <SliderRow
                id="login-bg-blur"
                labelEn="Background Blur Amount"
                labelBn="স্বয়ংক্রিয় সফট ব্লার"
                value={draft.bgBlurPx}
                min={0}
                max={30}
                unit="px"
                defaultValue={defaults.bgBlurPx}
                onChange={(v) => updateField('bgBlurPx', v)}
              />
              <SliderRow
                id="login-bg-overlay-opacity"
                labelEn="Overlay Strength"
                labelBn="Dark/Light ওভারলে ঘনত্ব"
                value={draft.bgOverlayOpacity}
                min={0}
                max={95}
                unit="%"
                defaultValue={defaults.bgOverlayOpacity}
                onChange={(v) => updateField('bgOverlayOpacity', v)}
              />
              <SliderRow
                id="login-bg-gradient"
                labelEn="Soft Gradient Fade"
                labelBn="ছবি থেকে কার্ডে মিশে যাওয়ার গ্রেডিয়েন্ট"
                value={draft.bgGradientStrength}
                min={0}
                max={100}
                unit="%"
                defaultValue={defaults.bgGradientStrength}
                onChange={(v) => updateField('bgGradientStrength', v)}
              />
              <SliderRow
                id="login-bg-brightness"
                labelEn="Brightness Adjustment"
                labelBn="ছবির উজ্জ্বলতা"
                value={draft.bgBrightness}
                min={30}
                max={150}
                unit="%"
                defaultValue={defaults.bgBrightness}
                onChange={(v) => updateField('bgBrightness', v)}
              />
              <SliderRow
                id="login-bg-opacity"
                labelEn="Opacity Adjustment"
                labelBn="ব্যাকগ্রাউন্ড ছবির দৃশ্যমানতা"
                value={draft.bgOpacity}
                min={0}
                max={100}
                unit="%"
                defaultValue={defaults.bgOpacity}
                onChange={(v) => updateField('bgOpacity', v)}
              />
            </div>
          </section>

          {/* 3. Separate Desktop & Mobile Image Position */}
          <section className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                  Image Position (Desktop & Mobile)
                </h4>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  আলাদাভাবে ছবির ফোকাস পজিশন ঠিক করুন
                </p>
              </div>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPositionTab('mobile');
                    setPreviewViewport('mobile');
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    positionTab === 'mobile'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <Smartphone className="w-3 h-3" />
                  <span>Mobile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPositionTab('desktop');
                    setPreviewViewport('desktop');
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    positionTab === 'desktop'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <Monitor className="w-3 h-3" />
                  <span>Desktop</span>
                </button>
              </div>
            </div>

            <div className="px-4 py-3 space-y-2">
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  { label: 'Top', x: 50, y: 15 },
                  { label: 'Center', x: 50, y: 50 },
                  { label: 'Bottom', x: 50, y: 85 },
                  { label: 'Left', x: 18, y: 50 },
                  { label: 'Right', x: 82, y: 50 },
                ].map((preset) => {
                  const active = activePosX === preset.x && activePosY === preset.y;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyPositionPreset(preset.x, preset.y)}
                      className={`min-h-[32px] px-3 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-[var(--theme-btn-secondary)] text-white border-[var(--theme-btn-secondary)]'
                          : 'bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] border-[var(--theme-border)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <SliderRow
                id={`login-pos-x-${positionTab}`}
                labelEn={`${positionTab === 'desktop' ? 'Desktop' : 'Mobile'} Horizontal (X)`}
                labelBn="ডান-বাম অবস্থান"
                value={activePosX}
                min={0}
                max={100}
                unit="%"
                defaultValue={
                  positionTab === 'desktop'
                    ? defaults.bgDesktopPositionX
                    : defaults.bgMobilePositionX
                }
                onChange={(v) =>
                  updateField(
                    positionTab === 'desktop' ? 'bgDesktopPositionX' : 'bgMobilePositionX',
                    v
                  )
                }
              />
              <SliderRow
                id={`login-pos-y-${positionTab}`}
                labelEn={`${positionTab === 'desktop' ? 'Desktop' : 'Mobile'} Vertical (Y)`}
                labelBn="উপর-নিচ অবস্থান"
                value={activePosY}
                min={0}
                max={100}
                unit="%"
                defaultValue={
                  positionTab === 'desktop'
                    ? defaults.bgDesktopPositionY
                    : defaults.bgMobilePositionY
                }
                onChange={(v) =>
                  updateField(
                    positionTab === 'desktop' ? 'bgDesktopPositionY' : 'bgMobilePositionY',
                    v
                  )
                }
              />
            </div>
          </section>

          {/* 4. All 8 Login Page Colors (Color Picker + HEX Code) */}
          <section className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)]">
              <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                Login Page Colors
              </h4>
              <p className="text-[11px] text-[var(--theme-text-secondary)]">
                Color Picker ও HEX Code দিয়ে প্রতিটি অংশের রং আলাদাভাবে পরিবর্তন করুন
              </p>
            </div>
            <div className="px-4">
              <ColorInputRow
                labelEn="Background Color"
                labelBn="কার্ডের বাইরের মূল ব্যাকগ্রাউন্ড"
                hintBn="ডিফল্ট Soft Cream (#EAE6DC)"
                value={draft.pageBgColor}
                defaultValue={defaults.pageBgColor}
                onChange={(hex) => updateField('pageBgColor', hex)}
                onReset={() => updateField('pageBgColor', defaults.pageBgColor)}
              />
              <ColorInputRow
                labelEn="Login Card Color"
                labelBn="লগইন কার্ডের ব্যাকগ্রাউন্ড"
                hintBn="ডিফল্ট Off-White (#F7F6F2)"
                value={draft.cardBgColor}
                defaultValue={defaults.cardBgColor}
                onChange={(hex) => updateField('cardBgColor', hex)}
                onReset={() => updateField('cardBgColor', defaults.cardBgColor)}
              />
              <SliderRow
                id="login-card-opacity"
                labelEn="Login Card Translucency"
                labelBn="কার্ডের স্বচ্ছতা (কম হলে হালকা Translucent গ্লাস)"
                value={draft.cardOpacity}
                min={50}
                max={100}
                unit="%"
                defaultValue={defaults.cardOpacity}
                onChange={(v) => updateField('cardOpacity', v)}
              />
              <ColorInputRow
                labelEn="Button Color"
                labelBn="লগইন বাটন ও অ্যাক্টিভ ট্যাব লাইন"
                hintBn="ডিফল্ট Dark Green (#15332F)"
                value={draft.buttonColor}
                defaultValue={defaults.buttonColor}
                onChange={(hex) => updateField('buttonColor', hex)}
                onReset={() => updateField('buttonColor', defaults.buttonColor)}
              />
              <ColorInputRow
                labelEn="Button Text Color"
                labelBn="লগইন বাটনের লেখা ও আইকন"
                hintBn="ডিফল্ট White (#FFFFFF)"
                value={draft.buttonTextColor}
                defaultValue={defaults.buttonTextColor}
                onChange={(hex) => updateField('buttonTextColor', hex)}
                onReset={() => updateField('buttonTextColor', defaults.buttonTextColor)}
              />
              <ColorInputRow
                labelEn="Border Color"
                labelBn="কার্ড ও ডিভাইডার বর্ডার"
                hintBn="ডিফল্ট Subtle Warm Border (#DDD9CE)"
                value={draft.cardBorderColor}
                defaultValue={defaults.cardBorderColor}
                onChange={(hex) => updateField('cardBorderColor', hex)}
                onReset={() => updateField('cardBorderColor', defaults.cardBorderColor)}
              />
              <ColorInputRow
                labelEn="Overlay Color"
                labelBn="ব্যাকগ্রাউন্ড ছবির ওপরের ওভারলে"
                hintBn="ডিফল্ট Deep Forest Green (#15332F)"
                value={draft.bgOverlayColor}
                defaultValue={defaults.bgOverlayColor}
                onChange={(hex) => updateField('bgOverlayColor', hex)}
                onReset={() => updateField('bgOverlayColor', defaults.bgOverlayColor)}
              />
              <ColorInputRow
                labelEn="Logo Area Background"
                labelBn="লোগোর গোল ফ্রেমের ব্যাকগ্রাউন্ড"
                hintBn="ডিফল্ট White (#FFFFFF)"
                value={draft.logoBgColor}
                defaultValue={defaults.logoBgColor}
                onChange={(hex) => updateField('logoBgColor', hex)}
                onReset={() => updateField('logoBgColor', defaults.logoBgColor)}
              />
              <ColorInputRow
                labelEn="Input Field Color"
                labelBn="মোবাইল নম্বর ও ফর্ম ইনপুট ফিল্ড"
                hintBn="ডিফল্ট White (#FFFFFF)"
                value={draft.inputBgColor}
                defaultValue={defaults.inputBgColor}
                onChange={(hex) => updateField('inputBgColor', hex)}
                onReset={() => updateField('inputBgColor', defaults.inputBgColor)}
              />
            </div>

            {btnContrast < 3.5 && (
              <div className="mx-4 mb-4 rounded-xl bg-[var(--theme-warning-bg)] border border-[var(--theme-warning-border)] px-3.5 py-2.5 text-[11px] text-[var(--theme-warning)] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  লগইন বাটন ও লেখার কনট্রাস্ট কম ({btnContrast.toFixed(1)}:1)। স্পষ্ট পড়ার জন্য গাঢ় বাটনে সাদা লেখা ব্যবহার করুন।
                </span>
              </div>
            )}
          </section>
        </div>

        {/* Right: Sticky Live Preview + Save / Reset */}
        <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4 min-w-0">
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                  Live Preview
                </h4>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  রেফারেন্স ডিজাইনের তাৎক্ষণিক প্রিভিউ
                </p>
              </div>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewViewport('mobile');
                    setPositionTab('mobile');
                  }}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <Smartphone className="w-3 h-3" />
                  <span>Mobile</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewViewport('desktop');
                    setPositionTab('desktop');
                  }}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <Monitor className="w-3 h-3" />
                  <span>Desktop</span>
                </button>
              </div>
            </div>

            <div
              className="p-4 flex justify-center transition-colors duration-200"
              style={{ backgroundColor: draft.pageBgColor }}
            >
              <UnifiedLoginMiniPreview
                settings={draft}
                shopName={shopName}
                viewport={previewViewport}
              />
            </div>
          </div>

          {/* Save & Reset Card */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || resetting || Boolean(uploadingSlot) || !dirty}
              className={`w-full min-h-[46px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition ${
                dirty && !saving && !resetting && !uploadingSlot
                  ? 'bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-[var(--theme-btn-text)] cursor-pointer shadow-xs'
                  : 'bg-[var(--theme-bg-disabled)] text-[var(--theme-text-muted)] cursor-not-allowed'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{saving ? 'সেভ হচ্ছে...' : 'Save Changes'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              {dirty && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(loginPageSettings);
                    setError('');
                    setConfirmReset(false);
                  }}
                  disabled={saving || resetting}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] hover:bg-[var(--theme-bg-soft)] text-xs font-bold text-[var(--theme-heading)] transition cursor-pointer"
                >
                  বাতিল করুন
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmReset((v) => !v)}
                disabled={saving || resetting || Boolean(uploadingSlot)}
                className={`${dirty ? '' : 'col-span-2'} min-h-[40px] px-3 rounded-xl border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] hover:opacity-90 text-xs font-bold text-[var(--theme-error)] inline-flex items-center justify-center gap-1.5 transition cursor-pointer`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Default</span>
              </button>
            </div>

            {confirmReset && (
              <div className="rounded-xl border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] p-3 space-y-2.5">
                <p className="text-[11px] font-semibold text-[var(--theme-error)] leading-relaxed">
                  Login Page-এর সব ছবি, ব্লার, ওভারলে, গ্রেডিয়েন্ট এবং ৮টি কালার Default ফ্যাশন ডিজাইনে ফিরে যাবে ও Firestore-এ সেভ হবে। নিশ্চিত?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDefaultAndSave}
                    disabled={resetting}
                    className="flex-1 min-h-[36px] px-3 rounded-lg bg-[var(--theme-error)] text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    {resetting ? 'রিসেট হচ্ছে...' : 'হ্যাঁ, Default সেভ করুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    disabled={resetting}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-card)] text-xs font-semibold text-[var(--theme-heading)] cursor-pointer"
                  >
                    না
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------- Reference-Faithful Live Preview ---------- */

const UnifiedLoginMiniPreview: React.FC<{
  settings: LoginPageSettings;
  shopName: string;
  viewport: 'desktop' | 'mobile';
}> = ({ settings, shopName, viewport }) => {
  const isMobile = viewport === 'mobile';
  const cardIsDark = isDarkColor(settings.cardBgColor);
  const cardBg = hexToRgba(
    settings.cardBgColor,
    Math.max(0.5, Math.min(1, settings.cardOpacity / 100))
  );
  const headingInk = cardIsDark ? '#F7F6F2' : '#15332F';
  const mutedInk = cardIsDark ? '#C9CFCB' : '#656A66';
  const divider = cardIsDark ? 'rgba(255,255,255,0.16)' : settings.cardBorderColor;
  const btnHover = mixHex(settings.buttonColor, '#000000', 0.14);

  return (
    <div
      className={`rounded-[26px] overflow-hidden border shadow-[0_24px_55px_-18px_rgba(21,51,47,0.34)] flex flex-col backdrop-blur-xl transition-all duration-200 ${
        isMobile ? 'w-[248px]' : 'w-full max-w-[292px]'
      }`}
      style={{
        backgroundColor: cardBg,
        borderColor: settings.cardBorderColor,
        color: headingInk,
      }}
    >
      {/* Top Hero Sheet */}
      <div
        className="relative pt-12 flex flex-col justify-end rounded-b-[24px] overflow-hidden border-b"
        style={{ borderColor: hexToRgba(settings.cardBorderColor, 0.72) }}
      >
        <LoginPageBackdrop
          settings={settings}
          viewportMode={viewport}
          fadeIntoColor={settings.cardBgColor}
        />

        <div className="relative z-10 px-4 pt-6 pb-3.5 text-center space-y-1.5">
          <div
            className="mx-auto w-[60px] h-[60px] rounded-full border-2 overflow-hidden flex items-center justify-center shadow-md"
            style={{
              backgroundColor: settings.logoBgColor,
              borderColor: hexToRgba(settings.buttonColor, 0.22),
            }}
          >
            <img
              src={OFFICIAL_LOGIN_LOGO}
              alt={shopName}
              referrerPolicy="no-referrer"
              className="w-[96px] h-[96px] max-w-none object-contain translate-y-[2px]"
            />
          </div>
          <div className="text-[12.5px] font-bold truncate" style={{ color: headingInk }}>
            {shopName}
          </div>
          <div className="text-[9px]" style={{ color: mutedInk }}>
            পাঞ্জাবি · থ্রি-পিস · জুতা
          </div>
        </div>

        {/* Underline Tabs */}
        <div className="relative z-10 grid grid-cols-2 px-4 text-[10px] font-bold">
          <div
            className="relative pb-2 pt-1 flex items-center justify-center gap-1"
            style={{ color: headingInk }}
          >
            <Phone className="w-2.5 h-2.5" />
            <span>কাস্টমার</span>
            <span
              className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-full"
              style={{ backgroundColor: settings.buttonColor }}
            />
          </div>
          <div
            className="pb-2 pt-1 flex items-center justify-center gap-1"
            style={{ color: mutedInk }}
          >
            <ShieldCheck className="w-2.5 h-2.5" />
            <span>স্টাফ</span>
          </div>
        </div>
      </div>

      {/* Bottom Translucent Form */}
      <div className="px-4 py-4 space-y-2.5">
        <div className="text-[9px] font-semibold" style={{ color: mutedInk }}>
          মোবাইল নম্বর
        </div>
        <div
          className="h-8 rounded-lg border px-2.5 flex items-center text-[9.5px] font-mono-num"
          style={{
            backgroundColor: settings.inputBgColor,
            borderColor: divider,
            color: mutedInk,
          }}
        >
          017XXXXXXXX
        </div>

        <div
          className="h-9 rounded-full flex items-center justify-center gap-1 text-[10px] font-bold shadow-sm mt-1"
          style={{
            background: `linear-gradient(135deg, ${settings.buttonColor} 0%, ${btnHover} 100%)`,
            color: settings.buttonTextColor,
          }}
        >
          <Phone className="w-2.5 h-2.5" />
          <span>লগইন করুন</span>
        </div>

        <div
          className="h-8 rounded-full border flex items-center justify-center gap-1 text-[9px] font-semibold"
          style={{
            backgroundColor: hexToRgba(settings.inputBgColor, 0.78),
            borderColor: divider,
            color: headingInk,
          }}
        >
          <UserRound className="w-2.5 h-2.5 text-[#E6531B]" />
          <span>গেস্ট হিসেবে প্রবেশ</span>
        </div>
      </div>
    </div>
  );
};
