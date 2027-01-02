import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Headset,
  Images,
  Layers,
  LayoutTemplate,
  Lock,
  Megaphone,
  Palette,
  SlidersHorizontal,
  Store,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import { AdminCategoryManagerCard } from '../components/AdminCategoryManagerCard';
import { AdminDeliverySettingsCard } from '../components/AdminDeliverySettingsCard';
import { AdminFloatingSupportSettings } from '../components/AdminFloatingSupportSettings';
import { AdminFooterSettingsManager } from '../components/AdminFooterSettingsManager';
import { AdminPaymentSettingsCard } from '../components/AdminPaymentSettingsCard';
import { AdminPromoBannerCard } from '../components/AdminPromoBannerCard';
import { AdminThemeSettingsCard } from '../components/AdminThemeSettingsCard';
import { AdminTryOn3DManager } from '../components/AdminTryOn3DManager';
import { AdminLanguageSelector } from '../components/AdminLanguageSelector';
import { AdminWelcomePopupCard } from '../components/AdminWelcomePopupCard';
import { DarkModeToggle } from '../components/DarkModeToggle';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import type {
  DeliveryDestinationInput,
  SaveDeliveryChargeSettingsInput,
} from '../firebase/deliveryChargeStore';
import type { PromoBannerInput } from '../firebase/promoBannerStore';
import type { StoreCategoryInput } from '../firebase/storeCategoryStore';
import type { SaveWelcomePopupInput } from '../firebase/welcomePopupStore';
import type {
  AppSection,
  BusinessSettings,
  ComboOffer,
  DeliveryChargeSettings,
  DeliveryDestination,
  ManualPaymentSettings,
  Product,
  PromoBanner,
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
  StoreCategory,
  WelcomePopupSettings,
} from '../types/business';
import type { WebsiteFooterSettings } from '../types/footer';
import type { FloatingSupportSettings } from '../types/support';
import type { SaveThemeSettingsInput, ThemeSettings } from '../types/theme';
import type { LoginPageSettings, SaveLoginPageSettingsInput } from '../types/loginPage';
import { getDefaultDeliveryChargeSettings } from '../utils/deliveryCharges';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { getDefaultFooterSettings } from '../utils/footerSettings';
import { getDefaultManualPaymentSettings } from '../utils/paymentSettings';
import { compressLogoImage, hashPin } from '../utils/security';
import { getDefaultFloatingSupportSettings } from '../utils/supportSettings';
import { getDefaultThemeSettings } from '../utils/themeSettings';

const LIVE_PUBLIC_ORIGIN = 'https://baparishop.vercel.app';

type SettingsTabId =
  | 'theme'
  | 'tryon-3d'
  | 'payment'
  | 'delivery'
  | 'banner'
  | 'welcome-popup'
  | 'categories'
  | 'footer'
  | 'support'
  | 'business'
  | 'invoice'
  | 'website'
  | 'other';

