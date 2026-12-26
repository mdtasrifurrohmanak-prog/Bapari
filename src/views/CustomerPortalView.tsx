import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Footprints,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  ShoppingBag,
  Star,
  Store,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { CategoryStrip } from '../components/CategoryStrip';
import { CustomerAccountSection } from '../components/CustomerAccountSection';
import { CustomerAuthModal } from '../components/CustomerAuthModal';
import {
  MobileBottomNavBar,
  ThreeDotNavMenu,
  type CustomerMenuAction,
} from '../components/CustomerMenuAndBottomNav';
import { DirectCheckoutModal } from '../components/DirectCheckoutModal';
import { NotificationDrawer } from '../components/NotificationDrawer';
import { OrderRequestModal } from '../components/OrderRequestModal';
import {
  ProductRatingBadge,
  ProductReviewsSection,
} from '../components/ProductReviewsSection';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import { recordCustomerInquiryNotification } from '../firebase/orderStore';
import type {
  AppNotification,
  BusinessSettings,
  CustomerAccountProfile,
  CustomerOrder,
  CustomerProduct,
  CustomerSession,
  MainCategory,
  NavigationSettings,
  OrderRequest,
  PaymentSettings,
  ProductReview,
  PromoVoucher,
  VoucherRedemption,
  VoucherRule,
} from '../types/business';
import {
  evaluateScheduledDiscount,
  formatCountdownShortBn,
  getDefaultNavigationSettings,
  getDefaultPaymentSettings,
} from '../utils/commerce';
import {
  getCategoryMeta,
  getSubCategories,
  inferMainCategory,
} from '../utils/categories';
import { formatBDT, parsePositivePrice } from '../utils/money';
import { formatProductColorsPreview, formatProductSizesPreview } from '../utils/variants';
import { CustomerOrdersSection } from './CustomerOrdersSection';

interface CustomerPortalViewProps {
  customerSession: CustomerSession;
  settings: BusinessSettings;
  products: CustomerProduct[];
  loadingProducts: boolean;
  productsError: string;
  orderRequests: OrderRequest[];
  orders: CustomerOrder[];
  notifications: AppNotification[];
  paymentSettings?: PaymentSettings;
  navigationSettings?: NavigationSettings;
  vouchers?: PromoVoucher[];
  voucherRules?: VoucherRule[];
  voucherRedemptions?: VoucherRedemption[];
  reviews?: ProductReview[];
  customerAccount?: CustomerAccountProfile | null;
  onCustomerAuthenticated?: (profile: CustomerAccountProfile) => void;
  onCustomerAccountUpdated?: (profile: CustomerAccountProfile) => void;
  onCustomerAccountLoggedOut?: () => void;
  onReviewSaved?: (review: ProductReview) => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onAttachCustomerPhone?: (normalizedPhone: string) => void;
  onLogout: () => void;
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function normalizePrimaryPhone(rawPhone: string): string {
  const ascii = rawPhone.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
  const firstSegment = ascii.split(/[/,;|]/)[0] ?? ascii;
  return firstSegment.trim();
}

function formatTelHref(rawPhone: string): string {
  const primary = normalizePrimaryPhone(rawPhone);
  const hasPlus = primary.startsWith('+');
  const digits = primary.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) {
    return `tel:+88${digits}`;
  }
  if (digits.startsWith('880') && digits.length >= 13) {
    return `tel:+${digits}`;
  }
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

function buildWhatsAppUrl(
  rawPhone: string,
  shopName: string,
  product?: CustomerProduct | null
): string | null {
  const primary = normalizePrimaryPhone(rawPhone);
  const digits = primary.replace(/\D/g, '');
  if (!digits) return null;
  const waNumber = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
  const message = product
    ? `আসসালামু আলাইকুম, ${shopName}-এর "${product.name}" (কোড: ${product.code}) পণ্যটির দাম ও বিস্তারিত জানতে চাই।`
    : `আসসালামু আলাইকুম, ${shopName}-এর পণ্য ও দাম সম্পর্কে জানতে চাই।`;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
}

export const CustomerPortalView: React.FC<CustomerPortalViewProps> = ({
  customerSession,
  settings,
  products,
  loadingProducts,
  productsError,
  orderRequests,
  orders,
  notifications,
  paymentSettings: paymentSettingsProp,
  navigationSettings: navigationSettingsProp,
  vouchers = [],
  voucherRules = [],
  voucherRedemptions = [],
  reviews = [],
  customerAccount = null,
  onCustomerAuthenticated,
  onCustomerAccountUpdated,
  onCustomerAccountLoggedOut,
  onReviewSaved,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onAttachCustomerPhone,
  onLogout,
}) => {
  const paymentSettings = paymentSettingsProp ?? getDefaultPaymentSettings();
  const navigationSettings = navigationSettingsProp ?? getDefaultNavigationSettings();

  const [activeTab, setActiveTab] = useState<'catalog' | 'orders' | 'about' | 'account'>('catalog');
  const [mainCategory, setMainCategory] = useState<MainCategory | 'all'>('all');
  const [offersOnly, setOffersOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<CustomerProduct | null>(null);
  const [contactProduct, setContactProduct] = useState<CustomerProduct | null>(null);
  const [orderModalProduct, setOrderModalProduct] = useState<CustomerProduct | null>(null);
  const [directOrderProduct, setDirectOrderProduct] = useState<CustomerProduct | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [orderSubmittedNotice, setOrderSubmittedNotice] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActiveScheduledOffer = useMemo(
    () =>
      products.some((p) => {
        const bp = parsePositivePrice(p.sellingPrice) ?? 0;
        return bp > 0 && evaluateScheduledDiscount(p, nowMs).active;
      }),
    [products, nowMs]
  );

  useEffect(() => {
    if (!hasActiveScheduledOffer) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(t);
  }, [hasActiveScheduledOffer]);

  const completedOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'DELIVERED').length,
    [orders]
  );

