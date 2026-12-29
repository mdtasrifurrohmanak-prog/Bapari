import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  Trash2,
  Upload,
} from 'lucide-react';
import { AdminDeliverySettingsCard } from '../components/AdminDeliverySettingsCard';
import { AdminPaymentSettingsCard } from '../components/AdminPaymentSettingsCard';
import { AdminPromoBannerCard } from '../components/AdminPromoBannerCard';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import type {
  DeliveryDestinationInput,
  SaveDeliveryChargeSettingsInput,
} from '../firebase/deliveryChargeStore';
import type { PromoBannerInput } from '../firebase/promoBannerStore';
import type {
  AppSection,
  BusinessSettings,
  DeliveryChargeSettings,
  DeliveryDestination,
  ManualPaymentSettings,
  Product,
  PromoBanner,
} from '../types/business';
import { getDefaultDeliveryChargeSettings } from '../utils/deliveryCharges';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { getDefaultManualPaymentSettings } from '../utils/paymentSettings';
import { compressLogoImage, hashPin } from '../utils/security';

const SHARED_PUBLIC_ORIGIN =
  'https://ais-pre-qlwki5tidd6gh4epey6t52-317036533156.asia-northeast1.run.app';

interface SettingsViewProps {
  settings: BusinessSettings;
  paymentSettings?: ManualPaymentSettings;
  deliverySettings?: DeliveryChargeSettings;
  deliveryDestinations?: DeliveryDestination[];
  promoBanners?: PromoBanner[];
  products?: Product[];
  onSaveSettings: (patch: Partial<BusinessSettings>) => Promise<void>;
  onSavePaymentSettings?: (
    next: Pick<ManualPaymentSettings, 'codEnabled' | 'methods'>
  ) => Promise<void>;
  onSaveDeliverySettings?: (next: SaveDeliveryChargeSettingsInput) => Promise<void>;
  onCreateDeliveryDestination?: (input: DeliveryDestinationInput) => Promise<void>;
  onUpdateDeliveryDestination?: (id: string, input: DeliveryDestinationInput) => Promise<void>;
  onDeleteDeliveryDestination?: (id: string) => Promise<void>;
  onCreatePromoBanner?: (input: PromoBannerInput) => Promise<void>;
  onUpdatePromoBanner?: (
    id: string,
    patch: Partial<Pick<PromoBannerInput, 'imageDataUrl' | 'linkUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onDeletePromoBanner?: (id: string) => Promise<void>;
  onLockNow: () => void;
  onGoToBackup: (section: AppSection) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  paymentSettings,
  deliverySettings,
  deliveryDestinations = [],
  promoBanners = [],
  products = [],
  onSaveSettings,
  onSavePaymentSettings,
  onSaveDeliverySettings,
  onCreateDeliveryDestination,
  onUpdateDeliveryDestination,
  onDeleteDeliveryDestination,
  onCreatePromoBanner,
  onUpdatePromoBanner,
  onDeletePromoBanner,
  onLockNow,
  onGoToBackup,
}) => {
  const [shopName, setShopName] = useState(settings.shopName);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [invoiceFooter, setInvoiceFooter] = useState(settings.invoiceFooter);
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl);

  const [pinEnabled, setPinEnabled] = useState(settings.pinEnabled);
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<'url' | 'sitemap' | null>(null);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : SHARED_PUBLIC_ORIGIN;
  const publicSiteOrigin = currentOrigin.includes('ais-dev-') ? SHARED_PUBLIC_ORIGIN : currentOrigin;
  const publicSiteUrl = `${publicSiteOrigin}/`;
  const sitemapUrl = `${publicSiteOrigin}/sitemap.xml`;

  const copyToClipboard = async (text: string, key: 'url' | 'sitemap') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Fallback ignored if clipboard permission is blocked
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressLogoImage(file);
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লোগো আপলোড করা যায়নি।');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    let nextPinHash = settings.pinHash;
    if (pinEnabled) {
      if (newPin.trim()) {
        if (!/^\d{4}$/.test(newPin.trim())) {
          setError('পিন লক অবশ্যই ৪ সংখ্যার (যেমন: 1234) হতে হবে।');
          return;
        }
        nextPinHash = await hashPin(newPin.trim());
      } else if (!settings.pinHash) {
        setError('পিন লক চালু করতে ৪ সংখ্যার একটি নতুন পিন দিন।');
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveSettings({
        shopName,
        ownerName,
        address,
        phone,
        invoiceFooter,
        invoicePrefix,
        logoDataUrl,
        pinEnabled,
        pinHash: pinEnabled ? nextPinHash : '',
      });
      setNewPin('');
      setMessage('ব্যবসার সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
      setTimeout(() => setMessage(''), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটিংস সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Backup Reminder Banner */}
      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 leading-relaxed">
            <strong>ক্লাউড সিঙ্ক ও নিয়মিত ব্যাকআপ:</strong> আপনার সকল হিসাব Firebase Cloud Firestore-এ নিরাপদে সংরক্ষিত ও অফলাইন-ক্যাশড থাকে। বাড়তি নিরাপত্তার জন্য মাঝে মাঝে JSON ব্যাকআপ ডাউনলোড করে রাখুন।
            {settings.lastBackupAt && (
              <div className="mt-1 font-semibold text-amber-800">
                সর্বশেষ ব্যাকআপ: {formatBanglaTimestamp(settings.lastBackupAt)}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onGoToBackup('backup')}
          className="min-h-[40px] px-4 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 whitespace-nowrap shrink-0"
        >
          ব্যাকআপ নিন
        </button>
      </div>

      {/* Owner-Only Free Manual Payment Settings */}
      {onSavePaymentSettings && (
        <AdminPaymentSettingsCard
          paymentSettings={paymentSettings ?? getDefaultManualPaymentSettings()}
          onSavePaymentSettings={onSavePaymentSettings}
        />
      )}

      {/* Owner-Only Dynamic Delivery Charge Management */}
      {onSaveDeliverySettings &&
        onCreateDeliveryDestination &&
        onUpdateDeliveryDestination &&
        onDeleteDeliveryDestination && (
          <AdminDeliverySettingsCard
            deliverySettings={deliverySettings ?? getDefaultDeliveryChargeSettings()}
            deliveryDestinations={deliveryDestinations}
            onSaveDeliverySettings={onSaveDeliverySettings}
            onCreateDestination={onCreateDeliveryDestination}
            onUpdateDestination={onUpdateDeliveryDestination}
            onDeleteDestination={onDeleteDeliveryDestination}
          />
        )}

      {/* Owner-Only Homepage Promotional Slider Manager */}
      {onCreatePromoBanner && onUpdatePromoBanner && onDeletePromoBanner && (
        <AdminPromoBannerCard
          banners={promoBanners}
          products={products}
          onCreateBanner={onCreatePromoBanner}
          onUpdateBanner={onUpdatePromoBanner}
          onDeleteBanner={onDeletePromoBanner}
        />
      )}

      {/* PWA Install Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0F1F17]">iPhone / মোবাইলে অ্যাপ ইনস্টল</h3>
          <p className="text-xs text-[#52665C] mt-0.5">
            হোম স্ক্রিনে যুক্ত করে ইন্টারনেট ছাড়াই দ্রুত ব্যবহার করুন
          </p>
        </div>
        <div className="sm:w-52">
          <PWAInstallButton variant="card" />
        </div>
      </div>

      {/* Free Google Publish & Search Indexing Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0D3B26]/10 text-[#0D3B26] flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-[#0F1F17]">
              Google-এ ফ্রি পাবলিশ ও সার্চ (Billing ছাড়াই)
            </h3>
            <p className="text-xs text-[#52665C] mt-0.5 leading-relaxed">
              এই অ্যাপের সব ফিচার (ডেটাবেস, লগইন, ফটো স্টুডিও, <span className="font-mono-num">robots.txt</span>,{' '}
              <span className="font-mono-num">sitemap.xml</span>) সম্পূর্ণ ফ্রি — কোনো ক্রেডিট কার্ড বা Cloud Billing চালু করার দরকার নেই।
            </p>
          </div>
        </div>

        <div className="space-y-2 rounded-xl bg-[#F7F9F8] border border-[#DCE5DF] p-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-[#52665C]">ফ্রি পাবলিক ওয়েবসাইট লিঙ্ক</div>
              <div className="text-xs font-mono-num text-[#0F1F17] truncate">{publicSiteUrl}</div>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard(publicSiteUrl, 'url')}
              className="min-h-[36px] px-3 rounded-lg bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#145335] shrink-0"
            >
              {copiedKey === 'url' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'url' ? 'কপি হয়েছে' : 'লিঙ্ক কপি'}</span>
            </button>
          </div>

          <div className="pt-2 border-t border-[#E2E8E4] flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-[#52665C]">Google Sitemap লিঙ্ক</div>
              <div className="text-xs font-mono-num text-[#0F1F17] truncate">{sitemapUrl}</div>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard(sitemapUrl, 'sitemap')}
              className="min-h-[36px] px-3 rounded-lg bg-white border border-[#CBD5E1] text-[#0F1F17] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#F1F5F9] shrink-0"
            >
              {copiedKey === 'sitemap' ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'sitemap' ? 'কপি হয়েছে' : 'সাইটম্যাপ কপি'}</span>
            </button>
          </div>
        </div>

        <ol className="text-xs text-[#475569] space-y-1.5 list-decimal list-inside leading-relaxed">
          <li>
            <strong className="text-[#0F1F17]">Billing ছাড়াই ফ্রি হোস্টিং:</strong> AI Studio-তে
            Cloud Run Deploy করলে Billing চায় — তাই সেটি বাদ দিয়ে ফ্রি{' '}
            <strong className="text-[#0F1F17]">Share (Public Link)</strong> ব্যবহার করুন, অথবা{' '}
            <span className="font-mono-num">dist</span> বিল্ড ফোল্ডারটি সম্পূর্ণ ফ্রি{' '}
            <strong className="text-[#0F1F17]">Firebase Hosting (Spark Plan)</strong>,{' '}
            <strong className="text-[#0F1F17]">Cloudflare Pages</strong> বা{' '}
            <strong className="text-[#0F1F17]">Netlify</strong>-তে কোনো কার্ড ছাড়াই পাবলিশ করুন।
          </li>
          <li>
            <strong className="text-[#0F1F17]">Google Search Console (ফ্রি):</strong> আপনার
            পাবলিক লিঙ্ক ও <span className="font-mono-num">sitemap.xml</span> সাবমিট করে{' '}
            <strong className="text-[#0F1F17]">Request Indexing</strong> দিন।
          </li>
          <li>
            <strong className="text-[#0F1F17]">Google Business Profile (ফ্রি):</strong>{' '}
            <strong className="text-[#0F1F17]">Bapari Shop</strong> নামে ফ্রি দোকানের প্রোফাইল
            খুলে ওয়েবসাইট লিঙ্ক বসালে Google-এ <strong className="text-[#0F1F17]">Bapari Shop</strong>{' '}
            সার্চ দিলেই শো করবে।
          </li>
        </ol>

        <div className="flex flex-wrap gap-2">
          <a
            href="https://search.google.com/search-console"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#145335]"
          >
            <span>Google Search Console</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href="https://business.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[#0F1F17] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#F7F9F8]"
          >
            <span>Google Business Profile (ফ্রি)</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#E2E8E4] p-5 space-y-5">
        <h2 className="text-lg font-bold text-[#0F1F17]">ব্যবসার তথ্য ও সেটিংস</h2>

        {/* Shop Logo Upload */}
        <div className="p-4 rounded-xl bg-[#F7F9F8] border border-[#DCE5DF] flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-20 h-20 rounded-xl bg-white border border-[#E2E8E4] flex items-center justify-center overflow-hidden shrink-0">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="দোকানের লোগো" className="w-full h-full object-contain p-1" />
            ) : (
              <span className="text-xs font-bold text-[#52665C]">লোগো নেই</span>
            )}
          </div>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#0F1F17]">দোকানের আসল লোগো আপলোড করুন</div>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="min-h-[40px] px-3.5 rounded-xl bg-[#0D3B26] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#145335]">
                <Upload className="w-4 h-4" />
                <span>লোগো বাছাই করুন</span>
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl('')}
                  className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>মুছুন</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#52665C] mb-1">দোকানের নাম</label>
            <input
              type="text"
              required
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52665C] mb-1">মালিকের নাম</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52665C] mb-1">দোকানের মোবাইল নম্বর</label>
            <input
              type="tel"
              placeholder="আপনার দোকানের নম্বর লিখুন"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#52665C] mb-1">ইনভয়েস নম্বর প্রিফিক্স</label>
            <input
              type="text"
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm font-mono-num font-bold"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#52665C] mb-1">দোকানের ঠিকানা</label>
          <input
            type="text"
            placeholder="আপনার দোকানের পূর্ণ ঠিকানা লিখুন"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#52665C] mb-1">ইনভয়েসের নিচের ধন্যবাদ বার্তা (Footer)</label>
          <textarea
            rows={2}
            value={invoiceFooter}
            onChange={(e) => setInvoiceFooter(e.target.value)}
            className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm"
          />
        </div>

        {/* PIN Security Section */}
        <div className="pt-4 border-t border-[#E2E8E4] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0D3B26]" />
              <span className="text-sm font-bold text-[#0F1F17]">অ্যাপ পিন লক (নিরাপত্তা)</span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold">
              <input
                type="checkbox"
                checked={pinEnabled}
                onChange={(e) => setPinEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#0D3B26]"
              />
              <span>{pinEnabled ? 'চালু আছে' : 'বন্ধ আছে'}</span>
            </label>
          </div>

          {pinEnabled && (
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs text-[#52665C] mb-1">
                  {settings.pinHash ? 'নতুন ৪ সংখ্যার পিন (পরিবর্তন করতে চাইলে)' : '৪ সংখ্যার নতুন পিন সেট করুন'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="****"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3.5 text-sm font-mono-num tracking-widest"
                />
              </div>
              {settings.pinEnabled && settings.pinHash && (
                <button
                  type="button"
                  onClick={onLockNow}
                  className="min-h-[44px] px-4 rounded-xl border border-[#0D3B26] text-[#0D3B26] text-xs font-bold hover:bg-[#0D3B26]/5"
                >
                  এখনই লক করুন
                </button>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-semibold text-[#065F46] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{message}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl bg-[#0D3B26] text-white text-sm font-bold hover:bg-[#145335] disabled:opacity-60"
        >
          {saving ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}
        </button>
      </form>
    </div>
  );
};