interface SettingsMenuItem {
  id: SettingsTabId;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SETTINGS_MENU_ITEMS: SettingsMenuItem[] = [
  {
    id: 'theme',
    title: 'Theme Customization',
    description: 'Customer ও Admin প্যানেলের সব কালার, প্রিসেট ও লাইভ প্রিভিউ',
    icon: Palette,
  },
  {
    id: 'tryon-3d',
    title: '3D Asset Management',
    description: 'Realistic Male ও Female Avatar এবং সব পোশাকের GLB/GLTF মডেল আপলোড ও Fit অ্যালাইনমেন্ট',
    icon: Box,
  },
  {
    id: 'payment',
    title: 'Payment Settings',
    description: 'বিকাশ, নগদ, রকেট ও পেমেন্ট নম্বর',
    icon: Wallet,
  },
  {
    id: 'delivery',
    title: 'Delivery Settings',
    description: 'এলাকাভিত্তিক ডেলিভারি চার্জ ও নিয়ম',
    icon: Truck,
  },
  {
    id: 'banner',
    title: 'Slider Banner',
    description: 'হোমপেজ ব্যানার আপলোড ও SKU লিঙ্ক',
    icon: Images,
  },
  {
    id: 'welcome-popup',
    title: 'Welcome Popup',
    description: 'ওয়েবসাইট ওপেন করলে পপআপ ব্যানার ও অফার লিঙ্ক',
    icon: Megaphone,
  },
  {
    id: 'categories',
    title: 'Category Settings',
    description: 'ক্যাটাগরি যোগ, ছবি, বাংলা-ইংরেজি নাম ও ক্রম',
    icon: Layers,
  },
  {
    id: 'footer',
    title: 'Footer Settings',
    description: 'ফুটার তথ্য, লিংক, পলিসি ও সোশ্যাল',
    icon: LayoutTemplate,
  },
  {
    id: 'support',
    title: 'Floating Support Settings',
    description: 'ফ্লোটিং বাটন, কল, WhatsApp ও মেসেঞ্জার',
    icon: Headset,
  },
  {
    id: 'business',
    title: 'Business Information',
    description: 'দোকানের নাম, লোগো, ফোন ও ঠিকানা',
    icon: Store,
  },
  {
    id: 'invoice',
    title: 'Invoice Settings',
    description: 'ইনভয়েস লোগো, নাম, প্রিফিক্স ও ফুটার',
    icon: FileText,
  },
  {
    id: 'website',
    title: 'Website Settings',
    description: 'Google পাবলিশ, লিঙ্ক ও অ্যাপ ইনস্টল',
    icon: Globe,
  },
  {
    id: 'other',
    title: 'Other Settings',
    description: 'অ্যাপ পিন লক ও ক্লাউড ব্যাকআপ',
    icon: SlidersHorizontal,
  },
];

interface SettingsViewProps {
  settings: BusinessSettings;
  paymentSettings?: ManualPaymentSettings;
  deliverySettings?: DeliveryChargeSettings;
  deliveryDestinations?: DeliveryDestination[];
  promoBanners?: PromoBanner[];
  welcomePopupSettings?: WelcomePopupSettings | null;
  comboOffers?: ComboOffer[];
  storeCategories?: StoreCategory[];
  storeCategoriesError?: string;
  hasCloudStoreCategories?: boolean;
  footerSettings?: WebsiteFooterSettings;
  supportSettings?: FloatingSupportSettings;
  products?: Product[];
  actorUid?: string;
  onSaveSettings: (patch: Partial<BusinessSettings>) => Promise<void>;
  onSavePaymentSettings?: (
    next: Pick<ManualPaymentSettings, 'codEnabled' | 'methods'>
  ) => Promise<void>;
  onSaveDeliverySettings?: (next: SaveDeliveryChargeSettingsInput) => Promise<void>;
  onCreateDeliveryDestination?: (input: DeliveryDestinationInput) => Promise<void>;
  onUpdateDeliveryDestination?: (id: string, input: DeliveryDestinationInput) => Promise<void>;
  onDeleteDeliveryDestination?: (id: string) => Promise<void>;
  quantityDeliveryConfig?: QuantityDeliveryConfig;
  quantityDeliveryRules?: QuantityDeliveryRule[];
  onSaveQuantityDeliveryConfig?: (next: { enabled: boolean; defaultCharge: number }) => Promise<void>;
  onCreateQuantityDeliveryRule?: (input: {
    minQuantity: number;
    maxQuantity: number | null;
    charge: number;
    label: string;
    active: boolean;
  }) => Promise<void>;
  onUpdateQuantityDeliveryRule?: (
    rule: QuantityDeliveryRule,
    updates: Partial<Pick<QuantityDeliveryRule, 'minQuantity' | 'maxQuantity' | 'charge' | 'label' | 'active'>>
  ) => Promise<void>;
  onDeleteQuantityDeliveryRule?: (ruleId: string) => Promise<void>;
  onApplyDemoQuantityPreset?: () => Promise<void>;
  onCreatePromoBanner?: (input: PromoBannerInput) => Promise<void>;
  onUpdatePromoBanner?: (
    id: string,
    patch: Partial<Pick<PromoBannerInput, 'imageDataUrl' | 'linkUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onDeletePromoBanner?: (id: string) => Promise<void>;
  onSaveWelcomePopup?: (input: SaveWelcomePopupInput) => Promise<void>;
  onDeleteWelcomePopup?: () => Promise<void>;
  onCreateStoreCategory?: (input: StoreCategoryInput) => Promise<void>;
  onUpdateStoreCategory?: (
    id: string,
    patch: Partial<Pick<StoreCategoryInput, 'nameBn' | 'nameEn' | 'imageDataUrl' | 'sortOrder' | 'active'>>
  ) => Promise<void>;
  onReorderStoreCategories?: (orderedIds: string[]) => Promise<void>;
  onDeleteStoreCategory?: (id: string) => Promise<void>;
  onSaveFooterSettings?: (
    next: Omit<WebsiteFooterSettings, 'updatedAt' | 'updatedByUid'>
  ) => Promise<void>;
  onSaveSupportSettings?: (
    next: Omit<FloatingSupportSettings, 'updatedAt' | 'updatedByUid'>
  ) => Promise<void>;
  themeSettings?: ThemeSettings;
  onSaveThemeSettings?: (next: SaveThemeSettingsInput) => Promise<void>;
  onResetThemeSettings?: () => Promise<void>;
  loginPageSettings?: LoginPageSettings;
  onSaveLoginPageSettings?: (next: SaveLoginPageSettingsInput) => Promise<void>;
  onResetLoginPageSettings?: () => Promise<void>;
  onLockNow: () => void;
  onGoToBackup: (section: AppSection) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  paymentSettings,
  deliverySettings,
  deliveryDestinations = [],
  promoBanners = [],
  welcomePopupSettings = null,
  comboOffers = [],
  storeCategories = [],
  storeCategoriesError = '',
  hasCloudStoreCategories = true,
  footerSettings,
  supportSettings,
  products = [],
  actorUid,
  onSaveSettings,
  onSavePaymentSettings,
  onSaveDeliverySettings,
  onCreateDeliveryDestination,
  onUpdateDeliveryDestination,
  onDeleteDeliveryDestination,
  quantityDeliveryConfig,
  quantityDeliveryRules = [],
  onSaveQuantityDeliveryConfig,
  onCreateQuantityDeliveryRule,
  onUpdateQuantityDeliveryRule,
  onDeleteQuantityDeliveryRule,
  onApplyDemoQuantityPreset,
  onCreatePromoBanner,
  onUpdatePromoBanner,
  onDeletePromoBanner,
  onSaveWelcomePopup,
  onDeleteWelcomePopup,
  onCreateStoreCategory,
  onUpdateStoreCategory,
  onReorderStoreCategories,
  onDeleteStoreCategory,
  onSaveFooterSettings,
  onSaveSupportSettings,
  themeSettings,
  onSaveThemeSettings,
  onResetThemeSettings,
  loginPageSettings,
  onSaveLoginPageSettings,
  onResetLoginPageSettings,
  onLockNow,
  onGoToBackup,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId | null>(null);

  // Shared form fields mapped strictly to existing BusinessSettings keys (no duplicate data)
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

  // Keep local form fields synchronized with latest saved cloud settings
  useEffect(() => {
    setShopName(settings.shopName);
    setOwnerName(settings.ownerName);
    setAddress(settings.address);
    setPhone(settings.phone);
    setInvoiceFooter(settings.invoiceFooter);
    setInvoicePrefix(settings.invoicePrefix);
    setLogoDataUrl(settings.logoDataUrl);
    setPinEnabled(settings.pinEnabled);
  }, [
    settings.shopName,
    settings.ownerName,
    settings.address,
    settings.phone,
    settings.invoiceFooter,
    settings.invoicePrefix,
    settings.logoDataUrl,
    settings.pinEnabled,
  ]);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : LIVE_PUBLIC_ORIGIN;
  const isPreviewOrLocal =
    currentOrigin.includes('ais-dev-') ||
    currentOrigin.includes('ais-pre-') ||
    currentOrigin.includes('localhost') ||
    currentOrigin.includes('127.0.0.1');
  const publicSiteOrigin = isPreviewOrLocal ? LIVE_PUBLIC_ORIGIN : currentOrigin;
  const publicSiteUrl = `${publicSiteOrigin}/`;
  const sitemapUrl = `${publicSiteOrigin}/sitemap.xml`;

  const activeMeta = activeTab
    ? SETTINGS_MENU_ITEMS.find((item) => item.id === activeTab) ?? null
    : null;

  const openTab = (tab: SettingsTabId) => {
    setError('');
    setMessage('');
    setActiveTab(tab);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const goBackToMenu = () => {
    setShopName(settings.shopName);
    setOwnerName(settings.ownerName);
    setAddress(settings.address);
    setPhone(settings.phone);
    setInvoiceFooter(settings.invoiceFooter);
    setInvoicePrefix(settings.invoicePrefix);
    setLogoDataUrl(settings.logoDataUrl);
    setPinEnabled(settings.pinEnabled);
    setError('');
    setMessage('');
    setNewPin('');
    setActiveTab(null);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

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
    } finally {
      e.target.value = '';
    }
  };

  const flashSuccess = (text: string) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 3500);
  };

