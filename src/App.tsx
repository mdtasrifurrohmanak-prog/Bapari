import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  isSignInWithEmailLink,
  onAuthStateChanged,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  CloudUpload,
  CreditCard,
  FilePlus2,
  FileText,
  HardDrive,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Navigation,
  Package,
  Percent,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { CourierLabelModal } from './components/CourierLabelModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InvoiceDetailModal } from './components/InvoiceDetailModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import type { PaymentSubmitEntry } from './components/PaymentModal';
import { PinLockScreen } from './components/PinLockScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallPrompt';
import { computeCustomersWithStats, getDefaultSettings } from './db/database';
import {
  addCloudPayments,
  cancelCloudInvoice,
  checkEmailAllowlistStatus,
  checkLocalMigrationCandidate,
  ensureInitialBusinessSettings,
  migrateLocalDataToCloud,
  resolveOrClaimUserRole,
  saveCloudSettings,
  saveCourierMeta,
  subscribeAuthorizedUsers,
  subscribeCurrentUserRole,
  subscribeCustomerProducts,
  subscribeCustomers,
  subscribeInvoiceCounter,
  subscribeInvoices,
  subscribePrivateSettings,
  subscribeProductCosts,
  subscribeProducts,
  subscribePublicSettings,
  subscribeSalesProfitLedger,
  subscribeStockMovements,
  subscribeUserRoles,
  syncLoginAllowlistFromAuthorizedUsers,
  syncPendingStaffProfitLedger,
  updateCloudInvoiceDetails,
} from './firebase/cloudStore';
import {
  finalizeConfirmedOrderWithInvoice,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeAdminNotifications,
  subscribeCustomerNotifications,
  subscribeCustomerOrderRequests,
  subscribeCustomerOrders,
  subscribeOrderRequests,
  subscribeOrders,
} from './firebase/orderStore';
import {
  archiveInvoicesByOwner,
  subscribeAdminAuditLogs,
  subscribeAllCustomerAccounts,
  subscribeAllReviews,
  subscribeCustomerAccount,
  subscribeCustomerVoucherRedemptions,
  subscribeNavigationSettings,
  subscribePaymentSettings,
  subscribeVoucherRules,
  subscribeVouchers,
} from './firebase/commerceStore';
import {
  subscribeOrphanedPurchaseDocuments,
  subscribePurchaseCategories,
  subscribePurchaseExpenseTypes,
  subscribePurchases,
} from './firebase/purchaseStore';
import {
  getDefaultNavigationSettings,
  getDefaultPaymentSettings,
} from './utils/commerce';
import {
  acquireActiveSessionLock,
  refreshActiveSessionHeartbeat,
  releaseActiveSessionLock,
  SESSION_HEARTBEAT_INTERVAL_MS,
  subscribeActiveSessionLock,
} from './firebase/sessionLock';
import {
  auth,
  browserPopupRedirectResolver,
  createGoogleAuthProvider,
  testFirestoreConnection,
} from './firebase/config';
import { buildLabelDataFromInvoice } from './utils/courierLabel';
import { triggerOptionalBrowserNotification } from './utils/orders';
import { canViewPurchasePrice } from './utils/permissions';
import {
  DEFAULT_SHOP_NAME,
  DEFAULT_SHOP_SUBTITLE,
  resolveShopName,
  resolveShopSubtitle,
} from './utils/categories';
import type {
  AdminAuditLog,
  AppNotification,
  AppSection,
  AuthorizedUserInvite,
  BusinessSettings,
  Customer,
  CustomerAccountProfile,
  CustomerOrder,
  CustomerProduct,
  CustomerSession,
  Invoice,
  MainCategory,
  NavigationSettings,
  OrderRequest,
  PaymentSettings,
  Product,
  ProductCost,
  ProductReview,
  PromoVoucher,
  PurchaseCategory,
  PurchaseDocumentMeta,
  PurchaseEntry,
  PurchaseExpenseType,
  SalesProfitLedgerEntry,
  StockMovement,
  UserRoleProfile,
  VoucherRedemption,
  VoucherRule,
} from './types/business';
import {
  CustomerAccountsView,
  NavigationSettingsView,
  OrderArchiveView,
  PaymentSettingsView,
  ReviewManagementView,
  ScheduledDiscountsView,
  VoucherManagementView,
} from './views/AdminCommerceViews';
import { AdminOrdersView } from './views/AdminOrdersView';
import { AllInvoicesView } from './views/AllInvoicesView';
import { BackupRestoreView } from './views/BackupRestoreView';
import { CustomerPortalView } from './views/CustomerPortalView';
import { CustomersView } from './views/CustomersView';
import { DailyReportView } from './views/DailyReportView';
import { DashboardView } from './views/DashboardView';
import { DueCollectionView } from './views/DueCollectionView';
import { InventoryView } from './views/InventoryView';
import { LoginView } from './views/LoginView';
import { MonthlyReportView } from './views/MonthlyReportView';
import { NewInvoiceView } from './views/NewInvoiceView';
import { ProfitLedgerView } from './views/ProfitLedgerView';
import { PurchasesView } from './views/PurchasesView';
import { SettingsView } from './views/SettingsView';
import { StaffManagementView } from './views/StaffManagementView';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'ড্যাশবোর্ড', icon: LayoutDashboard },
  { id: 'orders', label: 'অর্ডার রিকোয়েস্ট', icon: ShoppingBag },
  { id: 'new-invoice', label: 'নতুন ইনভয়েস', icon: FilePlus2 },
  { id: 'inventory', label: 'পণ্য ও স্টক', icon: Package },
  { id: 'purchases', label: 'মাল ক্রয় ও খরচ', icon: Truck, ownerOnly: true },
  { id: 'invoices', label: 'সব ইনভয়েস', icon: FileText },
  { id: 'order-archive', label: 'অর্ডার ডিলিট / Trash', icon: Trash2, ownerOnly: true },
  { id: 'due-collection', label: 'বকেয়া আদায়', icon: Wallet },
  { id: 'customers', label: 'কাস্টমার তালিকা', icon: Users },
  { id: 'customer-accounts', label: 'কাস্টমার অ্যাকাউন্ট', icon: UserCheck, ownerOnly: true },
  { id: 'scheduled-discounts', label: 'সময়ভিত্তিক ডিসকাউন্ট', icon: Percent, ownerOnly: true },
  { id: 'vouchers', label: 'প্রোমো ও ভাউচার', icon: Tag, ownerOnly: true },
  { id: 'reviews', label: 'কাস্টমার রিভিউ', icon: Star, ownerOnly: true },
  { id: 'payment-settings', label: 'পেমেন্ট ও ছাড় সেটিংস', icon: CreditCard, ownerOnly: true },
  { id: 'navigation-settings', label: 'মেনু ও নেভিগেশন', icon: Navigation, ownerOnly: true },
  { id: 'profit-ledger', label: 'লাভ-ক্ষতি খতিয়ান', icon: BarChart3, ownerOnly: true },
  { id: 'daily-report', label: 'দৈনিক রিপোর্ট', icon: CalendarDays, ownerOnly: true },
  { id: 'monthly-report', label: 'মাসিক রিপোর্ট', icon: CalendarRange, ownerOnly: true },
  { id: 'staff-management', label: 'Staff & Access (স্টাফ ও অ্যাক্সেস)', icon: ShieldCheck, ownerOnly: true },
  { id: 'settings', label: 'সেটিংস', icon: SettingsIcon, ownerOnly: true },
  { id: 'backup', label: 'ব্যাকআপ ও রিস্টোর', icon: HardDrive, ownerOnly: true },
];

