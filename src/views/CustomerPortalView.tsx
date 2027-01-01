import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Footprints,
  Gift,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Ticket,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { AddToCartVariantModal } from '../components/AddToCartVariantModal';
import { CartPage } from '../components/CartPage';
import { CategoryStrip } from '../components/CategoryStrip';
import { ComboCustomizationPage } from '../components/ComboCustomizationPage';
import { useLanguage } from '../i18n/languageContext';
import { CustomerProductGallery } from '../components/CustomerProductGallery';
import { CustomerProfileModal } from '../components/CustomerProfileModal';
import { CustomerVoucherCenter } from '../components/CustomerVoucherCenter';
import { DirectCheckoutModal } from '../components/DirectCheckoutModal';
import { FloatingSupportWidget } from '../components/FloatingSupportWidget';
import { NotificationDrawer } from '../components/NotificationDrawer';
import {
  OrderConfirmationSuccessPage,
  type ConfirmedOrderSuccessData,
} from '../components/OrderConfirmationSuccessPage';
import { OrderRequestModal } from '../components/OrderRequestModal';
import { PolicyContentRenderer } from '../components/PolicyContentRenderer';
import { ProductReviewsModalSection } from '../components/ProductReviewsModalSection';
import { PromoBannerSlider } from '../components/PromoBannerSlider';
import { PWAInstallButton } from '../components/PWAInstallPrompt';
import { WebsiteFooter } from '../components/WebsiteFooter';
import { WelcomePopupModal } from '../components/WelcomePopupModal';
import {
  addOrIncrementCartItem,
  getCartOwnerHash,
  mergeGuestCartIntoCustomerCart,
  removeCartItem,
  removeCartItemsBatch,
  setAllCartItemsSelected,
  subscribeCustomerCart,
  toggleCartItemSelected,
  updateCartItemQuantity,
} from '../firebase/cartStore';
import { recordCustomerInquiryNotification } from '../firebase/orderStore';
import { subscribeCustomerVouchersByPhone } from '../firebase/voucherStore';
import type {
  AppNotification,
  BusinessSettings,
  CartItem,
  ComboOffer,
  CustomerOrder,
  CustomerProduct,
  CustomerProfile,
  CustomerSession,
  CustomerVoucher,
  DeliveryChargeSettings,
  DeliveryDestination,
  MainCategory,
  OrderRequest,
  PaymentPricingSettings,
  PromoBanner,
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
  StoreCategory,
  VoucherDefinition,
  WelcomePopupSettings,
} from '../types/business';
import type { FooterPageTarget, WebsiteFooterSettings } from '../types/footer';
import type { FloatingSupportSettings } from '../types/support';
import {
  getCategoryMeta,
  getSubCategories,
  inferMainCategory,
  isValidMainCategory,
} from '../utils/categories';
import {
  getCategoryDisplayName,
  matchesStoreCategory,
  resolveActiveStoreCategories,
} from '../utils/storeCategories';
import { getDefaultFooterSettings } from '../utils/footerSettings';
import { formatBDT, parsePositivePrice } from '../utils/money';
import {
  getBannerRelatedHeading,
  parseBannerFeaturedSkus,
  resolveBannerProducts,
} from '../utils/promoBanners';
import { getDefaultFloatingSupportSettings } from '../utils/supportSettings';
import { readGuestCartItems } from '../utils/cart';
import { getDefaultQuantityDeliveryConfig } from '../utils/deliveryQuantityRules';
import { getDefaultDeliveryChargeSettings } from '../utils/deliveryCharges';
import { formatComboValidityBn, isComboCurrentlyActive } from '../utils/combos';
import {
  formatProductColorsPreview,
  formatProductSizesPreview,
  hasStructuredVariants,
} from '../utils/variants';
import { getDefaultPaymentPricingSettings, isIsoExpired } from '../utils/vouchers';
import { loadWishlistIds, saveWishlistIds, toggleWishlistId } from '../utils/wishlist';
import {
  markWelcomePopupDismissed,
  resolveWelcomePopupAction,
  shouldShowWelcomePopup,
  type ResolvedWelcomePopupAction,
} from '../utils/welcomePopup';
import { CustomerOrdersSection } from './CustomerOrdersSection';