  const handleSaveBusinessInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await onSaveSettings({
        shopName,
        ownerName,
        address,
        phone,
        logoDataUrl,
      });
      flashSuccess('ব্যবসার তথ্য সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'তথ্য সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInvoiceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await onSaveSettings({
        shopName,
        logoDataUrl,
        invoicePrefix,
        invoiceFooter,
      });
      flashSuccess('ইনভয়েস সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইনভয়েস সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePinSettings = async (e: React.FormEvent) => {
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
        pinEnabled,
        pinHash: pinEnabled ? nextPinHash : '',
      });
      setNewPin('');
      flashSuccess('নিরাপত্তা সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটিংস সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  // Main Settings Dashboard Menu (strictly clean menu cards, zero inline settings details)
  if (!activeTab) {
    return (
      <div className="max-w-5xl mx-auto space-y-5 animate-settings-in">
        <header className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--theme-heading)] tracking-tight">
            Settings
          </h2>
          <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)]">
            যেকোনো সেটিংস পরিবর্তন করতে সংশ্লিষ্ট কার্ডে ক্লিক করুন
          </p>
        </header>

        {/* Quick Admin Appearance (Dark Mode) & Language Control Card */}
        <section className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-card)] p-4 sm:p-5 space-y-3 shadow-[var(--theme-shadow-card)]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                থিম ও ভাষা
              </h3>
              <p className="text-[11.5px] text-[var(--theme-text-secondary)]">
                কাস্টমার ও অ্যাডমিন প্যানেলের জন্য আলাদা থিম সংরক্ষিত থাকে
              </p>
            </div>
            <AdminLanguageSelector variant="light" scope="admin" />
          </div>
          <DarkModeToggle scope="admin" />
        </section>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 items-stretch">
          {SETTINGS_MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openTab(item.id)}
                className="group relative h-full w-full text-left bg-white rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-[var(--theme-btn-secondary)] hover:shadow-sm transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-primary)] active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-11 h-11 rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] flex items-center justify-center shrink-0 transition-colors duration-200 group-hover:bg-[var(--theme-btn-secondary-hover)] group-hover:text-white">
                    <Icon className="w-5 h-5" />
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--theme-text-muted)] shrink-0 mt-1 transition-transform duration-200 group-hover:text-[var(--theme-heading)] group-hover:translate-x-0.5" />
                </div>

                <div className="space-y-1 min-w-0">
                  <h3 className="text-[13px] sm:text-[15px] font-bold text-[var(--theme-heading)] leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--theme-text-secondary)] leading-relaxed line-clamp-2">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const ActiveIcon = activeMeta?.icon ?? SlidersHorizontal;

  return (
    <div
      key={activeTab}
      className={`${activeTab === 'theme' || activeTab === 'tryon-3d' ? 'max-w-6xl' : 'max-w-3xl'} mx-auto space-y-5 animate-settings-in`}
    >
      {/* Sub-page Header with Back Button */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-4 border-b border-[var(--theme-border)]">
        <button
          type="button"
          onClick={goBackToMenu}
          className="self-start min-h-[40px] px-3.5 rounded-xl bg-white border border-[var(--theme-border)] text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)] hover:text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Settings-এ ফিরুন</span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0 sm:pl-2">
          <div className="w-9 h-9 rounded-xl bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
            <ActiveIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[var(--theme-heading)] leading-tight truncate">
              {activeMeta?.title}
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)] truncate">{activeMeta?.description}</p>
          </div>
        </div>
      </div>

      {/* 0. Theme Customization */}
      {activeTab === 'theme' &&
        (onSaveThemeSettings && onResetThemeSettings ? (
          <AdminThemeSettingsCard
            themeSettings={themeSettings ?? getDefaultThemeSettings()}
            onSaveThemeSettings={onSaveThemeSettings}
            onResetThemeSettings={onResetThemeSettings}
            loginPageSettings={loginPageSettings}
            shopName={settings.shopName}
            onSaveLoginPageSettings={onSaveLoginPageSettings}
            onResetLoginPageSettings={onResetLoginPageSettings}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            Theme Customization বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 0.5. 3D Virtual Try-On Asset Management */}
      {activeTab === 'tryon-3d' && (
        <AdminTryOn3DManager products={products} actorUid={actorUid} />
      )}

      {/* 1. Payment Settings */}
      {activeTab === 'payment' &&
        (onSavePaymentSettings ? (
          <AdminPaymentSettingsCard
            paymentSettings={paymentSettings ?? getDefaultManualPaymentSettings()}
            onSavePaymentSettings={onSavePaymentSettings}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            পেমেন্ট সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 2. Delivery Settings */}
      {activeTab === 'delivery' &&
        (onSaveDeliverySettings &&
        onCreateDeliveryDestination &&
        onUpdateDeliveryDestination &&
        onDeleteDeliveryDestination ? (
          <AdminDeliverySettingsCard
            deliverySettings={deliverySettings ?? getDefaultDeliveryChargeSettings()}
            deliveryDestinations={deliveryDestinations}
            onSaveDeliverySettings={onSaveDeliverySettings}
            onCreateDestination={onCreateDeliveryDestination}
            onUpdateDestination={onUpdateDeliveryDestination}
            onDeleteDestination={onDeleteDeliveryDestination}
            quantityDeliveryConfig={quantityDeliveryConfig}
            quantityDeliveryRules={quantityDeliveryRules}
            onSaveQuantityDeliveryConfig={onSaveQuantityDeliveryConfig}
            onCreateQuantityDeliveryRule={onCreateQuantityDeliveryRule}
            onUpdateQuantityDeliveryRule={onUpdateQuantityDeliveryRule}
            onDeleteQuantityDeliveryRule={onDeleteQuantityDeliveryRule}
            onApplyDemoQuantityPreset={onApplyDemoQuantityPreset}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            ডেলিভারি সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 3. Slider Banner */}
      {activeTab === 'banner' &&
        (onCreatePromoBanner && onUpdatePromoBanner && onDeletePromoBanner ? (
          <AdminPromoBannerCard
            banners={promoBanners}
            products={products}
            onCreateBanner={onCreatePromoBanner}
            onUpdateBanner={onUpdatePromoBanner}
            onDeleteBanner={onDeletePromoBanner}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            স্লাইডার ব্যানার সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 3b. Welcome Popup Banner */}
      {activeTab === 'welcome-popup' &&
        (onSaveWelcomePopup && onDeleteWelcomePopup ? (
          <AdminWelcomePopupCard
            settings={welcomePopupSettings}
            combos={comboOffers}
            products={products}
            categories={storeCategories}
            shopName={settings.shopName}
            onSave={onSaveWelcomePopup}
            onDelete={onDeleteWelcomePopup}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            Welcome Popup সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 3a. Category Management */}
      {activeTab === 'categories' &&
        (onCreateStoreCategory &&
        onUpdateStoreCategory &&
        onReorderStoreCategories &&
        onDeleteStoreCategory ? (
          <AdminCategoryManagerCard
            categories={storeCategories}
            syncError={storeCategoriesError}
            hasCloudData={hasCloudStoreCategories}
            onCreateCategory={onCreateStoreCategory}
            onUpdateCategory={onUpdateStoreCategory}
            onReorderCategories={onReorderStoreCategories}
            onDeleteCategory={onDeleteStoreCategory}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            ক্যাটাগরি সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 3b. Footer Settings */}
      {activeTab === 'footer' &&
        (onSaveFooterSettings ? (
          <AdminFooterSettingsManager
            footerSettings={footerSettings ?? getDefaultFooterSettings(settings)}
            shopSettings={settings}
            onSaveFooterSettings={onSaveFooterSettings}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            Footer সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 3c. Floating Support Settings */}
      {activeTab === 'support' &&
        (onSaveSupportSettings ? (
          <AdminFloatingSupportSettings
            supportSettings={supportSettings ?? getDefaultFloatingSupportSettings()}
            footerSettings={footerSettings ?? getDefaultFooterSettings(settings)}
            onSaveSupportSettings={onSaveSupportSettings}
          />
        ) : (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center text-sm text-[var(--theme-text-secondary)]">
            Floating Support সেটিংস বর্তমানে উপলব্ধ নয়।
          </div>
        ))}

      {/* 4. Business Information */}
      {activeTab === 'business' && (
        <form
          onSubmit={handleSaveBusinessInfo}
          className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-5"
        >
          {/* Shop Logo Upload */}
          <div className="p-4 rounded-xl bg-[var(--theme-bg)] flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-20 h-20 rounded-xl bg-white border border-[var(--theme-border)] flex items-center justify-center overflow-hidden shrink-0">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="দোকানের লোগো"
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <span className="text-xs font-bold text-[var(--theme-text-secondary)]">লোগো নেই</span>
              )}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--theme-heading)]">ব্যবসার লোগো আপলোড করুন</div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-btn-primary-hover)] transition whitespace-nowrap">
                  <Upload className="w-4 h-4" />
                  <span>লোগো বাছাই করুন</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-rose-100 transition whitespace-nowrap cursor-pointer"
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
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">দোকানের নাম</label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">মালিকের নাম</label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
              দোকানের মোবাইল নম্বর
            </label>
            <input
              type="tel"
              placeholder="আপনার দোকানের নম্বর লিখুন"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-mono-num focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">দোকানের ঠিকানা</label>
            <input
              type="text"
              placeholder="আপনার দোকানের পূর্ণ ঠিকানা লিখুন"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 transition cursor-pointer"
          >
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'ব্যবসার তথ্য সংরক্ষণ করুন'}
          </button>
        </form>
      )}

      {/* 5. Invoice Settings */}
      {activeTab === 'invoice' && (
        <form
          onSubmit={handleSaveInvoiceSettings}
          className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-5"
        >
          {/* Compact Invoice Preview */}
          <div className="rounded-xl bg-[var(--theme-bg)] p-4 space-y-3">
            <div className="text-[11px] font-bold text-[var(--theme-text-secondary)]">ইনভয়েস প্রিভিউ</div>
            <div className="flex items-center gap-3 pb-3 border-b border-[var(--theme-border)]">
              <div className="w-12 h-12 rounded-lg bg-white border border-[var(--theme-border)] flex items-center justify-center overflow-hidden shrink-0">
                {logoDataUrl ? (
                  <img
                    src={logoDataUrl}
                    alt="ইনভয়েস লোগো প্রিভিউ"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <span className="text-[10px] font-bold text-[var(--theme-text-secondary)]">লোগো</span>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--theme-heading)] truncate">
                  {shopName || 'দোকানের নাম'}
                </div>
                <div className="text-xs font-mono-num text-[var(--theme-text-secondary)] tabular-nums">
                  {`${(invoicePrefix || 'BS-').trim()}0001`}
                </div>
              </div>
            </div>
            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
              {invoiceFooter || 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।'}
            </p>
          </div>

          {/* Invoice Logo Upload (syncs directly with Business Logo — zero duplicate data) */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div>
              <div className="text-xs font-bold text-[var(--theme-heading)]">ইনভয়েস লোগো</div>
              <p className="text-[11px] text-[var(--theme-text-secondary)] mt-0.5">
                এখানে পরিবর্তন করলে ওয়েবসাইট ও ইনভয়েস উভয় জায়গায় আপডেট হবে
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-btn-primary-hover)] transition whitespace-nowrap">
                <Upload className="w-4 h-4" />
                <span>লোগো পরিবর্তন</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl('')}
                  className="min-h-[40px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-rose-100 transition whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>মুছুন</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                ইনভয়েসে ব্যবসার নাম
              </label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                ইনভয়েস নম্বর প্রিফিক্স
              </label>
              <input
                type="text"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-mono-num font-bold focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
              ইনভয়েসের নিচের ধন্যবাদ বার্তা (Footer)
            </label>
            <textarea
              rows={3}
              value={invoiceFooter}
              onChange={(e) => setInvoiceFooter(e.target.value)}
              className="w-full rounded-xl border border-[var(--theme-border-strong)] p-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 transition cursor-pointer"
          >
            {saving ? 'সংরক্ষণ হচ্ছে...' : 'ইনভয়েস সেটিংস সংরক্ষণ করুন'}
          </button>
        </form>
      )}

      {/* 6. Website Settings */}
      {activeTab === 'website' && (
        <div className="space-y-4">
          {/* Free Google Publish & Search Indexing Card */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                  Google-এ ফ্রি পাবলিশ ও সার্চ (Billing ছাড়াই)
                </h3>
                <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5 leading-relaxed">
                  এই অ্যাপের সব ফিচার (ডেটাবেস, লগইন, ফটো স্টুডিও,{' '}
                  <span className="font-mono-num">robots.txt</span>,{' '}
                  <span className="font-mono-num">sitemap.xml</span>) সম্পূর্ণ ফ্রি — কোনো ক্রেডিট কার্ড বা Cloud Billing চালু করার দরকার নেই।
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-[var(--theme-bg)] p-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-[var(--theme-text-secondary)]">
                    ফ্রি পাবলিক ওয়েবসাইট লিঙ্ক
                  </div>
                  <div className="text-xs font-mono-num text-[var(--theme-heading)] truncate">
                    {publicSiteUrl}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(publicSiteUrl, 'url')}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)] shrink-0 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'url' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'url' ? 'কপি হয়েছে' : 'লিঙ্ক কপি'}</span>
                </button>
              </div>

              <div className="pt-2.5 border-t border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-[var(--theme-text-secondary)]">Google Sitemap লিঙ্ক</div>
                  <div className="text-xs font-mono-num text-[var(--theme-heading)] truncate">{sitemapUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(sitemapUrl, 'sitemap')}
                  className="min-h-[38px] px-3.5 rounded-lg bg-white border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--theme-bg-soft)] shrink-0 whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === 'sitemap' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--theme-success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === 'sitemap' ? 'কপি হয়েছে' : 'সাইটম্যাপ কপি'}</span>
                </button>
              </div>
            </div>

            <ol className="text-xs text-[var(--theme-text-secondary)] space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>
                <strong className="text-[var(--theme-heading)]">Billing ছাড়াই ফ্রি হোস্টিং:</strong> AI Studio-তে
                Cloud Run Deploy করলে Billing চায় — তাই সেটি বাদ দিয়ে ফ্রি{' '}
                <strong className="text-[var(--theme-heading)]">Share (Public Link)</strong> ব্যবহার করুন, অথবা{' '}
                <span className="font-mono-num">dist</span> বিল্ড ফোল্ডারটি সম্পূর্ণ ফ্রি{' '}
                <strong className="text-[var(--theme-heading)]">Firebase Hosting (Spark Plan)</strong>,{' '}
                <strong className="text-[var(--theme-heading)]">Cloudflare Pages</strong> বা{' '}
                <strong className="text-[var(--theme-heading)]">Netlify</strong>-তে কোনো কার্ড ছাড়াই পাবলিশ করুন।
              </li>
              <li>
                <strong className="text-[var(--theme-heading)]">Google Search Console (ফ্রি):</strong> আপনার
                পাবলিক লিঙ্ক ও <span className="font-mono-num">sitemap.xml</span> সাবমিট করে{' '}
                <strong className="text-[var(--theme-heading)]">Request Indexing</strong> দিন।
              </li>
              <li>
                <strong className="text-[var(--theme-heading)]">Google Business Profile (ফ্রি):</strong>{' '}
                <strong className="text-[var(--theme-heading)]">Bapari Shop</strong> নামে ফ্রি দোকানের প্রোফাইল
                খুলে ওয়েবসাইট লিঙ্ক বসালে Google-এ{' '}
                <strong className="text-[var(--theme-heading)]">Bapari Shop</strong> সার্চ দিলেই শো করবে।
              </li>
            </ol>

            <div className="flex flex-wrap gap-2">
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-primary-hover)] whitespace-nowrap"
              >
                <span>Google Search Console</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://business.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg)] whitespace-nowrap"
              >
                <span>Google Business Profile</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* PWA Install Card */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">iPhone / মোবাইলে অ্যাপ ইনস্টল</h3>
              <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                হোম স্ক্রিনে যুক্ত করে দ্রুত অ্যাপের মতো ব্যবহার করুন
              </p>
            </div>
            <div className="sm:w-52">
              <PWAInstallButton variant="card" />
            </div>
          </div>
        </div>
      )}

      {/* 7. Other Settings (App PIN Lock + Cloud Backup) */}
      {activeTab === 'other' && (
        <div className="space-y-4">
          {/* PIN Security Form */}
          <form
            onSubmit={handleSavePinSettings}
            className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--theme-heading)]">অ্যাপ পিন লক (নিরাপত্তা)</h3>
                  <p className="text-xs text-[var(--theme-text-secondary)]">৪ সংখ্যার পিন দিয়ে অ্যাডমিন প্যানেল সুরক্ষিত রাখুন</p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold shrink-0 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={pinEnabled}
                  onChange={(e) => setPinEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-btn-primary)]"
                />
                <span>{pinEnabled ? 'চালু আছে' : 'বন্ধ আছে'}</span>
              </label>
            </div>

            {pinEnabled && (
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
                <div className="flex-1">
                  <label className="block text-xs text-[var(--theme-text-secondary)] mb-1">
                    {settings.pinHash
                      ? 'নতুন ৪ সংখ্যার পিন (পরিবর্তন করতে চাইলে)'
                      : '৪ সংখ্যার নতুন পিন সেট করুন'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="****"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3.5 text-sm font-mono-num tracking-widest focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                  />
                </div>
                {settings.pinEnabled && settings.pinHash && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-btn-secondary)] text-[var(--theme-heading)] text-xs font-bold hover:bg-[var(--theme-btn-secondary-hover)]/5 whitespace-nowrap cursor-pointer"
                  >
                    এখনই লক করুন
                  </button>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            {message && (
              <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 transition cursor-pointer"
            >
              {saving ? 'সংরক্ষণ হচ্ছে...' : 'নিরাপত্তা সেটিংস সংরক্ষণ করুন'}
            </button>
          </form>

          {/* Cloud Sync & Backup Card */}
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950 leading-relaxed">
                <strong>ক্লাউড সিঙ্ক ও নিয়মিত ব্যাকআপ:</strong> আপনার সকল হিসাব Firebase Cloud Firestore-এ নিরাপদে সংরক্ষিত ও অফলাইন-ক্যাশড থাকে। বাড়তি নিরাপত্তার জন্য মাঝে মাঝে JSON ব্যাকআপ ডাউনলোড করে রাখুন।
                {settings.lastBackupAt && (
                  <div className="mt-1 font-semibold text-amber-800 tabular-nums">
                    সর্বশেষ ব্যাকআপ: {formatBanglaTimestamp(settings.lastBackupAt)}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToBackup('backup')}
              className="min-h-[40px] px-4 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              ব্যাকআপ নিন
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
