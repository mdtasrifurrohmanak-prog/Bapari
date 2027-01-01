import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Gift,
  Percent,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  X,
  Edit3,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import type {
  CustomerVoucher,
  DiscountValueType,
  PaymentPricingSettings,
  UserRoleProfile,
  VoucherDefinition,
  VoucherKind,
  VoucherTriggerType,
  VoucherUsageLog,
} from '../types/business';
import {
  deleteCustomerVoucher,
  deleteVoucherDefinition,
  giftVoucherByAdmin,
  savePaymentPricingSettings,
  saveVoucherDefinition,
  subscribeAllCustomerVouchers,
  subscribeVoucherUsageLogs,
  toggleVoucherActive,
} from '../firebase/voucherStore';
import {
  formatDiscountLabel,
  formatShortDateBn,
  isIsoExpired,
  normalizePromoCode,
  VOUCHER_SOURCE_LABEL_BN,
  VOUCHER_TRIGGER_LABEL_BN,
} from '../utils/vouchers';

interface AdminVouchersViewProps {
  roleProfile: UserRoleProfile;
  vouchers: VoucherDefinition[];
  pricingSettings: PaymentPricingSettings;
}

type AdminVoucherTab = 'manage' | 'rewards' | 'pricing' | 'gift' | 'reports';

interface VoucherFormState {
  id?: string;
  code: string;
  title: string;
  description: string;
  voucherKind: VoucherKind;
  triggerType: VoucherTriggerType;
  triggerThreshold: string;
  discountType: DiscountValueType;
  discountValue: string;
  minOrderAmount: string;
  maxDiscountAmount: string;
  usageLimit: string;
  perCustomerLimit: string;
  validityDays: string;
  expiresAt: string;
  active: boolean;
  existingUsedCount?: number;
  existingCreatedAt?: string;
}

const EMPTY_FORM: VoucherFormState = {
  code: '',
  title: '',
  description: '',
  voucherKind: 'promo',
  triggerType: 'none',
  triggerThreshold: '0',
  discountType: 'fixed',
  discountValue: '50',
  minOrderAmount: '0',
  maxDiscountAmount: '0',
  usageLimit: '0',
  perCustomerLimit: '1',
  validityDays: '30',
  expiresAt: '',
  active: true,
};

