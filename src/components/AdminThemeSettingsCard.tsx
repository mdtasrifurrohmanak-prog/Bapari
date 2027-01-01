import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  CopyCheck,
  Eye,
  Heart,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  Package,
  Palette,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { useThemeSettings } from '../context/themeContext';
import type {
  PanelColorPalette,
  SaveThemeSettingsInput,
  ThemeColorKey,
  ThemePanelKey,
  ThemeSettings,
} from '../types/theme';
import type {
  LoginPageSettings,
  SaveLoginPageSettingsInput,
} from '../types/loginPage';
import { getDefaultLoginPageSettings } from '../utils/loginPageSettings';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { AdminLoginPageSettingsCard } from './AdminLoginPageSettingsCard';
import {
  buildPanelCssVars,
  getContrastRatio,
  getDefaultThemeSettings,
  HEX_COLOR_RE,
  isDarkColor,
  THEME_COLOR_FIELDS,
  THEME_GROUPS,
  THEME_PRESETS,
  themeSettingsEqual,
} from '../utils/themeSettings';

interface AdminThemeSettingsCardProps {
  themeSettings: ThemeSettings;
  onSaveThemeSettings: (next: SaveThemeSettingsInput) => Promise<void>;
  onResetThemeSettings: () => Promise<void>;
  loginPageSettings?: LoginPageSettings;
  shopName?: string;
  onSaveLoginPageSettings?: (next: SaveLoginPageSettingsInput) => Promise<void>;
  onResetLoginPageSettings?: () => Promise<void>;
}

interface HexColorRowProps {
  index: number;
  labelEn: string;
  labelBn: string;
  hintBn: string;
  value: string;
  defaultValue: string;
  onChange: (nextHex: string) => void;
  onReset: () => void;
}

