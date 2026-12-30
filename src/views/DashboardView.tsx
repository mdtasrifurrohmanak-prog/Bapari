import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  FilePlus2,
  FileText,
  HardDrive,
  Package,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Star,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { CategoryStrip } from '../components/CategoryStrip';
import { toggleCloudProductFeatured } from '../firebase/cloudStore';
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
import { formatBanglaDate, getDhakaDateString, getDhakaMonthYear } from '../utils/dhakaTime';
import { formatBDT, roundMoney } from '../utils/money';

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
  sublabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  primary?: boolean;
  iconColorClass?: string;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  invoices,
  products,
  storeCategories = [],
  salesProfitLedger,
  settings,
  actor,
  pendingOrderRequestCount = 0,
  stockShortageCount = 0,
  onNavigate,
  onOpenCategory,
  onSelectInvoice,
}) => {
  const isOwner = actor.role === 'owner';
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [starringId, setStarringId] = useState<string | null>(null);
  const [starError, setStarError] = useState('');

  const today = getDhakaDateString();
  const { year: currentYear, month: currentMonth } = getDhakaMonthYear();
  const currentMonthPrefix = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;

  // Preserved invoice & profit calculations (unchanged)
  const activeInvoices = invoices.filter((inv) => inv.status !== 'cancelled');
  const todayInvoices = activeInvoices.filter((inv) => inv.invoiceDate === today);

  const todayTotalSales = roundMoney(todayInvoices.reduce((s, inv) => s + inv.grandTotal, 0));
  const todayDueAmount = roundMoney(todayInvoices.reduce((s, inv) => s + inv.dueAmount, 0));

  const todayReceivedPayments = roundMoney(
    activeInvoices.reduce((sum, inv) => {
      const paidToday = inv.payments
        .filter((p) => p.paymentDate === today)
        .reduce((pSum, p) => pSum + p.amount, 0);
      return sum + paidToday;
    }, 0)
  );

  const monthInvoices = activeInvoices.filter((inv) => inv.invoiceDate.startsWith(currentMonthPrefix));
  const currentMonthSales = roundMoney(monthInvoices.reduce((s, inv) => s + inv.grandTotal, 0));
  const totalOutstandingDue = roundMoney(activeInvoices.reduce((s, inv) => s + inv.dueAmount, 0));

  // Strictly Owner-only profit calculations
  const activeLedger = (salesProfitLedger ?? []).filter((e) => e.status === 'active');
  const todayGrossProfit = isOwner
    ? roundMoney(
        activeLedger
          .filter((e) => e.saleDate === today)
          .reduce((s, e) => s + e.grossProfit, 0) -
          todayInvoices.reduce((s, i) => s + i.discount, 0)
      )
    : 0;
  const monthGrossProfit = isOwner
    ? roundMoney(
        activeLedger
          .filter((e) => e.saleDate.startsWith(currentMonthPrefix))
          .reduce((s, e) => s + e.grossProfit, 0) -
          monthInvoices.reduce((s, i) => s + i.discount, 0)
      )
    : 0;

  const lowStockProducts = products.filter(
    (p) => p.active !== false && p.stockQuantity <= p.lowStockThreshold
  );
  const dueInvoiceCount = activeInvoices.filter((i) => i.dueAmount > 0).length;
  const recentInvoices = invoices.slice(0, 6);

  // Per-category real-time active product counts
  const categoryCounts = useMemo(() => {
    const counts: Record<MainCategory, number> = { shoes: 0, panjabi: 0, 'three-piece': 0 };
    for (const p of products) {
      if (p.active === false) continue;
      counts[inferMainCategory(p)] += 1;
    }
    return counts;
  }, [products]);

  // ONLY products explicitly starred by the Owner (across all 3 categories)
  const featuredProducts = useMemo(
    () =>
      products
        .filter((p) => p.active !== false && p.isFeatured === true)
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [products]
  );

  const handleToggleFeatured = async (p: Product) => {
    if (!isOwner || starringId === p.id) return;
    setStarError('');
    setStarringId(p.id);
    try {
      await toggleCloudProductFeatured(p.id, !(p.isFeatured === true), actor);
    } catch (err) {
      setStarError(err instanceof Error ? err.message : 'Star পরিবর্তন করা যায়নি।');
    } finally {
      setStarringId(null);
    }
  };

  const roleDisplayBn = isOwner ? 'মালিক · OWNER / ADMIN' : 'স্টাফ · STAFF';

  const quickActions: QuickActionItem[] = [
    {
      id: 'new-invoice',
      label: 'নতুন ইনভয়েস',
      sublabel: 'বিক্রয় ও বিল তৈরি',
      icon: FilePlus2,
      primary: true,
    },
    {
      id: 'orders',
      label: 'অর্ডার রিকোয়েস্ট',
      sublabel:
        pendingOrderRequestCount > 0
          ? `${pendingOrderRequestCount}টি নতুন রিকোয়েস্ট`
          : 'অনলাইন অর্ডার ও দাম নির্ধারণ',
      icon: ShoppingBag,
      iconColorClass: pendingOrderRequestCount > 0 ? 'text-amber-700' : 'text-[#0D3B26]',
    },
    {
      id: 'invoices',
      label: 'সব ইনভয়েস',
      sublabel: `${activeInvoices.length}টি সক্রিয় বিল`,
      icon: FileText,
    },
    {
      id: 'inventory',
      label: 'পণ্য ও স্টক',
      sublabel:
        lowStockProducts.length > 0
          ? `${products.length}টি পণ্য · ${lowStockProducts.length} কম স্টক`
          : `${products.length}টি পণ্য`,
      icon: Package,
    },
    {
      id: 'customers',
      label: 'কাস্টমার তালিকা',
      sublabel: 'হিসাব ও তথ্য',
      icon: Users,
    },
    {
      id: 'due-collection',
      label: 'বকেয়া আদায়',
      sublabel: dueInvoiceCount > 0 ? `${dueInvoiceCount}টি বিলে বাকি` : 'বাকি নেই',
      icon: Wallet,
      iconColorClass: 'text-[#B45309]',
    },
    ...(isOwner
      ? [
          {
            id: 'profit-ledger' as AppSection,
            label: 'লাভ-ক্ষতি খতিয়ান',
            sublabel: 'বিক্রয় ও মুনাফা',
            icon: BarChart3,
          },
          {
            id: 'daily-report' as AppSection,
            label: 'দৈনিক রিপোর্ট',
            sublabel: 'আজকের হিসাব',
            icon: CalendarDays,
          },
          {
            id: 'monthly-report' as AppSection,
            label: 'মাসিক রিপোর্ট',
            sublabel: 'মাসভিত্তিক হিসাব',
            icon: CalendarRange,
          },
          {
            id: 'staff-management' as AppSection,
            label: 'Staff & Access',
            sublabel: 'স্টাফ ও অ্যাক্সেস নিয়ন্ত্রণ',
            icon: ShieldCheck,
            iconColorClass: 'text-[#9A7815]',
          },
          {
            id: 'settings' as AppSection,
            label: 'সেটিংস',
            sublabel: 'দোকান ও লোগো',
            icon: SettingsIcon,
          },
          {
            id: 'backup' as AppSection,
            label: 'ব্যাকআপ ও রিস্টোর',
            sublabel: 'ডেটা সংরক্ষণ',
            icon: HardDrive,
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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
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

            <p className="text-base sm:text-lg font-bold text-white mt-1 leading-snug">
              স্বাগতম, {actor.displayName}
            </p>

            <p className="text-xs text-[#C8DDD2] mt-0.5 flex flex-wrap items-center gap-x-2">
              <span>
                {isOwner
                  ? 'আপনার দোকানের সকল কার্যক্রম ও হিসাব পরিচালনা করুন'
                  : 'দ্রুত ইনভয়েস তৈরি, স্টক দেখা ও পেমেন্ট গ্রহণ করুন'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#E5C158]">{formatBanglaDate(today)}</span>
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

      {/* 3. FEATURED PRODUCTS (ONLY Owner-Starred Products in 2 Columns) */}
      <section aria-label="Featured Products" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Star className="w-4 h-4 text-[#C9A227] fill-[#C9A227]" />
            <h2 className="text-sm font-bold text-[#0F1F17]">
              Featured Products{' '}
              <span className="font-mono-num text-xs text-[#52665C]">
                ({featuredProducts.length})
              </span>
            </h2>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#0D3B26] inline-flex items-center gap-1 hover:underline"
            >
              <span>সব পণ্য ও Star</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {starError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
            {starError}
          </div>
        )}

        {featuredProducts.length === 0 ? (
          <div className="rounded-2xl bg-white border border-dashed border-[#CBD5E1] p-5 text-center space-y-2">
            <Star className="w-6 h-6 text-[#C9A227]/70 mx-auto" />
            <p className="text-xs font-semibold text-[#0F1F17]">
              {isOwner
                ? 'এখনও কোনো প্রোডাক্টে Star দেওয়া হয়নি'
                : 'মালিক এখনও কোনো Featured প্রোডাক্ট নির্বাচন করেননি'}
            </p>
            {isOwner && (
              <>
                <p className="text-[11px] text-[#52665C]">
                  জুতা, পাঞ্জাবি বা থ্রি পিসের যেকোনো পণ্যে Star আইকনে ট্যাপ করলে সেটি এখানে দেখাবে।
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="mt-1 min-h-[36px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335]"
                >
                  পণ্য তালিকায় গিয়ে Star দিন
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {featuredProducts.map((p) => {
              const catMeta = getCategoryMeta(inferMainCategory(p));
              const isOut = p.stockQuantity <= 0;
              const isLow = !isOut && p.stockQuantity <= p.lowStockThreshold;
              const isStarring = starringId === p.id;
              return (
                <article
                  key={p.id}
                  onClick={() => onOpenCategory(catMeta.id)}
                  className="group relative bg-white rounded-2xl border border-[#DCE5DF] overflow-hidden flex flex-col cursor-pointer hover:border-[#C9A227]/80 hover:shadow-sm transition active:scale-[0.99]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[#F3F5F4] border-b border-[#EEF2EF] overflow-hidden flex items-center justify-center">
                    {p.imageDataUrl ? (
                      <img
                        src={p.imageDataUrl}
                        alt={p.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Package className="w-8 h-8 text-[#94A3B8]" />
                    )}

                    <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded-md bg-[#082819]/85 backdrop-blur-xs text-[10px] font-bold text-[#F2D779]">
                      {catMeta.labelBn}
                    </span>

                    {isOwner && (
                      <button
                        type="button"
                        disabled={isStarring}
                        aria-label="Featured থেকে সরান"
                        title="Featured থেকে সরান"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleFeatured(p);
                        }}
                        className="absolute right-1.5 top-1.5 w-8 h-8 rounded-full bg-white/95 border border-[#C9A227]/60 shadow-xs flex items-center justify-center hover:scale-105 active:scale-95 transition disabled:opacity-60"
                      >
                        <Star className="w-4 h-4 text-[#C9A227] fill-[#C9A227]" />
                      </button>
                    )}
                  </div>

                  <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5">
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-xs sm:text-sm font-bold text-[#0F1F17] leading-snug line-clamp-2">
                        {p.name}
                      </h3>
                      <div className="text-[10px] sm:text-[11px] text-[#52665C] truncate">
                        <span className="font-mono-num font-semibold text-[#0D3B26]">{p.code}</span>
                        {p.size ? ` · সাইজ: ${p.size}` : ''}
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-[#F1F5F3] flex items-center justify-between gap-1 text-[11px] tabular-nums">
                      {p.sellingPrice !== undefined && p.sellingPrice > 0 ? (
                        <span className="font-bold text-[#0D3B26] truncate">
                          {formatBDT(p.sellingPrice)}
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-[#64748B]">মূল্য নির্ধারিত নয়</span>
                      )}
                      <span
                        className={`text-[10px] font-bold shrink-0 ${
                          isOut
                            ? 'text-rose-700'
                            : isLow
                              ? 'text-amber-700'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {isOut ? 'শেষ' : `স্টক ${p.stockQuantity}`}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. QUICK ACTIONS IMMEDIATELY AFTER CATEGORIES */}
      <section aria-label="দ্রুত কার্যক্রম">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-sm font-bold text-[#0F1F17]">দ্রুত কার্যক্রম</h2>
          <span className="text-[11px] font-medium text-[#52665C]">{settings.shopSubtitle}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            if (action.primary) {
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => onNavigate(action.id)}
                  className="col-span-2 sm:col-span-1 min-h-[76px] p-3.5 rounded-2xl bg-[#0D3B26] text-white border border-[#145335] hover:bg-[#145335] text-left flex flex-col justify-between transition active:scale-[0.98]"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <Icon className="w-5 h-5 text-[#E5C158]" />
                    <ArrowRight className="w-4 h-4 text-[#C8DDD2]" />
                  </div>
                  <div className="mt-2">
                    <div className="text-sm font-bold text-white leading-tight">{action.label}</div>
                    {action.sublabel && (
                      <div className="text-[11px] text-[#C8DDD2] mt-0.5">{action.sublabel}</div>
                    )}
                  </div>
                </button>
              );
            }

            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onNavigate(action.id)}
                className="min-h-[76px] p-3.5 rounded-2xl bg-white border border-[#E2E8E4] hover:border-[#0D3B26]/45 text-left flex flex-col justify-between transition active:scale-[0.98]"
              >
                <Icon className={`w-5 h-5 ${action.iconColorClass || 'text-[#0D3B26]'}`} />
                <div className="mt-2 min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[#0F1F17] leading-tight truncate">
                    {action.label}
                  </div>
                  {action.sublabel && (
                    <div className="text-[11px] text-[#52665C] mt-0.5 truncate">
                      {action.sublabel}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Low Stock Alert Strip */}
      {lowStockProducts.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950">
              <strong>কম স্টক সতর্কতা:</strong> বর্তমানে{' '}
              <strong>{lowStockProducts.length}টি পণ্যের</strong> স্টক কম বা শেষ হয়ে গেছে (
              {lowStockProducts
                .slice(0, 3)
                .map((p) => `${p.name} [${p.stockQuantity}]`)
                .join(', ')}
              {lowStockProducts.length > 3 ? '...' : ''})।
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="min-h-[40px] px-4 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            স্টক দেখুন
          </button>
        </div>
      )}

      {/* Recent Invoices */}
      <section className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E2E8E4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#0D3B26]" />
            <h2 className="text-sm font-bold text-[#0F1F17]">সাম্প্রতিক ইনভয়েসসমূহ</h2>
          </div>
          {invoices.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-semibold text-[#0D3B26] inline-flex items-center gap-1 hover:underline"
            >
              <span>সব দেখুন</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentInvoices.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-sm font-medium text-[#0F1F17]">এখনও কোনো ইনভয়েস তৈরি হয়নি</p>
            <p className="text-xs text-[#52665C] mt-1">
              আপনার দোকানের প্রথম বিক্রয় ইনভয়েস তৈরি করে হিসাব শুরু করুন।
            </p>
            <button
              type="button"
              onClick={() => onNavigate('new-invoice')}
              className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#0D3B26] text-white text-xs font-semibold hover:bg-[#145335]"
            >
              প্রথম ইনভয়েস তৈরি করুন
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F3]">
            {recentInvoices.map((inv) => {
              const statusText =
                inv.status === 'paid'
                  ? '✓ PAID'
                  : inv.status === 'partial'
                  ? 'PARTIAL PAID'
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
                  onClick={() => onSelectInvoice(inv)}
                  className="w-full px-4 sm:px-5 py-3 text-left hover:bg-[#F7F9F8] transition flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0F1F17] truncate">{inv.customerName}</div>
                    <div className="text-xs text-[#52665C] mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono-num font-semibold text-[#0D3B26]">{inv.invoiceNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBanglaDate(inv.invoiceDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-bold ${statusClass}`}>{statusText}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        inv.status === 'cancelled' ? 'text-slate-400 line-through' : 'text-[#0F1F17]'
                      }`}
                    >
                      {formatBDT(inv.grandTotal)}
                    </div>
                    {inv.status === 'cancelled' ? (
                      <div className="text-[11px] font-semibold text-slate-500">হিসাব বহির্ভূত</div>
                    ) : (
                      inv.dueAmount > 0 && (
                        <div className="text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                          বকেয়া {formatBDT(inv.dueAmount)}
                        </div>
                      )
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3 & 4. COLLAPSIBLE BUSINESS SUMMARY AT THE BOTTOM (Collapsed by Default) */}
      <section className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden">
        <button
          type="button"
          onClick={() => setSummaryExpanded((prev) => !prev)}
          aria-expanded={summaryExpanded}
          className="w-full min-h-[54px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFB] active:bg-[#F2F6F4] transition"
        >
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0D3B26]">
              দৈনন্দিন ব্যবসার হিসাব
            </h2>
            <p className="text-[11px] text-[#52665C] mt-0.5">
              {summaryExpanded
                ? 'সংক্ষিপ্ত করতে আবার ট্যাপ করুন'
                : isOwner
                ? 'আজকের বিক্রয়, আদায়, লাভ, মাসের হিসাব ও বকেয়া দেখতে ট্যাপ করুন'
                : 'আজকের ইনভয়েস, সক্রিয় পণ্য ও বকেয়া বিলের সংখ্যা দেখতে ট্যাপ করুন'}
            </p>
          </div>

          <span className="min-w-[36px] min-h-[36px] rounded-xl bg-[#F0F4F1] border border-[#DCE5DF] flex items-center justify-center shrink-0">
            <ChevronDown
              className={`w-5 h-5 text-[#0D3B26] transition-transform duration-200 ${
                summaryExpanded ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {summaryExpanded && (
          <div className="p-3.5 sm:p-5 border-t border-[#E2E8E4] bg-[#F7F9F8]">
            {isOwner ? (
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">আজকের মোট বিক্রয়</div>
                  <div className="text-base sm:text-xl font-bold text-[#0D3B26] mt-1 tabular-nums">
                    {formatBDT(todayTotalSales)}
                  </div>
                  <div className="text-[11px] text-[#52665C] mt-0.5">
                    আজকের বিল: {todayInvoices.length}টি
                  </div>
                </div>

                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">আজকের নগদ/ডিজিটাল আদায়</div>
                  <div className="text-base sm:text-xl font-bold text-[#15803D] mt-1 tabular-nums">
                    {formatBDT(todayReceivedPayments)}
                  </div>
                  <div className="text-[11px] text-[#52665C] mt-0.5">পেমেন্ট তারিখ অনুযায়ী</div>
                </div>

                <div
                  className={`rounded-xl p-3.5 border ${
                    todayGrossProfit >= 0
                      ? 'bg-[#FFFDF5] border-[#C9A227]/50'
                      : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <div
                    className={`text-xs font-semibold ${
                      todayGrossProfit >= 0 ? 'text-[#9A7815]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {todayGrossProfit >= 0 ? 'আজকের নিট মুনাফা (অ্যাডমিন)' : 'আজকের নিট ক্ষতি (অ্যাডমিন)'}
                  </div>
                  <div
                    className={`text-base sm:text-xl font-bold mt-1 tabular-nums ${
                      todayGrossProfit >= 0 ? 'text-[#0D3B26]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatBDT(todayGrossProfit)}
                  </div>
                  <div className="text-[11px] text-[#52665C] mt-0.5">ডিসকাউন্ট বাদে হিসাব</div>
                </div>

                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">চলতি মাসের বিক্রয়</div>
                  <div className="text-base sm:text-xl font-bold text-[#0F1F17] mt-1 tabular-nums">
                    {formatBDT(currentMonthSales)}
                  </div>
                  <div className="text-[11px] text-[#52665C] mt-0.5 tabular-nums">
                    {monthGrossProfit >= 0 ? 'মাসের লাভ:' : 'মাসের ক্ষতি:'}{' '}
                    <span
                      className={
                        monthGrossProfit >= 0
                          ? 'text-[#15803D] font-semibold'
                          : 'text-[#B91C1C] font-semibold'
                      }
                    >
                      {formatBDT(monthGrossProfit)}
                    </span>{' '}
                    ({monthInvoices.length}টি)
                  </div>
                </div>

                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">আজকের নতুন বকেয়া</div>
                  <div className="text-base sm:text-xl font-bold text-[#B45309] mt-1 tabular-nums">
                    {formatBDT(todayDueAmount)}
                  </div>
                  <div className="text-[11px] text-[#52665C] mt-0.5">আজকের ইনভয়েস থেকে</div>
                </div>

                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-[#52665C]">সর্বমোট কাস্টমার বকেয়া</div>
                    <div className="text-base sm:text-xl font-bold text-[#B91C1C] mt-1 tabular-nums truncate">
                      {formatBDT(totalOutstandingDue)}
                    </div>
                  </div>
                  {totalOutstandingDue > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('due-collection')}
                      className="min-h-[38px] px-3 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335] whitespace-nowrap shrink-0"
                    >
                      আদায়
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">আজকের তৈরি ইনভয়েস</div>
                  <div className="text-lg font-bold text-[#0F1F17] mt-1 tabular-nums">
                    {todayInvoices.length}টি
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4]">
                  <div className="text-xs text-[#52665C]">মোট সক্রিয় পণ্য</div>
                  <div className="text-lg font-bold text-[#15803D] mt-1 tabular-nums">
                    {products.filter((p) => p.active !== false).length}টি
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 border border-[#E2E8E4] col-span-2 sm:col-span-1">
                  <div className="text-xs text-[#52665C]">বকেয়া থাকা বিল</div>
                  <div className="text-lg font-bold text-[#B45309] mt-1 tabular-nums">
                    {dueInvoiceCount}টি
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
