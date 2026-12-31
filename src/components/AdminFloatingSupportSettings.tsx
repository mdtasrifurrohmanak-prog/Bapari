import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Headset,
  LifeBuoy,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { WebsiteFooterSettings } from '../types/footer';
import type {
  FloatingSupportSettings,
  SupportButtonIcon,
  SupportCornerPosition,
  SupportPanelStyle,
} from '../types/support';
import {
  clearStoredSupportPosition,
  extractSupportContactsFromFooter,
  getSafeMessengerChatUrl,
  isPlainFacebookPageUrl,
} from '../utils/supportSettings';
import {
  MessengerBrandLogo,
  SupportTriggerIcon,
  WhatsAppBrandLogo,
} from './FloatingSupportWidget';

interface AdminFloatingSupportSettingsProps {
  supportSettings: FloatingSupportSettings;
  footerSettings: WebsiteFooterSettings;
  onSaveSupportSettings: (
    next: Omit<FloatingSupportSettings, 'updatedAt' | 'updatedByUid'>
  ) => Promise<void>;
}

const POSITION_OPTIONS: Array<{ value: SupportCornerPosition; label: string }> = [
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'top-left', label: 'Top Left' },
];

const ICON_OPTIONS: Array<{
  value: SupportButtonIcon;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'headset', label: 'Headset', Icon: Headset },
  { value: 'message', label: 'Message', Icon: MessageSquare },
  { value: 'phone', label: 'Phone', Icon: Phone },
  { value: 'support', label: 'Support', Icon: LifeBuoy },
];

const PANEL_STYLE_OPTIONS: Array<{ value: SupportPanelStyle; label: string }> = [
  { value: 'rounded', label: 'Rounded Clean' },
  { value: 'elevated', label: 'Elevated Soft' },
  { value: 'sharp', label: 'Crisp Minimal' },
];