function mapGoogleAuthError(code: string): string {
  if (code === 'auth/popup-blocked') {
    return 'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।';
  }
  if (code === 'auth/unauthorized-domain') {
    return `এই ডোমেইনটি (${window.location.hostname}) Firebase Console → Authentication → Settings → Authorized domains-এ যুক্ত করুন।`;
  }
  if (code === 'auth/network-request-failed') {
    return 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Firebase Console → Authentication → Sign-in method থেকে Google Sign-in চালু করুন।';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'ব্রাউজারের কুকি/স্টোরেজ চালু করুন অথবা সাধারণ Safari/Chrome ব্রাউজারে ওপেন করুন।';
  }
  if (code === 'auth/user-disabled') {
    return 'এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। Admin-এর সঙ্গে যোগাযোগ করুন।';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'এই Gmail দিয়ে ভিন্ন পদ্ধতিতে অ্যাকাউন্ট তৈরি করা আছে। Admin-এর সঙ্গে যোগাযোগ করুন।';
  }
  if (code === 'auth/argument-error') {
    return 'লগইন কনফিগারেশন লোড হতে সমস্যা হয়েছে। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
  }
  if (code) {
    return `Google লগইন সম্পন্ন হয়নি (${code})। অনুগ্রহ করে আবার চেষ্টা করুন।`;
  }
  return 'লগইন সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function AppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [actor, setActor] = useState<UserRoleProfile | null>(null);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(null);
  const [customerProducts, setCustomerProducts] = useState<CustomerProduct[]>([]);
  const [loadingCustomerProducts, setLoadingCustomerProducts] = useState(false);
  const [customerProductsError, setCustomerProductsError] = useState('');
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState('');
  const [emailLinkSentTo, setEmailLinkSentTo] = useState<string | null>(null);
  const [needsEmailConfirmationForLink, setNeedsEmailConfirmationForLink] = useState(false);
  const [verifyingEmailLink, setVerifyingEmailLink] = useState(false);
  const allowlistSyncedRef = useRef(false);

  // Business state backed by Firestore real-time snapshots
  const [publicSettings, setPublicSettings] = useState<Partial<BusinessSettings>>({});
  const [privateSettings, setPrivateSettings] = useState<{
    lastBackupAt: string | null;
    pinEnabled: boolean;
    pinHash: string;
  }>({ lastBackupAt: null, pinEnabled: false, pinHash: '' });
  const [nextSeqPreview, setNextSeqPreview] = useState(1);

  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  // Order request & real-time notification state
  const [orderRequests, setOrderRequests] = useState<OrderRequest[]>([]);
  const [customerOrdersList, setCustomerOrdersList] = useState<CustomerOrder[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AppNotification[]>([]);
  const [customerOrderRequests, setCustomerOrderRequests] = useState<OrderRequest[]>([]);
  const [customerPortalOrders, setCustomerPortalOrders] = useState<CustomerOrder[]>([]);
  const [customerNotifications, setCustomerNotifications] = useState<AppNotification[]>([]);
  const [adminNotificationsOpen, setAdminNotificationsOpen] = useState(false);

  const seenAdminNtfIdsRef = useRef<Set<string> | null>(null);
  const seenCustomerNtfIdsRef = useRef<Set<string> | null>(null);
  const finalizingOrderIdsRef = useRef<Set<string>>(new Set());

  // Strictly Owner-only state (never populated for staff)
  const [productCosts, setProductCosts] = useState<ProductCost[] | null>(null);
  const [salesProfitLedger, setSalesProfitLedger] = useState<SalesProfitLedgerEntry[] | null>(null);
  const [authorizedUsers, setAuthorizedUsers] = useState<AuthorizedUserInvite[]>([]);
  const [userRoles, setUserRoles] = useState<UserRoleProfile[]>([]);
  const [allCustomerAccounts, setAllCustomerAccounts] = useState<CustomerAccountProfile[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditLog[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [purchaseCategories, setPurchaseCategories] = useState<PurchaseCategory[]>([]);
  const [purchaseExpenseTypes, setPurchaseExpenseTypes] = useState<PurchaseExpenseType[]>([]);
  const [orphanedPurchaseDocs, setOrphanedPurchaseDocs] = useState<PurchaseDocumentMeta[]>([]);

  // Commerce enhancement state (shared read-only on storefront, Owner-managed in Admin)
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(() =>
    getDefaultPaymentSettings()
  );
  const [navigationSettings, setNavigationSettings] = useState<NavigationSettings>(() =>
    getDefaultNavigationSettings()
  );
  const [vouchers, setVouchers] = useState<PromoVoucher[]>([]);
  const [voucherRules, setVoucherRules] = useState<VoucherRule[]>([]);
  const [customerVoucherRedemptions, setCustomerVoucherRedemptions] = useState<VoucherRedemption[]>([]);
  const [productReviews, setProductReviews] = useState<ProductReview[]>([]);
  const [customerAuthUid, setCustomerAuthUid] = useState<string | null>(null);
  const [customerAccount, setCustomerAccount] = useState<CustomerAccountProfile | null>(null);
  const [commerceToast, setCommerceToast] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const customerSessionRef = useRef<CustomerSession | null>(null);
  useEffect(() => {
    customerSessionRef.current = customerSession;
  }, [customerSession]);

  const showCommerceNotice = (msg: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setCommerceToast({ msg, tone });
    window.setTimeout(() => {
      setCommerceToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  // UI & security state
  const [isLocked, setIsLocked] = useState(false);
  const pinCheckedOnBootRef = useRef(false);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [selectedInventoryCategory, setSelectedInventoryCategory] = useState<MainCategory | 'all'>('all');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [labelInvoice, setLabelInvoice] = useState<Invoice | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Migration state for upgrading existing IndexedDB records into Cloud Firestore
  const [migrationCandidate, setMigrationCandidate] = useState<{
    hasLocalData: boolean;
    localInvoiceCount: number;
    localCustomerCount: number;
  }>({ hasLocalData: false, localInvoiceCount: 0, localCustomerCount: 0 });
  const [migrating, setMigrating] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState('');

  const settings: BusinessSettings = useMemo(() => {
    const defaults = getDefaultSettings();
    return {
      ...defaults,
      ...publicSettings,
      shopName: resolveShopName(publicSettings.shopName || defaults.shopName),
      shopSubtitle: resolveShopSubtitle(publicSettings.shopSubtitle || defaults.shopSubtitle),
      lastBackupAt: privateSettings.lastBackupAt,
      pinEnabled: privateSettings.pinEnabled,
      pinHash: privateSettings.pinHash,
      nextInvoiceSeq: nextSeqPreview,
    };
  }, [publicSettings, privateSettings, nextSeqPreview]);

  // 1. Dynamic canonical / OpenGraph URL + Firebase Auth bootstrap
  useEffect(() => {
    try {
      const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.rel = 'canonical';
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.href = canonicalUrl;

      let ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
      if (!ogUrlMeta) {
        ogUrlMeta = document.createElement('meta');
        ogUrlMeta.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrlMeta);
      }
      ogUrlMeta.content = canonicalUrl;
    } catch {
      // Ignore in non-DOM contexts
    }

    testFirestoreConnection().catch(() => {});

    // Handle Google redirect sign-in result (used as fallback on iPhone Safari / mobile browsers)
    getRedirectResult(auth, browserPopupRedirectResolver).catch((err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code && code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(mapGoogleAuthError(code));
      }
    });

    // Handle passwordless Gmail Magic Link callback if present in URL
    const PENDING_EMAIL_KEY = 'bapari_email_link_pending';
    const currentUrl = window.location.href;
    if (isSignInWithEmailLink(auth, currentUrl)) {
      const savedEmail = window.localStorage.getItem(PENDING_EMAIL_KEY)?.trim().toLowerCase() || '';
      if (savedEmail) {
        setVerifyingEmailLink(true);
        setAuthError('');
        signInWithEmailLink(auth, savedEmail, currentUrl)
          .then(() => {
            window.localStorage.removeItem(PENDING_EMAIL_KEY);
            setEmailLinkSentTo(null);
            setNeedsEmailConfirmationForLink(false);
            window.history.replaceState({}, document.title, window.location.pathname);
          })
          .catch((err) => {
            const code =
              typeof err === 'object' && err !== null && 'code' in err
                ? String((err as { code: unknown }).code)
                : '';
            if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
              setAuthError('এই লগইন লিংকটির মেয়াদ শেষ বা আগেই ব্যবহৃত হয়েছে। নতুন লিংক পাঠান।');
            } else if (code === 'auth/invalid-email') {
              setNeedsEmailConfirmationForLink(true);
            } else if (code === 'auth/user-disabled') {
              setAuthError('এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। Admin-এর সঙ্গে যোগাযোগ করুন।');
            } else {
              setAuthError(
                code
                  ? `Gmail যাচাই সম্পন্ন হয়নি (${code})। অনুগ্রহ করে আবার চেষ্টা করুন।`
                  : 'Gmail যাচাই সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
              );
            }
            window.history.replaceState({}, document.title, window.location.pathname);
          })
          .finally(() => {
            setVerifyingEmailLink(false);
          });
      } else {
        // Cross-device link opening: prompt user once to confirm Gmail address
        setNeedsEmailConfirmationForLink(true);
      }
    }

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setActor(null);
        setCustomerAuthUid(null);
        setCustomerAccount(null);
        setUnauthorizedEmail(null);
        setProductCosts(null);
        setSalesProfitLedger(null);
        setAuthorizedUsers([]);
        setUserRoles([]);
        setAllCustomerAccounts([]);
        setAdminAuditLogs([]);
        setPurchases([]);
        setPurchaseCategories([]);
        setPurchaseExpenseTypes([]);
        setOrphanedPurchaseDocs([]);
        setPrivateSettings({ lastBackupAt: null, pinEnabled: false, pinHash: '' });
        pinCheckedOnBootRef.current = false;
        allowlistSyncedRef.current = false;
        setAuthReady(true);
        return;
      }

      setAuthError('');
      try {
        const isPasswordCustomer = firebaseUser.providerData.some((p) => p.providerId === 'password');
        if (isPasswordCustomer) {
          setActor(null);
          setUnauthorizedEmail(null);
          setCustomerAuthUid(firebaseUser.uid);
          setCustomerSession((prev) =>
            prev
              ? { ...prev, uid: firebaseUser.uid, email: firebaseUser.email || prev.email, isGuest: false }
              : {
                  phone: '',
                  loggedInAt: new Date().toISOString(),
                  isGuest: false,
                  uid: firebaseUser.uid,
                  email: firebaseUser.email || '',
                  displayName: firebaseUser.displayName || '',
                  authProvider: 'email',
                }
          );
          setAuthReady(true);
          return;
        }

        const profile = await resolveOrClaimUserRole(firebaseUser);
        if (!profile) {
          // If the user already entered the Customer Portal, treat non-staff Google sign-in as a Customer Account
          if (customerSessionRef.current) {
            setActor(null);
            setUnauthorizedEmail(null);
            setCustomerAuthUid(firebaseUser.uid);
            setAuthReady(true);
            return;
          }
          setActor(null);
          setUnauthorizedEmail(firebaseUser.email || 'অজানা Gmail');
          setEmailLinkSentTo(null);
          setNeedsEmailConfirmationForLink(false);
          setAuthReady(true);
          return;
        }
        const sessionStatus = await acquireActiveSessionLock(
          firebaseUser.uid,
          firebaseUser.email || profile.email
        );
        if (sessionStatus === 'in_use') {
          setActor(null);
          setUnauthorizedEmail(null);
          setEmailLinkSentTo(null);
          setNeedsEmailConfirmationForLink(false);
          setAuthError(
            'এই Gmail অ্যাকাউন্টটি বর্তমানে অন্য একটি ডিভাইসে লগইন করা আছে। সেখান থেকে লগআউট করুন অথবা কিছুক্ষণ পর চেষ্টা করুন।'
          );
          await signOut(auth);
          setAuthReady(true);
          return;
        }
        setUnauthorizedEmail(null);
        setEmailLinkSentTo(null);
        setNeedsEmailConfirmationForLink(false);
        setCustomerSession(null);
        setActor(profile);
        await ensureInitialBusinessSettings(profile);
      } catch (err) {
        setActor(null);
        setAuthError(
          err instanceof Error
            ? err.message
            : 'অ্যাকাউন্ট যাচাই করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করুন।'
        );
      } finally {
        setAuthReady(true);
      }
    });

    const unsubPublicSettings = subscribePublicSettings(setPublicSettings, () => {});
    const unsubPaymentsCfg = subscribePaymentSettings(setPaymentSettings);
    const unsubNavCfg = subscribeNavigationSettings(setNavigationSettings);
    const unsubVouchers = subscribeVouchers(setVouchers);
    const unsubVoucherRules = subscribeVoucherRules(setVoucherRules);
    const unsubReviews = subscribeAllReviews(setProductReviews);

    return () => {
      unsub();
      unsubPublicSettings();
      unsubPaymentsCfg();
      unsubNavCfg();
      unsubVouchers();
      unsubVoucherRules();
      unsubReviews();
    };
  }, []);

  // 1b. Sync Schema.org JSON-LD with live public shop details for Google Search crawlers
  useEffect(() => {
    try {
      const originUrl = `${window.location.origin}/`;
      const schemaEl = document.getElementById('bapari-schema-jsonld');
      if (!schemaEl) return;

      const storeNode: Record<string, unknown> = {
        '@type': 'ClothingStore',
        name: settings.shopName || DEFAULT_SHOP_NAME,
        alternateName: [
          'Bapari Shop',
          'Bapari',
          'BAPARI',
        ],
        url: originUrl,
        logo: `${window.location.origin}/pwa-512x512.png?v=3`,
        image: `${window.location.origin}/og-image.png?v=3`,
        description:
          settings.shopSubtitle ||
          DEFAULT_SHOP_SUBTITLE + ' — মানসম্মত জুতা, পাঞ্জাবি ও থ্রি পিসের বিশ্বস্ত প্রতিষ্ঠান।',
        currenciesAccepted: 'BDT',
        priceRange: '৳৳',
      };
      if (settings.phone?.trim()) {
        storeNode.telephone = settings.phone.trim();
      }
      if (settings.address?.trim()) {
        storeNode.address = {
          '@type': 'PostalAddress',
          streetAddress: settings.address.trim(),
          addressCountry: 'BD',
        };
      }

      const payload = {
        '@context': 'https://schema.org',
        '@graph': [
          storeNode,
          {
            '@type': 'WebApplication',
            name: settings.shopName || DEFAULT_SHOP_NAME,
            url: originUrl,
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web, iOS, Android',
            inLanguage: ['bn', 'en'],
            description:
              'Bapari Shop-এর পূর্ণাঙ্গ বাংলা ডিজিটাল ইনভয়েস, স্টক ও বকেয়া ব্যবস্থাপনা ওয়েব অ্যাপ — জুতা, পাঞ্জাবি ও থ্রি পিস।',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'BDT',
            },
          },
        ],
      };
      schemaEl.textContent = JSON.stringify(payload);
    } catch {
      // Ignore in non-DOM contexts
    }
  }, [settings.shopName, settings.shopSubtitle, settings.address, settings.phone]);

  const actorUid = actor?.uid ?? null;
  const actorRole = actor?.role ?? null;
  const canReadPurchasePrice = canViewPurchasePrice(actor);

  // 2a. Live sync current user's role & granular permissions (e.g., viewPurchasePrice toggle by Owner)
  useEffect(() => {
    if (!actorUid) return;
    const unsub = subscribeCurrentUserRole(actorUid, (updated) => {
      if (!updated) {
        setActor(null);
        setUnauthorizedEmail(auth.currentUser?.email || 'অজানা ইমেইল');
        return;
      }
      setActor((prev) => {
        if (!prev) return updated;
        if (
          prev.role === updated.role &&
          prev.active === updated.active &&
          prev.displayName === updated.displayName &&
          Boolean(prev.permissions?.viewPurchasePrice) === Boolean(updated.permissions?.viewPurchasePrice)
        ) {
          return prev;
        }
        return updated;
      });
    });
    return () => unsub();
  }, [actorUid]);

  // 2a-bis. Keep single-device session heartbeat alive and detect displacement
  useEffect(() => {
    if (!actorUid) return;
    const unsubLock = subscribeActiveSessionLock(actorUid, () => {
      setActor(null);
      setAuthError('এই Gmail অ্যাকাউন্টটি অন্য একটি ডিভাইসে লগইন করা হয়েছে।');
      void signOut(auth);
    });
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshActiveSessionHeartbeat(actorUid);
      }
    }, SESSION_HEARTBEAT_INTERVAL_MS);
    return () => {
      unsubLock();
      window.clearInterval(intervalId);
    };
  }, [actorUid]);

  // 2b. Role-gated real-time Firestore subscriptions
  useEffect(() => {
    if (!actorUid || !actorRole) return;

    const unsubs = [
      subscribeInvoiceCounter(setNextSeqPreview),
      subscribeProducts(setProducts),
      subscribeStockMovements(setStockMovements),
      subscribeCustomers(setCustomers),
      subscribeInvoices(setInvoices),
      subscribeOrderRequests(setOrderRequests, () => {}),
      subscribeOrders(setCustomerOrdersList, () => {}),
      subscribeAdminNotifications((list) => {
        if (seenAdminNtfIdsRef.current === null) {
          seenAdminNtfIdsRef.current = new Set(list.map((n) => n.id));
        } else {
          for (const n of list) {
            if (!seenAdminNtfIdsRef.current.has(n.id)) {
              seenAdminNtfIdsRef.current.add(n.id);
              if (!n.read) {
                triggerOptionalBrowserNotification(n.title, n.message);
              }
            }
          }
        }
        setAdminNotifications(list);
      }),
    ];

    if (actorRole === 'owner') {
      unsubs.push(
        subscribePrivateSettings((priv) => {
          setPrivateSettings(priv);
          if (!pinCheckedOnBootRef.current && priv.pinEnabled && priv.pinHash) {
            pinCheckedOnBootRef.current = true;
            setIsLocked(true);
          }
        }),
        subscribeSalesProfitLedger((ledger) => setSalesProfitLedger(ledger)),
        subscribeAuthorizedUsers(setAuthorizedUsers),
        subscribeUserRoles(setUserRoles),
        subscribeAllCustomerAccounts(setAllCustomerAccounts),
        subscribeAdminAuditLogs(setAdminAuditLogs),
        subscribePurchases(setPurchases),
        subscribePurchaseCategories(setPurchaseCategories),
        subscribePurchaseExpenseTypes(setPurchaseExpenseTypes),
        subscribeOrphanedPurchaseDocuments(setOrphanedPurchaseDocs)
      );
    } else {
      setSalesProfitLedger(null);
      setAuthorizedUsers([]);
      setUserRoles([]);
      setAllCustomerAccounts([]);
      setAdminAuditLogs([]);
      setPurchases([]);
      setPurchaseCategories([]);
      setPurchaseExpenseTypes([]);
      setOrphanedPurchaseDocs([]);
      setPrivateSettings({ lastBackupAt: null, pinEnabled: false, pinHash: '' });
    }

    return () => {
      seenAdminNtfIdsRef.current = null;
      for (const u of unsubs) u();
    };
  }, [actorUid, actorRole]);

  // 2c. Purchase price (productCosts) subscription — Owner OR staff granted permissions.viewPurchasePrice
  useEffect(() => {
    if (!actorUid || !canReadPurchasePrice) {
      setProductCosts(null);
      return;
    }
    const unsub = subscribeProductCosts((costs) => setProductCosts(costs));
    return () => unsub();
  }, [actorUid, canReadPurchasePrice]);

  // 2d. Customer-only active products (works for BOTH Guest and Phone customers) & phone-scoped orders/notifications
  const hasCustomerSession = Boolean(customerSession);
  const customerPhone =
    customerSession && !customerSession.isGuest && customerSession.phone
      ? customerSession.phone
      : null;

  useEffect(() => {
    if (actorUid || !hasCustomerSession) {
      setCustomerProducts([]);
      setLoadingCustomerProducts(false);
      setCustomerProductsError('');
      return;
    }
    setLoadingCustomerProducts(true);
    setCustomerProductsError('');
    const unsubProducts = subscribeCustomerProducts(
      (list) => {
        setCustomerProducts(list);
        setLoadingCustomerProducts(false);
        setCustomerProductsError('');
      },
      (msg) => {
        setCustomerProductsError(msg);
        setLoadingCustomerProducts(false);
      }
    );
    return () => {
      unsubProducts();
    };
  }, [actorUid, hasCustomerSession]);

  useEffect(() => {
    if (actorUid || !customerPhone) {
      setCustomerOrderRequests([]);
      setCustomerPortalOrders([]);
      setCustomerNotifications([]);
      seenCustomerNtfIdsRef.current = null;
      return;
    }
    const unsubCustReq = subscribeCustomerOrderRequests(customerPhone, setCustomerOrderRequests);
    const unsubCustOrders = subscribeCustomerOrders(customerPhone, setCustomerPortalOrders);
    const unsubCustRedemptions = subscribeCustomerVoucherRedemptions(
      customerPhone,
      setCustomerVoucherRedemptions
    );
    const unsubCustNtf = subscribeCustomerNotifications(customerPhone, (list) => {
      if (seenCustomerNtfIdsRef.current === null) {
        seenCustomerNtfIdsRef.current = new Set(list.map((n) => n.id));
      } else {
        for (const n of list) {
          if (!seenCustomerNtfIdsRef.current.has(n.id)) {
            seenCustomerNtfIdsRef.current.add(n.id);
            if (!n.read) {
              triggerOptionalBrowserNotification(n.title, n.message);
            }
          }
        }
      }
      setCustomerNotifications(list);
    });
    return () => {
      unsubCustReq();
      unsubCustOrders();
      unsubCustRedemptions();
      unsubCustNtf();
    };
  }, [actorUid, customerPhone]);

  // 2d-bis. Live customer profile subscription when a Customer Account is signed in
  useEffect(() => {
    if (actorUid || !customerAuthUid) {
      setCustomerAccount(null);
      return;
    }
    const unsub = subscribeCustomerAccount(customerAuthUid, (profile) => {
      setCustomerAccount(profile);
      if (profile?.mobileNumber && !customerSessionRef.current?.phone) {
        setCustomerSession((prev) =>
          prev
            ? {
                ...prev,
                phone: profile.mobileNumber,
                isGuest: false,
                uid: profile.uid,
                email: profile.email,
                displayName: profile.fullName,
                authProvider: profile.authProvider,
              }
            : prev
        );
      }
    });
    return () => unsub();
  }, [actorUid, customerAuthUid]);

  // 2e. Automatically & idempotently finalize confirmed orders into 1 official invoice + stock deduction
  // Runs strictly inside an authorized online Admin/Staff session.
  useEffect(() => {
    if (!actor || (actor.role !== 'owner' && actor.role !== 'staff')) return;
    if (actor.role === 'owner' && productCosts === null) return;
    const uninvoiced = customerOrdersList.filter(
      (o) =>
        o.status !== 'ADMIN_CANCELLED' &&
        !o.invoiceId &&
        !o.stockShortage &&
        !finalizingOrderIdsRef.current.has(o.id)
    );
    if (uninvoiced.length === 0) return;
    for (const ord of uninvoiced) {
      finalizingOrderIdsRef.current.add(ord.id);
      finalizeConfirmedOrderWithInvoice({
        order: ord,
        settings,
        customers,
        productCosts,
        actor,
      })
        .catch(() => {})
        .finally(() => {
          finalizingOrderIdsRef.current.delete(ord.id);
        });
    }
  }, [actor, customerOrdersList, productCosts, customers, settings]);

  // 3. Auto-sync any staff-created invoices' profit entries when Owner comes online
  useEffect(() => {
    if (!actor || actor.role !== 'owner' || productCosts === null) return;
    if (invoices.some((inv) => inv.profitSynced === false)) {
      syncPendingStaffProfitLedger(invoices, productCosts, actor).catch(() => {});
    }
  }, [actor, invoices, productCosts]);

  // 4. Check if existing local IndexedDB records need 1-click Cloud migration for Owner
  useEffect(() => {
    if (!actor || actor.role !== 'owner') return;
    checkLocalMigrationCandidate(invoices)
      .then(setMigrationCandidate)
      .catch(() => {});
  }, [actor, invoices]);

  // 4b. Automatically backfill non-PII hashed loginAllowlist so existing authorizedUsers work with Gmail Magic Link login
  useEffect(() => {
    if (!actor || actor.role !== 'owner' || allowlistSyncedRef.current) return;
    if (authorizedUsers.length === 0) return;
    allowlistSyncedRef.current = true;
    syncLoginAllowlistFromAuthorizedUsers(authorizedUsers, actor).catch(() => {
      allowlistSyncedRef.current = false;
    });
  }, [actor, authorizedUsers]);

  // 5. Route guard for staff users
  const navItems = useMemo(
    () => ALL_NAV_ITEMS.filter((item) => !item.ownerOnly || actor?.role === 'owner'),
    [actor?.role]
  );

  useEffect(() => {
    if (!actor) return;
    const currentAllowed = navItems.some((item) => item.id === activeSection);
    if (!currentAllowed) {
      setActiveSection('dashboard');
    }
  }, [actor, navItems, activeSection]);

  // Exclude archived/trashed orders, invoices & sales ledger entries from all active KPIs/reports
  const activeInvoices = useMemo(() => invoices.filter((i) => !i.isArchived), [invoices]);
  const activeOrders = useMemo(
    () => customerOrdersList.filter((o) => !o.isArchived),
    [customerOrdersList]
  );
  const activeOrderRequests = useMemo(
    () => orderRequests.filter((r) => !r.isArchived),
    [orderRequests]
  );
  const activeSalesProfitLedger = useMemo(
    () => (salesProfitLedger ? salesProfitLedger.filter((l) => !l.isArchived) : null),
    [salesProfitLedger]
  );

  const customersWithStats = useMemo(
    () => computeCustomersWithStats(customers, activeInvoices),
    [customers, activeInvoices]
  );

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === selectedInvoiceId) ?? null,
    [invoices, selectedInvoiceId]
  );

  const dueCount = useMemo(
    () => activeInvoices.filter((inv) => inv.status !== 'cancelled' && inv.dueAmount > 0).length,
    [activeInvoices]
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => p.active !== false && p.stockQuantity <= p.lowStockThreshold).length,
    [products]
  );

  const pendingOrderRequestCount = useMemo(
    () => activeOrderRequests.filter((r) => r.status === 'PENDING_ADMIN_REVIEW').length,
    [activeOrderRequests]
  );

  const stockShortageOrderCount = useMemo(() => {
    const reqShort = new Set<string>();
    for (const r of activeOrderRequests) {
      if (r.stockShortage && r.status !== 'CUSTOMER_CANCELLED' && r.status !== 'ADMIN_CANCELLED') {
        reqShort.add(r.id);
      }
    }
    for (const o of activeOrders) {
      if (o.stockShortage && o.status !== 'ADMIN_CANCELLED') {
        reqShort.add(o.requestDocId);
      }
    }
    return reqShort.size;
  }, [activeOrderRequests, activeOrders]);

  const unreadAdminNotificationCount = useMemo(
    () => adminNotifications.filter((n) => !n.read).length,
    [adminNotifications]
  );

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setUnauthorizedEmail(null);
    const provider = createGoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      // On standalone domains (e.g. baparishop.vercel.app), fall back to redirect when popups are blocked (common on iPhone Safari / mobile).
      if (
        !isRunningInIframe() &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
          return;
        } catch (redirectErr) {
          const redirectCode =
            typeof redirectErr === 'object' && redirectErr !== null && 'code' in redirectErr
              ? String((redirectErr as { code: unknown }).code)
              : '';
          setAuthError(mapGoogleAuthError(redirectCode));
          throw redirectErr;
        }
      }
      setAuthError(mapGoogleAuthError(code));
      throw err;
    }
  };

  const handleConfirmEmailLink = async (normalizedGmail: string) => {
    setAuthError('');
    setVerifyingEmailLink(true);
    try {
      await signInWithEmailLink(auth, normalizedGmail, window.location.href);
      window.localStorage.removeItem('bapari_email_link_pending');
      setEmailLinkSentTo(null);
      setNeedsEmailConfirmationForLink(false);
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setAuthError('এই লগইন লিংকটির মেয়াদ শেষ বা আগেই ব্যবহৃত হয়েছে। নতুন লিংক পাঠান।');
        setNeedsEmailConfirmationForLink(false);
      } else if (code === 'auth/invalid-email') {
        setAuthError('লিংকটি যে Gmail-এ পাঠানো হয়েছিল, সঠিক সেই Gmail লিখুন।');
      } else if (code === 'auth/user-disabled') {
        setAuthError('এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। Admin-এর সঙ্গে যোগাযোগ করুন।');
      } else {
        setAuthError(
          code
            ? `Gmail যাচাই সম্পন্ন হয়নি (${code})। অনুগ্রহ করে আবার চেষ্টা করুন।`
            : 'Gmail যাচাই সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
        );
      }
      throw err;
    } finally {
      setVerifyingEmailLink(false);
    }
  };

  const handleResetEmailLoginState = () => {
    setEmailLinkSentTo(null);
    setNeedsEmailConfirmationForLink(false);
    setAuthError('');
    window.localStorage.removeItem('bapari_email_link_pending');
    if (window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  };

  const handleCustomerPhoneLogin = (normalizedPhone: string) => {
    setAuthError('');
    setUnauthorizedEmail(null);
    setCustomerSession({
      phone: normalizedPhone,
      loggedInAt: new Date().toISOString(),
      isGuest: false,
    });
  };

  const handleCustomerGuestLogin = () => {
    setAuthError('');
    setUnauthorizedEmail(null);
    setCustomerSession({
      phone: '',
      loggedInAt: new Date().toISOString(),
      isGuest: true,
    });
  };

  const handleCustomerLogout = () => {
    setCustomerSession(null);
    setCustomerProducts([]);
    setCustomerProductsError('');
  };

  const handleSignOut = async () => {
    const uidToRelease = actorUid;
    setSelectedInvoiceId(null);
    setActiveSection('dashboard');
    setCustomerSession(null);
    setEmailLinkSentTo(null);
    setNeedsEmailConfirmationForLink(false);
    setUnauthorizedEmail(null);
    setAuthError('');
    window.localStorage.removeItem('bapari_email_link_pending');
    if (uidToRelease) {
      await releaseActiveSessionLock(uidToRelease);
    }
    await signOut(auth);
  };

  const navigateTo = (section: AppSection) => {
    const allowed = navItems.some((i) => i.id === section);
    setActiveSection(allowed ? section : 'dashboard');
    if (section === 'inventory') {
      setSelectedInventoryCategory('all');
    }
    setMobileMenuOpen(false);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const openCategoryInventory = (category: MainCategory) => {
    setSelectedInventoryCategory(category);
    setActiveSection('inventory');
    setMobileMenuOpen(false);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  const handleInvoiceCreated = (invoice: Invoice) => {
    setSelectedInvoiceId(invoice.id);
    setActiveSection('invoices');
  };

  const handleAddPayments = async (
    invoiceId: string,
    entries: PaymentSubmitEntry[],
    allowAdvance: boolean
  ) => {
    if (!actor) return;
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) throw new Error('ইনভয়েস খুঁজে পাওয়া যায়নি।');
    await addCloudPayments({ invoice: target, entries, allowAdvance, actor });
  };

  const handleUpdateInvoice = async (input: {
    invoiceId: string;
    customerName: string;
    customerPhone: string;
    invoiceDate: string;
    invoiceTime: string;
    simpleTotalAmount?: number;
    simpleDescription?: string;
    items?: Array<{
      id?: string;
      productId?: string;
      productCode?: string;
      mainCategory?: MainCategory;
      description: string;
      quantity: number;
      unitPrice: number;
    }>;
    discount: number;
    notes?: string;
  }) => {
    if (!actor || actor.role !== 'owner') return;
    const target = invoices.find((i) => i.id === input.invoiceId);
    if (!target) throw new Error('ইনভয়েস খুঁজে পাওয়া যায়নি।');
    await updateCloudInvoiceDetails({
      invoice: target,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      invoiceDate: input.invoiceDate,
      invoiceTime: input.invoiceTime,
      simpleTotalAmount: input.simpleTotalAmount,
      simpleDescription: input.simpleDescription,
      items: input.items,
      discount: input.discount,
      notes: input.notes,
      products,
      productCosts: productCosts ?? [],
      ledgerEntries: salesProfitLedger ?? [],
      actor,
    });
  };

  const handleCancelInvoice = async (invoiceId: string, reason: string) => {
    if (!actor || actor.role !== 'owner') {
      throw new Error('ইনভয়েস বাতিল (VOID) করার অনুমতি শুধুমাত্র মালিকের (Owner) রয়েছে।');
    }
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) {
      throw new Error('ইনভয়েসটি খুঁজে পাওয়া যায়নি।');
    }
    await cancelCloudInvoice({
      invoice: target,
      reason,
      products,
      ledgerEntries: salesProfitLedger ?? [],
      actor,
    });
  };

  const handleSaveSettings = async (patch: Partial<BusinessSettings>) => {
    if (!actor || actor.role !== 'owner') return;
    await saveCloudSettings(patch, settings, actor);
  };

  const handleRunLocalMigration = async () => {
    if (!actor || actor.role !== 'owner') return;
    setMigrating(true);
    try {
      const count = await migrateLocalDataToCloud(invoices, actor);
      setMigrationCandidate({ hasLocalData: false, localInvoiceCount: 0, localCustomerCount: 0 });
      setMigrationNotice(`সফলভাবে ${count}টি পুরোনো ইনভয়েস ও কাস্টমার রেকর্ড ক্লাউডে সিঙ্ক হয়েছে।`);
      setTimeout(() => setMigrationNotice(''), 5000);
    } finally {
      setMigrating(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[#0D3B26] text-white flex flex-col items-center justify-center p-6">
        <div className="w-20 h-20 rounded-2xl bg-white p-2 border-2 border-[#C9A227] shadow-md flex items-center justify-center">
          <img
            src="/assets/aistudio/AK.BD_b07fe4ff.png"
            alt={settings.shopName}
            className="w-full h-full object-contain"
          />
        </div>
        <h1 className="font-display text-lg font-bold tracking-wider mt-4">{settings.shopName}</h1>
        <p className="text-xs text-[#B8D4C5] mt-1">সিস্টেম লোড হচ্ছে...</p>
      </div>
    );
  }

  if (!actor) {
    if (customerSession) {
      return (
        <CustomerPortalView
          customerSession={customerSession}
          settings={settings}
          products={customerProducts}
          loadingProducts={loadingCustomerProducts}
          productsError={customerProductsError}
          orderRequests={customerOrderRequests}
          orders={customerPortalOrders}
          notifications={customerNotifications}
          paymentSettings={paymentSettings}
          navigationSettings={navigationSettings}
          vouchers={vouchers}
          voucherRules={voucherRules}
          voucherRedemptions={customerVoucherRedemptions}
          reviews={productReviews}
          customerAccount={customerAccount}
          onCustomerAuthenticated={(profile) => {
            setCustomerAuthUid(profile.uid);
            setCustomerAccount(profile);
            setCustomerSession((prev) => ({
              phone: profile.mobileNumber || prev?.phone || '',
              loggedInAt: new Date().toISOString(),
              isGuest: false,
              uid: profile.uid,
              email: profile.email,
              displayName: profile.fullName,
              authProvider: profile.authProvider,
            }));
          }}
          onCustomerAccountUpdated={(profile) => {
            setCustomerAccount(profile);
            if (profile.mobileNumber) {
              setCustomerSession((prev) =>
                prev ? { ...prev, phone: profile.mobileNumber, isGuest: false } : prev
              );
            }
          }}
          onCustomerAccountLoggedOut={() => {
            setCustomerAuthUid(null);
            setCustomerAccount(null);
            setCustomerSession((prev) =>
              prev ? { phone: prev.phone, loggedInAt: prev.loggedInAt, isGuest: !prev.phone } : null
            );
          }}
          onReviewSaved={(saved) => {
            setProductReviews((prev) => {
              const filtered = prev.filter((r) => r.id !== saved.id);
              return [saved, ...filtered];
            });
          }}
          onMarkNotificationRead={(id) => {
            void markNotificationRead(id);
          }}
          onMarkAllNotificationsRead={() => {
            void markAllNotificationsRead(customerNotifications);
          }}
          onAttachCustomerPhone={handleCustomerPhoneLogin}
          onLogout={handleCustomerLogout}
        />
      );
    }

    return (
      <LoginView
        settings={settings}
        unauthorizedEmail={unauthorizedEmail}
        authError={authError}
        emailLinkSentTo={emailLinkSentTo}
        needsEmailConfirmationForLink={needsEmailConfirmationForLink}
        verifyingEmailLink={verifyingEmailLink}
        onCustomerPhoneLogin={handleCustomerPhoneLogin}
        onCustomerGuestLogin={handleCustomerGuestLogin}
        onGoogleSignIn={handleGoogleSignIn}
        onConfirmEmailLink={handleConfirmEmailLink}
        onResetEmailLoginState={handleResetEmailLoginState}
        onSignOut={handleSignOut}
      />
    );
  }

  if (actor.role === 'owner' && isLocked && settings.pinEnabled && settings.pinHash) {
    return (
      <PinLockScreen
        shopName={settings.shopName}
        ownerName={settings.ownerName}
        pinHash={settings.pinHash}
        onUnlock={() => setIsLocked(false)}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#F7F9F8] text-[#0F1F17] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#082819] text-white border-r border-[#145335]">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            {settings.logoDataUrl ? (
              <img
                src={settings.logoDataUrl}
                alt={settings.shopName}
                className="w-10 h-10 rounded-xl object-contain bg-white p-0.5 shrink-0"
              />
            ) : (
              <img
                src="/assets/aistudio/AK.BD_b07fe4ff.png"
                alt={settings.shopName}
                className="w-10 h-10 rounded-xl object-contain bg-white p-1 border border-[#C9A227]/60 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-wide truncate text-white">
                {settings.shopName}
              </div>
              <div className="text-[10px] tracking-wider text-[#E5C158] truncate">
                {settings.shopSubtitle}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full min-h-[42px] px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                  active
                    ? 'bg-[#0D3B26] text-[#F2D779] border border-[#C9A227]/35'
                    : 'text-[#C8DDD2] hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </span>
                {item.id === 'orders' && (pendingOrderRequestCount > 0 || stockShortageOrderCount > 0) && (
                  <span className="text-[11px] font-mono-num font-bold px-1.5 py-0.5 rounded-md bg-[#C9A227] text-[#082819] leading-none">
                    {pendingOrderRequestCount + stockShortageOrderCount}
                  </span>
                )}
                {item.id === 'due-collection' && dueCount > 0 && (
                  <span className="text-[11px] font-mono-num font-bold text-[#FCA5A5]">{dueCount}</span>
                )}
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span className="text-[11px] font-mono-num font-bold text-[#FCD34D]">{lowStockCount}!</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={() => setAdminNotificationsOpen(true)}
            className="w-full min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-between gap-2 transition"
          >
            <span className="flex items-center gap-2">
              <Bell className="w-3.5 h-3.5 text-[#F2D779]" />
              <span>নোটিফিকেশন</span>
            </span>
            {unreadAdminNotificationCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#C9A227] text-[#082819] text-[10px] font-bold font-mono-num leading-none">
                {unreadAdminNotificationCount > 99 ? '99+' : unreadAdminNotificationCount}
              </span>
            )}
          </button>
          <PWAInstallButton variant="card" />
          {actor.role === 'owner' && settings.pinEnabled && settings.pinHash && (
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              className="w-full min-h-[38px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-2"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>অ্যাপ লক করুন</span>
            </button>
          )}
          <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[#C8DDD2]">
            <div className="min-w-0">
              <div className="font-bold truncate text-white">{actor.displayName}</div>
              <div className="text-[10px] text-[#E5C158] font-bold">
                {actor.role === 'owner' ? 'OWNER / ADMIN' : 'STAFF POS'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="লগআউট"
              className="min-h-[34px] min-w-[34px] rounded-lg bg-white/10 hover:bg-rose-500/30 flex items-center justify-center text-white shrink-0"
              aria-label="লগআউট"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Viewport Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-dvh min-w-0 overflow-x-clip">
        <OfflineIndicator />

        {/* Sticky Compact Mobile/Tablet Header */}
        <header className="no-print sticky top-0 z-30 bg-[#0D3B26] text-white pt-safe border-b border-[#145335] lg:hidden">
          <div className="h-14 px-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="min-w-0 text-left"
            >
              <div className="font-display text-sm font-bold tracking-wide text-white truncate">
                {settings.shopName}
              </div>
              <div className="text-[10px] text-[#E5C158] truncate">
                {actor.displayName} ({actor.role === 'owner' ? 'মালিক' : 'স্টাফ'})
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAdminNotificationsOpen(true)}
                aria-label="নোটিফিকেশন"
                className="relative min-h-[38px] min-w-[38px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <Bell className="w-4 h-4" />
                {unreadAdminNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#C9A227] text-[#082819] text-[10px] font-bold font-mono-num flex items-center justify-center leading-none border border-[#0D3B26]">
                    {unreadAdminNotificationCount > 99 ? '99+' : unreadAdminNotificationCount}
                  </span>
                )}
              </button>
              <PWAInstallButton variant="compact" />
              {actor.role === 'owner' && settings.pinEnabled && settings.pinHash && (
                <button
                  type="button"
                  onClick={() => setIsLocked(true)}
                  className="min-h-[38px] min-w-[38px] rounded-lg bg-white/10 flex items-center justify-center text-white"
                  aria-label="লক করুন"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="no-print flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-6xl w-full mx-auto space-y-4">
          {/* Existing IndexedDB Local Migration Banner (Owner Only) */}
          {actor.role === 'owner' && migrationCandidate.hasLocalData && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong>পুরোনো ডিভাইস ডেটা পাওয়া গেছে:</strong> আপনার এই ব্রাউজারে আগে তৈরি করা{' '}
                  <strong>{migrationCandidate.localInvoiceCount}টি ইনভয়েস</strong> এবং{' '}
                  <strong>{migrationCandidate.localCustomerCount} জন কাস্টমার</strong> রয়েছে। ক্লাউডে যুক্ত করলে সব ডিভাইস থেকে দেখতে পারবেন।
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunLocalMigration}
                disabled={migrating}
                className="min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#145335] whitespace-nowrap shrink-0"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{migrating ? 'আপলোড হচ্ছে...' : 'ক্লাউডে সিঙ্ক করুন'}</span>
              </button>
            </div>
          )}

          {migrationNotice && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-xs font-semibold text-[#065F46] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{migrationNotice}</span>
            </div>
          )}

          {commerceToast && (
            <div
              className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
                commerceToast.tone === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : commerceToast.tone === 'success'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <span>{commerceToast.msg}</span>
              <button
                type="button"
                onClick={() => setCommerceToast(null)}
                className="text-current opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              invoices={activeInvoices}
              products={products}
              salesProfitLedger={activeSalesProfitLedger}
              settings={settings}
              actor={actor}
              pendingOrderRequestCount={pendingOrderRequestCount}
              stockShortageCount={stockShortageOrderCount}
              onNavigate={navigateTo}
              onOpenCategory={openCategoryInventory}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
            />
          )}

          {activeSection === 'orders' && (
            <AdminOrdersView
              orderRequests={activeOrderRequests}
              orders={activeOrders}
              products={products}
              productCosts={productCosts}
              customers={customers}
              invoices={activeInvoices}
              salesProfitLedger={activeSalesProfitLedger}
              settings={settings}
              actor={actor}
              onOpenInvoice={(invId) => setSelectedInvoiceId(invId)}
              onAddPayments={handleAddPayments}
            />
          )}

          {activeSection === 'new-invoice' && (
            <NewInvoiceView
              products={products}
              productCosts={productCosts}
              customers={customers}
              existingInvoices={activeInvoices}
              settings={settings}
              nextSeqPreview={nextSeqPreview}
              actor={actor}
              onCreated={handleInvoiceCreated}
            />
          )}

          {activeSection === 'inventory' && (
            <InventoryView
              products={products}
              productCosts={productCosts}
              stockMovements={stockMovements}
              actor={actor}
              selectedMainCategory={selectedInventoryCategory}
              onMainCategoryChange={setSelectedInventoryCategory}
            />
          )}

          {activeSection === 'purchases' && actor.role === 'owner' && (
            <PurchasesView
              purchases={purchases}
              categories={purchaseCategories}
              expenseTypes={purchaseExpenseTypes}
              orphanedDocs={orphanedPurchaseDocs}
              products={products}
              productCosts={productCosts}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'invoices' && (
            <AllInvoicesView
              invoices={activeInvoices}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
              onPrintLabel={(inv) => setLabelInvoice(inv)}
              onArchiveInvoice={
                actor.role === 'owner'
                  ? (inv) => {
                      archiveInvoicesByOwner([inv], actor)
                        .then(() => showCommerceNotice(`ইনভয়েস ${inv.invoiceNumber} Trash-এ পাঠানো হয়েছে।`, 'success'))
                        .catch((err) =>
                          showCommerceNotice(err instanceof Error ? err.message : 'Trash-এ পাঠানো যায়নি।', 'error')
                        );
                    }
                  : undefined
              }
            />
          )}

          {activeSection === 'order-archive' && actor.role === 'owner' && (
            <OrderArchiveView
              orders={customerOrdersList}
              orderRequests={orderRequests}
              invoices={invoices}
              salesProfitLedger={salesProfitLedger ?? []}
              auditLogs={adminAuditLogs}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'scheduled-discounts' && actor.role === 'owner' && (
            <ScheduledDiscountsView
              products={products}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'reviews' && actor.role === 'owner' && (
            <ReviewManagementView
              reviews={productReviews}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'payment-settings' && actor.role === 'owner' && (
            <PaymentSettingsView
              paymentSettings={paymentSettings}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'vouchers' && actor.role === 'owner' && (
            <VoucherManagementView
              vouchers={vouchers}
              voucherRules={voucherRules}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'customer-accounts' && actor.role === 'owner' && (
            <CustomerAccountsView
              accounts={allCustomerAccounts}
              orders={activeOrders}
              actor={actor}
            />
          )}

          {activeSection === 'navigation-settings' && actor.role === 'owner' && (
            <NavigationSettingsView
              navigationSettings={navigationSettings}
              actor={actor}
              onNotify={showCommerceNotice}
            />
          )}

          {activeSection === 'profit-ledger' && actor.role === 'owner' && (
            <ProfitLedgerView
              entries={activeSalesProfitLedger ?? []}
              invoices={activeInvoices}
              products={products}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
            />
          )}

          {activeSection === 'daily-report' && actor.role === 'owner' && (
            <DailyReportView
              invoices={activeInvoices}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
            />
          )}

          {activeSection === 'monthly-report' && actor.role === 'owner' && (
            <MonthlyReportView
              invoices={activeInvoices}
              settings={settings}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
            />
          )}

          {activeSection === 'customers' && (
            <CustomersView
              customers={customersWithStats}
              invoices={activeInvoices}
              actor={actor}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
            />
          )}

          {activeSection === 'due-collection' && (
            <DueCollectionView
              invoices={activeInvoices}
              isOwner={actor.role === 'owner'}
              onSelectInvoice={(inv) => setSelectedInvoiceId(inv.id)}
              onAddPayments={handleAddPayments}
            />
          )}

          {activeSection === 'staff-management' && actor.role === 'owner' && (
            <StaffManagementView
              invites={authorizedUsers}
              userRoles={userRoles}
              actor={actor}
            />
          )}

          {activeSection === 'settings' && actor.role === 'owner' && (
            <SettingsView
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onLockNow={() => setIsLocked(true)}
              onGoToBackup={navigateTo}
            />
          )}

          {activeSection === 'backup' && actor.role === 'owner' && (
            <BackupRestoreView
              settings={settings}
              invoices={invoices}
              customersRaw={customers}
              customers={customersWithStats}
              products={products}
              productCosts={productCosts ?? []}
              stockMovements={stockMovements}
              salesProfitLedger={salesProfitLedger ?? []}
              authorizedUsers={authorizedUsers}
              actor={actor}
            />
          )}
        </main>

        {/* Mobile Fixed Bottom Navigation (5 Thumb-Friendly Tabs) */}
        <nav className="no-print fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E2E8E4] pb-safe lg:hidden">
          <div className="grid grid-cols-5 h-16 items-center">
            {[
              { id: 'dashboard' as AppSection, label: 'ড্যাশবোর্ড', icon: LayoutDashboard },
              { id: 'orders' as AppSection, label: 'অর্ডার', icon: ShoppingBag },
              { id: 'new-invoice' as AppSection, label: 'নতুন বিল', icon: FilePlus2 },
              { id: 'inventory' as AppSection, label: 'পণ্য/স্টক', icon: Package },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id && !mobileMenuOpen;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTo(tab.id)}
                  className={`relative h-full flex flex-col items-center justify-center gap-0.5 transition ${
                    active ? 'text-[#0D3B26]' : 'text-[#52665C]'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
                  {tab.id === 'orders' && pendingOrderRequestCount > 0 && (
                    <span className="absolute top-1.5 right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-[#C9A227] text-[#082819] text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                      {pendingOrderRequestCount > 9 ? '9+' : pendingOrderRequestCount}
                    </span>
                  )}
                  <span className={`text-[10px] whitespace-nowrap ${active ? 'font-bold' : 'font-medium'}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition ${
                mobileMenuOpen ||
                ['purchases', 'invoices', 'due-collection', 'profit-ledger', 'daily-report', 'monthly-report', 'customers', 'staff-management', 'settings', 'backup'].includes(activeSection)
                  ? 'text-[#0D3B26]'
                  : 'text-[#52665C]'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">মেনু</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile More Menu Bottom Sheet */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 flex items-end bg-black/50 backdrop-blur-xs lg:hidden">
          <div className="w-full rounded-t-3xl bg-white p-5 pb-8 shadow-2xl border-t border-[#E2E8E4] max-h-[85dvh] overflow-y-auto pb-safe space-y-4">
            <div className="w-10 h-1.5 bg-[#CBD5E1] rounded-full mx-auto" />
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0F1F17]">{settings.shopName}</h3>
                <p className="text-xs text-[#52665C]">
                  {actor.displayName} · {actor.role === 'owner' ? 'মালিক (Owner)' : 'স্টাফ POS'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#52665C] hover:bg-[#F7F9F8]"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`min-h-[54px] p-3 rounded-2xl border text-left flex items-center gap-2.5 transition ${
                      active
                        ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                        : 'bg-[#F7F9F8] text-[#0F1F17] border-[#E2E8E4] hover:border-[#0D3B26]/40'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E5C158]' : 'text-[#0D3B26]'}`} />
                    <span className="text-xs font-bold leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <PWAInstallButton variant="card" />

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[46px] rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>অ্যাকাউন্ট লগআউট করুন</span>
            </button>
          </div>
        </div>
      )}

      {/* Admin / Staff Notification Drawer */}
      <NotificationDrawer
        open={adminNotificationsOpen}
        title="অর্ডার ও শপ নোটিফিকেশন"
        notifications={adminNotifications}
        onClose={() => setAdminNotificationsOpen(false)}
        onMarkRead={(id) => {
          void markNotificationRead(id);
        }}
        onMarkAllRead={() => {
          void markAllNotificationsRead(adminNotifications);
        }}
        onSelectNotification={(ntf) => {
          setAdminNotificationsOpen(false);
          if (ntf.requestDocId || ntf.orderId) {
            navigateTo('orders');
          }
        }}
      />

      {/* Full Invoice Preview / PDF / Share / Print / Edit / Payment Modal */}
      {selectedInvoice && (
        <InvoiceDetailModal
          key={selectedInvoice.id + selectedInvoice.updatedAt}
          invoice={selectedInvoice}
          linkedOrder={
            selectedInvoice.orderId
              ? customerOrdersList.find((o) => o.id === selectedInvoice.orderId) ?? null
              : null
          }
          settings={settings}
          actor={actor}
          onClose={() => setSelectedInvoiceId(null)}
          onAddPayments={handleAddPayments}
          onUpdateInvoice={handleUpdateInvoice}
          onCancelInvoice={handleCancelInvoice}
        />
      )}

      {/* Quick Courier Shipping Label Print Modal (from All Invoices) */}
      {labelInvoice && (
        <CourierLabelModal
          data={buildLabelDataFromInvoice({
            invoice: labelInvoice,
            order: labelInvoice.orderId
              ? customerOrdersList.find((o) => o.id === labelInvoice.orderId) ?? null
              : null,
            shopName: settings.shopName,
            shopPhone: settings.phone,
            shopAddress: settings.address,
            logoUrl: settings.logoDataUrl,
          })}
          onClose={() => setLabelInvoice(null)}
          onSaveMeta={async (meta) => {
            await saveCourierMeta({
              invoiceId: labelInvoice.id,
              orderId: labelInvoice.orderId || undefined,
              provider: meta.provider,
              instructions: meta.instructions,
              consignmentId: meta.consignmentId,
              trackingCode: meta.trackingCode,
              actor,
            });
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