interface CustomerPortalViewProps {
  customerSession: CustomerSession;
  customerProfile?: CustomerProfile | null;
  settings: BusinessSettings;
  paymentSettings?: import('../types/business').ManualPaymentSettings;
  pricingSettings?: PaymentPricingSettings;
  deliverySettings?: DeliveryChargeSettings;
  deliveryDestinations?: DeliveryDestination[];
  quantityDeliveryConfig?: QuantityDeliveryConfig;
  quantityDeliveryRules?: QuantityDeliveryRule[];
  promoBanners?: PromoBanner[];
  welcomePopupSettings?: WelcomePopupSettings | null;
  storeCategories?: StoreCategory[];
  comboOffers?: ComboOffer[];
  footerSettings?: WebsiteFooterSettings;
  supportSettings?: FloatingSupportSettings;
  vouchers?: VoucherDefinition[];
  products: CustomerProduct[];
  loadingProducts: boolean;
  productsError: string;
  orderRequests: OrderRequest[];
  orders: CustomerOrder[];
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onAttachCustomerPhone?: (normalizedPhone: string) => void;
  onCustomerProfileAuthenticated?: (profile: CustomerProfile) => void;
  onCustomerProfileUpdated?: (profile: CustomerProfile) => void;
  onCustomerProfileLogout?: () => void;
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
  customerProfile = null,
  settings,
  paymentSettings,
  pricingSettings,
  deliverySettings,
  deliveryDestinations = [],
  quantityDeliveryConfig,
  quantityDeliveryRules = [],
  promoBanners = [],
  welcomePopupSettings = null,
  storeCategories = [],
  comboOffers = [],
  footerSettings,
  supportSettings,
  vouchers = [],
  products,
  loadingProducts,
  productsError,
  orderRequests,
  orders,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onAttachCustomerPhone,
  onCustomerProfileAuthenticated,
  onCustomerProfileUpdated,
  onCustomerProfileLogout,
  onLogout,
}) => {
  const { lang } = useLanguage();
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<
    | 'catalog'
    | 'all-products'
    | 'banner-collection'
    | 'footer-page'
    | 'orders'
    | 'vouchers'
    | 'combos'
    | 'wishlist'
    | 'cart'
    | 'about'
  >('catalog');
  const [selectedComboId, setSelectedComboId] = useState<string | null>(null);
  const [activeFooterPageTarget, setActiveFooterPageTarget] = useState<FooterPageTarget | null>(
    null
  );
  const [activeBannerId, setActiveBannerId] = useState<string | null>(null);
  const [activeBannerSkus, setActiveBannerSkus] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [customerVouchers, setCustomerVouchers] = useState<CustomerVoucher[]>([]);

  const wishlistOwnerKey =
    !customerSession.isGuest && customerSession.phone ? customerSession.phone : 'guest';
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    loadWishlistIds(wishlistOwnerKey)
  );

  useEffect(() => {
    setWishlistIds(loadWishlistIds(wishlistOwnerKey));
  }, [wishlistOwnerKey]);

  const handleToggleWishlist = (productId: string) => {
    setWishlistIds((prev) => {
      const next = toggleWishlistId(prev, productId);
      saveWishlistIds(wishlistOwnerKey, next);
      return next;
    });
  };

  // Shopping Cart state (isolated per customer via SHA-256 phone hash; guest uses localStorage)
  const cartCustomerPhone =
    !customerSession.isGuest && customerSession.phone
      ? customerSession.phone
      : customerProfile?.phone || '';
  const [cartOwnerHash, setCartOwnerHash] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>(() => readGuestCartItems());
  const [loadingCart, setLoadingCart] = useState(false);
  const [cartVariantProduct, setCartVariantProduct] = useState<CustomerProduct | null>(null);
  const [cartToast, setCartToast] = useState<{ message: string; productName: string } | null>(
    null
  );
  const cartToastTimerRef = useRef<number | null>(null);

  const showCartToast = (productName: string, message: string) => {
    if (cartToastTimerRef.current) {
      window.clearTimeout(cartToastTimerRef.current);
    }
    setCartToast({ productName, message });
    cartToastTimerRef.current = window.setTimeout(() => {
      setCartToast(null);
    }, 3200);
  };

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;

    if (!cartCustomerPhone) {
      setCartOwnerHash(null);
      setCartItems(readGuestCartItems());
      setLoadingCart(false);
      return;
    }

    setLoadingCart(true);
    getCartOwnerHash(cartCustomerPhone)
      .then(async (hash) => {
        if (!active) return;
        setCartOwnerHash(hash);
        if (!hash) {
          setCartItems(readGuestCartItems());
          setLoadingCart(false);
          return;
        }
        await mergeGuestCartIntoCustomerCart(hash);
        if (!active) return;
        unsub = subscribeCustomerCart(
          hash,
          (rows) => {
            if (!active) return;
            setCartItems(rows);
            setLoadingCart(false);
          },
          () => {
            if (!active) return;
            setLoadingCart(false);
          }
        );
      })
      .catch(() => {
        if (active) setLoadingCart(false);
      });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [cartCustomerPhone]);

  const totalCartQuantity = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) => sum + Math.max(1, Math.floor(Number(item.quantity) || 1)),
        0
      ),
    [cartItems]
  );

  const resolvedQuantityConfig = useMemo(
    () => quantityDeliveryConfig ?? getDefaultQuantityDeliveryConfig(),
    [quantityDeliveryConfig]
  );

  const executeAddToCart = async (params: {
    product: CustomerProduct;
    selectedSize: string;
    selectedColor: string;
    quantity: number;
  }) => {
    const result = await addOrIncrementCartItem({
      ownerHash: cartOwnerHash,
      productId: params.product.id,
      selectedSize: params.selectedSize,
      selectedColor: params.selectedColor,
      quantity: params.quantity,
    });
    if (!cartOwnerHash) {
      setCartItems(readGuestCartItems());
    }
    showCartToast(
      params.product.name,
      result.incremented
        ? 'পণ্যটির পরিমাণ কার্টে বাড়ানো হয়েছে!'
        : 'পণ্যটি সফলভাবে কার্টে যুক্ত হয়েছে!'
    );
  };

  const handleCardCartClick = (product: CustomerProduct) => {
    if (hasStructuredVariants(product)) {
      setCartVariantProduct(product);
      return;
    }
    void executeAddToCart({
      product,
      selectedSize: product.size || '',
      selectedColor: product.color || '',
      quantity: 1,
    });
  };

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => {
        headerSearchInputRef.current?.focus();
      }, 40);
    }
  }, [searchOpen]);

  const switchTab = (
    tab:
      | 'catalog'
      | 'all-products'
      | 'banner-collection'
      | 'footer-page'
      | 'orders'
      | 'vouchers'
      | 'combos'
      | 'wishlist'
      | 'cart'
      | 'about'
  ) => {
    setActiveTab(tab);
    if (tab !== 'combos') {
      setSelectedComboId(null);
    }
    if (tab !== 'all-products') {
      setSearchOpen(false);
    }
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const resolvedPricingSettings = pricingSettings ?? getDefaultPaymentPricingSettings();
  const resolvedFooterSettings = useMemo(
    () => footerSettings ?? getDefaultFooterSettings(settings),
    [footerSettings, settings]
  );
  const resolvedSupportSettings = useMemo(
    () => supportSettings ?? getDefaultFloatingSupportSettings(),
    [supportSettings]
  );

  const liveFooterPage = useMemo<FooterPageTarget | null>(() => {
    if (!activeFooterPageTarget) return null;
    if (activeFooterPageTarget.kind === 'policy') {
      const live = resolvedFooterSettings.policySection.items.find(
        (p) => p.id === activeFooterPageTarget.id
      );
      if (live) {
        return {
          kind: 'policy',
          id: live.id,
          title: live.title,
          content: live.content,
        };
      }
    } else {
      const live = resolvedFooterSettings.quickLinksSection.items.find(
        (l) => l.id === activeFooterPageTarget.id
      );
      if (live) {
        return {
          kind: 'link',
          id: live.id,
          title: live.title,
          content: live.content,
        };
      }
    }
    return activeFooterPageTarget;
  }, [activeFooterPageTarget, resolvedFooterSettings]);

  React.useEffect(() => {
    if (!customerSession.phone || customerSession.isGuest) {
      setCustomerVouchers([]);
      return;
    }
    return subscribeCustomerVouchersByPhone(customerSession.phone, setCustomerVouchers);
  }, [customerSession.phone, customerSession.isGuest]);

  const activeVoucherCount = useMemo(
    () =>
      customerVouchers.filter((cv) => cv.status === 'active' && !isIsoExpired(cv.expiresAt)).length,
    [customerVouchers]
  );
  const [mainCategory, setMainCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<CustomerProduct | null>(null);
  const [contactProduct, setContactProduct] = useState<CustomerProduct | null>(null);
  const [orderModalProduct, setOrderModalProduct] = useState<CustomerProduct | null>(null);
  const [directOrderProduct, setDirectOrderProduct] = useState<CustomerProduct | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [orderSubmittedNotice, setOrderSubmittedNotice] = useState<string>('');
  const [confirmedSuccessOrder, setConfirmedSuccessOrder] =
    useState<ConfirmedOrderSuccessData | null>(null);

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

  const activeTrackingCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'CONFIRMED' ||
          o.status === 'PROCESSING' ||
          o.status === 'READY_FOR_DELIVERY' ||
          o.status === 'SHIPPED'
      ).length,
    [orders]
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

  const wishlistedProducts = useMemo(() => {
    if (wishlistIds.length === 0) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return wishlistIds
      .map((id) => byId.get(id))
      .filter((p): p is CustomerProduct => Boolean(p));
  }, [products, wishlistIds]);

  const activeBanner = useMemo(
    () => (activeBannerId ? promoBanners.find((b) => b.id === activeBannerId) ?? null : null),
    [promoBanners, activeBannerId]
  );

  const bannerSkus = useMemo(
    () => (activeBanner ? parseBannerFeaturedSkus(activeBanner.linkUrl) : activeBannerSkus),
    [activeBanner, activeBannerSkus]
  );

  const bannerResolved = useMemo(
    () => resolveBannerProducts(bannerSkus, products),
    [bannerSkus, products]
  );

  const bannerRelatedHeading = getBannerRelatedHeading(bannerResolved.relatedCategory);

  const activeStoreCategories = useMemo(
    () => resolveActiveStoreCategories(storeCategories),
    [storeCategories]
  );

  const liveComboOffers = useMemo(
    () => comboOffers.filter((c) => isComboCurrentlyActive(c)),
    [comboOffers]
  );

  const selectedCombo = useMemo(
    () => (selectedComboId ? liveComboOffers.find((c) => c.id === selectedComboId) ?? null : null),
    [liveComboOffers, selectedComboId]
  );

  // Welcome Popup Banner state & auto-trigger (centered, uncropped, cooldown-aware)
  const [welcomePopupOpen, setWelcomePopupOpen] = useState(false);
  const welcomePopupHandledRevRef = useRef<string | null>(null);

  const resolvedWelcomePopupAction = useMemo(
    () =>
      welcomePopupSettings
        ? resolveWelcomePopupAction(welcomePopupSettings, {
            combos: liveComboOffers,
            products,
            categories: activeStoreCategories,
          })
        : ({ kind: 'none' } as ResolvedWelcomePopupAction),
    [welcomePopupSettings, liveComboOffers, products, activeStoreCategories]
  );

  useEffect(() => {
    if (!welcomePopupSettings || !welcomePopupSettings.enabled || !welcomePopupSettings.imageDataUrl) {
      setWelcomePopupOpen(false);
      return;
    }

    const revKey = `${welcomePopupSettings.revision}|${welcomePopupSettings.updatedAt}`;
    if (welcomePopupHandledRevRef.current === revKey) return;

    if (
      confirmedSuccessOrder ||
      activeTab !== 'catalog' ||
      activeSelectedProduct ||
      activeContactProduct ||
      activeOrderModalProduct ||
      activeDirectOrderProduct ||
      profileModalOpen ||
      selectedComboId ||
      notificationsOpen ||
      cartVariantProduct
    ) {
      return;
    }

    if (!shouldShowWelcomePopup(welcomePopupSettings)) {
      welcomePopupHandledRevRef.current = revKey;
      return;
    }

    const delayMs = Math.max(0, Math.round((welcomePopupSettings.delaySeconds ?? 1) * 1000));
    const timer = window.setTimeout(() => {
      if (shouldShowWelcomePopup(welcomePopupSettings)) {
        welcomePopupHandledRevRef.current = revKey;
        setWelcomePopupOpen(true);
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    welcomePopupSettings,
    confirmedSuccessOrder,
    activeTab,
    activeSelectedProduct,
    activeContactProduct,
    activeOrderModalProduct,
    activeDirectOrderProduct,
    profileModalOpen,
    selectedComboId,
    notificationsOpen,
    cartVariantProduct,
  ]);

  const handleCloseWelcomePopup = () => {
    if (welcomePopupSettings) {
      markWelcomePopupDismissed(welcomePopupSettings);
      welcomePopupHandledRevRef.current = `${welcomePopupSettings.revision}|${welcomePopupSettings.updatedAt}`;
    }
    setWelcomePopupOpen(false);
  };

  const handleWelcomePopupNavigate = (action: ResolvedWelcomePopupAction) => {
    if (welcomePopupSettings) {
      markWelcomePopupDismissed(welcomePopupSettings);
      welcomePopupHandledRevRef.current = `${welcomePopupSettings.revision}|${welcomePopupSettings.updatedAt}`;
    }
    setWelcomePopupOpen(false);

    if (action.kind === 'combo') {
      setSelectedComboId(action.combo ? action.combo.id : null);
      switchTab('combos');
      return;
    }
    if (action.kind === 'product') {
      if (action.product) {
        setSelectedProduct(action.product);
      } else {
        setMainCategory('all');
        setCategoryFilter('all');
        switchTab('all-products');
      }
      return;
    }
    if (action.kind === 'category') {
      setMainCategory(action.category ? action.category.id : action.categoryId);
      setCategoryFilter('all');
      setSearch('');
      switchTab('all-products');
      return;
    }
    if (action.kind === 'custom_url' && !action.external) {
      const pathOnly = action.href.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
      if (pathOnly === '/combos') {
        setSelectedComboId(null);
        switchTab('combos');
      } else if (pathOnly === '/all-products' || pathOnly === '/products') {
        setMainCategory('all');
        setCategoryFilter('all');
        switchTab('all-products');
      } else if (pathOnly === '/vouchers' || pathOnly === '/offers') {
        switchTab('vouchers');
      } else if (pathOnly === '/orders') {
        switchTab('orders');
      } else if (pathOnly === '/cart') {
        switchTab('cart');
      } else if (pathOnly === '/wishlist') {
        switchTab('wishlist');
      } else if (pathOnly === '/about') {
        switchTab('about');
      } else if (pathOnly === '/') {
        setMainCategory('all');
        setCategoryFilter('all');
        switchTab('catalog');
      } else {
        window.location.assign(action.href);
      }
    }
  };

  const resolvedDeliverySettings = useMemo(
    () => deliverySettings ?? getDefaultDeliveryChargeSettings(),
    [deliverySettings]
  );

  const selectedStoreCategory = useMemo(
    () =>
      mainCategory === 'all'
        ? null
        : activeStoreCategories.find((c) => c.id === mainCategory) ?? null,
    [activeStoreCategories, mainCategory]
  );

  const scopedProducts = useMemo(() => {
    if (mainCategory === 'all') return products;
    if (selectedStoreCategory) {
      return products.filter((p) => matchesStoreCategory(p, selectedStoreCategory));
    }
    if (isValidMainCategory(mainCategory)) {
      return products.filter((p) => inferMainCategory(p) === mainCategory);
    }
    return products;
  }, [products, mainCategory, selectedStoreCategory]);

  const availableCategories = useMemo(() => {
    const present = new Set(scopedProducts.map((p) => p.category));
    const allowed =
      mainCategory === 'all' || !isValidMainCategory(mainCategory)
        ? Array.from(present)
        : getSubCategories(mainCategory).filter((cat) => present.has(cat));
    return allowed;
  }, [scopedProducts, mainCategory]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (inStockOnly && !p.inStock) return false;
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
  }, [scopedProducts, search, categoryFilter, inStockOnly]);

  const searchPlaceholder = selectedStoreCategory
    ? lang === 'en'
      ? `Search ${getCategoryDisplayName(selectedStoreCategory, 'en')} by name, code, size, or color...`
      : `${getCategoryDisplayName(selectedStoreCategory, 'bn')}-এর নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...`
    : lang === 'en'
      ? 'Search shoes, panjabi, or three piece by name, code, size, or color...'
      : 'জুতা, পাঞ্জাবি বা থ্রি পিসের নাম, কোড, সাইজ বা রঙ দিয়ে খুঁজুন...';

  const brandLogoSrc = '/assets/aistudio/AK.BD_b07fe4ff.png';

  if (confirmedSuccessOrder) {
    const liveSuccessOrder =
      orders.find(
        (o) =>
          o.id === confirmedSuccessOrder.orderId ||
          (confirmedSuccessOrder.orderNumber &&
            o.orderNumber === confirmedSuccessOrder.orderNumber)
      ) ?? null;
    const fallbackProductImage =
      products.find((p) => p.id === confirmedSuccessOrder.productId)?.imageDataUrl || '';

    return (
      <>
        <OrderConfirmationSuccessPage
          order={confirmedSuccessOrder}
          liveOrder={liveSuccessOrder}
          fallbackImageUrl={fallbackProductImage}
          shopName={settings.shopName}
          brandLogoSrc={brandLogoSrc}
          customerProfile={customerProfile}
          onOpenProfile={() => setProfileModalOpen(true)}
          onGoToMyOrders={() => {
            setConfirmedSuccessOrder(null);
            setActiveTab('orders');
          }}
          onGoHome={() => {
            setConfirmedSuccessOrder(null);
            setActiveTab('catalog');
          }}
        />
        {profileModalOpen && (
          <CustomerProfileModal
            profile={customerProfile}
            sessionPhone={customerSession.phone}
            onClose={() => setProfileModalOpen(false)}
            onProfileAuthenticated={(prof) => {
              onCustomerProfileAuthenticated?.(prof);
              setProfileModalOpen(false);
            }}
            onProfileUpdated={(prof) => {
              onCustomerProfileUpdated?.(prof);
            }}
            onProfileLogout={() => {
              onCustomerProfileLogout?.();
              setProfileModalOpen(false);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F8F7F4] text-[#202020] flex flex-col">
      {/* Top Bar Contract: Single Row, Unchanged Logo & Name, Right-side 3 Icons on Mobile */}
      <header className="sticky top-0 z-30 bg-[#202020] text-white border-b border-[#3B3937] pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Brand Wordmark (Unchanged) */}
          <button
            type="button"
            onClick={() => {
              setMainCategory('all');
              setCategoryFilter('all');
              setSearch('');
              switchTab('catalog');
            }}
            className="flex items-center gap-2.5 min-w-0 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-lg bg-white border border-[#C84B31]/40 p-1 flex items-center justify-center shrink-0">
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

          {/* Zone 2: Primary Navigation Links (Desktop — Preserved) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => {
                setMainCategory('all');
                setCategoryFilter('all');
                switchTab('catalog');
              }}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'catalog' ||
                activeTab === 'all-products' ||
                activeTab === 'banner-collection'
                  ? 'border-[#C84B31] text-[#F2A48E]'
                  : 'border-transparent text-[#D8D2C9] hover:text-white'
              }`}
            >
              পণ্য তালিকা
            </button>
            <button
              type="button"
              onClick={() => switchTab('orders')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                activeTab === 'orders'
                  ? 'border-[#C84B31] text-[#F2A48E]'
                  : 'border-transparent text-[#D8D2C9] hover:text-white'
              }`}
            >
              <span>অর্ডার ট্র্যাকিং</span>
              {awaitingConfirmationCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C84B31] text-white text-[10px] font-bold font-mono-num leading-none">
                  {awaitingConfirmationCount}
                </span>
              ) : activeTrackingCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[#34312F] border border-[#C84B31]/50 text-[#F2A48E] text-[10px] font-bold font-mono-num leading-none">
                  {activeTrackingCount}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => switchTab('vouchers')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                activeTab === 'vouchers'
                  ? 'border-[#C84B31] text-[#F2A48E]'
                  : 'border-transparent text-[#D8D2C9] hover:text-white'
              }`}
            >
              <span>ভাউচার</span>
              {activeVoucherCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C84B31] text-[#FFFFFF] text-[10px] font-bold font-mono-num leading-none">
                  {activeVoucherCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedComboId(null);
                switchTab('combos');
              }}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                activeTab === 'combos'
                  ? 'border-[#C84B31] text-[#F2A48E]'
                  : 'border-transparent text-[#D8D2C9] hover:text-white'
              }`}
            >
              <span>কম্বো অফার</span>
              {liveComboOffers.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#C84B31] text-white text-[10px] font-bold font-mono-num leading-none">
                  {liveComboOffers.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => switchTab('about')}
              className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                activeTab === 'about'
                  ? 'border-[#C84B31] text-[#F2A48E]'
                  : 'border-transparent text-[#D8D2C9] hover:text-white'
              }`}
            >
              আমাদের শপ সম্পর্কে
            </button>
          </nav>

          {/* Zone 3: Strictly 3 Icons on Mobile (Search | Wishlist | Profile) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((open) => {
                  const next = !open;
                  if (!next) setSearch('');
                  return next;
                });
              }}
              aria-label={searchOpen ? 'সার্চ বন্ধ করুন' : 'পণ্য খুঁজুন'}
              aria-expanded={searchOpen}
              className={`min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center transition shrink-0 ${
                searchOpen
                  ? 'bg-[#C84B31] text-[#FFFFFF]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => switchTab('wishlist')}
              aria-label="উইশলিস্ট (পছন্দের পণ্য)"
              className={`relative min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center transition shrink-0 ${
                activeTab === 'wishlist'
                  ? 'bg-[#C84B31] text-[#FFFFFF]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${
                  activeTab === 'wishlist' ? 'fill-[#FFFFFF]' : wishlistedProducts.length > 0 ? 'fill-[#C84B31] text-[#C84B31]' : ''
                }`}
              />
              {wishlistedProducts.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#C84B31] text-[#FFFFFF] text-[9.5px] font-bold font-mono-num flex items-center justify-center leading-none border border-[#3B3937]">
                  {wishlistedProducts.length > 99 ? '99+' : wishlistedProducts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => switchTab('cart')}
              aria-label="শপিং কার্ট"
              className={`relative min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center transition shrink-0 ${
                activeTab === 'cart'
                  ? 'bg-[#C84B31] text-white'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              {totalCartQuantity > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#C84B31] text-white text-[9.5px] font-bold font-mono-num flex items-center justify-center leading-none border border-[#3B3937]">
                  {totalCartQuantity > 99 ? '99+' : totalCartQuantity}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              aria-label="আমার প্রোফাইল ও লগইন"
              title={customerProfile ? `প্রোফাইল: ${customerProfile.name}` : 'প্রোফাইল / লগইন'}
              className={`min-h-[38px] min-w-[38px] md:px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition shrink-0 ${
                customerProfile
                  ? 'bg-[#34312F] border border-[#C84B31]/50 text-[#F2A48E] hover:bg-[#3B3937]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline max-w-[84px] truncate">
                {customerProfile ? customerProfile.name.split(' ')[0] : 'Me'}
              </span>
            </button>

            {/* Desktop-only utility actions (preserved from previous desktop header) */}
            <div className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label="নোটিফিকেশন"
                className="relative min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center transition shrink-0"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C84B31] text-white text-[10px] font-bold font-mono-num flex items-center justify-center leading-none border border-[#3B3937]">
                    {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                  </span>
                )}
              </button>
              <PWAInstallButton variant="compact" />
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-rose-500/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>লগআউট</span>
              </button>
            </div>
          </div>
        </div>

        {/* Expandable Search Bar (Toggled by Header Search Icon) */}
        {searchOpen && (
          <div className="border-t border-[#E5E1DA] bg-[#F1EFEA] px-4 sm:px-6 py-2.5">
            <div className="max-w-6xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#99938B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={headerSearchInputRef}
                  type="search"
                  value={search}
                  onChange={(e) => {
                    const value = e.target.value;
                    setSearch(value);
                    if (value.trim() && activeTab !== 'all-products') {
                      setMainCategory('all');
                      setCategoryFilter('all');
                      setActiveTab('all-products');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchOpen(false);
                    }
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full min-h-[40px] rounded-xl bg-white border border-[#E5E1DA] text-[#202020] pl-9 pr-8 text-sm placeholder:text-[#99938B] focus:outline-none focus:border-[#C84B31] focus:ring-2 focus:ring-[#F9EAE5]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="লেখা মুছুন"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#68645F] hover:text-[#202020]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSearchOpen(false);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white border border-[#E5E1DA] hover:bg-[#EAE7E1] text-[#202020] text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                বন্ধ
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Customer Showcase Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4 pb-8 sm:py-7 space-y-5 sm:space-y-6">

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

        {/* Compact Live Order Tracking Shortcut when customer has active orders */}
        {activeTab === 'catalog' && activeTrackingCount > 0 && awaitingConfirmationCount === 0 && (
          <div className="rounded-2xl bg-[#171717] border border-[#3B3937] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-white">
            <div className="text-xs text-[#D8D2C9] font-semibold">
              আপনার <strong className="text-[#F2A48E] font-mono-num">{activeTrackingCount}টি</strong> অর্ডার চলমান রয়েছে — সরাসরি লাইভ <strong className="text-white">Order Journey</strong> দেখুন।
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="min-h-[36px] px-4 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] border border-[#C84B31]/60 text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
            >
              অর্ডার ট্র্যাক করুন
            </button>
          </div>
        )}

        {orderSubmittedNotice && (
          <div className="rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#166534]">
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
                className="min-h-[32px] px-3 rounded-lg bg-[#202020] text-white font-bold"
              >
                আমার অর্ডার দেখুন
              </button>
              <button
                type="button"
                onClick={() => setOrderSubmittedNotice('')}
                className="text-[#166534] hover:underline font-bold"
              >
                বন্ধ
              </button>
            </div>
          </div>
        )}

        {activeTab === 'catalog' ? (
          <div className="space-y-5 sm:space-y-6">
            {/* 1. Image-Only Promotional Slider directly beneath Header */}
            {mainCategory === 'all' && (
              <PromoBannerSlider
                banners={promoBanners}
                onBannerClick={(banner, skus) => {
                  setActiveBannerId(banner.id);
                  setActiveBannerSkus(skus);
                  switchTab('banner-collection');
                }}
              />
            )}

            {/* 2. Three Compact Side-by-Side Categories (Strictly NO product counts) */}
            <section aria-label="ক্যাটাগরিসমূহ" className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs sm:text-sm font-bold text-[#202020]">ক্যাটাগরি</h2>
                {mainCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMainCategory('all');
                      setCategoryFilter('all');
                      setSearch('');
                    }}
                    className="text-xs font-semibold text-[#202020] inline-flex items-center gap-1 hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>হোমে ফিরুন</span>
                  </button>
                )}
              </div>
              <CategoryStrip
                categories={storeCategories}
                selectedCategory={mainCategory}
                onSelect={(cat) => {
                  const next = mainCategory === cat.id ? 'all' : cat.id;
                  setMainCategory(next);
                  setCategoryFilter('all');
                  setSearch('');
                }}
              />
            </section>

            {/* 2b. Live Customizable Combo Offers Showcase (only rendered when active combos exist) */}
            {mainCategory === 'all' && liveComboOffers.length > 0 && (
              <section aria-label="কম্বো অফার" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-[#202020] text-[#F2A48E] flex items-center justify-center shrink-0">
                      <Gift className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-[#202020] leading-tight">
                        কাস্টমাইজেবল কম্বো অফার
                      </h2>
                      <p className="text-[11px] text-[#68645F]">
                        নিজের পছন্দমতো পণ্য, সাইজ ও রঙ সাজিয়ে ফিক্সড প্রাইসে অর্ডার করুন
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedComboId(null);
                      switchTab('combos');
                    }}
                    className="text-xs font-bold text-[#202020] hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <span>সব দেখুন</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {liveComboOffers.slice(0, 6).map((combo) => (
                    <article
                      key={combo.id}
                      onClick={() => {
                        setSelectedComboId(combo.id);
                        switchTab('combos');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedComboId(combo.id);
                          switchTab('combos');
                        }
                      }}
                      className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/60 hover:shadow-md transition cursor-pointer"
                    >
                      <div className="relative aspect-[16/9] w-full bg-[#202020] overflow-hidden flex items-center justify-center">
                        {combo.coverImageDataUrl ? (
                          <img
                            src={combo.coverImageDataUrl}
                            alt={combo.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                          />
                        ) : (
                          <Gift className="w-10 h-10 text-[#F2A48E]/80" />
                        )}
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#C84B31] text-white text-[10.5px] font-bold shadow-xs">
                          কম্বো অফার
                        </span>
                        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-[#202020]/90 text-[#F2A48E] text-xs font-extrabold font-mono-num border border-[#C84B31]/40">
                          {formatBDT(combo.fixedPrice)}
                        </span>
                      </div>
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-[#202020] line-clamp-1 group-hover:text-[#202020]">
                            {combo.name}
                          </h3>
                          {combo.description && (
                            <p className="text-[11.5px] text-[#68645F] line-clamp-2">
                              {combo.description}
                            </p>
                          )}
                          <div className="text-[10.5px] text-[#68645F] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{combo.categories.length}টি ক্যাটাগরি</span>
                            <span>·</span>
                            <span>{formatComboValidityBn(combo)}</span>
                          </div>
                        </div>
                        <span className="w-full min-h-[38px] rounded-xl bg-[#202020] group-hover:bg-[#34312F] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition">
                          <Gift className="w-3.5 h-3.5 text-[#F2A48E]" />
                          <span>কম্বো সাজান</span>
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* 3. Left-Aligned "সব প্রোডাক্ট দেখুন" + Admin-Starred Featured Products (2-Column Mobile Grid) */}
            {mainCategory === 'all' && (
              <section aria-label="পছন্দের পণ্যসমূহ" className="space-y-3">
                <div className="flex items-center justify-start">
                  <button
                    type="button"
                    onClick={() => {
                      setMainCategory('all');
                      setCategoryFilter('all');
                      switchTab('all-products');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#202020] hover:bg-[#34312F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition shadow-xs"
                  >
                    <LayoutGrid className="w-4 h-4 text-[#C84B31] shrink-0" />
                    <span>সব প্রোডাক্ট দেখুন</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>

                {loadingProducts ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl bg-white border border-[#E5E1DA] overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#F1EFEA]" />
                        <div className="p-3 space-y-2">
                          <div className="h-3 w-20 bg-[#F1EFEA] rounded" />
                          <div className="h-3.5 w-3/4 bg-[#E5E1DA] rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : featuredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-[#D8D2C9] p-6 text-center space-y-2">
                    <Star className="w-6 h-6 text-[#C84B31]/70 mx-auto" />
                    <p className="text-xs font-semibold text-[#202020]">
                      এখনও কোনো স্টার (Featured) পণ্য নির্বাচন করা হয়নি
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMainCategory('all');
                        setCategoryFilter('all');
                        switchTab('all-products');
                      }}
                      className="text-xs font-bold text-[#202020] hover:underline"
                    >
                      সব প্রোডাক্ট দেখুন
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {featuredProducts.map((product) => {
                      const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                      const isWishlisted = wishlistIds.includes(product.id);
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
                          className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                              <Footprints className="w-8 h-8 text-[#89847D]" />
                            )}
                            <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#202020]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2A48E]">
                              {catMeta.labelBn}
                            </span>
                            <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleWishlist(product.id);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                                className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs ${
                                  isWishlisted
                                    ? 'bg-[#202020] border-[#C84B31] text-[#F2A48E]'
                                    : 'bg-white/90 border-[#E5E1DA] text-[#68645F] hover:text-[#202020]'
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#F2A48E]' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCardCartClick(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label="কার্টে যোগ করুন"
                                title="কার্টে যোগ করুন"
                                className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                              >
                                <ShoppingCart className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                            <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                              {product.name}
                            </h3>

                            <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                {hasFixedPrice(product) ? (
                                  <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                    {formatBDT(getSellingPrice(product)!)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                    দাম আলোচনা সাপেক্ষে
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                    product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openOrderFlow(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="w-full min-h-[34px] px-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                              >
                                <ShoppingBag className="w-3 h-3 shrink-0" />
                                <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Category Search & Product List (Shown when a Category is Selected on Home) */}
            {mainCategory !== 'all' && (
              <div className="space-y-4">
                <section className="bg-white rounded-2xl border border-[#E5E1DA] p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      data-no-translate="true"
                      className="text-sm sm:text-base font-bold text-[#202020]"
                    >
                      {selectedStoreCategory
                        ? getCategoryDisplayName(selectedStoreCategory, lang)
                        : mainCategory}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('all')}
                      data-no-translate="true"
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                        categoryFilter === 'all'
                          ? 'bg-[#202020] text-white'
                          : 'bg-[#F1EFEA] text-[#68645F] hover:text-[#202020]'
                      }`}
                    >
                      {lang === 'en' ? 'All ' : 'সব '}
                      {selectedStoreCategory
                        ? getCategoryDisplayName(selectedStoreCategory, lang)
                        : mainCategory}
                    </button>
                    {availableCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                          categoryFilter === cat
                            ? 'bg-[#202020] text-white'
                            : 'bg-[#F1EFEA] text-[#68645F] hover:text-[#202020]'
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
                          ? 'bg-[#202020] text-white border-[#C84B31]'
                          : 'bg-white text-[#68645F] border-[#D8D2C9] hover:text-[#202020]'
                      }`}
                    >
                      শুধু স্টকে আছে
                    </button>
                  </div>
                </section>

                {productsError ? (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center text-xs font-semibold text-rose-800">
                    {productsError}
                  </div>
                ) : loadingProducts ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl bg-white border border-[#E5E1DA] overflow-hidden animate-pulse"
                      >
                        <div className="aspect-[4/3] bg-[#F1EFEA]" />
                        <div className="p-3 space-y-2">
                          <div className="h-3 w-20 bg-[#F1EFEA] rounded" />
                          <div className="h-4 w-3/4 bg-[#E5E1DA] rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#E5E1DA] p-10 text-center space-y-2">
                    <Package className="w-8 h-8 text-[#89847D] mx-auto" />
                    <p className="text-sm font-semibold text-[#202020]">কোনো পণ্য পাওয়া যায়নি</p>
                    <p className="text-xs text-[#68645F]">
                      অন্য নাম, কোড বা ফিল্টার দিয়ে খুঁজে দেখুন।
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {filteredProducts.map((product) => {
                      const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                      const isWishlisted = wishlistIds.includes(product.id);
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
                          className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                              <Footprints className="w-8 h-8 text-[#89847D]" />
                            )}
                            <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleWishlist(product.id);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                                className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs ${
                                  isWishlisted
                                    ? 'bg-[#202020] border-[#C84B31] text-[#F2A48E]'
                                    : 'bg-white/90 border-[#E5E1DA] text-[#68645F] hover:text-[#202020]'
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#F2A48E]' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCardCartClick(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label="কার্টে যোগ করুন"
                                title="কার্টে যোগ করুন"
                                className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                              >
                                <ShoppingCart className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                            <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                              {product.name}
                            </h3>

                            <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                {hasFixedPrice(product) ? (
                                  <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                    {formatBDT(getSellingPrice(product)!)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                    দাম আলোচনা সাপেক্ষে
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                    product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openOrderFlow(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="w-full min-h-[34px] px-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                              >
                                <ShoppingBag className="w-3 h-3 shrink-0" />
                                <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Storefront Intro Card */}
            <section
              aria-label="আমাদের কালেকশন ও যোগাযোগ"
              className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#202020] via-[#202020] to-[#34312F] text-white border border-[#34312F] border-t-2 border-t-[#C84B31] p-5 sm:p-7 shadow-sm"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full bg-[#C84B31]/12 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 -bottom-10 w-32 h-32 rounded-full bg-[#16A34A]/15 blur-2xl"
              />

              <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-5">
                <div className="space-y-2 max-w-2xl">
                  <div className="text-[11px] font-bold tracking-wider text-[#F2A48E] flex items-center gap-2">
                    <span className="inline-block w-5 h-[1.5px] bg-[#C84B31]" />
                    <span>আমাদের কালেকশন · সরাসরি যোগাযোগ</span>
                  </div>
                  <h1 className="font-display text-lg sm:text-2xl font-bold text-white leading-snug">
                    {settings.shopName} — আমাদের কালেকশন
                  </h1>
                  <p className="text-xs sm:text-sm text-[#D8D2C9] leading-relaxed">
                    জুতা, পাঞ্জাবি ও থ্রি পিসের সকল ডিজাইন, সাইজ, রঙ ও স্টকের অবস্থা দেখুন। পণ্যের মূল্য জানতে দোকানে সরাসরি আসুন বা ফোনে ও WhatsApp-এ যোগাযোগ করুন।
                  </p>
                  {shopPhone && (
                    <div className="pt-0.5 text-xs text-[#F1EFEA] flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#F2A48E] shrink-0" />
                      <span>শপ নম্বর:</span>
                      <span className="font-mono-num font-bold text-[#F2A48E] tracking-wide">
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
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap flex-1"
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
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#166534] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap flex-1"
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
        ) : activeTab === 'all-products' ? (
          <div className="space-y-4">
            <section className="bg-white rounded-2xl border border-[#E5E1DA] p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="w-4 h-4 text-[#202020]" />
                  <h2 className="text-sm sm:text-base font-bold text-[#202020]">সব পণ্য</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMainCategory('all');
                    setCategoryFilter('all');
                    setSearch('');
                    switchTab('catalog');
                  }}
                  className="text-xs font-semibold text-[#202020] inline-flex items-center gap-1 hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>হোম</span>
                </button>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMainCategory('all');
                    setCategoryFilter('all');
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                    mainCategory === 'all'
                      ? 'bg-[#202020] text-white'
                      : 'bg-[#F1EFEA] text-[#68645F] hover:text-[#202020]'
                  }`}
                >
                  {lang === 'en' ? 'All' : 'সব'}
                </button>
                {activeStoreCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    data-no-translate="true"
                    onClick={() => {
                      setMainCategory(cat.id);
                      setCategoryFilter('all');
                    }}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                      mainCategory === cat.id
                        ? 'bg-[#202020] text-white'
                        : 'bg-[#F1EFEA] text-[#68645F] hover:text-[#202020]'
                    }`}
                  >
                    {getCategoryDisplayName(cat, lang)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setInStockOnly((v) => !v)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                    inStockOnly
                      ? 'bg-[#202020] text-white border-[#C84B31]'
                      : 'bg-white text-[#68645F] border-[#D8D2C9] hover:text-[#202020]'
                  }`}
                >
                  শুধু স্টকে আছে
                </button>
              </div>
            </section>

            {productsError ? (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center text-xs font-semibold text-rose-800">
                {productsError}
              </div>
            ) : loadingProducts ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-white border border-[#E5E1DA] overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] bg-[#F1EFEA]" />
                    <div className="p-3 space-y-2">
                      <div className="h-3 w-20 bg-[#F1EFEA] rounded" />
                      <div className="h-4 w-3/4 bg-[#E5E1DA] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#E5E1DA] p-10 text-center space-y-2">
                <Package className="w-8 h-8 text-[#89847D] mx-auto" />
                <p className="text-sm font-semibold text-[#202020]">কোনো পণ্য পাওয়া যায়নি</p>
                <p className="text-xs text-[#68645F]">
                  অন্য নাম, কোড বা ক্যাটাগরি নির্বাচন করে দেখুন।
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {filteredProducts.map((product) => {
                  const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                  const isWishlisted = wishlistIds.includes(product.id);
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
                      className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                    >
                      <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                          <Footprints className="w-8 h-8 text-[#89847D]" />
                        )}
                        <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#202020]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2A48E]">
                          {catMeta.labelBn}
                        </span>
                        <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWishlist(product.id);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                            className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs ${
                              isWishlisted
                                ? 'bg-[#202020] border-[#C84B31] text-[#F2A48E]'
                                : 'bg-white/90 border-[#E5E1DA] text-[#68645F] hover:text-[#202020]'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#F2A48E]' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCardCartClick(product);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label="কার্টে যোগ করুন"
                            title="কার্টে যোগ করুন"
                            className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                          >
                            <ShoppingCart className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                          {product.name}
                        </h3>

                        <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                          <div className="flex items-center justify-between gap-1">
                            {hasFixedPrice(product) ? (
                              <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                {formatBDT(getSellingPrice(product)!)}
                              </span>
                            ) : (
                              <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                দাম আলোচনা সাপেক্ষে
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrderFlow(product);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="w-full min-h-[34px] px-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                          >
                            <ShoppingBag className="w-3 h-3 shrink-0" />
                            <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'banner-collection' ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-[#E5E1DA] p-3.5 sm:p-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => switchTab('catalog')}
                  className="min-h-[36px] px-3 rounded-xl bg-[#F1EFEA] hover:bg-[#F4F1EC] text-[#202020] text-xs font-bold inline-flex items-center gap-1 shrink-0 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>হোমে ফিরুন</span>
                </button>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#202020] truncate">
                    ফিচার্ড কালেকশন
                  </h2>
                  <p className="text-[11px] text-[#68645F] truncate">
                    ব্যানার অনুযায়ী নির্বাচিত পণ্যসমূহ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchTab('all-products')}
                className="min-h-[36px] px-3 rounded-xl bg-[#202020] hover:bg-[#34312F] text-white text-xs font-bold whitespace-nowrap shrink-0 transition"
              >
                সব পণ্য
              </button>
            </div>

            {activeBanner?.imageDataUrl && (
              <div className="w-full overflow-hidden rounded-2xl bg-[#F1EFEA] border border-[#E5E1DA] shadow-xs">
                <img
                  src={activeBanner.imageDataUrl}
                  alt="নির্বাচিত ব্যানার"
                  className="w-full aspect-[16/7] sm:aspect-[16/5.5] object-cover block"
                />
              </div>
            )}

            {/* Section 1: Featured Products (exact admin SKU order, no substitutions) */}
            <section aria-label="ফিচার্ড প্রোডাক্টস" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-5 rounded-full bg-[#202020]"
                  />
                  <h3 className="text-sm sm:text-base font-bold text-[#202020]">
                    নির্বাচিত পণ্যসমূহ
                  </h3>
                </div>
                {bannerResolved.featuredProducts.length > 0 && (
                  <span className="text-[11px] font-semibold text-[#68645F] tabular-nums">
                    {bannerResolved.featuredProducts.length}টি পণ্য
                  </span>
                )}
              </div>

              {loadingProducts ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {[0, 1, 2, 3].map((slot) => (
                    <div
                      key={slot}
                      className="bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-[#F1EFEA]" />
                      <div className="p-3 space-y-2">
                        <div className="h-3.5 bg-[#F1EFEA] rounded w-3/4" />
                        <div className="h-3 bg-[#F1EFEA] rounded w-1/2" />
                        <div className="h-8 bg-[#F1EFEA] rounded-xl w-full mt-2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : bannerResolved.featuredProducts.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-[#D8D2C9] p-8 text-center space-y-2">
                  <Package className="w-8 h-8 text-[#202020]/35 mx-auto" />
                  <p className="text-sm font-bold text-[#202020]">
                    এই ব্যানারের নির্বাচিত পণ্য বর্তমানে উপলব্ধ নেই
                  </p>
                  <p className="text-xs text-[#68645F]">
                    নিচে আমাদের অন্যান্য কালেকশন ঘুরে দেখুন।
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {bannerResolved.featuredProducts.map((product) => {
                    const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                    const catMeta = getCategoryMeta(inferMainCategory(product));
                    const isWishlisted = wishlistIds.includes(product.id);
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
                        className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                      >
                        <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                            <Footprints className="w-8 h-8 text-[#89847D]" />
                          )}
                          <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#202020]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2A48E]">
                            {catMeta.labelBn}
                          </span>
                          <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleWishlist(product.id);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                              aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                              className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs ${
                                isWishlisted
                                  ? 'bg-[#202020] border-[#C84B31] text-[#F2A48E]'
                                  : 'bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-white'
                              }`}
                            >
                              <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#F2A48E]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCardCartClick(product);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                              aria-label="কার্টে যোগ করুন"
                              title="কার্টে যোগ করুন"
                              className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                            >
                              <ShoppingCart className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                            {product.name}
                          </h3>

                          <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                            <div className="flex items-center justify-between gap-1">
                              {hasFixedPrice(product) ? (
                                <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                  {formatBDT(getSellingPrice(product)!)}
                                </span>
                              ) : (
                                <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                  দাম আলোচনা সাপেক্ষে
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                  product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openOrderFlow(product);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                              className="w-full min-h-[34px] px-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3 h-3 shrink-0" />
                              <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Clean Divider + Related Category Products (zero duplicates) */}
            {bannerResolved.relatedProducts.length > 0 && (
              <>
                <div className="flex items-center gap-3 pt-2" role="separator">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D8D2C9] to-[#D8D2C9]" />
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0"
                  />
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D8D2C9] to-[#D8D2C9]" />
                </div>

                <section aria-label={bannerRelatedHeading} className="space-y-3">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      {bannerResolved.relatedCategory !== null && (
                        <p className="text-[11px] font-semibold text-[#16A34A]">
                          অন্যান্য কালেকশন
                        </p>
                      )}
                      <h3 className="text-base sm:text-lg font-bold text-[#202020]">
                        {bannerRelatedHeading}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('all-products')}
                      className="text-xs font-bold text-[#202020] inline-flex items-center gap-1 hover:underline shrink-0"
                    >
                      <span>সব দেখুন</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                    {bannerResolved.relatedProducts.map((product) => {
                      const hasImage = Boolean(product.imageDataUrl) && !failedImages[product.id];
                      const catMeta = getCategoryMeta(inferMainCategory(product));
                      const isWishlisted = wishlistIds.includes(product.id);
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
                          className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                        >
                          <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                              <Footprints className="w-8 h-8 text-[#89847D]" />
                            )}
                            <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#202020]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2A48E]">
                              {catMeta.labelBn}
                            </span>
                            <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleWishlist(product.id);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                                className={`w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs ${
                                  isWishlisted
                                    ? 'bg-[#202020] border-[#C84B31] text-[#F2A48E]'
                                    : 'bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-white'
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#F2A48E]' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCardCartClick(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                aria-label="কার্টে যোগ করুন"
                                title="কার্টে যোগ করুন"
                                className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                              >
                                <ShoppingCart className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                            <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                              {product.name}
                            </h3>

                            <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                              <div className="flex items-center justify-between gap-1">
                                {hasFixedPrice(product) ? (
                                  <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                    {formatBDT(getSellingPrice(product)!)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                    দাম আলোচনা সাপেক্ষে
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                    product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openOrderFlow(product);
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="w-full min-h-[34px] px-2 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                              >
                                <ShoppingBag className="w-3 h-3 shrink-0" />
                                <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              </>
            )}
          </div>
        ) : activeTab === 'wishlist' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-[#E5E1DA] p-4">
              <div className="flex items-center gap-2">
                <Heart className="w-5 h-5 text-[#202020] fill-[#C84B31]" />
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#202020]">
                    আমার উইশলিস্ট ({wishlistedProducts.length})
                  </h2>
                  <p className="text-[11px] text-[#68645F]">আপনার পছন্দ করে রাখা পণ্যসমূহ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchTab('all-products')}
                className="min-h-[36px] px-3 rounded-xl bg-[#202020] text-white text-xs font-bold whitespace-nowrap"
              >
                সব পণ্য
              </button>
            </div>

            {wishlistedProducts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-[#D8D2C9] p-10 text-center space-y-3">
                <Heart className="w-9 h-9 text-[#202020]/30 mx-auto" />
                <p className="text-sm font-bold text-[#202020]">আপনার উইশলিস্ট খালি রয়েছে</p>
                <p className="text-xs text-[#68645F]">
                  যেকোনো পণ্যের ওপর Heart আইকনে চাপ দিয়ে এখানে সেভ করে রাখুন।
                </p>
                <button
                  type="button"
                  onClick={() => switchTab('all-products')}
                  className="min-h-[42px] px-5 rounded-xl bg-[#202020] text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <LayoutGrid className="w-4 h-4 text-[#C84B31]" />
                  <span>সব প্রোডাক্ট দেখুন</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {wishlistedProducts.map((product) => {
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
                      className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#202020]"
                    >
                      <div className="relative aspect-[4/3] w-full bg-[#F1EFEA] border-b border-[#F1EFEA] overflow-hidden flex items-center justify-center">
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
                          <Footprints className="w-8 h-8 text-[#89847D]" />
                        )}
                        <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#202020]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2A48E]">
                          {catMeta.labelBn}
                        </span>
                        <div className="absolute right-2 top-2 flex flex-col gap-1.5 z-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleWishlist(product.id);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label="উইশলিস্ট থেকে সরান"
                            className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-[#202020] border-[#C84B31] text-[#C84B31]"
                          >
                            <Heart className="w-4 h-4 fill-[#C84B31]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCardCartClick(product);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label="কার্টে যোগ করুন"
                            title="কার্টে যোগ করুন"
                            className="w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs bg-white/90 border-[#E5E1DA] text-[#202020] hover:bg-[#A93B26] hover:text-white hover:border-[#C84B31]"
                          >
                            <ShoppingCart className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-bold text-[#202020] leading-snug line-clamp-2">
                          {product.name}
                        </h3>

                        <div className="pt-1.5 border-t border-[#F1EFEA] space-y-2">
                          <div className="flex items-center justify-between gap-1">
                            {hasFixedPrice(product) ? (
                              <span className="font-mono-num text-xs sm:text-sm font-bold text-[#202020] tabular-nums">
                                {formatBDT(getSellingPrice(product)!)}
                              </span>
                            ) : (
                              <span className="text-[10px] sm:text-[11px] font-semibold text-amber-800">
                                দাম আলোচনা সাপেক্ষে
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0 ${
                                product.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrderFlow(product);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="w-full min-h-[34px] px-2 rounded-xl bg-[#202020] hover:bg-[#34312F] text-white text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                          >
                            <ShoppingBag className="w-3 h-3 shrink-0" />
                            <span>{hasFixedPrice(product) ? 'অর্ডার করুন' : 'অর্ডার রিকোয়েস্ট'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'cart' ? (
          <CartPage
            cartItems={cartItems}
            products={products}
            quantityRules={quantityDeliveryRules}
            quantityConfig={resolvedQuantityConfig}
            customerSession={customerSession}
            customerProfile={customerProfile}
            loadingCart={loadingCart}
            onBackToShop={() => switchTab('catalog')}
            onViewOrders={() => switchTab('orders')}
            onRequireLogin={() => setProfileModalOpen(true)}
            onUpdateQuantity={async (itemId, nextQty) => {
              await updateCartItemQuantity({ ownerHash: cartOwnerHash, itemId, quantity: nextQty });
              if (!cartOwnerHash) setCartItems(readGuestCartItems());
            }}
            onToggleSelected={async (itemId, selected) => {
              await toggleCartItemSelected({ ownerHash: cartOwnerHash, itemId, selected });
              if (!cartOwnerHash) setCartItems(readGuestCartItems());
            }}
            onSetAllSelected={async (itemIds, selected) => {
              await setAllCartItemsSelected({ ownerHash: cartOwnerHash, itemIds, selected });
              if (!cartOwnerHash) setCartItems(readGuestCartItems());
            }}
            onRemoveItem={async (itemId) => {
              await removeCartItem({ ownerHash: cartOwnerHash, itemId });
              if (!cartOwnerHash) setCartItems(readGuestCartItems());
            }}
            onRemoveOrderedItems={async (itemIds) => {
              await removeCartItemsBatch({ ownerHash: cartOwnerHash, itemIds });
              if (!cartOwnerHash) setCartItems(readGuestCartItems());
            }}
          />
        ) : activeTab === 'orders' ? (
          <CustomerOrdersSection
            customerPhone={customerSession.phone}
            orderRequests={orderRequests}
            orders={orders}
            shopPhone={shopPhone}
            onBrowseProducts={() => setActiveTab('catalog')}
            onAttachPhone={onAttachCustomerPhone}
            onOrderConfirmedSuccess={(confirmedData) => {
              setOrderSubmittedNotice('');
              setConfirmedSuccessOrder(confirmedData);
            }}
          />
        ) : activeTab === 'vouchers' ? (
          <div className="max-w-4xl mx-auto">
            {customerSession.isGuest || !customerSession.phone ? (
              <div className="bg-white rounded-3xl border border-[#E5E1DA] p-8 text-center space-y-3">
                <Ticket className="w-10 h-10 text-[#202020]/40 mx-auto" />
                <h3 className="text-lg font-bold text-[#202020]">আপনার ভাউচার দেখতে মোবাইল নম্বর দিয়ে লগইন করুন</h3>
                <p className="text-xs text-[#68645F]">
                  অর্ডার করে পাওয়া রিওয়ার্ড ভাউচার, গিফট ভাউচার ও সংগ্রহযোগ্য অফার আপনার মোবাইল নম্বরে সংরক্ষিত থাকে।
                </p>
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className="px-5 py-2.5 rounded-xl bg-[#202020] text-white text-sm font-bold"
                >
                  প্রোফাইল / লগইন
                </button>
              </div>
            ) : (
              <CustomerVoucherCenter
                customerPhone={customerSession.phone}
                vouchers={vouchers}
                customerVouchers={customerVouchers}
                customerOrders={orders}
                pricingSettings={resolvedPricingSettings}
              />
            )}
          </div>
        ) : activeTab === 'combos' ? (
          selectedCombo ? (
            <ComboCustomizationPage
              combo={selectedCombo}
              products={products}
              customerSession={customerSession}
              customerProfile={customerProfile}
              deliverySettings={resolvedDeliverySettings}
              deliveryDestinations={deliveryDestinations}
              onBack={() => setSelectedComboId(null)}
              onOpenProfile={() => setProfileModalOpen(true)}
              onOrderSubmitted={(createdReq) => {
                setOrderSubmittedNotice(
                  `কম্বো অর্ডার রিকোয়েস্ট (${createdReq.requestId}) সফলভাবে জমা হয়েছে! অ্যাডমিন যাচাই করে কনফার্ম করবেন।`
                );
                setSelectedComboId(null);
                switchTab('orders');
              }}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E1DA]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchTab('catalog')}
                    className="min-h-[38px] px-3 rounded-xl bg-white border border-[#E5E1DA] text-xs font-bold text-[#202020] hover:border-[#C84B31] inline-flex items-center gap-1.5 transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>হোমে ফিরুন</span>
                  </button>
                  <div>
                    <h1 className="text-base sm:text-lg font-bold text-[#202020] flex items-center gap-2">
                      <Gift className="w-4.5 h-4.5 text-[#202020]" />
                      <span>কাস্টমাইজেবল কম্বো অফার</span>
                    </h1>
                    <p className="text-[11px] text-[#68645F]">
                      যেকোনো কম্বো সিলেক্ট করে নিজের পছন্দমতো পণ্য, সাইজ ও রঙ বাছাই করুন
                    </p>
                  </div>
                </div>
              </div>

              {liveComboOffers.length === 0 ? (
                <div className="bg-white rounded-3xl border border-dashed border-[#D8D2C9] p-10 text-center space-y-2.5">
                  <Gift className="w-10 h-10 text-[#202020]/35 mx-auto" />
                  <h2 className="text-sm sm:text-base font-bold text-[#202020]">
                    বর্তমানে কোনো সক্রিয় কম্বো অফার নেই
                  </h2>
                  <p className="text-xs text-[#68645F]">
                    নতুন কম্বো অফার চালু হলে এখানে দেখা যাবে।
                  </p>
                  <button
                    type="button"
                    onClick={() => switchTab('catalog')}
                    className="mt-2 min-h-[40px] px-5 rounded-xl bg-[#202020] text-white text-xs font-bold hover:bg-[#34312F] transition"
                  >
                    সব পণ্য দেখুন
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {liveComboOffers.map((combo) => (
                    <article
                      key={combo.id}
                      onClick={() => setSelectedComboId(combo.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedComboId(combo.id);
                        }
                      }}
                      className="group bg-white rounded-2xl border border-[#E5E1DA] overflow-hidden flex flex-col hover:border-[#C84B31]/60 hover:shadow-md transition cursor-pointer"
                    >
                      <div className="relative aspect-[16/9] w-full bg-[#202020] overflow-hidden flex items-center justify-center">
                        {combo.coverImageDataUrl ? (
                          <img
                            src={combo.coverImageDataUrl}
                            alt={combo.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                          />
                        ) : (
                          <Gift className="w-10 h-10 text-[#F2A48E]/80" />
                        )}
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#C84B31] text-white text-[10.5px] font-bold">
                          কম্বো অফার
                        </span>
                        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-[#202020]/90 text-[#F2A48E] text-xs font-extrabold font-mono-num border border-[#C84B31]/40">
                          {formatBDT(combo.fixedPrice)}
                        </span>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <h2 className="text-sm sm:text-base font-bold text-[#202020] group-hover:text-[#202020]">
                            {combo.name}
                          </h2>
                          {combo.description && (
                            <p className="text-xs text-[#68645F] line-clamp-2">
                              {combo.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {combo.categories.slice(0, 5).map((cat) => (
                              <span
                                key={cat.id}
                                className="px-2 py-0.5 rounded-md bg-[#F1EFEA] border border-[#E5E1DA] text-[10.5px] font-semibold text-[#202020]"
                              >
                                {cat.name}: {cat.selectCount}
                              </span>
                            ))}
                            {combo.categories.length > 5 && (
                              <span className="px-2 py-0.5 rounded-md bg-[#F1EFEA] text-[10.5px] font-semibold text-[#68645F]">
                                +{combo.categories.length - 5}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#68645F] pt-0.5">
                            মেয়াদ: {formatComboValidityBn(combo)}
                          </div>
                        </div>
                        <span className="w-full min-h-[42px] rounded-xl bg-[#202020] group-hover:bg-[#34312F] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition">
                          <Gift className="w-4 h-4 text-[#F2A48E]" />
                          <span>কম্বো সাজান ও অর্ডার করুন</span>
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )
        ) : activeTab === 'footer-page' && liveFooterPage ? (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E1DA]">
              <button
                type="button"
                onClick={() => switchTab('catalog')}
                className="min-h-[38px] px-3.5 rounded-xl bg-white border border-[#E5E1DA] text-xs font-bold text-[#202020] hover:border-[#C84B31] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>হোমে ফিরুন</span>
              </button>
              <span className="text-xs font-semibold text-[#68645F]">
                {liveFooterPage.kind === 'policy' ? 'নীতিমালা' : 'তথ্য পেজ'}
              </span>
            </div>

            <article className="bg-white rounded-2xl border border-[#E5E1DA] p-6 sm:p-8 space-y-5">
              <header className="pb-4 border-b border-[#F1EFEA] space-y-1">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#202020]">
                  {liveFooterPage.title}
                </h1>
                <p className="text-xs text-[#68645F]">
                  {resolvedFooterSettings.shopInfo.businessName || settings.shopName}
                </p>
              </header>

              <PolicyContentRenderer content={liveFooterPage.content} />
            </article>
          </div>
        ) : (
          /* Tab 4: About Our Shop */
          <div className="space-y-6 max-w-4xl mx-auto">
            <section className="bg-white rounded-2xl border border-[#E5E1DA] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[#F1EFEA]">
                <div className="w-20 h-20 rounded-2xl bg-[#F8F7F4] border border-[#E5E1DA] p-2 flex items-center justify-center shrink-0">
                  <img
                    src={brandLogoSrc}
                    alt={settings.shopName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#A93B26]">আমাদের শপ পরিচিতি</div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#202020]">
                    {settings.shopName}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#68645F]">{settings.shopSubtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl bg-[#F8F7F4] border border-[#E5E1DA] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#68645F]">
                    <User className="w-4 h-4 text-[#202020]" />
                    <span>স্বত্বাধিকারী</span>
                  </div>
                  <div className="text-sm font-bold text-[#202020]">{settings.ownerName}</div>
                </div>

                <div className="rounded-xl bg-[#F8F7F4] border border-[#E5E1DA] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#68645F]">
                    <Phone className="w-4 h-4 text-[#202020]" />
                    <span>যোগাযোগ নম্বর</span>
                  </div>
                  {shopTelHref ? (
                    <a
                      href={shopTelHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-bold font-mono-num text-[#202020] hover:underline block"
                    >
                      {shopPhone}
                    </a>
                  ) : (
                    <div className="text-xs text-[#68645F]">দোকানে সরাসরি যোগাযোগ করুন</div>
                  )}
                </div>

                <div className="rounded-xl bg-[#F8F7F4] border border-[#E5E1DA] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#68645F]">
                    <MapPin className="w-4 h-4 text-[#202020]" />
                    <span>দোকানের ঠিকানা</span>
                  </div>
                  <div className="text-sm font-semibold text-[#202020] leading-snug">
                    {settings.address || 'আমাদের শোরুমে সরাসরি আসুন ও পছন্দমতো পণ্য বেছে নিন।'}
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-sm text-[#292929] leading-relaxed">
                <h2 className="text-base font-bold text-[#202020]">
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
                <div className="pt-4 border-t border-[#F1EFEA] text-xs font-semibold text-[#202020]">
                  “{settings.invoiceFooter}”
                </div>
              )}
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-[#E5E1DA] p-5 space-y-2">
                <h3 className="text-sm font-bold text-[#202020]">পণ্য বাছাই ও অর্ডার পরামর্শ</h3>
                <p className="text-xs text-[#68645F] leading-relaxed">
                  পণ্য তালিকা থেকে পছন্দের পণ্যের কোড নম্বর সংরক্ষণ করে দোকানে বা ফোনে বললে সহজেই খুঁজে পাওয়া যাবে।
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="min-h-[40px] px-4 rounded-xl bg-[#202020] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#34312F] transition"
                >
                  <Package className="w-4 h-4" />
                  <span>পণ্য তালিকা দেখুন</span>
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-[#E5E1DA] p-5 space-y-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#202020]">মোবাইলে অ্যাপ হিসেবে রাখুন</h3>
                  <p className="text-xs text-[#68645F] leading-relaxed">
                    হোম স্ক্রিনে যুক্ত করলে যেকোনো সময় দ্রুত নতুন জুতা, পাঞ্জাবি ও থ্রি পিসের সংগ্রহ দেখতে পারবেন।
                  </p>
                </div>
                <PWAInstallButton variant="card" />
              </div>
            </section>

            {/* Mobile-only account utilities (kept cleanly out of the 3-icon header) */}
            <section className="md:hidden grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E5E1DA] text-[#202020] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Bell className="w-4 h-4 text-[#202020]" />
                <span>নোটিফিকেশন</span>
                {unreadNotificationCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#C84B31] text-white text-[10px] font-bold font-mono-num leading-none">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[44px] px-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>লগআউট</span>
              </button>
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
            className="w-full max-w-lg max-h-[92dvh] rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E5E1DA] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E5E1DA] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#68645F]">
                  {activeSelectedProduct.category} ·{' '}
                  <span className="font-mono-num font-semibold text-[#202020]">
                    {activeSelectedProduct.code}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#202020] truncate">
                  {activeSelectedProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#68645F] hover:bg-[#F8F7F4] shrink-0"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <CustomerProductGallery
                product={activeSelectedProduct}
                mainImageFailed={Boolean(failedImages[activeSelectedProduct.id])}
              />

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1DA]">
                  <div className="text-[#68645F]">সাইজ</div>
                  <div className="font-bold text-[#202020] mt-0.5">
                    {formatProductSizesPreview(activeSelectedProduct) || 'দোকানে জিজ্ঞাসা করুন'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1DA]">
                  <div className="text-[#68645F]">রঙ (Color)</div>
                  <div className="font-bold text-[#202020] mt-0.5">
                    {formatProductColorsPreview(activeSelectedProduct) || 'বিভিন্ন রঙ'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1DA] text-xs">
                <span className="font-semibold text-[#68645F]">বিক্রয় মূল্য</span>
                {hasFixedPrice(activeSelectedProduct) ? (
                  <span className="font-mono-num text-base font-bold text-[#202020] tabular-nums">
                    {formatBDT(getSellingPrice(activeSelectedProduct)!)}
                  </span>
                ) : (
                  <span className="font-bold text-amber-800">দাম আলোচনা সাপেক্ষে</span>
                )}
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1DA] text-xs">
                <span className="font-semibold text-[#68645F]">স্টকের অবস্থা</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${
                    activeSelectedProduct.inStock ? 'text-[#166534]' : 'text-rose-700'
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
                  <div className="text-xs font-semibold text-[#68645F]">বিবরণ</div>
                  <p className="text-sm text-[#202020] leading-relaxed">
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
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#202020] hover:bg-[#34312F] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{hasFixedPrice(activeSelectedProduct) ? 'অর্ডার করুন (Cash on Delivery)' : 'অর্ডার রিকোয়েস্ট করুন'}</span>
              </button>

              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#166534] space-y-2.5">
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
                        className="min-h-[42px] px-3 w-full rounded-xl bg-[#202020] text-white font-bold inline-flex items-center justify-center gap-2 hover:bg-[#34312F] transition whitespace-nowrap"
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
                          className="min-h-[42px] px-3 w-full rounded-xl bg-[#16A34A] text-white font-bold inline-flex items-center justify-center gap-2 hover:bg-[#166534] transition whitespace-nowrap"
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

              <ProductReviewsModalSection productId={activeSelectedProduct.id} />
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
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E5E1DA] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#202020] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#F2A48E]">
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
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1DA]">
                <div className="w-14 h-14 rounded-lg bg-[#F1EFEA] border border-[#E5E1DA] overflow-hidden flex items-center justify-center shrink-0">
                  {activeContactProduct.imageDataUrl && !failedImages[activeContactProduct.id] ? (
                    <img
                      src={activeContactProduct.imageDataUrl}
                      alt={activeContactProduct.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-6 h-6 text-[#89847D]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] text-[#68645F] truncate">
                    {activeContactProduct.category} ·{' '}
                    <span className="font-mono-num font-bold text-[#202020]">
                      {activeContactProduct.code}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#202020] line-clamp-2 leading-snug">
                    {activeContactProduct.name}
                  </div>
                </div>
              </div>

              {shopPhone ? (
                <>
                  {/* Explicit Shop Phone Number Display */}
                  <div className="p-3.5 rounded-xl bg-[#F1EFEA] border border-[#D8D2C9] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#68645F]">
                        দোকানের ফোন / WhatsApp নম্বর
                      </div>
                      <div className="font-mono-num text-lg sm:text-xl font-bold text-[#202020] tracking-wide tabular-nums">
                        {shopPhone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPhone}
                      className="min-h-[38px] px-3 rounded-xl bg-white border border-[#D8D2C9] hover:border-[#C84B31] text-xs font-bold text-[#202020] inline-flex items-center gap-1.5 shrink-0 transition"
                    >
                      {copiedPhone ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#166534]" />
                          <span className="text-[#166534]">কপি হয়েছে</span>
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
                      className="min-h-[46px] w-full px-4 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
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
                        className="min-h-[46px] w-full px-4 rounded-xl bg-[#202020] hover:bg-[#34312F] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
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
                          className="min-h-[46px] w-full px-4 rounded-xl bg-[#16A34A] hover:bg-[#166534] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                        >
                          <MessageCircle className="w-4 h-4 shrink-0" />
                          <span>WhatsApp-এ যোগাযোগ করুন</span>
                        </a>
                      ) : null;
                    })()}
                  </div>

                  <p className="text-[11px] text-center text-[#68645F] leading-relaxed">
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
          customerProfile={customerProfile}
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

      {/* Direct COD Checkout Modal (Fixed Selling Price) */}
      {activeDirectOrderProduct && (
        <DirectCheckoutModal
          product={activeDirectOrderProduct}
          sessionPhone={customerSession.phone}
          customerProfile={customerProfile}
          shopName={settings.shopName}
          paymentSettings={paymentSettings}
          pricingSettings={resolvedPricingSettings}
          deliverySettings={deliverySettings}
          deliveryDestinations={deliveryDestinations}
          vouchers={vouchers}
          customerVouchers={customerVouchers}
          onClose={() => setDirectOrderProduct(null)}
          onSubmitted={(order) => {
            if ((customerSession.isGuest || !customerSession.phone) && order.customerPhone) {
              onAttachCustomerPhone?.(order.customerPhone);
            }
            const fallbackImg = activeDirectOrderProduct.imageDataUrl || '';
            setDirectOrderProduct(null);
            setOrderSubmittedNotice('');
            setConfirmedSuccessOrder({
              orderId: order.id,
              orderNumber: order.orderNumber,
              productId: order.productId,
              productName: order.productName,
              productImageDataUrl: order.productImageDataUrl || fallbackImg,
              selectedSize: order.selectedSize,
              selectedColor: order.selectedColor,
              quantity: order.quantity,
              unitPrice: order.adminFinalPrice,
              deliveryCharge: order.deliveryCharge,
              otherCharges: order.otherCharges ?? 0,
              discount: order.discount,
              finalTotal: order.finalTotal,
              status: order.status || 'CONFIRMED',
              updatedAt: order.updatedAt || order.confirmedAt,
              paymentMethod: order.paymentMethod,
              manualPaymentMethodId: order.manualPaymentMethodId,
              manualPaymentMethodName: order.manualPaymentMethodName,
              manualPaymentAccountNumber: order.manualPaymentAccountNumber,
              manualPaymentTrxId: order.manualPaymentTrxId,
              manualPaymentStatus: order.manualPaymentStatus,
              paymentPlan: order.paymentPlan,
              advancePayAmount: order.advancePayAmount,
              appliedCode: order.appliedCode,
              appliedBenefitType: order.appliedBenefitType,
              appliedDiscountAmount: order.appliedDiscountAmount,
              paymentDiscountAmount: order.paymentDiscountAmount,
              codExtraCharge: order.codExtraCharge,
            });
          }}
        />
      )}

      {/* Customer Profile / Sign Up / Login ("Me") Modal */}
      {profileModalOpen && (
        <CustomerProfileModal
          profile={customerProfile}
          sessionPhone={customerSession.phone}
          onClose={() => setProfileModalOpen(false)}
          onProfileAuthenticated={(prof) => {
            onCustomerProfileAuthenticated?.(prof);
            setProfileModalOpen(false);
          }}
          onProfileUpdated={(prof) => {
            onCustomerProfileUpdated?.(prof);
          }}
          onProfileLogout={() => {
            onCustomerProfileLogout?.();
            setProfileModalOpen(false);
          }}
        />
      )}

      {/* Add-to-Cart Variant Picker Modal (only for products with structured sizes/colors) */}
      <AddToCartVariantModal
        product={cartVariantProduct}
        onClose={() => setCartVariantProduct(null)}
        onConfirmAdd={executeAddToCart}
      />

      {/* Non-blocking Add-to-Cart Success Toast Notification */}
      {cartToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-md rounded-2xl bg-[#202020] text-white border border-[#C84B31]/60 shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#C84B31] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#C84B31]">{cartToast.message}</p>
              <p className="text-[11px] text-[#E5E1DA] truncate">{cartToast.productName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setCartToast(null);
              switchTab('cart');
            }}
            className="shrink-0 min-h-[34px] px-3 rounded-xl bg-[#C84B31] hover:bg-[#A93B26] text-white text-xs font-extrabold transition"
          >
            কার্ট দেখুন
          </button>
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

      {/* Fully Customizable Website Footer */}
      <WebsiteFooter
        footerSettings={resolvedFooterSettings}
        fallbackLogoSrc={brandLogoSrc}
        fallbackShopName={settings.shopName}
        onNavigateTab={(tab) => switchTab(tab)}
        onOpenPolicyPage={(target) => {
          setActiveFooterPageTarget(target);
          switchTab('footer-page');
        }}
      />

      {/* Draggable Floating Customer Support Button (visible on every customer page) */}
      <FloatingSupportWidget
        supportSettings={resolvedSupportSettings}
        footerSettings={resolvedFooterSettings}
      />

      {/* Welcome Popup Banner Modal (managed in Admin Settings → Welcome Popup) */}
      {welcomePopupSettings && (
        <WelcomePopupModal
          open={welcomePopupOpen}
          settings={welcomePopupSettings}
          action={resolvedWelcomePopupAction}
          shopName={settings.shopName}
          onClose={handleCloseWelcomePopup}
          onNavigateInternal={handleWelcomePopupNavigate}
        />
      )}

      {/* Fixed Mobile Bottom Navigation (Strictly 5 Items: হোম | সব পণ্য | অর্ডার | অফার | আমাদের সম্পর্কে) */}
      <nav
        aria-label="মোবাইল ন্যাভিগেশন"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E1DA] shadow-[0_-4px_20px_rgba(32,32,32,0.06)] pb-safe md:hidden"
      >
        <div className="grid grid-cols-5 h-16 items-stretch">
          {(
            [
              { id: 'catalog', label: 'হোম', icon: Home },
              { id: 'all-products', label: 'সব পণ্য', icon: LayoutGrid },
              { id: 'orders', label: 'অর্ডার', icon: ShoppingBag },
              { id: 'vouchers', label: 'অফার', icon: Ticket },
              { id: 'about', label: 'আমাদের সম্পর্কে', icon: Store },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'catalog' && activeTab === 'banner-collection');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'catalog') {
                    setMainCategory('all');
                    setCategoryFilter('all');
                    setSearch('');
                  }
                  switchTab(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-1 transition ${
                  isActive ? 'text-[#C84B31]' : 'text-[#68645F] hover:text-[#202020]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[3px] rounded-b-full bg-[#C84B31]"
                  />
                )}
                <Icon
                  className={`w-[19px] h-[19px] shrink-0 ${
                    isActive ? 'text-[#C84B31] stroke-[2.5]' : 'text-[#89847D] stroke-[1.9]'
                  }`}
                />
                {item.id === 'orders' && (awaitingConfirmationCount > 0 || activeTrackingCount > 0) && (
                  <span className="absolute top-1.5 right-3 min-w-[15px] h-[15px] px-1 rounded-full bg-[#C84B31] text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                    {awaitingConfirmationCount > 0
                      ? awaitingConfirmationCount > 9 ? '9+' : awaitingConfirmationCount
                      : activeTrackingCount > 9 ? '9+' : activeTrackingCount}
                  </span>
                )}
                {item.id === 'vouchers' && activeVoucherCount > 0 && (
                  <span className="absolute top-1.5 right-3 min-w-[15px] h-[15px] px-1 rounded-full bg-[#C84B31] text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                    {activeVoucherCount > 9 ? '9+' : activeVoucherCount}
                  </span>
                )}
                <span
                  className={`text-[9.5px] leading-tight text-center truncate max-w-full ${
                    isActive ? 'font-bold text-[#C84B31]' : 'font-medium text-[#68645F]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