const HexColorRow: React.FC<HexColorRowProps> = ({
  index,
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

  const handleBlur = () => {
    if (!HEX_COLOR_RE.test(hexDraft.trim())) {
      setHexDraft(value.toUpperCase());
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-3 border-b border-[var(--theme-border)] last:border-b-0">
      <div className="min-w-0 flex-1 pr-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-num text-[11px] text-[var(--theme-text-muted)] shrink-0">
            {String(index).padStart(2, '0')}.
          </span>
          <span className="text-[13px] font-bold text-[var(--theme-heading)] truncate">
            {labelEn}
          </span>
          {isModified && (
            <span className="text-[10px] font-bold text-[var(--theme-accent-soft-text)] shrink-0">
              পরিবর্তিত
            </span>
          )}
        </div>
        <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5 pl-6 leading-snug">
          {labelBn} · {hintBn}
        </p>
      </div>

      <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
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
          onBlur={handleBlur}
          spellCheck={false}
          maxLength={7}
          aria-label={`${labelEn} HEX Code`}
          className={`w-[92px] min-h-[40px] px-2.5 rounded-xl border font-mono-num text-xs font-bold uppercase tracking-wide bg-[var(--theme-input-bg)] text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 ${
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

export const AdminThemeSettingsCard: React.FC<AdminThemeSettingsCardProps> = ({
  themeSettings,
  onSaveThemeSettings,
  onResetThemeSettings,
  loginPageSettings,
  shopName,
  onSaveLoginPageSettings,
  onResetLoginPageSettings,
}) => {
  const { setPreviewDraft } = useThemeSettings();
  const defaults = useMemo(() => getDefaultThemeSettings(), []);

  const [sectionTab, setSectionTab] = useState<'colors' | 'login'>('colors');
  const [draft, setDraft] = useState<ThemeSettings>(themeSettings);
  const [editingPanel, setEditingPanel] = useState<ThemePanelKey>('customer');
  const [liveShellPreview, setLiveShellPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmFullReset, setConfirmFullReset] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const dirty = useMemo(
    () => !themeSettingsEqual(draft, themeSettings),
    [draft, themeSettings]
  );

  // Sync incoming cloud theme when user has no unsaved edits
  useEffect(() => {
    if (!dirty) {
      setDraft(themeSettings);
    }
  }, [themeSettings, dirty]);

  // Apply live preview on the running app shell only when toggled on
  useEffect(() => {
    if (liveShellPreview) {
      setPreviewDraft(draft);
    } else {
      setPreviewDraft(null);
    }
  }, [liveShellPreview, draft, setPreviewDraft]);

  // Always clean up live preview draft when leaving Theme Customization
  useEffect(() => {
    return () => {
      setPreviewDraft(null);
    };
  }, [setPreviewDraft]);

  const activePalette = draft[editingPanel];
  const defaultPalette = defaults[editingPanel];
  const activePreviewVars = useMemo(() => buildPanelCssVars(activePalette), [activePalette]);

  const primaryBtnContrast = useMemo(
    () => getContrastRatio(activePalette.primaryButton, activePalette.buttonText),
    [activePalette.primaryButton, activePalette.buttonText]
  );
  const secondaryBtnContrast = useMemo(
    () => getContrastRatio(activePalette.secondaryButton, activePalette.buttonText),
    [activePalette.secondaryButton, activePalette.buttonText]
  );

  const flashSuccess = (text: string) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 4000);
  };

  const updateColor = (key: ThemeColorKey, value: string) => {
    const clean = value.toUpperCase();
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      [editingPanel]: {
        ...prev[editingPanel],
        [key]: clean,
      },
    }));
    setError('');
  };

  const resetSingleColor = (key: ThemeColorKey) => {
    updateColor(key, defaultPalette[key]);
  };

  const applyPreset = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      presetId: preset.id,
      customer: { ...preset.customer },
      admin: { ...preset.admin },
    }));
    setError('');
    setConfirmFullReset(false);
    flashSuccess(`"${preset.nameBn}" প্রিসেট প্রিভিউতে লোড হয়েছে — স্থায়ী করতে Save Changes চাপুন।`);
  };

  const copyPanelPaletteToBoth = () => {
    const otherPanel: ThemePanelKey = editingPanel === 'customer' ? 'admin' : 'customer';
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      [otherPanel]: { ...prev[editingPanel] },
    }));
    flashSuccess(
      editingPanel === 'customer'
        ? 'Customer Panel-এর সব কালার Admin Panel-এ কপি হয়েছে।'
        : 'Admin Panel-এর সব কালার Customer Panel-এ কপি হয়েছে।'
    );
  };

  const handleResetActivePanelDraft = () => {
    setDraft((prev) => ({
      ...prev,
      presetId: 'custom',
      [editingPanel]: { ...defaults[editingPanel] },
    }));
    flashSuccess(
      `${editingPanel === 'customer' ? 'Customer Panel' : 'Admin Panel'}-এর ডিফল্ট কালার প্রিভিউতে ফিরিয়ে আনা হয়েছে।`
    );
  };

  const handleDiscardDraft = () => {
    setDraft(themeSettings);
    setLiveShellPreview(false);
    setPreviewDraft(null);
    setError('');
    setConfirmFullReset(false);
  };

  const handleSave = async () => {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await onSaveThemeSettings({
        presetId: draft.presetId,
        customer: draft.customer,
        admin: draft.admin,
      });
      setPreviewDraft(null);
      flashSuccess('থিম সফলভাবে সেভ হয়েছে! সব ডিভাইসে নতুন কালার কার্যকর হবে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'থিম সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleFullDefaultResetAndSave = async () => {
    setError('');
    setMessage('');
    setResetting(true);
    try {
      await onResetThemeSettings();
      setDraft(getDefaultThemeSettings());
      setConfirmFullReset(false);
      setPreviewDraft(null);
      flashSuccess('সম্পূর্ণ ওয়েবসাইটের Default Luxury Minimal থিম সফলভাবে ফিরিয়ে আনা হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ডিফল্ট থিম রিসেট করা যায়নি।');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Sub-Section Switcher: Website Colors vs Login Page Customization */}
      {onSaveLoginPageSettings && onResetLoginPageSettings && (
        <div
          role="tablist"
          aria-label="Theme Customization Sections"
          className="inline-grid grid-cols-2 w-full sm:w-auto gap-1.5 p-1.5 rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] shadow-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'colors'}
            onClick={() => setSectionTab('colors')}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer ${
              sectionTab === 'colors'
                ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)] shadow-xs'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)]'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span>Website Colors</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'login'}
            onClick={() => setSectionTab('login')}
            className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer ${
              sectionTab === 'login'
                ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)] shadow-xs'
                : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)]'
            }`}
          >
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span>Login Page Background</span>
          </button>
        </div>
      )}

      {sectionTab === 'login' && onSaveLoginPageSettings && onResetLoginPageSettings ? (
        <AdminLoginPageSettingsCard
          loginPageSettings={loginPageSettings ?? getDefaultLoginPageSettings()}
          shopName={shopName}
          onSaveLoginPageSettings={onSaveLoginPageSettings}
          onResetLoginPageSettings={onResetLoginPageSettings}
        />
      ) : (
      <>
      {/* Top Status & Quick Controls Card */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Palette className="w-4 h-4 text-[var(--theme-icon)] shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
                Centralized Theme Management
              </h3>
              {dirty && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--theme-warning-bg)] text-[var(--theme-warning)] border border-[var(--theme-warning-border)]">
                  Unsaved Changes
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              শুধুমাত্র অ্যাডমিন (Owner) কালার পরিবর্তন করতে পারবেন। সেভ করলে সব কাস্টমার ও ডিভাইসে সঙ্গে সঙ্গে আপডেট হবে।
            </p>
            {themeSettings.updatedAt && (
              <p className="text-[11px] text-[var(--theme-text-muted)]">
                সর্বশেষ আপডেট: {formatBanglaTimestamp(themeSettings.updatedAt)}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLiveShellPreview((v) => !v)}
            aria-pressed={liveShellPreview}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition shrink-0 whitespace-nowrap cursor-pointer ${
              liveShellPreview
                ? 'bg-[var(--theme-btn-secondary)] text-[var(--theme-btn-text)] border-[var(--theme-btn-secondary)]'
                : 'bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:bg-[var(--theme-bg-hover)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>{liveShellPreview ? 'লাইভ প্রিভিউ চালু' : 'লাইভ অ্যাপে প্রিভিউ'}</span>
          </button>
        </div>

        {/* Ready-made Premium Color Presets */}
        <div className="pt-3 border-t border-[var(--theme-border)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
              <span>Ready-made Premium Presets</span>
            </span>
            <span className="text-[11px] text-[var(--theme-text-muted)]">
              এক ক্লিকে নির্বাচন করুন
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {THEME_PRESETS.map((preset) => {
              const selected = draft.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`text-left rounded-xl border p-3 transition cursor-pointer flex flex-col gap-2 ${
                    selected
                      ? 'border-[var(--theme-btn-secondary)] bg-[var(--theme-accent-soft)]/50 ring-1 ring-[var(--theme-btn-secondary)]/30'
                      : 'border-[var(--theme-border)] bg-[var(--theme-card)] hover:border-[var(--theme-border-strong)] hover:bg-[var(--theme-bg-soft)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center -space-x-1">
                      {preset.swatches.map((hex, idx) => (
                        <span
                          key={`${preset.id}-${idx}`}
                          className="w-5 h-5 rounded-full border-2 border-white shadow-xs"
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-[var(--theme-btn-secondary)] text-[var(--theme-btn-text)] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--theme-heading)] truncate">
                      {preset.nameBn}
                    </div>
                    <div className="text-[10.5px] text-[var(--theme-text-secondary)] line-clamp-1 mt-0.5">
                      {preset.descriptionBn}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Feedback Messages */}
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
        {/* Left: Panel Selector + 22 Color Controls */}
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* Customer / Admin Panel Switcher */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div
              role="tablist"
              aria-label="Panel Theme Selector"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] flex-1 sm:flex-initial"
            >
              <button
                type="button"
                role="tab"
                aria-selected={editingPanel === 'customer'}
                onClick={() => setEditingPanel('customer')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  editingPanel === 'customer'
                    ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)] shadow-xs'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                }`}
              >
                Customer Panel
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={editingPanel === 'admin'}
                onClick={() => setEditingPanel('admin')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  editingPanel === 'admin'
                    ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-btn-text)] shadow-xs'
                    : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                }`}
              >
                Admin Panel
              </button>
            </div>

            <button
              type="button"
              onClick={copyPanelPaletteToBoth}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] hover:bg-[var(--theme-bg-soft)] text-[11px] font-bold text-[var(--theme-heading)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <CopyCheck className="w-3.5 h-3.5 shrink-0" />
              <span>অন্য প্যানেলে কপি</span>
            </button>
          </div>

          {/* Contrast Notice if Button Text readability drops */}
          {(primaryBtnContrast < 3.5 || secondaryBtnContrast < 3.5) && (
            <div className="rounded-xl bg-[var(--theme-warning-bg)] border border-[var(--theme-warning-border)] px-4 py-3 text-xs text-[var(--theme-warning)] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">কনট্রাস্ট সতর্কতা (Readability Check)</p>
                <p className="text-[11px] leading-relaxed">
                  {primaryBtnContrast < 3.5 &&
                    `Primary Button ও Button Text-এর কনট্রাস্ট কম (${primaryBtnContrast.toFixed(1)}:1)। `}
                  {secondaryBtnContrast < 3.5 &&
                    `Secondary Button ও Button Text-এর কনট্রাস্ট কম (${secondaryBtnContrast.toFixed(1)}:1)। `}
                  স্পষ্ট পড়ার জন্য গাঢ় বাটনে সাদা বা হালকা বাটনে গাঢ় টেক্সট ব্যবহার করুন।
                </p>
              </div>
            </div>
          )}

          {/* Grouped 22 Color Controls */}
          {THEME_GROUPS.map((group) => {
            const fields = THEME_COLOR_FIELDS.filter((f) => f.group === group.id);
            return (
              <section
                key={group.id}
                className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden"
              >
                <div className="px-4 py-3 bg-[var(--theme-bg-soft)] border-b border-[var(--theme-border)] flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                      {group.titleEn}
                    </h4>
                    <p className="text-[11px] text-[var(--theme-text-secondary)]">{group.titleBn}</p>
                  </div>
                  <span className="text-[11px] font-mono-num text-[var(--theme-text-muted)]">
                    {fields.length} টি কালার
                  </span>
                </div>

                <div className="px-4">
                  {fields.map((field) => (
                    <HexColorRow
                      key={`${editingPanel}-${field.key}`}
                      index={field.index}
                      labelEn={field.labelEn}
                      labelBn={field.labelBn}
                      hintBn={field.hintBn}
                      value={activePalette[field.key]}
                      defaultValue={defaultPalette[field.key]}
                      onChange={(hex) => updateColor(field.key, hex)}
                      onReset={() => resetSingleColor(field.key)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Right: Sticky Live Preview Panel */}
        <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4 min-w-0">
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--theme-border)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                  Live Preview — {editingPanel === 'customer' ? 'Customer Panel' : 'Admin Panel'}
                </h4>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">
                  পরিবর্তনের সঙ্গে সঙ্গে এখানে তাৎক্ষণিক ফলাফল দেখবেন
                </p>
              </div>
              <span className="text-[10px] font-bold text-[var(--theme-badge)] whitespace-nowrap shrink-0">
                রিয়েল-টাইম
              </span>
            </div>

            {/* Scoped Live Preview Canvas */}
            <div
              className="p-3 sm:p-4"
              style={activePreviewVars as React.CSSProperties}
            >
              {editingPanel === 'customer' ? (
                <CustomerMiniPreview palette={activePalette} />
              ) : (
                <AdminMiniPreview palette={activePalette} />
              )}
            </div>
          </div>

          {/* Save / Reset Actions Card */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || resetting || !dirty}
              className={`w-full min-h-[46px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition ${
                dirty && !saving && !resetting
                  ? 'bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-[var(--theme-btn-text)] cursor-pointer shadow-xs'
                  : 'bg-[var(--theme-bg-disabled)] text-[var(--theme-text-muted)] cursor-not-allowed'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{saving ? 'সেভ হচ্ছে...' : 'Save Changes'}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleResetActivePanelDraft}
                disabled={saving || resetting}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] hover:bg-[var(--theme-bg-soft)] text-xs font-bold text-[var(--theme-heading)] inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Panel</span>
              </button>

              {dirty ? (
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  disabled={saving || resetting}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] hover:bg-[var(--theme-bg-soft)] text-xs font-bold text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] transition cursor-pointer"
                >
                  বাতিল করুন
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmFullReset((v) => !v)}
                  disabled={saving || resetting}
                  className="min-h-[40px] px-3 rounded-xl border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] hover:opacity-90 text-xs font-bold text-[var(--theme-error)] transition cursor-pointer"
                >
                  Reset Default
                </button>
              )}
            </div>

            {dirty && !confirmFullReset && (
              <button
                type="button"
                onClick={() => setConfirmFullReset(true)}
                className="w-full min-h-[38px] px-3 rounded-xl border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] text-xs font-bold text-[var(--theme-error)] hover:opacity-90 transition cursor-pointer"
              >
                এক ক্লিকে সম্পূর্ণ Default Theme ফিরিয়ে আনুন
              </button>
            )}

            {confirmFullReset && (
              <div className="rounded-xl border border-[var(--theme-error-border)] bg-[var(--theme-error-bg)] p-3 space-y-2.5">
                <p className="text-[11px] font-semibold text-[var(--theme-error)] leading-relaxed">
                  Customer ও Admin উভয় প্যানেলের সব কালার Default Luxury Minimal থিমে ফিরে যাবে এবং Firestore-এ সেভ হবে। নিশ্চিত?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFullDefaultResetAndSave}
                    disabled={resetting}
                    className="flex-1 min-h-[36px] px-3 rounded-lg bg-[var(--theme-error)] text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    {resetting ? 'রিসেট হচ্ছে...' : 'হ্যাঁ, Default সেভ করুন'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmFullReset(false)}
                    disabled={resetting}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-card)] text-xs font-semibold text-[var(--theme-heading)] cursor-pointer"
                  >
                    না
                  </button>
                </div>
              </div>
            )}

            <p className="text-[11px] text-[var(--theme-text-muted)] leading-relaxed">
              টিপস: ফুটারের লিংক/ঠিকানা এবং ফ্লোটিং সাপোর্ট চ্যাট নম্বর আলাদাভাবে তাদের নিজ নিজ Settings কার্ড থেকে নিয়ন্ত্রণ করা হয়।
            </p>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};

