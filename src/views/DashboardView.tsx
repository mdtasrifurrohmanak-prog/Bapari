import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  Package,
  Settings as SettingsIcon,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import { AdminLanguageSelector } from '../components/AdminLanguageSelector';
import { CategoryStrip } from '../components/CategoryStrip';
import { useLanguage } from '../i18n/languageContext';
import type {
  AppSection,
  BusinessSettings,
  Invoice,
  MainCategory,
  Product,
  SalesProfitLedgerEntry,
  StoreCategory,
  UserRoleProfile,
} from '../types/business';
import { getCategoryMeta, inferMainCategory, isValidMainCategory } from '../utils/categories';
import {
  formatBanglaDate,
  formatDhakaTimeLocalized,
  formatEnglishDate,
  getDhakaDateString,
} from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';

interface DashboardViewProps {
  invoices: Invoice[];
  products: Product[];
  storeCategories?: StoreCategory[];
  salesProfitLedger: SalesProfitLedgerEntry[] | null;
  settings: BusinessSettings;
  actor: UserRoleProfile;
  pendingOrderRequestCount?: number;
  stockShortageCount?: number;
  onNavigate: (section: AppSection) => void;
  onOpenCategory: (category: MainCategory) => void;
  onSelectInvoice: (invoice: Invoice) => void;
}