export const AdminVouchersView: React.FC<AdminVouchersViewProps> = ({
  roleProfile,
  vouchers,
  pricingSettings,
}) => {
  const isOwner = roleProfile.role === 'owner' && roleProfile.active;
  const [tab, setTab] = useState<AdminVoucherTab>('manage');
  const [customerVouchers, setCustomerVouchers] = useState<CustomerVoucher[]>([]);
  const [usageLogs, setUsageLogs] = useState<VoucherUsageLog[]>([]);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Create / Edit voucher form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<VoucherFormState>(EMPTY_FORM);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Pricing settings form
  const [codExtra, setCodExtra] = useState(String(pricingSettings.codExtraCharge || 0));
  const [delAdvType, setDelAdvType] = useState<DiscountValueType>(
    pricingSettings.deliveryAdvanceDiscountType
  );
  const [delAdvVal, setDelAdvVal] = useState(
    String(pricingSettings.deliveryAdvanceDiscountValue || 0)
  );
  const [fullAdvType, setFullAdvType] = useState<DiscountValueType>(
    pricingSettings.fullAdvanceDiscountType
  );
  const [fullAdvVal, setFullAdvVal] = useState(
    String(pricingSettings.fullAdvanceDiscountValue || 0)
  );
  const [rewardRulesEnabled, setRewardRulesEnabled] = useState(
    pricingSettings.rewardRulesEnabled !== false
  );

  // Gift form
  const [giftPhone, setGiftPhone] = useState('');
  const [giftCode, setGiftCode] = useState('GIFT50');
  const [giftTitle, setGiftTitle] = useState('বিশেষ উপহার ভাউচার');
  const [giftDesc, setGiftDesc] = useState('BAPARI SHOP থেকে আপনার জন্য বিশেষ ছাড়।');
  const [giftType, setGiftType] = useState<DiscountValueType>('fixed');
  const [giftVal, setGiftVal] = useState('50');
  const [giftMin, setGiftMin] = useState('0');
  const [giftMax, setGiftMax] = useState('0');
  const [giftDays, setGiftDays] = useState('30');
  const [confirmDeleteCvId, setConfirmDeleteCvId] = useState<string | null>(null);

  useEffect(() => {
    setCodExtra(String(pricingSettings.codExtraCharge || 0));
    setDelAdvType(pricingSettings.deliveryAdvanceDiscountType);
    setDelAdvVal(String(pricingSettings.deliveryAdvanceDiscountValue || 0));
    setFullAdvType(pricingSettings.fullAdvanceDiscountType);
    setFullAdvVal(String(pricingSettings.fullAdvanceDiscountValue || 0));
    setRewardRulesEnabled(pricingSettings.rewardRulesEnabled !== false);
  }, [pricingSettings]);

  useEffect(() => {
    if (!isOwner) return;
    const unsubCv = subscribeAllCustomerVouchers(setCustomerVouchers);
    const unsubLog = subscribeVoucherUsageLogs(setUsageLogs);
    return () => {
      unsubCv();
      unsubLog();
    };
  }, [isOwner]);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const promoAndClaimable = useMemo(
    () => vouchers.filter((v) => v.voucherKind !== 'reward_rule'),
    [vouchers]
  );

  const rewardRules = useMemo(
    () => vouchers.filter((v) => v.voucherKind === 'reward_rule'),
    [vouchers]
  );

  const reportStats = useMemo(() => {
    const totalIssued = customerVouchers.length;
    const totalUsedVouchers = customerVouchers.filter((c) => c.status === 'used').length;
    const totalActiveVouchers = customerVouchers.filter(
      (c) => c.status === 'active' && !isIsoExpired(c.expiresAt)
    ).length;
    const totalBenefitDiscount = usageLogs.reduce((s, l) => s + (Number(l.discountAmount) || 0), 0);
    const totalPaymentDiscount = usageLogs.reduce(
      (s, l) => s + (Number(l.paymentDiscountAmount) || 0),
      0
    );
    const totalPromoRedemptions = usageLogs.filter((l) => l.benefitType === 'promo').length;

    const byCustomer = new Map<
      string,
      { phone: string; issued: number; used: number; active: number; totalSaved: number }
    >();
    for (const cv of customerVouchers) {
      const cur = byCustomer.get(cv.customerPhone) ?? {
        phone: cv.customerPhone,
        issued: 0,
        used: 0,
        active: 0,
        totalSaved: 0,
      };
      cur.issued += 1;
      if (cv.status === 'used') cur.used += 1;
      else if (cv.status === 'active' && !isIsoExpired(cv.expiresAt)) cur.active += 1;
      byCustomer.set(cv.customerPhone, cur);
    }
    for (const log of usageLogs) {
      const cur = byCustomer.get(log.customerPhone) ?? {
        phone: log.customerPhone,
        issued: 0,
        used: 0,
        active: 0,
        totalSaved: 0,
      };
      cur.totalSaved += (Number(log.discountAmount) || 0) + (Number(log.paymentDiscountAmount) || 0);
      byCustomer.set(log.customerPhone, cur);
    }

    const byPromo = new Map<string, { code: string; count: number; totalDiscount: number }>();
    for (const log of usageLogs) {
      const key = `${log.benefitType}:${log.code}`;
      const cur = byPromo.get(key) ?? { code: log.code, count: 0, totalDiscount: 0 };
      cur.count += 1;
      cur.totalDiscount += Number(log.discountAmount) || 0;
      byPromo.set(key, cur);
    }

    return {
      totalIssued,
      totalUsedVouchers,
      totalActiveVouchers,
      totalPromoRedemptions,
      totalBenefitDiscount,
      totalPaymentDiscount,
      byCustomer: Array.from(byCustomer.values()).sort((a, b) => b.issued - a.issued),
      byPromo: Array.from(byPromo.values()).sort((a, b) => b.count - a.count),
    };
  }, [customerVouchers, usageLogs]);

  if (!isOwner) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center">
        <Ticket className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-lg font-extrabold text-slate-800">শুধুমাত্র মালিকের (Owner) প্রবেশাধিকার</h2>
        <p className="text-sm text-slate-500 mt-1">
          ভাউচার, প্রোমো কোড, রিওয়ার্ড রুলস এবং পেমেন্ট ডিসকাউন্ট শুধুমাত্র মালিক পরিচালনা করতে পারবেন।
        </p>
      </div>
    );
  }

  const openEditForm = (v: VoucherDefinition) => {
    setForm({
      id: v.id,
      code: v.code,
      title: v.title,
      description: v.description || '',
      voucherKind: v.voucherKind,
      triggerType: v.triggerType,
      triggerThreshold: String(v.triggerThreshold || 0),
      discountType: v.discountType,
      discountValue: String(v.discountValue),
      minOrderAmount: String(v.minOrderAmount || 0),
      maxDiscountAmount: String(v.maxDiscountAmount || 0),
      usageLimit: String(v.usageLimit || 0),
      perCustomerLimit: String(v.perCustomerLimit || 0),
      validityDays: String(v.validityDays || 30),
      expiresAt: v.expiresAt ? v.expiresAt.slice(0, 10) : '',
      active: v.active,
      existingUsedCount: v.usedCount,
      existingCreatedAt: v.createdAt,
    });
    setShowForm(true);
    setTab(v.voucherKind === 'reward_rule' ? 'rewards' : 'manage');
  };

  const openPresetReward = (preset: {
    code: string;
    title: string;
    description: string;
    triggerType: VoucherTriggerType;
    triggerThreshold: number;
    discountType: DiscountValueType;
    discountValue: number;
    minOrderAmount: number;
    validityDays: number;
  }) => {
    setForm({
      ...EMPTY_FORM,
      code: preset.code,
      title: preset.title,
      description: preset.description,
      voucherKind: 'reward_rule',
      triggerType: preset.triggerType,
      triggerThreshold: String(preset.triggerThreshold),
      discountType: preset.discountType,
      discountValue: String(preset.discountValue),
      minOrderAmount: String(preset.minOrderAmount),
      validityDays: String(preset.validityDays),
      active: true,
    });
    setShowForm(true);
  };

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveVoucherDefinition(
        {
          id: form.id,
          code: form.code,
          title: form.title,
          description: form.description,
          voucherKind: form.voucherKind,
          triggerType: form.triggerType,
          triggerThreshold: Number(form.triggerThreshold) || 0,
          discountType: form.discountType,
          discountValue: Number(form.discountValue) || 0,
          minOrderAmount: Number(form.minOrderAmount) || 0,
          maxDiscountAmount: Number(form.maxDiscountAmount) || 0,
          usageLimit: Number(form.usageLimit) || 0,
          perCustomerLimit: Number(form.perCustomerLimit) || 0,
          validityDays: Number(form.validityDays) || 0,
          expiresAt: form.expiresAt.trim(),
          active: form.active,
          existingUsedCount: form.existingUsedCount,
          existingCreatedAt: form.existingCreatedAt,
        },
        roleProfile
      );
      setShowForm(false);
      setForm(EMPTY_FORM);
      showMsg('ok', 'ভাউচার সফলভাবে সংরক্ষণ করা হয়েছে।');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'ভাউচার সংরক্ষণ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (v: VoucherDefinition) => {
    setBusy(true);
    try {
      await toggleVoucherActive(v, !v.active, roleProfile);
      showMsg('ok', `"${v.code}" ${!v.active ? 'চালু' : 'বন্ধ'} করা হয়েছে।`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await deleteVoucherDefinition(id, roleProfile);
      setConfirmDeleteId(null);
      showMsg('ok', 'ভাউচারটি ডিলিট করা হয়েছে।');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'ডিলিট করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await savePaymentPricingSettings(
        {
          codExtraCharge: Math.max(0, Number(codExtra) || 0),
          deliveryAdvanceDiscountType: delAdvType,
          deliveryAdvanceDiscountValue: Math.max(0, Number(delAdvVal) || 0),
          fullAdvanceDiscountType: fullAdvType,
          fullAdvanceDiscountValue: Math.max(0, Number(fullAdvVal) || 0),
          rewardRulesEnabled,
        },
        roleProfile
      );
      showMsg('ok', 'পেমেন্ট ডিসকাউন্ট ও COD চার্জ সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const handleGiftVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const issued = await giftVoucherByAdmin(
        {
          customerPhone: giftPhone,
          code: giftCode,
          title: giftTitle,
          description: giftDesc,
          discountType: giftType,
          discountValue: Number(giftVal) || 0,
          minOrderAmount: Number(giftMin) || 0,
          maxDiscountAmount: Number(giftMax) || 0,
          validityDays: Number(giftDays) || 30,
          actor: roleProfile,
        }
      );
      setGiftPhone('');
      showMsg('ok', `${issued.customerPhone} নম্বরে গিফট ভাউচার "${issued.code}" পাঠানো হয়েছে।`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'গিফট ভাউচার পাঠানো যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  const renderVoucherCard = (v: VoucherDefinition) => {
    const expired = isIsoExpired(v.expiresAt);
    return (
      <div
        key={v.id}
        className={`rounded-2xl border p-4 bg-white transition-all ${
          v.active && !expired ? 'border-emerald-200 shadow-sm' : 'border-slate-200 opacity-80'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-black px-2.5 py-0.5 rounded-lg bg-[var(--theme-footer-bg)] text-[var(--theme-badge)]">
                {v.code}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  v.voucherKind === 'promo'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : v.voucherKind === 'claimable'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-sky-50 text-sky-800 border border-sky-200'
                }`}
              >
                {v.voucherKind === 'promo'
                  ? 'প্রোমো কোড'
                  : v.voucherKind === 'claimable'
                    ? 'সংগ্রহযোগ্য ভাউচার'
                    : VOUCHER_TRIGGER_LABEL_BN[v.triggerType]}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  !v.active
                    ? 'bg-slate-100 text-slate-600'
                    : expired
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {!v.active ? 'বন্ধ' : expired ? 'মেয়াদোত্তীর্ণ' : 'চালু'}
              </span>
            </div>
            <h3 className="font-bold text-slate-900 mt-1.5">{v.title}</h3>
            {v.description && <p className="text-xs text-slate-500 mt-0.5">{v.description}</p>}
          </div>

          <div className="text-right">
            <div className="text-base font-black text-emerald-700">
              {formatDiscountLabel(v.discountType, v.discountValue, v.maxDiscountAmount)}
            </div>
            <div className="text-[11px] text-slate-500">
              মিনিমাম অর্ডার: ৳{v.minOrderAmount || 0}
            </div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {v.voucherKind === 'reward_rule' && v.triggerType !== 'first_order' && (
              <span>
                শর্ত:{' '}
                <strong>
                  {v.triggerType === 'monthly_spend'
                    ? `৳${v.triggerThreshold}`
                    : `${v.triggerThreshold}টি অর্ডার`}
                </strong>
              </span>
            )}
            {v.voucherKind === 'promo' && (
              <span>
                ব্যবহৃত: <strong>{v.usedCount}</strong>
                {v.usageLimit > 0 ? ` / ${v.usageLimit}` : ' (সীমাহীন)'}
              </span>
            )}
            <span>
              মেয়াদ:{' '}
              <strong>
                {v.expiresAt ? formatShortDateBn(v.expiresAt) : v.validityDays > 0 ? `${v.validityDays} দিন` : 'মেয়াদহীন'}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleToggle(v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold text-slate-700"
              title={v.active ? 'বন্ধ করুন' : 'চালু করুন'}
            >
              {v.active ? (
                <>
                  <ToggleRight className="w-4 h-4 text-emerald-600" />
                  বন্ধ করুন
                </>
              ) : (
                <>
                  <ToggleLeft className="w-4 h-4 text-slate-400" />
                  চালু করুন
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => openEditForm(v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold text-slate-700"
            >
              <Edit3 className="w-3.5 h-3.5" />
              এডিট
            </button>
            {confirmDeleteId === v.id ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(v.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold"
                >
                  নিশ্চিত ডিলিট
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(v.id)}
                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                title="ডিলিট করুন"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-[var(--theme-footer-bg)] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--theme-btn-secondary)]">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--theme-btn-primary)] text-[var(--theme-badge)] text-xs font-bold mb-2">
            <Ticket className="w-3.5 h-3.5" />
            <span>BAPARI SHOP · Voucher &amp; Promo System (100% Free Plan)</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black">ভাউচার, প্রোমো কোড ও রিওয়ার্ড ম্যানেজমেন্ট</h1>
          <p className="text-xs sm:text-sm text-emerald-100/75 mt-1">
            প্রোমো কোড, অটোমেটিক রিওয়ার্ড রুলস, পেমেন্ট ডিসকাউন্ট, COD চার্জ ও গিফট ভাউচার এক জায়গা থেকে নিয়ন্ত্রণ করুন।
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setForm({
              ...EMPTY_FORM,
              voucherKind: tab === 'rewards' ? 'reward_rule' : 'promo',
              triggerType: tab === 'rewards' ? 'first_order' : 'none',
            });
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-emerald-400 text-white font-extrabold text-sm shadow-sm"
        >
          <Plus className="w-4 h-4" />
          নতুন ভাউচার / কোড
        </button>
      </div>

      {/* Notice */}
      {notice && (
        <div
          className={`rounded-2xl px-4 py-3 text-sm font-bold flex items-center justify-between border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'manage', label: 'ভাউচার ও প্রোমো', icon: Tag },
            { id: 'rewards', label: 'অটো রিওয়ার্ড রুলস', icon: Sparkles },
            { id: 'pricing', label: 'পেমেন্ট ডিসকাউন্ট ও COD', icon: Percent },
            { id: 'gift', label: 'কাস্টমারকে গিফট', icon: Gift },
            { id: 'reports', label: 'রিপোর্ট', icon: BarChart3 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                active
                  ? 'bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] border-[var(--theme-header-border)]'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Voucher Create/Edit Modal-like Inline Card */}
      {showForm && (
        <form
          onSubmit={handleSaveVoucher}
          className="bg-white rounded-3xl border-2 border-emerald-500 p-5 space-y-4 shadow-md"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900">
              {form.id ? 'ভাউচার সম্পাদনা করুন' : 'নতুন ভাউচার / প্রোমো / রিওয়ার্ড রুল তৈরি করুন'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">ধরন (Kind)</span>
              <select
                value={form.voucherKind}
                onChange={(e) => {
                  const nextKind = e.target.value as VoucherKind;
                  setForm((p) => ({
                    ...p,
                    voucherKind: nextKind,
                    triggerType:
                      nextKind === 'reward_rule'
                        ? p.triggerType === 'none'
                          ? 'first_order'
                          : p.triggerType
                        : 'none',
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                <option value="promo">প্রোমো কোড (যেমন BAPARI10)</option>
                <option value="claimable">সংগ্রহযোগ্য ভাউচার (Voucher Center)</option>
                <option value="reward_rule">অটো রিওয়ার্ড রুল (First / Weekly / Monthly)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">কোড *</span>
              <input
                required
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: normalizePromoCode(e.target.value) }))}
                placeholder="BAPARI10 / FIRST50"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold uppercase"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">শিরোনাম *</span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="যেমন: ঈদ স্পেশাল ছাড়"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            {form.voucherKind === 'reward_rule' && (
              <>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">রিওয়ার্ড শর্ত</span>
                  <select
                    value={form.triggerType}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, triggerType: e.target.value as VoucherTriggerType }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  >
                    <option value="first_order">প্রথম অর্ডার ডেলিভারি হলে</option>
                    <option value="weekly_orders">৭ দিনে নির্দিষ্ট সংখ্যক অর্ডার</option>
                    <option value="monthly_orders">৩০ দিনে নির্দিষ্ট সংখ্যক অর্ডার</option>
                    <option value="monthly_spend">৩০ দিনে নির্দিষ্ট টাকার কেনাকাটা</option>
                  </select>
                </label>

                {form.triggerType !== 'first_order' && (
                  <label className="block">
                    <span className="text-xs font-bold text-slate-700">
                      {form.triggerType === 'monthly_spend' ? 'টার্গেট মোট টাকা (৳)' : 'টার্গেট অর্ডার সংখ্যা'}
                    </span>
                    <input
                      type="number"
                      min="1"
                      value={form.triggerThreshold}
                      onChange={(e) => setForm((p) => ({ ...p, triggerThreshold: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                )}
              </>
            )}

            <label className="block">
              <span className="text-xs font-bold text-slate-700">ডিসকাউন্ট ধরন</span>
              <select
                value={form.discountType}
                onChange={(e) =>
                  setForm((p) => ({ ...p, discountType: e.target.value as DiscountValueType }))
                }
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                <option value="fixed">নির্দিষ্ট টাকা (৳)</option>
                <option value="percent">শতকরা (%)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">
                ডিসকাউন্ট মান ({form.discountType === 'percent' ? '%' : '৳'}) *
              </span>
              <input
                type="number"
                required
                min="1"
                max={form.discountType === 'percent' ? 100 : undefined}
                value={form.discountValue}
                onChange={(e) => setForm((p) => ({ ...p, discountValue: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">সর্বনিম্ন অর্ডার (৳)</span>
              <input
                type="number"
                min="0"
                value={form.minOrderAmount}
                onChange={(e) => setForm((p) => ({ ...p, minOrderAmount: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">সর্বোচ্চ ছাড় সীমা (৳, ০ = সীমাহীন)</span>
              <input
                type="number"
                min="0"
                value={form.maxDiscountAmount}
                onChange={(e) => setForm((p) => ({ ...p, maxDiscountAmount: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            {form.voucherKind === 'promo' && (
              <>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">মোট ব্যবহারের সীমা (০ = সীমাহীন)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.usageLimit}
                    onChange={(e) => setForm((p) => ({ ...p, usageLimit: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">প্রতি কাস্টমার সীমা (০ = সীমাহীন)</span>
                  <input
                    type="number"
                    min="0"
                    value={form.perCustomerLimit}
                    onChange={(e) => setForm((p) => ({ ...p, perCustomerLimit: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </>
            )}

            <label className="block">
              <span className="text-xs font-bold text-slate-700">মেয়াদ তারিখ (ঐচ্ছিক)</span>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((p) => ({ ...p, expiresAt: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">ইস্যুর পর কত দিন মেয়াদ</span>
              <input
                type="number"
                min="0"
                max="3650"
                value={form.validityDays}
                onChange={(e) => setForm((p) => ({ ...p, validityDays: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-slate-700">সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)</span>
            <input
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="কাস্টমারদের দেখানোর জন্য শর্ত বা তথ্য লিখুন..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked }))}
                className="w-4 h-4 accent-emerald-600"
              />
              এটি চালু (Active) রাখুন
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-sm font-extrabold disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {busy ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 1: Manage Promo Codes & Claimable Vouchers */}
      {tab === 'manage' && (
        <div className="space-y-3">
          {promoAndClaimable.length === 0 ? (
            <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-8 text-center">
              <Tag className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="font-bold text-slate-700">এখনো কোনো প্রোমো কোড বা সংগ্রহযোগ্য ভাউচার তৈরি হয়নি</p>
              <p className="text-xs text-slate-500 mt-1">
                উপরের <strong>&ldquo;নতুন ভাউচার / কোড&rdquo;</strong> বাটনে চাপ দিয়ে BAPARI10, EID2027 বা যেকোনো ভাউচার তৈরি করুন।
              </p>
            </div>
          ) : (
            promoAndClaimable.map(renderVoucherCard)
          )}
        </div>
      )}

      {/* TAB 2: Automatic Reward Rules */}
      {tab === 'rewards' && (
        <div className="space-y-4">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs sm:text-sm text-emerald-900">
            <strong>ফ্রি প্ল্যান (Spark Plan) নোট:</strong> কোনো Cloud Function ছাড়াই যখন আপনি কোনো অর্ডার{' '}
            <strong>DELIVERED</strong> করবেন অথবা কাস্টমার <strong>ভাউচার সেন্টার</strong> খুলবে, তখন স্বয়ংক্রিয়ভাবে
            ডুপ্লিকেট ছাড়া রিওয়ার্ড ভাউচার ইস্যু হবে।
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'প্রথম অর্ডার রিওয়ার্ড',
                desc: '১ম অর্ডার ডেলিভারি → পরবর্তী অর্ডারে ৳50',
                preset: {
                  code: 'FIRST50',
                  title: 'প্রথম অর্ডার ধন্যবাদ ভাউচার',
                  description: 'আপনার প্রথম সফল অর্ডারের জন্য পরবর্তী অর্ডারে ৳৫০ ছাড়।',
                  triggerType: 'first_order' as VoucherTriggerType,
                  triggerThreshold: 1,
                  discountType: 'fixed' as DiscountValueType,
                  discountValue: 50,
                  minOrderAmount: 0,
                  validityDays: 30,
                },
              },
              {
                label: 'সাপ্তাহিক (২টি অর্ডার)',
                desc: '৭ দিনে ২টি ডেলিভারি → ৳50 ভাউচার',
                preset: {
                  code: 'WEEK2X50',
                  title: 'সাপ্তাহিক ২ অর্ডার রিওয়ার্ড',
                  description: '৭ দিনে ২টি সফল অর্ডারের পুরস্কার হিসেবে ৳৫০ ছাড়।',
                  triggerType: 'weekly_orders' as VoucherTriggerType,
                  triggerThreshold: 2,
                  discountType: 'fixed' as DiscountValueType,
                  discountValue: 50,
                  minOrderAmount: 0,
                  validityDays: 14,
                },
              },
              {
                label: 'সাপ্তাহিক (৩টি অর্ডার)',
                desc: '৭ দিনে ৩টি ডেলিভারি → ৳100 ভাউচার',
                preset: {
                  code: 'WEEK3X100',
                  title: 'সাপ্তাহিক ৩ অর্ডার বোনাস',
                  description: '৭ দিনে ৩টি সফল অর্ডারের পুরস্কার হিসেবে ৳১০০ ছাড়।',
                  triggerType: 'weekly_orders' as VoucherTriggerType,
                  triggerThreshold: 3,
                  discountType: 'fixed' as DiscountValueType,
                  discountValue: 100,
                  minOrderAmount: 0,
                  validityDays: 14,
                },
              },
              {
                label: 'মাসিক কেনাকাটা রিওয়ার্ড',
                desc: '৩০ দিনে ৳5000 কেনাকাটা → ৳200 ভাউচার',
                preset: {
                  code: 'MONTH200',
                  title: 'মাসিক VIP ক্রেতা রিওয়ার্ড',
                  description: 'মাসে ৳৫০০০+ সফল অর্ডারের জন্য ৳২০০ ছাড়।',
                  triggerType: 'monthly_spend' as VoucherTriggerType,
                  triggerThreshold: 5000,
                  discountType: 'fixed' as DiscountValueType,
                  discountValue: 200,
                  minOrderAmount: 500,
                  validityDays: 30,
                },
              },
            ].map((item) => (
              <button
                key={item.preset.code}
                type="button"
                onClick={() => openPresetReward(item.preset)}
                className="text-left rounded-2xl border border-slate-200 bg-white p-3.5 hover:border-emerald-400 hover:bg-emerald-50/40 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900">{item.label}</span>
                  <Plus className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-xs text-slate-500 mt-1">{item.desc}</p>
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {rewardRules.length === 0 ? (
              <div className="bg-[var(--theme-card)] rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                এখনো কোনো অটো রিওয়ার্ড রুল চালু নেই। উপরের যেকোনো টেমপ্লেটে ক্লিক করে আপনার পছন্দমতো শর্তে সেভ করুন।
              </div>
            ) : (
              rewardRules.map(renderVoucherCard)
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Payment Discounts & COD Extra Charge */}
      {tab === 'pricing' && (
        <form
          onSubmit={handleSavePricing}
          className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5"
        >
          <div>
            <h2 className="text-lg font-black text-slate-900">পেমেন্ট ডিসকাউন্ট ও COD অতিরিক্ত চার্জ</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              bKash, Nagad বা Rocket-এ ডেলিভারি চার্জ অগ্রিম অথবা সম্পূর্ণ অগ্রিম পেমেন্টে আলাদা ছাড় এবং COD অর্ডারে অতিরিক্ত চার্জ নির্ধারণ করুন।
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="font-bold text-sm text-slate-900">Cash on Delivery (COD) অতিরিক্ত চার্জ</div>
              <p className="text-[11px] text-slate-500">০ দিলে কোনো অতিরিক্ত চার্জ লাগবে না।</p>
              <input
                type="number"
                min="0"
                max="1000"
                value={codExtra}
                onChange={(e) => setCodExtra(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
              <div className="font-bold text-sm text-emerald-950">ডেলিভারি চার্জ অগ্রিম ডিসকাউন্ট</div>
              <p className="text-[11px] text-emerald-800">শুধু ডেলিভারি চার্জ অগ্রিম দিলে ছাড়।</p>
              <div className="flex gap-2">
                <select
                  value={delAdvType}
                  onChange={(e) => setDelAdvType(e.target.value as DiscountValueType)}
                  className="rounded-xl border border-emerald-300 bg-[var(--theme-input-bg)] px-2.5 py-2 text-xs font-bold"
                >
                  <option value="fixed">৳</option>
                  <option value="percent">%</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max={delAdvType === 'percent' ? 100 : undefined}
                  value={delAdvVal}
                  onChange={(e) => setDelAdvVal(e.target.value)}
                  className="flex-1 rounded-xl border border-emerald-300 bg-[var(--theme-input-bg)] px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 space-y-2">
              <div className="font-bold text-sm text-emerald-950">সম্পূর্ণ অগ্রিম পেমেন্ট ডিসকাউন্ট</div>
              <p className="text-[11px] text-emerald-800">পুরো অর্ডারের টাকা অগ্রিম দিলে ছাড়।</p>
              <div className="flex gap-2">
                <select
                  value={fullAdvType}
                  onChange={(e) => setFullAdvType(e.target.value as DiscountValueType)}
                  className="rounded-xl border border-emerald-400 bg-[var(--theme-input-bg)] px-2.5 py-2 text-xs font-bold"
                >
                  <option value="fixed">৳</option>
                  <option value="percent">%</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max={fullAdvType === 'percent' ? 100 : undefined}
                  value={fullAdvVal}
                  onChange={(e) => setFullAdvVal(e.target.value)}
                  className="flex-1 rounded-xl border border-emerald-400 bg-[var(--theme-input-bg)] px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={rewardRulesEnabled}
                onChange={(e) => setRewardRulesEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              স্বয়ংক্রিয় রিওয়ার্ড সিস্টেম চালু রাখুন (First / Weekly / Monthly)
            </label>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] font-extrabold text-sm"
            >
              <Check className="w-4 h-4" />
              {busy ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সেভ করুন'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: Gift Voucher to Customer */}
      {tab === 'gift' && (
        <div className="space-y-5">
          <form
            onSubmit={handleGiftVoucher}
            className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-black text-slate-900">নির্দিষ্ট কাস্টমারকে গিফট ভাউচার দিন</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                কাস্টমারের মোবাইল নম্বর দিলে ভাউচারটি সরাসরি তার অ্যাকাউন্টে যুক্ত হবে এবং নোটিফিকেশন চলে যাবে।
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs font-bold text-slate-700">কাস্টমার মোবাইল নম্বর *</span>
                <input
                  required
                  value={giftPhone}
                  onChange={(e) => setGiftPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">ভাউচার কোড *</span>
                <input
                  required
                  value={giftCode}
                  onChange={(e) => setGiftCode(normalizePromoCode(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold uppercase"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">শিরোনাম *</span>
                <input
                  required
                  value={giftTitle}
                  onChange={(e) => setGiftTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">ডিসকাউন্ট ধরন</span>
                <select
                  value={giftType}
                  onChange={(e) => setGiftType(e.target.value as DiscountValueType)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                >
                  <option value="fixed">নির্দিষ্ট টাকা (৳)</option>
                  <option value="percent">শতকরা (%)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">ডিসকাউন্ট মান *</span>
                <input
                  type="number"
                  required
                  min="1"
                  max={giftType === 'percent' ? 100 : undefined}
                  value={giftVal}
                  onChange={(e) => setGiftVal(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">মিনিমাম অর্ডার (৳)</span>
                <input
                  type="number"
                  min="0"
                  value={giftMin}
                  onChange={(e) => setGiftMin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">সর্বোচ্চ ছাড় (৳, ০=সীমাহীন)</span>
                <input
                  type="number"
                  min="0"
                  value={giftMax}
                  onChange={(e) => setGiftMax(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">মেয়াদ (দিন)</span>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={giftDays}
                  onChange={(e) => setGiftDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">নোট (ঐচ্ছিক)</span>
                <input
                  value={giftDesc}
                  onChange={(e) => setGiftDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] font-extrabold text-sm"
            >
              <Gift className="w-4 h-4" />
              {busy ? 'পাঠানো হচ্ছে...' : 'গিফট ভাউচার পাঠান'}
            </button>
          </form>

          {/* Recent issued customer vouchers */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5">
            <h3 className="font-black text-slate-900 mb-3">সাম্প্রতিক ইস্যু করা ভাউচারসমূহ ({customerVouchers.length})</h3>
            {customerVouchers.length === 0 ? (
              <p className="text-xs text-slate-500">এখনো কোনো কাস্টমারের কাছে ভাউচার ইস্যু হয়নি।</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-3">মোবাইল</th>
                      <th className="py-2 pr-3">কোড</th>
                      <th className="py-2 pr-3">উৎস</th>
                      <th className="py-2 pr-3">ছাড়</th>
                      <th className="py-2 pr-3">স্ট্যাটাস</th>
                      <th className="py-2 pr-3">মেয়াদ</th>
                      <th className="py-2 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerVouchers.slice(0, 50).map((cv) => (
                      <tr key={cv.id} className="border-b border-slate-100">
                        <td className="py-2 pr-3 font-mono font-bold">{cv.customerPhone}</td>
                        <td className="py-2 pr-3 font-mono font-bold text-emerald-800">{cv.code}</td>
                        <td className="py-2 pr-3">{VOUCHER_SOURCE_LABEL_BN[cv.source]}</td>
                        <td className="py-2 pr-3 font-bold">
                          {formatDiscountLabel(cv.discountType, cv.discountValue, cv.maxDiscountAmount)}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              cv.status === 'used'
                                ? 'bg-slate-100 text-slate-700'
                                : isIsoExpired(cv.expiresAt)
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {cv.status === 'used'
                              ? 'ব্যবহৃত'
                              : isIsoExpired(cv.expiresAt)
                                ? 'মেয়াদোত্তীর্ণ'
                                : 'সক্রিয়'}
                          </span>
                        </td>
                        <td className="py-2 pr-3">{formatShortDateBn(cv.expiresAt)}</td>
                        <td className="py-2 text-right">
                          {confirmDeleteCvId === cv.id ? (
                            <span className="inline-flex gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteCustomerVoucher(cv.id, roleProfile).catch(() => {});
                                  setConfirmDeleteCvId(null);
                                }}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold"
                              >
                                হ্যাঁ
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCvId(null)}
                                className="px-2 py-0.5 rounded border border-slate-200"
                              >
                                না
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCvId(cv.id)}
                              className="text-rose-600 hover:underline font-bold"
                            >
                              ডিলিট
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Reports */}
      {tab === 'reports' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'মোট ভাউচার ইস্যু', val: String(reportStats.totalIssued), sub: `সক্রিয়: ${reportStats.totalActiveVouchers}` },
              { label: 'ভাউচার ব্যবহৃত', val: String(reportStats.totalUsedVouchers), sub: 'কাস্টমার ওয়ালেট থেকে' },
              { label: 'প্রোমো কোড ব্যবহৃত', val: String(reportStats.totalPromoRedemptions), sub: 'মোট রিডেম্পশন' },
              {
                label: 'মোট প্রদত্ত ছাড়',
                val: `৳${Math.round(reportStats.totalBenefitDiscount + reportStats.totalPaymentDiscount)}`,
                sub: `ভাউচার/প্রোমো ৳${Math.round(reportStats.totalBenefitDiscount)} · অগ্রিম ছাড় ৳${Math.round(reportStats.totalPaymentDiscount)}`,
              },
            ].map((k) => (
              <div key={k.label} className="bg-[var(--theme-card)] rounded-2xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-500">{k.label}</div>
                <div className="text-2xl font-black text-[var(--theme-heading)] mt-1">{k.val}</div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-3xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-black text-slate-900">কোন কোড কতবার ব্যবহৃত হয়েছে</h3>
                <RefreshCw className="w-4 h-4 text-slate-300" />
              </div>
              {reportStats.byPromo.length === 0 ? (
                <p className="text-xs text-slate-500">এখনো কোনো ভাউচার বা প্রোমো কোড ব্যবহার হয়নি।</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2">কোড</th>
                      <th className="py-2 text-center">ব্যবহার</th>
                      <th className="py-2 text-right">মোট ছাড়</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportStats.byPromo.map((row) => (
                      <tr key={row.code} className="border-b border-slate-100">
                        <td className="py-2 font-mono font-bold text-[var(--theme-heading)]">{row.code}</td>
                        <td className="py-2 text-center font-bold">{row.count}</td>
                        <td className="py-2 text-right font-bold text-emerald-700">
                          ৳{Math.round(row.totalDiscount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-5">
              <h3 className="font-black text-slate-900 mb-3">কাস্টমার অনুযায়ী ভাউচার হিসাব</h3>
              {reportStats.byCustomer.length === 0 ? (
                <p className="text-xs text-slate-500">এখনো কোনো কাস্টমার ডাটা তৈরি হয়নি।</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2">মোবাইল</th>
                      <th className="py-2 text-center">পেয়েছে</th>
                      <th className="py-2 text-center">ব্যবহৃত</th>
                      <th className="py-2 text-right">মোট ছাড়</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportStats.byCustomer.slice(0, 30).map((row) => (
                      <tr key={row.phone} className="border-b border-slate-100">
                        <td className="py-2 font-mono font-bold">{row.phone}</td>
                        <td className="py-2 text-center">{row.issued}</td>
                        <td className="py-2 text-center font-bold text-emerald-700">{row.used}</td>
                        <td className="py-2 text-right font-bold">৳{Math.round(row.totalSaved)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