/* ---------- Scoped Miniature Previews ---------- */

const CustomerMiniPreview: React.FC<{ palette: PanelColorPalette }> = ({ palette: p }) => {
  const headerInk = isDarkColor(p.headerBg) ? '#FFFFFF' : p.heading;
  const headerMuted = isDarkColor(p.headerBg) ? '#CFD6D3' : p.secondaryText;
  const footerInk = isDarkColor(p.footerBg) ? '#FFFFFF' : p.primaryText;
  const footerMuted = isDarkColor(p.footerBg) ? '#C6CCC9' : p.secondaryText;
  const navInk = isDarkColor(p.navBg) ? '#FFFFFF' : p.primaryText;
  const navMuted = isDarkColor(p.navBg) ? '#C6CCC9' : p.secondaryText;

  return (
    <div
      className="rounded-xl overflow-hidden border shadow-xs"
      style={{ backgroundColor: p.background, borderColor: p.border }}
    >
      {/* Header */}
      <div
        className="px-3 py-2.5 flex items-center justify-between gap-2 border-b"
        style={{ backgroundColor: p.headerBg, borderColor: isDarkColor(p.headerBg) ? 'rgba(255,255,255,0.12)' : p.border }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-white flex items-center justify-center shrink-0">
            <ShoppingBag className="w-3.5 h-3.5" style={{ color: p.icon }} />
          </div>
          <span className="text-xs font-bold truncate" style={{ color: headerInk }}>
            BAPARI SHOP
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px]" style={{ color: headerMuted }}>
          <span className="hidden sm:inline">হোম</span>
          <span className="relative inline-flex items-center">
            <Bell className="w-3.5 h-3.5" style={{ color: headerInk }} />
            <span
              className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full text-[8px] font-bold flex items-center justify-center"
              style={{ backgroundColor: p.notification, color: isDarkColor(p.notification) ? '#FFFFFF' : '#202522' }}
            >
              2
            </span>
          </span>
          <Heart className="w-3.5 h-3.5" style={{ color: headerInk }} />
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-2.5">
        {/* Search Input */}
        <div
          className="h-8 px-2.5 rounded-lg border flex items-center gap-1.5"
          style={{ backgroundColor: p.inputBg, borderColor: p.border }}
        >
          <Search className="w-3 h-3 shrink-0" style={{ color: p.secondaryText }} />
          <span className="text-[10.5px] truncate" style={{ color: p.secondaryText }}>
            পণ্য খুঁজুন...
          </span>
        </div>

        {/* General Card + Product Card */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className="rounded-xl border p-2 flex flex-col gap-1.5"
            style={{ backgroundColor: p.productCardBg, borderColor: p.border }}
          >
            <div
              className="h-16 rounded-lg flex items-center justify-center relative"
              style={{ backgroundColor: isDarkColor(p.productCardBg) ? 'rgba(255,255,255,0.08)' : '#F0EEE8' }}
            >
              <Package className="w-5 h-5" style={{ color: p.icon }} />
              <span
                className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[8px] font-bold"
                style={{ backgroundColor: p.badge, color: isDarkColor(p.badge) ? '#FFFFFF' : '#202522' }}
              >
                New
              </span>
            </div>
            <div className="text-[10.5px] font-bold truncate" style={{ color: p.heading }}>
              প্রিমিয়াম পাঞ্জাবি
            </div>
            <div className="text-[10px] font-mono-num font-bold" style={{ color: p.primaryText }}>
              ৳ ১,৪৫০
            </div>
            <button
              type="button"
              className="h-6 rounded-md text-[9.5px] font-bold"
              style={{ backgroundColor: p.secondaryButton, color: p.buttonText }}
            >
              অর্ডার করুন
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {/* Card + Buttons */}
            <div
              className="rounded-xl border p-2 space-y-1.5 flex-1"
              style={{ backgroundColor: p.cardBg, borderColor: p.border }}
            >
              <div className="text-[10px] font-bold" style={{ color: p.heading }}>
                অর্ডার সারাংশ
              </div>
              <div className="text-[9.5px]" style={{ color: p.secondaryText }}>
                হোম ডেলিভারি উপলব্ধ
              </div>
              <button
                type="button"
                className="w-full h-6 rounded-md text-[9.5px] font-bold"
                style={{ backgroundColor: p.primaryButton, color: p.buttonText }}
              >
                নিশ্চিত করুন
              </button>
            </div>

            {/* Popup Snippet */}
            <div
              className="rounded-xl border p-2 shadow-sm"
              style={{ backgroundColor: p.popupBg, borderColor: p.border }}
            >
              <div className="text-[9px] font-bold" style={{ color: p.heading }}>
                পপআপ / মডাল
              </div>
              <div className="flex items-center gap-1 mt-1 flex-wrap">
                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.success, backgroundColor: `${p.success}18` }}>
                  সফল
                </span>
                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.warning, backgroundColor: `${p.warning}18` }}>
                  পেন্ডিং
                </span>
                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.error, backgroundColor: `${p.error}18` }}>
                  এরর
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Nav */}
      <div
        className="px-3 py-1.5 border-t flex items-center justify-around"
        style={{ backgroundColor: p.navBg, borderColor: isDarkColor(p.navBg) ? 'rgba(255,255,255,0.12)' : p.border }}
      >
        <Home className="w-3.5 h-3.5" style={{ color: p.secondaryButton }} />
        <ShoppingBag className="w-3.5 h-3.5" style={{ color: navMuted }} />
        <Package className="w-3.5 h-3.5" style={{ color: navMuted }} />
        <User className="w-3.5 h-3.5" style={{ color: navInk }} />
      </div>

      {/* Footer */}
      <div
        className="px-3 py-2 flex items-center justify-between text-[9px]"
        style={{ backgroundColor: p.footerBg, color: footerMuted }}
      >
        <span className="font-bold" style={{ color: footerInk }}>
          BAPARI SHOP
        </span>
        <span>© 2027</span>
      </div>
    </div>
  );
};