  const handleThreeDotAction = (action: CustomerMenuAction) => {
    if (action === 'home') {
      setActiveTab('catalog');
      setMainCategory('all');
      setCategoryFilter('all');
      setOffersOnly(false);
      setSearch('');
      return;
    }
    if (action === 'all-products') {
      setActiveTab('catalog');
      setMainCategory('all');
      setCategoryFilter('all');
      setOffersOnly(false);
      return;
    }
    if (action === 'shoes') {
      setActiveTab('catalog');
      setMainCategory('shoes');
      setCategoryFilter('all');
      setOffersOnly(false);
      return;
    }
    if (action === 'sandals') {
      setActiveTab('catalog');
      setMainCategory('shoes');
      setCategoryFilter('Sandals');
      setOffersOnly(false);
      return;
    }
    if (action === 'panjabi') {
      setActiveTab('catalog');
      setMainCategory('panjabi');
      setCategoryFilter('all');
      setOffersOnly(false);
      return;
    }
    if (action === 'three-piece') {
      setActiveTab('catalog');
      setMainCategory('three-piece');
      setCategoryFilter('all');
      setOffersOnly(false);
      return;
    }
    if (action === 'offers') {
      setActiveTab('catalog');
      setMainCategory('all');
      setCategoryFilter('all');
      setOffersOnly(true);
      return;
    }
    if (action === 'contact') {
      setContactSheetOpen(true);
      return;
    }
    if (action === 'about') {
      setActiveTab('about');
    }
  };

  const getSellingPrice = (p: CustomerProduct): number | undefined =>
    parsePositivePrice(p.sellingPrice);

  const hasFixedPrice = (p: CustomerProduct) => getSellingPrice(p) !== undefined;

  const findLiveProduct = (p: CustomerProduct | null): CustomerProduct | null =>
    p ? products.find((item) => item.id === p.id) ?? p : null;

  const activeSelectedProduct = findLiveProduct(selectedProduct);
  const activeContactProduct = findLiveProduct(contactProduct);
  const activeOrderModalProduct = findLiveProduct(orderModalProduct);
  const activeDirectOrderProduct = findLiveProduct(directOrderProduct);

  const openOrderFlow = (p: CustomerProduct) => {
    const live = findLiveProduct(p) ?? p;
    if (hasFixedPrice(live)) {
      setDirectOrderProduct(live);
    } else {
      setOrderModalProduct(live);
    }
  };
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const awaitingConfirmationCount = useMemo(
    () => orderRequests.filter((r) => r.status === 'AWAITING_CUSTOMER_CONFIRMATION').length,
    [orderRequests]
  );

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const shopPhone = settings.phone?.trim() || '';
  const shopTelHref = shopPhone ? formatTelHref(shopPhone) : '';
  const generalWhatsAppUrl = shopPhone ? buildWhatsAppUrl(shopPhone, settings.shopName) : null;