export const AdminFloatingSupportSettings: React.FC<AdminFloatingSupportSettingsProps> = ({
  supportSettings,
  footerSettings,
  onSaveSupportSettings,
}) => {
  const [draft, setDraft] = useState<FloatingSupportSettings>(supportSettings);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dirty) {
      setDraft(supportSettings);
    }
  }, [supportSettings, dirty]);

  const mutate = (updater: (prev: FloatingSupportSettings) => FloatingSupportSettings) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
    setMessage('');
    setError('');
  };

  const { phones, whatsapps, emails } = useMemo(
    () => extractSupportContactsFromFooter(footerSettings),
    [footerSettings]
  );

  const messengerWarning =
    draft.messengerUrl.trim() && isPlainFacebookPageUrl(draft.messengerUrl)
      ? 'এটি সাধারণ Facebook Page লিংক। Messenger Chat-এর জন্য সঠিক https://m.me/... বা https://www.messenger.com/t/... লিংক দিন।'
      : draft.messengerUrl.trim() && !getSafeMessengerChatUrl(draft.messengerUrl)
      ? 'সঠিক Messenger Chat URL দিন (যেমন: https://m.me/yourpage)।'
      : '';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (messengerWarning) {
      setError(messengerWarning);
      return;
    }
    setSaving(true);
    try {
      const { updatedAt: _u, updatedByUid: _b, ...payload } = draft;
      await onSaveSupportSettings(payload);
      // Clear local preview browser position only when admin asks explicitly below
      setDirty(false);
      setMessage('Floating Support Settings সফলভাবে সংরক্ষিত হয়েছে।');
      window.setTimeout(() => setMessage(''), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const panelRadiusClass =
    draft.panelStyle === 'sharp'
      ? 'rounded-lg border border-black/15 shadow-sm'
      : draft.panelStyle === 'elevated'
      ? 'rounded-2xl border border-black/10 shadow-xl'
      : 'rounded-2xl border border-[#332A1D] shadow-md';

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Top Save Strip */}
      <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-xs text-[#B9B3A7] font-medium">
          {dirty ? (
            <span className="font-bold text-[#E8CC8A]">অসংরক্ষিত পরিবর্তন রয়েছে</span>
          ) : (
            <span>সব পরিবর্তন ক্লাউডে সংরক্ষিত আছে</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {dirty && (
            <button
              type="button"
              onClick={() => {
                setDraft(supportSettings);
                setDirty(false);
                setError('');
              }}
              className="min-h-[38px] px-3 rounded-xl border border-[#332A1D] bg-[#1C1C1C] text-xs font-bold text-[#B9B3A7] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>রিসেট</span>
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[38px] px-4 rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'সেভ হচ্ছে...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3.5 py-2.5 text-xs font-semibold text-[#FCA5A5]">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 px-3.5 py-2.5 text-xs font-semibold text-[#68D391] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* 1. General Settings */}
      <section className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-[#F5F0E6]">General Settings</h3>
          <p className="text-xs text-[#B9B3A7]">Floating বাটনের অবস্থা, আইকন, রং ও অবস্থান</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#111111] cursor-pointer">
            <span className="text-xs font-bold text-[#F5F0E6]">Enable Support Button</span>
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => mutate((p) => ({ ...p, enabled: e.target.checked }))}
              className="h-4 w-4 accent-[#D6B36A]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#111111] cursor-pointer">
            <span className="text-xs font-bold text-[#F5F0E6]">Show / Hide Button</span>
            <input
              type="checkbox"
              checked={draft.visible}
              onChange={(e) => mutate((p) => ({ ...p, visible: e.target.checked }))}
              className="h-4 w-4 accent-[#D6B36A]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Button Title</label>
            <input
              type="text"
              maxLength={60}
              value={draft.buttonTitle}
              onChange={(e) => mutate((p) => ({ ...p, buttonTitle: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Button Icon</label>
            <div className="grid grid-cols-4 gap-1.5">
              {ICON_OPTIONS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  title={label}
                  onClick={() => mutate((p) => ({ ...p, buttonIcon: value }))}
                  className={`min-h-[42px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    draft.buttonIcon === value
                      ? 'bg-[#1C1812] text-white border-[#D6B36A]'
                      : 'bg-[#1C1C1C] text-[#F5F0E6] border-[#332A1D] hover:border-[#D6B36A]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
              Button Background
            </label>
            <div className="flex items-center gap-2 p-1.5 rounded-xl border border-[#4A3A24] bg-[#1C1C1C]">
              <input
                type="color"
                value={draft.buttonBgColor}
                onChange={(e) => mutate((p) => ({ ...p, buttonBgColor: e.target.value }))}
                className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
              />
              <span className="text-xs font-mono-num">{draft.buttonBgColor}</span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Icon Color</label>
            <div className="flex items-center gap-2 p-1.5 rounded-xl border border-[#4A3A24] bg-[#1C1C1C]">
              <input
                type="color"
                value={draft.buttonIconColor}
                onChange={(e) => mutate((p) => ({ ...p, buttonIconColor: e.target.value }))}
                className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
              />
              <span className="text-xs font-mono-num">{draft.buttonIconColor}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
              Default Position
            </label>
            <select
              value={draft.defaultPosition}
              onChange={(e) =>
                mutate((p) => ({
                  ...p,
                  defaultPosition: e.target.value as SupportCornerPosition,
                }))
              }
              className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
            >
              {POSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
              Mobile Position
            </label>
            <select
              value={draft.mobilePosition}
              onChange={(e) =>
                mutate((p) => ({
                  ...p,
                  mobilePosition: e.target.value as SupportCornerPosition,
                }))
              }
              className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
            >
              {POSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
              Desktop Position
            </label>
            <select
              value={draft.desktopPosition}
              onChange={(e) =>
                mutate((p) => ({
                  ...p,
                  desktopPosition: e.target.value as SupportCornerPosition,
                }))
              }
              className="w-full min-h-[40px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
            >
              {POSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            clearStoredSupportPosition();
            setMessage('আপনার এই ব্রাউজারে সেভ করা বাটনের অবস্থান রিসেট হয়েছে।');
            window.setTimeout(() => setMessage(''), 3000);
          }}
          className="text-xs font-semibold text-[#D6B36A] hover:underline cursor-pointer"
        >
          এই ব্রাউজারে Drag করা অবস্থান Default-এ ফিরিয়ে আনুন
        </button>
      </section>

      {/* 2. Support Panel Settings */}
      <section className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-[#F5F0E6]">Support Panel Settings</h3>
          <p className="text-xs text-[#B9B3A7]">প্যানেলের শিরোনাম, বিবরণ, রং ও ডিজাইন</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Panel Heading</label>
            <input
              type="text"
              maxLength={80}
              value={draft.panelHeading}
              onChange={(e) => mutate((p) => ({ ...p, panelHeading: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] px-3 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Panel Style</label>
            <select
              value={draft.panelStyle}
              onChange={(e) =>
                mutate((p) => ({ ...p, panelStyle: e.target.value as SupportPanelStyle }))
              }
              className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs font-bold"
            >
              {PANEL_STYLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
            Panel Description
          </label>
          <textarea
            rows={2}
            maxLength={240}
            value={draft.panelDescription}
            onChange={(e) => mutate((p) => ({ ...p, panelDescription: e.target.value }))}
            className="w-full rounded-xl border border-[#4A3A24] p-3 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">
              Panel Background
            </label>
            <div className="flex items-center gap-2 p-1.5 rounded-xl border border-[#4A3A24] bg-[#1C1C1C]">
              <input
                type="color"
                value={draft.panelBgColor}
                onChange={(e) => mutate((p) => ({ ...p, panelBgColor: e.target.value }))}
                className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
              />
              <span className="text-xs font-mono-num">{draft.panelBgColor}</span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#B9B3A7] mb-1">Text Color</label>
            <div className="flex items-center gap-2 p-1.5 rounded-xl border border-[#4A3A24] bg-[#1C1C1C]">
              <input
                type="color"
                value={draft.panelTextColor}
                onChange={(e) => mutate((p) => ({ ...p, panelTextColor: e.target.value }))}
                className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
              />
              <span className="text-xs font-mono-num">{draft.panelTextColor}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Contact Options Settings */}
      <section className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#F5F0E6]">Contact Options Settings</h3>
          <p className="text-xs text-[#B9B3A7] leading-relaxed">
            Phone Call, WhatsApp ও Email স্বয়ংক্রিয়ভাবে{' '}
            <strong className="text-[#F5F0E6]">Footer Settings → Contact Information</strong> থেকে নেওয়া হয়। এখানে Disable করলে Footer-এর তথ্য Hide হবে না।
          </p>
        </div>

        <div className="space-y-3">
          {/* Phone Call */}
          <div className="p-3.5 rounded-xl bg-[#111111] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-[#1C1812] text-white flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#F5F0E6]">Phone Call</div>
                <div className="text-[11px] text-[#B9B3A7] truncate">
                  {phones.length > 0
                    ? `Footer থেকে ${phones.length}টি নম্বর সংযুক্ত`
                    : 'Footer Contact Information-এ কোনো Phone নম্বর নেই'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.phoneEnabled}
              onChange={(e) => mutate((p) => ({ ...p, phoneEnabled: e.target.checked }))}
              className="h-4 w-4 accent-[#D6B36A] shrink-0 cursor-pointer"
            />
          </div>

          {/* WhatsApp */}
          <div className="p-3.5 rounded-xl bg-[#111111] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#278A57] text-white flex items-center justify-center shrink-0">
                  <WhatsAppBrandLogo className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#F5F0E6]">WhatsApp</div>
                  <div className="text-[11px] text-[#B9B3A7] truncate">
                    {whatsapps.length > 0
                      ? `Footer থেকে ${whatsapps.length}টি WhatsApp নম্বর সংযুক্ত`
                      : 'Footer Contact Information-এ কোনো WhatsApp নম্বর নেই'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.whatsappEnabled}
                onChange={(e) => mutate((p) => ({ ...p, whatsappEnabled: e.target.checked }))}
                className="h-4 w-4 accent-[#D6B36A] shrink-0 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                WhatsApp Default Message (ঐচ্ছিক)
              </label>
              <input
                type="text"
                maxLength={400}
                value={draft.whatsappDefaultMessage}
                onChange={(e) =>
                  mutate((p) => ({ ...p, whatsappDefaultMessage: e.target.value }))
                }
                placeholder="আসসালামু আলাইকুম, আমি কিছু জানতে চাই..."
                className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
              />
            </div>
          </div>

          {/* Messenger */}
          <div className="p-3.5 rounded-xl bg-[#111111] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#0084FF] text-white flex items-center justify-center shrink-0">
                  <MessengerBrandLogo className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#F5F0E6]">Messenger</div>
                  <div className="text-[11px] text-[#B9B3A7] truncate">
                    {draft.messengerUrl.trim()
                      ? 'সঠিক Chat URL না থাকলে কাস্টমারের কাছে লুকানো থাকবে'
                      : 'URL না দিলে এই অপশনটি দেখাবে না'}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.messengerEnabled}
                onChange={(e) => mutate((p) => ({ ...p, messengerEnabled: e.target.checked }))}
                className="h-4 w-4 accent-[#D6B36A] shrink-0 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#B9B3A7] mb-1">
                Messenger Chat URL (শুধু m.me / messenger.com লিংক)
              </label>
              <input
                type="url"
                maxLength={500}
                value={draft.messengerUrl}
                onChange={(e) => mutate((p) => ({ ...p, messengerUrl: e.target.value }))}
                placeholder="https://m.me/yourpagename"
                className="w-full min-h-[40px] rounded-lg border border-[#4A3A24] bg-[#1C1C1C] px-3 text-xs"
              />
              {messengerWarning && (
                <p className="text-[11px] font-semibold text-[#F87171] mt-1">{messengerWarning}</p>
              )}
            </div>
          </div>

          {/* Email */}
          <div className="p-3.5 rounded-xl bg-[#111111] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-[#1C1C1C] text-white flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#F5F0E6]">Email</div>
                <div className="text-[11px] text-[#B9B3A7] truncate">
                  {emails.length > 0
                    ? `Footer থেকে ${emails.length}টি Email সংযুক্ত`
                    : 'Footer Contact Information-এ কোনো Email নেই'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.emailEnabled}
              onChange={(e) => mutate((p) => ({ ...p, emailEnabled: e.target.checked }))}
              className="h-4 w-4 accent-[#D6B36A] shrink-0 cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* 4. Compact Live Preview */}
      <section className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-5 space-y-3">
        <div className="text-xs font-bold text-[#F5F0E6]">লাইভ প্রিভিউ</div>
        <div className="rounded-xl bg-[#F3F6F4] p-4 flex flex-col items-end gap-3">
          <div
            style={{ backgroundColor: draft.panelBgColor, color: draft.panelTextColor }}
            className={`w-full max-w-[290px] overflow-hidden ${panelRadiusClass}`}
          >
            <div
              style={{ backgroundColor: draft.buttonBgColor, color: draft.buttonIconColor }}
              className="px-3.5 py-2.5 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {draft.panelHeading || 'Contact Support'}
                </div>
                {draft.panelDescription && (
                  <div className="text-[10px] opacity-85 line-clamp-2">
                    {draft.panelDescription}
                  </div>
                )}
              </div>
              <X className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </div>
            <div className="p-2.5 flex items-center gap-2 flex-wrap text-[11px] font-bold">
              {draft.phoneEnabled && phones.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1C1812] text-white">
                  <Phone className="w-3 h-3" /> Call
                </span>
              )}
              {draft.whatsappEnabled && whatsapps.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#278A57] text-white">
                  <WhatsAppBrandLogo className="w-3.5 h-3.5" /> WhatsApp
                </span>
              )}
              {draft.messengerEnabled && getSafeMessengerChatUrl(draft.messengerUrl) && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0084FF] text-white">
                  <MessengerBrandLogo className="w-3.5 h-3.5" /> Messenger
                </span>
              )}
              {draft.emailEnabled && emails.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#1C1C1C] text-white">
                  <Mail className="w-3 h-3" /> Email
                </span>
              )}
            </div>
          </div>

          <div
            style={{ backgroundColor: draft.buttonBgColor, color: draft.buttonIconColor }}
            className="w-12 h-12 rounded-full shadow-lg border-2 border-white/25 flex items-center justify-center"
          >
            <SupportTriggerIcon icon={draft.buttonIcon} className="w-5 h-5" />
          </div>
        </div>
      </section>
    </form>
  );
};