const AdminMiniPreview: React.FC<{ palette: PanelColorPalette }> = ({ palette: p }) => {
  const sideInk = isDarkColor(p.sidebarBg) ? '#FFFFFF' : p.heading;
  const sideMuted = isDarkColor(p.sidebarBg) ? '#C7CFCB' : p.secondaryText;
  const headInk = isDarkColor(p.headerBg) ? '#FFFFFF' : p.heading;

  return (
    <div
      className="rounded-xl overflow-hidden border shadow-xs flex min-h-[250px]"
      style={{ backgroundColor: p.background, borderColor: p.border }}
    >
      {/* Sidebar */}
      <div
        className="w-[34%] p-2.5 flex flex-col gap-2 border-r"
        style={{ backgroundColor: p.sidebarBg, borderColor: isDarkColor(p.sidebarBg) ? 'rgba(255,255,255,0.12)' : p.border }}
      >
        <div className="text-[10.5px] font-bold truncate pb-1.5 border-b border-white/10" style={{ color: sideInk }}>
          Admin Panel
        </div>
        <div
          className="px-2 py-1.5 rounded-lg text-[9.5px] font-bold flex items-center gap-1.5"
          style={{ backgroundColor: p.secondaryButton, color: p.buttonText }}
        >
          <LayoutDashboard className="w-3 h-3 shrink-0" />
          <span className="truncate">ড্যাশবোর্ড</span>
        </div>
        <div className="px-2 py-1 rounded-lg text-[9.5px] flex items-center gap-1.5" style={{ color: sideMuted }}>
          <Package className="w-3 h-3 shrink-0" />
          <span className="truncate">পণ্য ও স্টক</span>
        </div>
        <div className="px-2 py-1 rounded-lg text-[9.5px] flex items-center gap-1.5" style={{ color: sideMuted }}>
          <Settings className="w-3 h-3 shrink-0" />
          <span className="truncate">সেটিংস</span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div
          className="px-3 py-2 border-b flex items-center justify-between"
          style={{ backgroundColor: p.headerBg, borderColor: isDarkColor(p.headerBg) ? 'rgba(255,255,255,0.12)' : p.border }}
        >
          <span className="text-[10.5px] font-bold truncate" style={{ color: headInk }}>
            ড্যাশবোর্ড
          </span>
          <span
            className="px-1.5 py-0.5 rounded-full text-[8px] font-bold"
            style={{ backgroundColor: p.notification, color: isDarkColor(p.notification) ? '#FFFFFF' : '#202522' }}
          >
            3
          </span>
        </div>

        {/* Workspace */}
        <div className="p-2.5 space-y-2 flex-1">
          <div
            className="rounded-xl border p-2.5 space-y-1.5"
            style={{ backgroundColor: p.cardBg, borderColor: p.border }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold" style={{ color: p.heading }}>
                আজকের বিক্রয়
              </span>
              <span
                className="px-1.5 py-0.5 rounded text-[8px] font-bold"
                style={{ backgroundColor: p.badge, color: isDarkColor(p.badge) ? '#FFFFFF' : '#202522' }}
              >
                +12
              </span>
            </div>
            <div className="text-sm font-mono-num font-bold" style={{ color: p.primaryText }}>
              ৳ ২৪,৮০০
            </div>
            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                className="flex-1 h-6 rounded-md text-[9px] font-bold"
                style={{ backgroundColor: p.primaryButton, color: p.buttonText }}
              >
                সেভ করুন
              </button>
              <button
                type="button"
                className="flex-1 h-6 rounded-md text-[9px] font-bold"
                style={{ backgroundColor: p.secondaryButton, color: p.buttonText }}
              >
                নতুন বিল
              </button>
            </div>
          </div>

          <div
            className="h-7 px-2 rounded-lg border flex items-center text-[9.5px]"
            style={{ backgroundColor: p.inputBg, borderColor: p.border, color: p.secondaryText }}
          >
            ইনপুট ফিল্ড প্রিভিউ...
          </div>

          <div
            className="rounded-xl border p-2 flex items-center gap-1.5 flex-wrap"
            style={{ backgroundColor: p.popupBg, borderColor: p.border }}
          >
            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.success, backgroundColor: `${p.success}18` }}>
              পরিশোধিত
            </span>
            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.warning, backgroundColor: `${p.warning}18` }}>
              বকেয়া
            </span>
            <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ color: p.error, backgroundColor: `${p.error}18` }}>
              বাতিল
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