interface QuickActionItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  primary?: boolean;
  iconBgClass?: string;
  iconColorClass?: string;
  badgeCount?: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  invoices,
  products,
  storeCategories = [],
  settings,
  actor,
  pendingOrderRequestCount = 0,
  stockShortageCount = 0,
  onNavigate,
  onOpenCategory,
  onSelectInvoice,
}) => {
  const { lang } = useLanguage();
  const isOwner = actor.role === 'owner';
  const [lowStockModalOpen, setLowStockModalOpen] = useState(false);
  const [recentInvoicesModalOpen, setRecentInvoicesModalOpen] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Live Bangladesh time (Asia/Dhaka, UTC+6) aligned accurately to every minute boundary
  useEffect(() => {
    let intervalId: number | null = null;
    const syncNow = () => setNow(new Date());
    const msUntilNextMinute = Math.max(
      250,
      (60 - new Date().getSeconds()) * 1000 - new Date().getMilliseconds()
    );
    const timeoutId = window.setTimeout(() => {
      syncNow();
      intervalId = window.setInterval(syncNow, 60_000);
    }, msUntilNextMinute);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const today = getDhakaDateString(now);
  const formattedTodayDate =
    lang === 'en' ? formatEnglishDate(today) : formatBanglaDate(today);
  const formattedLiveTime = formatDhakaTimeLocalized(now, lang);

  // Active low-stock products sorted with out-of-stock items first
  const lowStockProducts = products
    .filter((p) => p.active !== false && p.stockQuantity <= p.lowStockThreshold)
    .sort((a, b) => a.stockQuantity - b.stockQuantity);

  const recentInvoices = invoices.slice(0, 15);

  useEffect(() => {
    if (!lowStockModalOpen && !recentInvoicesModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLowStockModalOpen(false);
        setRecentInvoicesModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lowStockModalOpen, recentInvoicesModalOpen]);

  const roleDisplayBn = isOwner ? 'মালিক · OWNER / ADMIN' : 'স্টাফ · STAFF';

  // Strictly 2-column Quick Actions layout (3 rows for Owner, 2 rows for Staff respecting ownerOnly permissions)
  const quickActions: QuickActionItem[] = [
    {
      id: 'new-invoice',
      label: 'নতুন ইনভয়েস',
      icon: FilePlus2,
      primary: true,
    },
    {
      id: 'orders',
      label: lang === 'en' ? 'Orders' : 'অর্ডার',
      icon: ShoppingBag,
      iconBgClass: pendingOrderRequestCount > 0 ? 'bg-amber-50' : 'bg-[#F0F4F1]',
      iconColorClass: pendingOrderRequestCount > 0 ? 'text-amber-700' : 'text-[#0D3B26]',
      badgeCount: pendingOrderRequestCount > 0 ? pendingOrderRequestCount : undefined,
    },
    {
      id: 'inventory',
      label: 'পণ্য ও স্টক',
      icon: Package,
      iconBgClass: 'bg-[#F0F4F1]',
      iconColorClass: 'text-[#0D3B26]',
    },
    {
      id: 'due-collection',
      label: 'বকেয়া আদায়',
      icon: Wallet,
      iconBgClass: 'bg-amber-50',
      iconColorClass: 'text-[#B45309]',
    },
    ...(isOwner
      ? [
          {
            id: 'daily-report' as AppSection,
            label: 'দৈনিক রিপোর্ট',
            icon: CalendarDays,
            iconBgClass: 'bg-[#F0F4F1]',
            iconColorClass: 'text-[#0D3B26]',
          },
          {
            id: 'settings' as AppSection,
            label: 'সেটিংস',
            icon: SettingsIcon,
            iconBgClass: 'bg-[#F0F4F1]',
            iconColorClass: 'text-[#0D3B26]',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* 1. TOP HEADER AND PERSONALIZED WELCOME SECTION */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0D3B26] to-[#082819] text-white p-4 sm:p-6 border border-[#145335]">
        <div className="flex items-center gap-3.5 sm:gap-4">
          {settings.logoDataUrl ? (
            <img
              src={settings.logoDataUrl}
              alt={settings.shopName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain bg-white p-1 border border-[#C9A227]/60 shrink-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => isOwner && onNavigate('settings')}
              disabled={!isOwner}
              aria-label={isOwner ? 'দোকানের লোগো সেট করুন' : settings.shopName}
              className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white p-1.5 border border-[#C9A227]/60 flex items-center justify-center shrink-0 ${
                isOwner ? 'hover:opacity-95 cursor-pointer' : 'cursor-default'
              }`}
            >
              <img
                src="/assets/aistudio/AK.BD_b07fe4ff.png"
                alt={settings.shopName}
                className="w-full h-full object-contain"
              />
            </button>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <h1 className="font-display text-base sm:text-xl font-bold tracking-wide text-white truncate">
                  {settings.shopName}
                </h1>
                <span aria-hidden="true" className="text-[#C9A227]/70 text-xs">
                  ·
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-[#F2D779] tracking-wide">
                  {roleDisplayBn}
                </span>
              </div>

              {/* Desktop Language Selector in Dashboard Header right side */}
              <div className="hidden lg:flex items-center shrink-0">
                <AdminLanguageSelector variant="header" />
              </div>
            </div>

            <p className="text-base sm:text-lg font-bold text-white mt-1 leading-snug">
              স্বাগতম, {actor.displayName}
            </p>

            <p className="text-xs text-[#C8DDD2] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {isOwner
                  ? 'আপনার দোকানের সকল কার্যক্রম ও হিসাব পরিচালনা করুন'
                  : 'দ্রুত ইনভয়েস তৈরি, স্টক দেখা ও পেমেন্ট গ্রহণ করুন'}
              </span>
              <span aria-hidden="true">·</span>
              <span
                data-no-translate="true"
                className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#E5C158] font-medium"
              >
                <span>{formattedTodayDate}</span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-[#E5C158] shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">{formattedLiveTime}</span>
                </span>
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Live Incoming Order Request / Stock Shortage Alert Banner */}
      {(pendingOrderRequestCount > 0 || stockShortageCount > 0) && (
        <div
          className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            stockShortageCount > 0
              ? 'bg-rose-50 border-rose-200'
              : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs">
            <ShoppingBag
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                stockShortageCount > 0 ? 'text-rose-700' : 'text-amber-700'
              }`}
            />
            <div className={stockShortageCount > 0 ? 'text-rose-950' : 'text-amber-950'}>
              {pendingOrderRequestCount > 0 && (
                <div>
                  <strong>নতুন অর্ডার রিকোয়েস্ট এসেছে।</strong> বর্তমানে{' '}
                  <strong>{pendingOrderRequestCount}টি</strong> রিকোয়েস্ট চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণের অপেক্ষায় রয়েছে।
                </div>
              )}
              {stockShortageCount > 0 && (
                <div className={pendingOrderRequestCount > 0 ? 'mt-0.5' : ''}>
                  <strong>স্টক সংকট অ্যালার্ট:</strong> {stockShortageCount}টি অর্ডারে পর্যাপ্ত স্টক নেই।
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className={`min-h-[40px] px-4 rounded-xl text-white text-xs font-bold whitespace-nowrap shrink-0 transition ${
              stockShortageCount > 0
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-[#0D3B26] hover:bg-[#145335]'
            }`}
          >
            অর্ডার দেখুন
          </button>
        </div>
      )}

      {/* 2. COMPACT ONE-LINE THREE CATEGORIES (Shoes | Panjabi | Three Piece) */}
      <section aria-label="প্রধান ক্যাটাগরিসমূহ" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-bold text-[#0F1F17]">ক্যাটাগরি</h2>
          <span className="text-[11px] font-medium text-[#52665C]">যেকোনোটি নির্বাচন করুন</span>
        </div>
        <CategoryStrip
          categories={storeCategories}
          onSelect={(cat) => {
            if (isValidMainCategory(cat.id)) {
              onOpenCategory(cat.id);
            } else {
              onNavigate('inventory');
            }
          }}
        />
      </section>

      {/* 3. QUICK ACTIONS — Uniform 2-Column Grid */}
      <section aria-label="Quick Actions" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-bold text-[#0F1F17]">Quick Actions</h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            if (action.primary) {
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => onNavigate(action.id)}
                  className="h-[84px] sm:h-[88px] px-3.5 sm:px-4 rounded-2xl bg-[#0D3B26] text-white border border-[#145335] hover:bg-[#145335] shadow-xs text-left flex items-center gap-3 transition active:scale-[0.98] cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-white/10 border border-[#C9A227]/35 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-[#E5C158]" />
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                    {action.label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onNavigate(action.id)}
                className="relative h-[84px] sm:h-[88px] px-3.5 sm:px-4 rounded-2xl bg-white border border-[#DCE5DF] hover:border-[#0D3B26]/45 shadow-xs text-left flex items-center gap-3 transition active:scale-[0.98] cursor-pointer"
              >
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    action.iconBgClass || 'bg-[#F0F4F1]'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${action.iconColorClass || 'text-[#0D3B26]'}`} />
                </span>
                <span
                  data-no-translate={action.id === 'orders' ? 'true' : undefined}
                  className="min-w-0 flex-1 text-xs sm:text-sm font-bold text-[#0F1F17] leading-snug line-clamp-2"
                >
                  {action.label}
                </span>
                {action.badgeCount !== undefined && action.badgeCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-600 text-white text-[10px] font-bold font-mono-num flex items-center justify-center shrink-0">
                    {action.badgeCount > 99 ? '99+' : action.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. COMPACT STOCK NOTIFICATION (Shown only when stock is low) */}
      {lowStockProducts.length > 0 && (
        <button
          type="button"
          onClick={() => setLowStockModalOpen(true)}
          className="w-full min-h-[48px] px-3.5 sm:px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100/70 hover:border-amber-300 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="text-xs font-semibold text-amber-950 truncate">
              {lowStockProducts.length === 1
                ? `কম স্টক: ${lowStockProducts[0].name} (${lowStockProducts[0].stockQuantity}টি বাকি)`
                : `কম স্টক সতর্কতা: ${lowStockProducts.length}টি পণ্যের স্টক কম`}
            </span>
          </div>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-800 shrink-0">
            দেখুন
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* 5. COMPACT RECENT INVOICES OPTION */}
      <button
        type="button"
        onClick={() => setRecentInvoicesModalOpen(true)}
        className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-white border border-[#DCE5DF] hover:border-[#0D3B26]/45 shadow-xs text-left flex items-center justify-between gap-3 transition active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#F0F4F1] text-[#0D3B26] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#0F1F17] truncate">সাম্প্রতিক ইনভয়েস</div>
            <div className="text-[11px] text-[#52665C] truncate">
              {invoices.length > 0
                ? `${invoices.length}টি ইনভয়েসের তালিকা ও বিস্তারিত দেখুন`
                : 'এখনও কোনো ইনভয়েস তৈরি হয়নি'}
            </div>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-[#52665C] shrink-0" />
      </button>

      {/* Low Stock Products Modal */}
      {lowStockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="কম স্টকের পণ্য তালিকা"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLowStockModalOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[82dvh] bg-white rounded-2xl border border-[#DCE5DF] shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#E2E8E4] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <h3 className="text-sm font-bold text-[#0F1F17] truncate">
                  কম স্টকের পণ্য ({lowStockProducts.length}টি)
                </h3>
              </div>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setLowStockModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#F0F4F1] text-[#52665C] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-[#F1F5F3] flex-1">
              {lowStockProducts.map((p) => {
                const catMeta = getCategoryMeta(inferMainCategory(p));
                const isOut = p.stockQuantity <= 0;
                return (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#0F1F17] truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-[#52665C] mt-0.5 truncate">
                        <span className="font-mono-num font-semibold text-[#0D3B26]">{p.code}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{catMeta.labelBn}</span>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 font-mono-num ${
                        isOut
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {isOut ? 'শেষ (0)' : `স্টক ${p.stockQuantity}`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="px-4 py-3 border-t border-[#E2E8E4] bg-[#F7F9F8] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLowStockModalOpen(false)}
                className="min-h-[38px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-xs font-semibold text-[#0F1F17] hover:bg-[#F0F4F1] cursor-pointer"
              >
                বন্ধ করুন
              </button>
              <button
                type="button"
                onClick={() => {
                  setLowStockModalOpen(false);
                  onNavigate('inventory');
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>পণ্য ও স্টক খুলুন</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Invoices Modal */}
      {recentInvoicesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="সাম্প্রতিক ইনভয়েস তালিকা"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecentInvoicesModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg max-h-[82dvh] bg-white rounded-2xl border border-[#DCE5DF] shadow-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#E2E8E4] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-[#0D3B26] shrink-0" />
                <h3 className="text-sm font-bold text-[#0F1F17] truncate">
                  সাম্প্রতিক ইনভয়েসসমূহ
                </h3>
              </div>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setRecentInvoicesModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-[#F0F4F1] text-[#52665C] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recentInvoices.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#0F1F17]">এখনও কোনো ইনভয়েস তৈরি হয়নি</p>
                <p className="text-xs text-[#52665C]">
                  আপনার দোকানের প্রথম বিক্রয় ইনভয়েস তৈরি করে হিসাব শুরু করুন।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRecentInvoicesModalOpen(false);
                    onNavigate('new-invoice');
                  }}
                  className="mt-2 min-h-[40px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335] cursor-pointer"
                >
                  নতুন ইনভয়েস তৈরি করুন
                </button>
              </div>
            ) : (
              <div className="overflow-y-auto divide-y divide-[#F1F5F3] flex-1">
                {recentInvoices.map((inv) => {
                  const statusText =
                    inv.status === 'paid'
                      ? 'PAID'
                      : inv.status === 'partial'
                      ? 'PARTIAL'
                      : inv.status === 'unpaid'
                      ? 'UNPAID'
                      : 'CANCELLED';
                  const statusClass =
                    inv.status === 'paid'
                      ? 'text-[#15803D]'
                      : inv.status === 'partial'
                      ? 'text-[#B45309]'
                      : inv.status === 'unpaid'
                      ? 'text-[#B91C1C]'
                      : 'text-slate-500 line-through';

                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => {
                        setRecentInvoicesModalOpen(false);
                        onSelectInvoice(inv);
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-[#F7F9F8] transition flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-[#0F1F17] truncate">
                          {inv.customerName}
                        </div>
                        <div className="text-[11px] text-[#52665C] mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono-num font-semibold text-[#0D3B26]">
                            {inv.invoiceNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBanglaDate(inv.invoiceDate)}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-bold ${statusClass}`}>{statusText}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs sm:text-sm font-bold tabular-nums ${
                            inv.status === 'cancelled'
                              ? 'text-slate-400 line-through'
                              : 'text-[#0F1F17]'
                          }`}
                        >
                          {formatBDT(inv.grandTotal)}
                        </div>
                        {inv.dueAmount > 0 && inv.status !== 'cancelled' && (
                          <div className="text-[10px] font-semibold text-[#B91C1C] tabular-nums">
                            বকেয়া {formatBDT(inv.dueAmount)}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {invoices.length > 0 && (
              <div className="px-4 py-3 border-t border-[#E2E8E4] bg-[#F7F9F8] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRecentInvoicesModalOpen(false)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-xs font-semibold text-[#0F1F17] hover:bg-[#F0F4F1] cursor-pointer"
                >
                  বন্ধ করুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecentInvoicesModalOpen(false);
                    onNavigate('invoices');
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>সব ইনভয়েস দেখুন</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