  const handleCopyPhone = async () => {
    if (!shopPhone) return;
    try {
      await navigator.clipboard.writeText(shopPhone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // Clipboard may be restricted in some browsers
    }
  };

  const mainCounts = useMemo(() => {
    const counts: Record<MainCategory, number> = { shoes: 0, panjabi: 0, 'three-piece': 0 };
    for (const p of products) {
      counts[inferMainCategory(p)] += 1;
    }
    return counts;
  }, [products]);

  const featuredProducts = useMemo(
    () => products.filter((p) => p.isFeatured === true),
    [products]
  );

  const scopedProducts = useMemo(() => {
    if (mainCategory === 'all') return products;
    return products.filter((p) => inferMainCategory(p) === mainCategory);
  }, [products, mainCategory]);

  const availableCategories = useMemo(() => {
    const present = new Set(scopedProducts.map((p) => p.category));
    const allowed =
      mainCategory === 'all'
        ? Array.from(present)
        : getSubCategories(mainCategory).filter((cat) => present.has(cat));
    return allowed;
  }, [scopedProducts, mainCategory]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (inStockOnly && !p.inStock) return false;
      if (offersOnly) {
        const bp = parsePositivePrice(p.sellingPrice) ?? 0;
        if (!(bp > 0 && evaluateScheduledDiscount(p, nowMs).active)) {
          return false;
        }
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        formatProductSizesPreview(p).toLowerCase().includes(q) ||
        formatProductColorsPreview(p).toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [scopedProducts, search, categoryFilter, inStockOnly, offersOnly, nowMs]);

  const searchPlaceholder =
    mainCategory === 'shoes'
      ? 'জুতার নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...'
      : mainCategory === 'panjabi'
        ? 'পাঞ্জাবির নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...'
        : mainCategory === 'three-piece'
          ? 'থ্রি পিসের নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...'
          : 'জুতা, পাঞ্জাবি বা থ্রি পিসের নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...';

  const brandLogoSrc = '/assets/aistudio/AK.BD_b07fe4ff.png';

  return (
    <div className="min-h-dvh bg-[#F7F9F8] text-[#0F1F17] flex flex-col">
      {/* Top Bar Contract: Single Row, 3 Clean Zones */}
      <header className="sticky top-0 z-30 bg-[#082819] text-white border-b border-[#145335] pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className="flex items-center gap-2.5 min-w-0 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-lg bg-white border border-[#C9A227]/40 p-1 flex items-center justify-center shrink-0">
              <img
                src={brandLogoSrc}
                alt={settings.shopName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
            <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white whitespace-nowrap">
              {settings.shopName}
            </span>
          </button>

          {/* Zone 2: Primary Navigation Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'catalog'
                  ? 'border-[#C9A227] text-[#F2D779]'
                  : 'border-transparent text-[#C8DDD2] hover:text-white'
              }`}
            >
              পণ্য তালিকা
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                activeTab === 'orders'
                  ? 'border-[#C9A227] text-[#F2D779]'
                  : 'border-transparent text-[#C8DDD2] hover:text-white'
              }`}
            >
              <span>আমার অর্ডার</span>
              {awaitingConfirmationCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C9A227] text-[#082819] text-[10px] font-bold font-mono-num leading-none">
                  {awaitingConfirmationCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('about')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'about'
                  ? 'border-[#C9A227] text-[#F2D779]'
                  : 'border-transparent text-[#C8DDD2] hover:text-white'
              }`}
            >
              আমাদের শপ সম্পর্কে
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'account'
                  ? 'border-[#C9A227] text-[#F2D779]'
                  : 'border-transparent text-[#C8DDD2] hover:text-white'
              }`}
            >
              {customerAccount ? 'আমার অ্যাকাউন্ট' : 'লগইন / অ্যাকাউন্ট'}
            </button>
          </nav>

          {/* Zone 3: Customer Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="নোটিফিকেশন"
              className="relative min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center transition shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C9A227] text-[#082819] text-[10px] font-bold font-mono-num flex items-center justify-center leading-none border border-[#082819]">
                  {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                </span>
              )}
            </button>
            <PWAInstallButton variant="compact" />
            <ThreeDotNavMenu
              navigationSettings={navigationSettings}
              onSelectAction={handleThreeDotAction}
            />
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] px-3 sm:px-3.5 rounded-xl bg-white/10 hover:bg-rose-500/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">লগআউট</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Customer Showcase Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-20 md:pb-8 space-y-6">
        {/* Mobile/Tablet Section Switcher + Customer Context Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-[#52665C] flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-[#0D3B26]">কাস্টমার প্রদর্শনী</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num tabular-nums">
              {customerSession.isGuest || !customerSession.phone
                ? 'গেস্ট কাস্টমার (নম্বর ছাড়া)'
                : `মোবাইল: ${customerSession.phone}`}
            </span>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-xl bg-[#EEF2EF] border border-[#DCE5DF] md:hidden">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`min-h-[40px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition ${
                activeTab === 'catalog'
                  ? 'bg-[#0D3B26] text-white'
                  : 'text-[#52665C] hover:text-[#0F1F17]'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>পণ্য</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`min-h-[40px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition ${
                activeTab === 'orders'
                  ? 'bg-[#0D3B26] text-white'
                  : 'text-[#52665C] hover:text-[#0F1F17]'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>অর্ডার</span>
              {awaitingConfirmationCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C9A227] text-[#082819] text-[10px] font-bold font-mono-num leading-none">
                  {awaitingConfirmationCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('about')}
              className={`min-h-[40px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition ${
                activeTab === 'about'
                  ? 'bg-[#0D3B26] text-white'
                  : 'text-[#52665C] hover:text-[#0F1F17]'
              }`}
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>শপ</span>
            </button>
          </div>
        </div>

        {/* Non-blocking alert banner if an order awaits customer confirmation */}
        {activeTab === 'catalog' && awaitingConfirmationCount > 0 && (
          <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs text-blue-950 font-semibold">
              দোকান থেকে <strong>{awaitingConfirmationCount}টি অর্ডারের</strong> চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠানো হয়েছে। অনুগ্রহ করে পর্যালোচনা করে কনফার্ম করুন।
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="min-h-[38px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
            >
              এখনই দেখুন
            </button>
          </div>
        )}

        {orderSubmittedNotice && (
          <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#065F46]">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{orderSubmittedNotice}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOrderSubmittedNotice('');
                  setActiveTab('orders');
                }}
                className="min-h-[32px] px-3 rounded-lg bg-[#0D3B26] text-white font-bold"
              >
                আমার অর্ডার দেখুন
              </button>
              <button
                type="button"
                onClick={() => setOrderSubmittedNotice('')}
                className="text-[#065F46] hover:underline font-bold"
              >
                বন্ধ
              </button>
            </div>
          </div>
        )}

        {activeTab === 'catalog' ? (
          <div className="space-y-6">
            {/* Three Compact One-Line Categories (Shoes | Panjabi | Three Piece) */}
            <section aria-label="ক্যাটাগরিসমূহ" className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs sm:text-sm font-bold text-[#0F1F17]">ক্যাটাগরি</h2>
                {mainCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMainCategory('all');
                      setCategoryFilter('all');
                      setSearch('');
                    }}
                    className="text-xs font-semibold text-[#0D3B26] inline-flex items-center gap-1 hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>হোমে ফিরুন</span>
                  </button>
                )}
              </div>
              <CategoryStrip
                counts={mainCounts}
                selectedCategory={mainCategory}
                onSelect={(cat) => {
                  const next = mainCategory === cat ? 'all' : cat;
                  setMainCategory(next);
                  setCategoryFilter('all');
                  setSearch('');
                }}
              />
            </section>

            {/* Featured Products (2 Columns, Strictly ONLY Owner-Starred) */}
            {mainCategory === 'all' && !offersOnly && (
              <section aria-label="Featured Products" className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-[#C9A227] fill-[#C9A227]" />
                    <h2 className="text-sm font-bold text-[#0F1F17]">
                      Featured Products{' '}
                      <span className="font-mono-num text-xs text-[#52665C]">
                        ({featuredProducts.length})
                      </span>
                    </h2>
                  </div>
                </div>

                {loadingProducts ? (
                  <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#EEF2EF]" />
                        <div className="p-3 space-y-2">
                          <div className="h-3 w-20 bg-[#EEF2EF] rounded" />
                          <div className="h-3.5 w-3/4 bg-[#E2E8E4] rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : featuredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-[#CBD5E1] p-6 text-center space-y-1.5">
                    <Star className="w-6 h-6 text-[#C9A227]/70 mx-auto" />
                    <p className="text-xs font-semibold text-[#0F1F17]">
                      এখনও কোনো Featured পণ্য নির্বাচন করা হয়নি
                    </p>
                    <p className="text-[11px] text-[#52665C]">
                      উপরের জুতা, পাঞ্জাবি বা থ্রি পিস ক্যাটাগরি নির্বাচন করে সব পণ্য দেখুন।
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {featuredProducts.map((product) => {
                      const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                      const catMeta = getCategoryMeta(inferMainCategory(product));
                      return (
                        <article
                          key={product.id}
                          onClick={() => setSelectedProduct(product)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedProduct(product);
                            }
                          }}
                          className="group bg-white rounded-2xl border border-[#DCE5DF] overflow-hidden flex flex-col hover:border-[#C9A227]/80 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0D3B26]"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#F3F5F4] border-b border-[#EEF2EF] overflow-hidden flex items-center justify-center">
                            {hasImage ? (
                              <img
                                src={product.imageDataUrl}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                                }
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <Footprints className="w-8 h-8 text-[#94A3B8]" />
                            )}
                            <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#082819]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2D779]">
                              {catMeta.labelBn}
                            </span>
                            {(() => {
                              const bp = getSellingPrice(product) ?? 0;
                              const offer = bp > 0 ? evaluateScheduledDiscount(product, nowMs) : null;
                              if (!offer?.active) return null;
                              return (
                                <span className="absolute right-2 top-2 px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                                  -{offer.percentOff}%
                                </span>
                              );
                            })()}
                          </div>

                          <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5">
                            <div className="space-y-0.5 min-w-0">
                              <h3 className="text-xs sm:text-sm font-bold text-[#0F1F17] leading-snug line-clamp-2">
                                {product.name}
                              </h3>
                              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-[#52665C] truncate">
                                <span className="truncate">
                                  <span className="font-mono-num font-semibold text-[#0D3B26]">
                                    {product.code}
                                  </span>
                                  {formatProductSizesPreview(product) ? ` · সাইজ: ${formatProductSizesPreview(product)}` : ''}
                                </span>
                                <ProductRatingBadge reviews={reviews} productId={product.id} />
                              </div>
                            </div>

                            <div className="pt-1.5 border-t border-[#F1F5F3] space-y-2">
                              {(() => {
                                const bp = getSellingPrice(product);
                                const offer =
                                  bp !== undefined ? evaluateScheduledDiscount(product, nowMs) : null;
                                return (
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                      {bp !== undefined ? (
                                        <span className="inline-flex items-baseline gap-1.5 flex-wrap">
                                          <span className="font-mono-num text-xs sm:text-sm font-bold text-[#0D3B26] tabular-nums">
                                            {formatBDT(offer?.active ? offer.discountedPrice : bp)}
                                          </span>
                                          {offer?.active && (
                                            <span className="font-mono-num text-[10px] text-[#94A3B8] line-through tabular-nums">
                                              {formatBDT(bp)}
                                            </span>
                                          )}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                          দাম আলোচনা সাপেক্ষে
                                        </span>
                                      )}
                                      <span
                                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                          product.inStock ? 'text-[#15803D]' : 'text-rose-700'
                                        }`}
                                      >
                                        {product.inStock ? (
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                        ) : (
                                          <XCircle className="w-3 h-3 shrink-0" />
                                        )}
                                        <span>{product.inStock ? 'স্টকে' : 'শেষ'}</span>
                                      </span>
                                    </div>
                                    {offer?.active && offer.remainingMs > 0 && (
                                      <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                                        <Clock className="w-2.5 h-2.5" />
                                        <span>বাকি: {formatCountdownShortBn(offer.remainingMs)}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                              <div className="grid grid-cols-1 gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOrderFlow(product);
                                  }}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  className="w-full min-h-[34px] px-2 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                                >
                                  <ShoppingBag className="w-3 h-3 shrink-0" />
                                  <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট করুন'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCopiedPhone(false);
                                    setContactProduct(product);
                                  }}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  className="w-full min-h-[32px] px-2 rounded-xl bg-[#EBF5EF] hover:bg-[#D8EDE1] text-[#0D3B26] border border-[#CBE0D3] text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                                >
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>কল / WhatsApp</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Category / Offers Search & Product List */}
            {(mainCategory !== 'all' || offersOnly) && (
              <div className="space-y-4">
                <section className="bg-white rounded-2xl border border-[#E2E8E4] p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-[#0F1F17]">
                      {offersOnly ? 'চলমান অফারসমূহ' : getCategoryMeta(mainCategory as MainCategory).fullLabel}{' '}
                      <span className="font-mono-num text-xs text-[#52665C]">
                        ({filteredProducts.length})
                      </span>
                    </h2>
                    {offersOnly && (
                      <button
                        type="button"
                        onClick={() => setOffersOnly(false)}
                        className="text-xs font-semibold text-[#0D3B26] hover:underline"
                      >
                        সব পণ্য দেখুন
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-[#52665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      placeholder={searchPlaceholder}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] pl-10 pr-4 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
                    />
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                        categoryFilter === 'all'
                          ? 'bg-[#0D3B26] text-white'
                          : 'bg-[#F0F4F1] text-[#52665C] hover:text-[#0F1F17]'
                      }`}
                    >
                      সব {mainCategory === 'all' ? 'পণ্য' : getCategoryMeta(mainCategory).labelBn}
                    </button>
                    {availableCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                          categoryFilter === cat
                            ? 'bg-[#0D3B26] text-white'
                            : 'bg-[#F0F4F1] text-[#52665C] hover:text-[#0F1F17]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setInStockOnly((v) => !v)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                        inStockOnly
                          ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                          : 'bg-white text-[#52665C] border-[#CBD5E1] hover:text-[#0F1F17]'
                      }`}
                    >
                      শুধু স্টকে আছে
                    </button>
                  </div>
                </section>

                {/* Category Product Grid (Strictly NO prices shown) */}
                {productsError ? (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center text-xs font-semibold text-rose-800">
                    {productsError}
                  </div>
                ) : loadingProducts ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#EEF2EF]" />
                        <div className="p-3 space-y-2">
                          <div className="h-3 w-20 bg-[#EEF2EF] rounded" />
                          <div className="h-4 w-3/4 bg-[#E2E8E4] rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#E2E8E4] p-10 text-center space-y-2">
                    <Package className="w-8 h-8 text-[#94A3B8] mx-auto" />
                    <p className="text-sm font-semibold text-[#0F1F17]">কোনো পণ্য পাওয়া যায়নি</p>
                    <p className="text-xs text-[#52665C]">
                      অন্য নাম, কোড বা ফিল্টার দিয়ে খুঁজে দেখুন।
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {filteredProducts.map((product) => {
                      const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                      return (
                        <article
                          key={product.id}
                          onClick={() => setSelectedProduct(product)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedProduct(product);
                            }
                          }}
                          className="group bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden flex flex-col hover:border-[#C9A227]/70 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0D3B26]"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#F3F5F4] border-b border-[#EEF2EF] overflow-hidden flex items-center justify-center">
                            {hasImage ? (
                              <img
                                src={product.imageDataUrl}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                                }
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <Footprints className="w-8 h-8 text-[#94A3B8]" />
                            )}
                            {(() => {
                              const bp = getSellingPrice(product) ?? 0;
                              const offer = bp > 0 ? evaluateScheduledDiscount(product, nowMs) : null;
                              if (!offer?.active) return null;
                              return (
                                <span className="absolute right-2 top-2 px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                                  -{offer.percentOff}%
                                </span>
                              );
                            })()}
                          </div>

                          <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-[#52665C] truncate">
                                <span className="truncate">
                                  <span className="font-mono-num font-semibold text-[#0D3B26]">
                                    {product.code}
                                  </span>
                                  {' · '}
                                  <span>{product.category}</span>
                                </span>
                                <ProductRatingBadge reviews={reviews} productId={product.id} />
                              </div>

                              <h3 className="text-xs sm:text-sm font-bold text-[#0F1F17] leading-snug line-clamp-2">
                                {product.name}
                              </h3>

                              {(formatProductSizesPreview(product) || formatProductColorsPreview(product)) && (
                                <p className="text-[10px] sm:text-[11px] text-[#52665C] truncate">
                                  {formatProductSizesPreview(product) ? `সাইজ: ${formatProductSizesPreview(product)}` : ''}
                                  {formatProductSizesPreview(product) && formatProductColorsPreview(product) ? ' · ' : ''}
                                  {formatProductColorsPreview(product) ? `রঙ: ${formatProductColorsPreview(product)}` : ''}
                                </p>
                              )}
                            </div>

                            <div className="pt-1.5 border-t border-[#F1F5F3] space-y-2">
                              {(() => {
                                const bp = getSellingPrice(product);
                                const offer =
                                  bp !== undefined ? evaluateScheduledDiscount(product, nowMs) : null;
                                return (
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                      {bp !== undefined ? (
                                        <span className="inline-flex items-baseline gap-1.5 flex-wrap">
                                          <span className="font-mono-num text-xs sm:text-sm font-bold text-[#0D3B26] tabular-nums">
                                            {formatBDT(offer?.active ? offer.discountedPrice : bp)}
                                          </span>
                                          {offer?.active && (
                                            <span className="font-mono-num text-[10px] text-[#94A3B8] line-through tabular-nums">
                                              {formatBDT(bp)}
                                            </span>
                                          )}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                          দাম আলোচনা সাপেক্ষে
                                        </span>
                                      )}
                                      <span
                                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                          product.inStock ? 'text-[#15803D]' : 'text-rose-700'
                                        }`}
                                      >
                                        {product.inStock ? (
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                        ) : (
                                          <XCircle className="w-3 h-3 shrink-0" />
                                        )}
                                        <span>{product.inStock ? 'স্টকে' : 'শেষ'}</span>
                                      </span>
                                    </div>
                                    {offer?.active && offer.remainingMs > 0 && (
                                      <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                                        <Clock className="w-2.5 h-2.5" />
                                        <span>বাকি: {formatCountdownShortBn(offer.remainingMs)}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                              <div className="grid grid-cols-1 gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openOrderFlow(product);
                                  }}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  className="w-full min-h-[34px] px-2 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                                >
                                  <ShoppingBag className="w-3 h-3 shrink-0" />
                                  <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট করুন'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCopiedPhone(false);
                                    setContactProduct(product);
                                  }}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  className="w-full min-h-[32px] px-2 rounded-xl bg-[#EBF5EF] hover:bg-[#D8EDE1] text-[#0D3B26] border border-[#CBE0D3] text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                                >
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>কল / WhatsApp</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Restyled Storefront Intro Card (Moved to Bottom) */}
            <section
              aria-label="আমাদের কালেকশন ও যোগাযোগ"
              className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#082819] via-[#0D3B26] to-[#134D32] text-white border border-[#1B5E3E] border-t-2 border-t-[#C9A227] p-5 sm:p-7 shadow-sm"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full bg-[#C9A227]/12 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 -bottom-10 w-32 h-32 rounded-full bg-[#16A34A]/15 blur-2xl"
              />

              <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-5">
                <div className="space-y-2 max-w-2xl">
                  <div className="text-[11px] font-bold tracking-wider text-[#F2D779] flex items-center gap-2">
                    <span className="inline-block w-5 h-[1.5px] bg-[#C9A227]" />
                    <span>আমাদের কালেকশন · সরাসরি যোগাযোগ</span>
                  </div>
                  <h1 className="font-display text-lg sm:text-2xl font-bold text-white leading-snug">
                    {settings.shopName} — আমাদের কালেকশন
                  </h1>
                  <p className="text-xs sm:text-sm text-[#D3E5DB] leading-relaxed">
                    জুতা, পাঞ্জাবি ও থ্রি পিসের সকল ডিজাইন, সাইজ, রঙ ও স্টকের অবস্থা দেখুন। পণ্যের মূল্য জানতে দোকানে সরাসরি আসুন বা ফোনে ও WhatsApp-এ যোগাযোগ করুন।
                  </p>
                  {shopPhone && (
                    <div className="pt-0.5 text-xs text-[#E8F3EC] flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#F2D779] shrink-0" />
                      <span>শপ নম্বর:</span>
                      <span className="font-mono-num font-bold text-[#F2D779] tracking-wide">
                        {shopPhone}
                      </span>
                    </div>
                  )}
                </div>

                {shopPhone && (
                  <div className="flex flex-col sm:flex-row gap-2.5 shrink-0 md:min-w-[260px]">
                    {shopTelHref && (
                      <a
                        href={shopTelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C9A227] hover:bg-[#d8b23b] text-[#082819] text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap flex-1"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>শপে কল করুন</span>
                      </a>
                    )}
                    {generalWhatsAppUrl && (
                      <a
                        href={generalWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap flex-1"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : activeTab === 'orders' ? (
          <CustomerOrdersSection
            customerPhone={customerSession.phone || customerAccount?.mobileNumber || ''}
            customerUid={customerAccount?.uid}
            orderRequests={orderRequests}
            orders={orders}
            reviews={reviews}
            shopPhone={shopPhone}
            onBrowseProducts={() => setActiveTab('catalog')}
            onAttachPhone={onAttachCustomerPhone}
            onReviewSaved={onReviewSaved}
          />
        ) : activeTab === 'account' ? (
          <CustomerAccountSection
            account={customerAccount}
            customerPhone={customerSession.phone || customerAccount?.mobileNumber || ''}
            orders={orders}
            vouchers={vouchers}
            voucherRules={voucherRules}
            redemptions={voucherRedemptions}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onAccountUpdated={(profile) => onCustomerAccountUpdated?.(profile)}
            onLoggedOut={() => {
              onCustomerAccountLoggedOut?.();
              setActiveTab('catalog');
            }}
          />
        ) : (
          /* Tab 3: About Our Shop */
          <div className="space-y-6 max-w-4xl mx-auto">
            <section className="bg-white rounded-2xl border border-[#E2E8E4] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[#EEF2EF]">
                <div className="w-20 h-20 rounded-2xl bg-[#FAFBFB] border border-[#E2E8E4] p-2 flex items-center justify-center shrink-0">
                  <img
                    src={brandLogoSrc}
                    alt={settings.shopName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#9A7815]">আমাদের শপ পরিচিতি</div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0D3B26]">
                    {settings.shopName}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#52665C]">{settings.shopSubtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#52665C]">
                    <User className="w-4 h-4 text-[#0D3B26]" />
                    <span>স্বত্বাধিকারী</span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1F17]">{settings.ownerName}</div>
                </div>

                <div className="rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#52665C]">
                    <Phone className="w-4 h-4 text-[#0D3B26]" />
                    <span>যোগাযোগ নম্বর</span>
                  </div>
                  {shopTelHref ? (
                    <a
                      href={shopTelHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-bold font-mono-num text-[#0D3B26] hover:underline block"
                    >
                      {shopPhone}
                    </a>
                  ) : (
                    <div className="text-xs text-[#64748B]">দোকানে সরাসরি যোগাযোগ করুন</div>
                  )}
                </div>

                <div className="rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#52665C]">
                    <MapPin className="w-4 h-4 text-[#0D3B26]" />
                    <span>দোকানের ঠিকানা</span>
                  </div>
                  <div className="text-sm font-semibold text-[#0F1F17] leading-snug">
                    {settings.address || 'আমাদের শোরুমে সরাসরি আসুন ও পছন্দমতো পণ্য বেছে নিন।'}
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-sm text-[#374151] leading-relaxed">
                <h2 className="text-base font-bold text-[#0F1F17]">
                  {settings.shopName} সম্পর্কে জানুন
                </h2>
                <p>
                  {settings.shopName} দীর্ঘদিন ধরে ক্রেতাদের জন্য মানসম্মত জুতা, পাঞ্জাবি ও থ্রি পিস সংগ্রহ সরবরাহ করে আসছে। প্রতিটি পণ্য সরাসরি যাচাই করে সংগ্রহ করা হয় যেন আরাম, ডিজাইন ও স্থায়িত্ব একসাথে পাওয়া যায়।
                </p>
                <p>
                  নির্ধারিত বিক্রয়মূল্য যুক্ত পণ্যগুলোতে সরাসরি Cash on Delivery (COD) অর্ডার করা যায়, এবং যেসব পণ্যের মূল্য আলোচনা সাপেক্ষে সেখানে ফোনে, WhatsApp-এ বা অর্ডার রিকোয়েস্টের মাধ্যমে সেরা মূল্যে ক্রয় করতে পারেন। প্রতিটি বিক্রয়ে আমরা ডিজিটাল ক্যাশ মেমো ও স্বচ্ছ হিসাব প্রদান করি।
                </p>
              </div>

              {settings.invoiceFooter && (
                <div className="pt-4 border-t border-[#EEF2EF] text-xs font-semibold text-[#0D3B26]">
                  “{settings.invoiceFooter}”
                </div>
              )}
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-[#E2E8E4] p-5 space-y-2">
                <h3 className="text-sm font-bold text-[#0F1F17]">পণ্য বাছাই ও অর্ডার পরামর্শ</h3>
                <p className="text-xs text-[#52665C] leading-relaxed">
                  পণ্য তালিকা থেকে পছন্দের পণ্যের কোড নম্বর সংরক্ষণ করে দোকানে বা ফোনে বললে সহজেই খুঁজে পাওয়া যাবে।
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#145335] transition"
                >
                  <Package className="w-4 h-4" />
                  <span>পণ্য তালিকা দেখুন</span>
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-[#E2E8E4] p-5 space-y-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#0F1F17]">মোবাইলে অ্যাপ হিসেবে রাখুন</h3>
                  <p className="text-xs text-[#52665C] leading-relaxed">
                    হোম স্ক্রিনে যুক্ত করলে যেকোনো সময় দ্রুত নতুন জুতা, পাঞ্জাবি ও থ্রি পিসের সংগ্রহ দেখতে পারবেন।
                  </p>
                </div>
                <PWAInstallButton variant="card" />
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Product Quick View Modal (Strictly NO PRICE) */}
      {activeSelectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="w-full max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E8E4] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#52665C]">
                  {activeSelectedProduct.category} ·{' '}
                  <span className="font-mono-num font-semibold text-[#0D3B26]">
                    {activeSelectedProduct.code}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#0F1F17] truncate">
                  {activeSelectedProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#52665C] hover:bg-[#F7F9F8] shrink-0"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="aspect-[4/3] w-full rounded-xl bg-[#F3F5F4] border border-[#E2E8E4] overflow-hidden flex items-center justify-center">
                {activeSelectedProduct.imageDataUrl && !failedImages[activeSelectedProduct.id] ? (
                  <img
                    src={activeSelectedProduct.imageDataUrl}
                    alt={activeSelectedProduct.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[#94A3B8]">
                    <Footprints className="w-12 h-12" />
                    <span className="text-xs font-medium text-[#64748B]">
                      {activeSelectedProduct.name}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAFBFB] border border-[#E2E8E4]">
                  <div className="text-[#52665C]">সাইজ</div>
                  <div className="font-bold text-[#0F1F17] mt-0.5">
                    {formatProductSizesPreview(activeSelectedProduct) || 'দোকানে জিজ্ঞাসা করুন'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFBFB] border border-[#E2E8E4]">
                  <div className="text-[#52665C]">রঙ (Color)</div>
                  <div className="font-bold text-[#0F1F17] mt-0.5">
                    {formatProductColorsPreview(activeSelectedProduct) || 'বিভিন্ন রঙ'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] text-xs">
                <span className="font-semibold text-[#52665C]">বিক্রয় মূল্য</span>
                {hasFixedPrice(activeSelectedProduct) ? (
                  <span className="font-mono-num text-base font-bold text-[#0D3B26] tabular-nums">
                    {formatBDT(getSellingPrice(activeSelectedProduct)!)}
                  </span>
                ) : (
                  <span className="font-bold text-amber-800">দাম আলোচনা সাপেক্ষে</span>
                )}
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] text-xs">
                <span className="font-semibold text-[#52665C]">স্টকের অবস্থা</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${
                    activeSelectedProduct.inStock ? 'text-[#15803D]' : 'text-rose-700'
                  }`}
                >
                  {activeSelectedProduct.inStock ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>{activeSelectedProduct.inStock ? 'স্টকে আছে' : 'বর্তমানে স্টক শেষ'}</span>
                </span>
              </div>

              {activeSelectedProduct.description && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#52665C]">বিবরণ</div>
                  <p className="text-sm text-[#0F1F17] leading-relaxed">
                    {activeSelectedProduct.description}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = activeSelectedProduct;
                  setSelectedProduct(null);
                  openOrderFlow(target);
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{hasFixedPrice(activeSelectedProduct) ? 'অর্ডার করুন (Cash on Delivery)' : 'অর্ডার রিকোয়েস্ট করুন'}</span>
              </button>

              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] space-y-2.5">
                <p className="leading-relaxed">
                  {hasFixedPrice(activeSelectedProduct)
                    ? <>এই পণ্য সম্পর্কে জানতে কোড <strong>{activeSelectedProduct.code}</strong> উল্লেখ করে সরাসরি কল বা WhatsApp-এ যোগাযোগ করুন।</>
                    : <>এই পণ্যের মূল্য জানতে কোড <strong>{activeSelectedProduct.code}</strong> উল্লেখ করে দোকানে সরাসরি কল করুন অথবা WhatsApp-এ যোগাযোগ করে দাম আলোচনা করুন।</>}
                </p>
                {shopPhone ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {shopTelHref && (
                      <a
                        href={shopTelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          void recordCustomerInquiryNotification({
                            product: activeSelectedProduct,
                            customerPhone: customerSession.phone,
                            channel: 'call',
                          });
                        }}
                        className="min-h-[42px] px-3 w-full rounded-xl bg-[#0D3B26] text-white font-bold inline-flex items-center justify-center gap-2 hover:bg-[#145335] transition whitespace-nowrap"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>কল: {shopPhone}</span>
                      </a>
                    )}
                    {(() => {
                      const waUrl = buildWhatsAppUrl(shopPhone, settings.shopName, activeSelectedProduct);
                      return waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            void recordCustomerInquiryNotification({
                              product: activeSelectedProduct,
                              customerPhone: customerSession.phone,
                              channel: 'whatsapp',
                            });
                          }}
                          className="min-h-[42px] px-3 w-full rounded-xl bg-[#16A34A] text-white font-bold inline-flex items-center justify-center gap-2 hover:bg-[#15803D] transition whitespace-nowrap"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>WhatsApp-এ যোগাযোগ</span>
                        </a>
                      ) : null;
                    })()}
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-[#047857]">
                    দোকানের ফোন নম্বর এখনো যুক্ত করা হয়নি। অনুগ্রহ করে সরাসরি শোরুমে যোগাযোগ করুন।
                  </p>
                )}
              </div>
              <ProductReviewsSection
                productId={activeSelectedProduct.id}
                reviews={reviews}
              />
            </div>
          </div>
        </div>
      )}

      {/* Per-Product Contact Sheet Modal (Call & WhatsApp — Strictly NO PRICE) */}
      {activeContactProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4"
          onClick={() => setContactProduct(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0D3B26] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#F2D779]">
                  সরাসরি যোগাযোগ · কল ও WhatsApp
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {settings.shopName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setContactProduct(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-white/80 hover:bg-white/15 shrink-0"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Compact Product Context */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FAFBFB] border border-[#E2E8E4]">
                <div className="w-14 h-14 rounded-lg bg-[#F0F4F1] border border-[#DCE5DF] overflow-hidden flex items-center justify-center shrink-0">
                  {activeContactProduct.imageDataUrl && !failedImages[activeContactProduct.id] ? (
                    <img
                      src={activeContactProduct.imageDataUrl}
                      alt={activeContactProduct.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-6 h-6 text-[#94A3B8]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] text-[#52665C] truncate">
                    {activeContactProduct.category} ·{' '}
                    <span className="font-mono-num font-bold text-[#0D3B26]">
                      {activeContactProduct.code}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#0F1F17] line-clamp-2 leading-snug">
                    {activeContactProduct.name}
                  </div>
                </div>
              </div>

              {shopPhone ? (
                <>
                  {/* Explicit Shop Phone Number Display */}
                  <div className="p-3.5 rounded-xl bg-[#F4F8F5] border border-[#CBE0D3] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#52665C]">
                        দোকানের ফোন / WhatsApp নম্বর
                      </div>
                      <div className="font-mono-num text-lg sm:text-xl font-bold text-[#0D3B26] tracking-wide tabular-nums">
                        {shopPhone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPhone}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#CBE0D3] hover:border-[#0D3B26] text-xs font-bold text-[#0D3B26] inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      {copiedPhone ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          <span className="text-[#15803D]">কপি হয়েছে</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>কপি</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Direct Call & WhatsApp Action Buttons */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeContactProduct;
                        setContactProduct(null);
                        openOrderFlow(target);
                      }}
                      className="min-h-[46px] w-full px-4 rounded-xl bg-[#C9A227] hover:bg-[#d8b23b] text-[#082819] text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      <span>{hasFixedPrice(activeContactProduct) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট করুন'}</span>
                    </button>

                    {shopTelHref && (
                      <a
                        href={shopTelHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          void recordCustomerInquiryNotification({
                            product: activeContactProduct,
                            customerPhone: customerSession.phone,
                            channel: 'call',
                          });
                        }}
                        className="min-h-[46px] w-full px-4 rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>সরাসরি কল করুন</span>
                      </a>
                    )}

                    {(() => {
                      const waUrl = buildWhatsAppUrl(shopPhone, settings.shopName, activeContactProduct);
                      return waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            void recordCustomerInquiryNotification({
                              product: activeContactProduct,
                              customerPhone: customerSession.phone,
                              channel: 'whatsapp',
                            });
                          }}
                          className="min-h-[46px] w-full px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>WhatsApp-এ যোগাযোগ করুন</span>
                        </a>
                      ) : null;
                    })()}
                  </div>

                  <p className="text-[11px] text-center text-[#52665C] leading-relaxed">
                    WhatsApp বাটনে ক্লিক করলে এই পণ্যের নাম ও কোড (<strong>{activeContactProduct.code}</strong>) সহ মেসেজ স্বয়ংক্রিয়ভাবে প্রস্তুত হয়ে যাবে।
                  </p>
                </>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 text-center space-y-1">
                  <p className="font-bold">দোকানের ফোন নম্বর এখনো যুক্ত করা হয়নি</p>
                  <p className="text-[11px]">
                    দামের তথ্য জানতে সরাসরি শোরুমে এসে কোড <strong>{activeContactProduct.code}</strong> দেখান।
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Order Request Modal (Negotiable Price) */}
      {activeOrderModalProduct && (
        <OrderRequestModal
          product={activeOrderModalProduct}
          sessionPhone={customerSession.phone}
          whatsAppUrl={shopPhone ? buildWhatsAppUrl(shopPhone, settings.shopName, activeOrderModalProduct) : null}
          onClose={() => setOrderModalProduct(null)}
          onSubmitted={(req) => {
            if ((customerSession.isGuest || !customerSession.phone) && req.customerPhone) {
              onAttachCustomerPhone?.(req.customerPhone);
            }
            setOrderSubmittedNotice(
              `আপনার অর্ডার রিকোয়েস্ট (${req.requestId}) গ্রহণ করা হয়েছে। দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠানো হবে।`
            );
          }}
        />
      )}

      {/* Direct Checkout Modal (Fixed Selling Price + Payment Methods + Vouchers) */}
      {activeDirectOrderProduct && (
        <DirectCheckoutModal
          product={activeDirectOrderProduct}
          sessionPhone={customerSession.phone || customerAccount?.mobileNumber || ''}
          shopName={settings.shopName}
          paymentSettings={paymentSettings}
          vouchers={vouchers}
          voucherRedemptions={voucherRedemptions}
          customerAccount={customerAccount}
          completedOrdersCount={completedOrdersCount}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onClose={() => setDirectOrderProduct(null)}
          onSubmitted={(order) => {
            if ((customerSession.isGuest || !customerSession.phone) && order.customerPhone) {
              onAttachCustomerPhone?.(order.customerPhone);
            }
            setOrderSubmittedNotice(
              `আপনার অর্ডার (${order.orderNumber}) কনফার্ম হয়েছে! সর্বমোট বিল: ${formatBDT(order.finalTotal)}।`
            );
            setActiveTab('orders');
          }}
        />
      )}

      {authModalOpen && (
        <CustomerAuthModal
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(profile) => {
            onCustomerAuthenticated?.(profile);
            setAuthModalOpen(false);
          }}
          onContinueGuest={() => setAuthModalOpen(false)}
        />
      )}

      {contactSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setContactSheetOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-4 shadow-2xl border border-[#DCE5DF]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0D3B26]">Contact Us</h3>
              <button
                type="button"
                onClick={() => setContactSheetOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#52665C] leading-relaxed">
              {navigationSettings.contactMessage || 'যেকোনো অর্ডার বা তথ্যের জন্য আমাদের সাথে যোগাযোগ করুন।'}
            </p>
            {shopPhone && (
              <div className="space-y-2">
                {shopTelHref && (
                  <a
                    href={shopTelHref}
                    className="w-full min-h-[42px] rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Phone className="w-4 h-4" /> কল করুন: {shopPhone}
                  </a>
                )}
                {generalWhatsAppUrl && (
                  <a
                    href={generalWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[42px] rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" /> WhatsApp-এ মেসেজ দিন
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Notification Drawer */}
      <NotificationDrawer
        open={notificationsOpen}
        title="আমার নোটিফিকেশন"
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={onMarkNotificationRead}
        onMarkAllRead={onMarkAllNotificationsRead}
        onSelectNotification={(ntf) => {
          setNotificationsOpen(false);
          if (ntf.requestDocId || ntf.orderId) {
            setActiveTab('orders');
          }
        }}
      />

      {/* Clean Footer */}
      <footer className="bg-white border-t border-[#E2E8E4] py-4 px-4 text-center text-xs text-[#52665C] pb-20 md:pb-4">
        <p>
          &copy; {new Date().getFullYear()} <strong className="text-[#0D3B26]">{settings.shopName}</strong> · কাস্টমার পোর্টাল
        </p>
      </footer>

      <MobileBottomNavBar
        activeTab={activeTab === 'orders' ? 'orders' : activeTab === 'account' ? 'account' : 'catalog'}
        isLoggedIn={Boolean(customerAccount?.uid)}
        pendingOrdersCount={awaitingConfirmationCount}
        onHome={() => {
          setActiveTab('catalog');
          setMainCategory('all');
          setOffersOnly(false);
        }}
        onCategories={() => {
          setActiveTab('catalog');
          setOffersOnly(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onMyOrders={() => setActiveTab('orders')}
        onAccount={() => setActiveTab('account')}
      />
    </div>
  );
};
