import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Gift, Sparkles, Tag, Ticket, X } from 'lucide-react';
import type {
  CustomerOrder,
  CustomerVoucher,
  PaymentPricingSettings,
  VoucherDefinition,
} from '../types/business';
import { claimPublicVoucher, evaluateAndIssueAutomaticRewards } from '../firebase/voucherStore';
import {
  computeDeliveredStatsForCustomer,
  formatDiscountLabel,
  formatShortDateBn,
  isIsoExpired,
  VOUCHER_SOURCE_LABEL_BN,
  VOUCHER_TRIGGER_LABEL_BN,
} from '../utils/vouchers';

interface CustomerVoucherCenterProps {
  customerPhone: string;
  vouchers: VoucherDefinition[];
  customerVouchers: CustomerVoucher[];
  customerOrders: CustomerOrder[];
  pricingSettings: PaymentPricingSettings;
  onClose?: () => void;
}

export const CustomerVoucherCenter: React.FC<CustomerVoucherCenterProps> = ({
  customerPhone,
  vouchers,
  customerVouchers,
  customerOrders,
  pricingSettings,
  onClose,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Silently evaluate automatic First Order / Weekly / Monthly rewards when opening Voucher Center
  useEffect(() => {
    if (!customerPhone) return;
    void evaluateAndIssueAutomaticRewards({
      customerPhone,
      deliveredOrders: customerOrders,
      voucherRules: vouchers,
      rewardRulesEnabled: pricingSettings.rewardRulesEnabled,
    }).catch(() => {});
  }, [customerPhone, customerOrders.length, vouchers.length, pricingSettings.rewardRulesEnabled]);

  const stats = useMemo(
    () => computeDeliveredStatsForCustomer(customerOrders),
    [customerOrders]
  );

  const claimableVouchers = useMemo(() => {
    const claimedIds = new Set(customerVouchers.map((c) => c.voucherId));
    return vouchers.filter(
      (v) =>
        v.voucherKind === 'claimable' &&
        v.active &&
        !isIsoExpired(v.expiresAt) &&
        !claimedIds.has(v.id)
    );
  }, [vouchers, customerVouchers]);

  const activePromos = useMemo(
    () =>
      vouchers.filter(
        (v) =>
          v.voucherKind === 'promo' &&
          v.active &&
          !isIsoExpired(v.expiresAt) &&
          (v.usageLimit === 0 || v.usedCount < v.usageLimit)
      ),
    [vouchers]
  );

  const rewardRules = useMemo(
    () =>
      vouchers.filter(
        (v) => v.voucherKind === 'reward_rule' && v.active && !isIsoExpired(v.expiresAt)
      ),
    [vouchers]
  );

  const copyText = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode((p) => (p === code ? null : p)), 2000);
  };

  const handleClaim = async (v: VoucherDefinition) => {
    setBusyId(v.id);
    setFeedback(null);
    try {
      await claimPublicVoucher({ voucher: v, customerPhone });
      setFeedback({ type: 'ok', text: `"${v.title}" (${v.code}) আপনার অ্যাকাউন্টে যুক্ত হয়েছে।` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'ভাউচার সংগ্রহ করা যায়নি।',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-3xl bg-[var(--theme-footer-bg)] text-white p-5 flex items-start justify-between gap-3 border border-[var(--theme-btn-secondary)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--theme-btn-primary)] text-[var(--theme-badge)] text-xs font-bold mb-1.5">
            <Ticket className="w-3.5 h-3.5" />
            ভাউচার সেন্টার
          </div>
          <h2 className="text-xl font-black">আপনার ভাউচার ও প্রোমো কোড</h2>
          <p className="text-xs text-emerald-100/75 mt-1">
            একটি অর্ডারে ভাউচার অথবা প্রোমো কোড — যেকোনো একটি ব্যবহার করা যাবে।
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Reward progress */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center">
          <div className="text-[11px] font-bold text-slate-500">৭ দিনে ডেলিভারি</div>
          <div className="text-lg font-black text-[var(--theme-heading)] mt-0.5">{stats.last7DaysCount}টি</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center">
          <div className="text-[11px] font-bold text-slate-500">৩০ দিনে ডেলিভারি</div>
          <div className="text-lg font-black text-[var(--theme-heading)] mt-0.5">{stats.last30DaysCount}টি</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200 p-3 text-center">
          <div className="text-[11px] font-bold text-slate-500">৩০ দিনে কেনাকাটা</div>
          <div className="text-lg font-black text-emerald-700 mt-0.5">৳{Math.round(stats.last30DaysSpend)}</div>
        </div>
      </div>

      {/* Customer's own vouchers */}
      <div className="space-y-2.5">
        <h3 className="font-black text-slate-900 flex items-center gap-2 text-sm sm:text-base">
          <Gift className="w-4 h-4 text-emerald-600" />
          আমার ভাউচারসমূহ ({customerVouchers.length})
        </h3>
        {customerVouchers.length === 0 ? (
          <div className="bg-[var(--theme-card)] rounded-2xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
            আপনার অ্যাকাউন্টে এখনো কোনো ভাউচার নেই। নিচে থেকে সংগ্রহ করুন বা সফল অর্ডার সম্পন্ন করে রিওয়ার্ড জিতে নিন।
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {customerVouchers.map((cv) => {
              const expired = isIsoExpired(cv.expiresAt);
              const isActive = cv.status === 'active' && !expired;
              return (
                <div
                  key={cv.id}
                  className={`rounded-2xl border p-4 bg-white ${
                    isActive ? 'border-emerald-300 shadow-sm' : 'border-slate-200 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {VOUCHER_SOURCE_LABEL_BN[cv.source]}
                      </span>
                      <div className="font-black text-slate-900 mt-1.5">{cv.title}</div>
                      {cv.description && <p className="text-xs text-slate-500 mt-0.5">{cv.description}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-emerald-700">
                        {formatDiscountLabel(cv.discountType, cv.discountValue, cv.maxDiscountAmount)}
                      </div>
                      <span
                        className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          cv.status === 'used'
                            ? 'bg-slate-100 text-slate-600'
                            : expired
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {cv.status === 'used' ? 'ব্যবহৃত' : expired ? 'মেয়াদোত্তীর্ণ' : 'সক্রিয়'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                    <div>
                      মিনিমাম ৳{cv.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(cv.expiresAt)}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(cv.code)}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[var(--theme-heading)] px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100"
                    >
                      {copiedCode === cv.code ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          কপিড
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          {cv.code}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Claimable Vouchers */}
      {claimableVouchers.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="font-black text-slate-900 flex items-center gap-2 text-sm sm:text-base">
            <Sparkles className="w-4 h-4 text-amber-500" />
            সংগ্রহযোগ্য ভাউচার
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {claimableVouchers.map((v) => (
              <div key={v.id} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-black text-slate-900 text-sm">{v.title}</div>
                  <div className="text-xs font-bold text-emerald-700 mt-0.5">
                    {formatDiscountLabel(v.discountType, v.discountValue, v.maxDiscountAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    মিনিমাম অর্ডার ৳{v.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(v.expiresAt)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleClaim(v)}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-xs font-extrabold disabled:opacity-60"
                >
                  {busyId === v.id ? 'হচ্ছে...' : 'সংগ্রহ করুন'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Promo Codes */}
      {activePromos.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="font-black text-slate-900 flex items-center gap-2 text-sm sm:text-base">
            <Tag className="w-4 h-4 text-emerald-600" />
            চলমান প্রোমো কোড
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activePromos.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-slate-900">{p.title}</div>
                  <div className="text-xs font-bold text-emerald-700">
                    {formatDiscountLabel(p.discountType, p.discountValue, p.maxDiscountAmount)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    মিনিমাম ৳{p.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(p.expiresAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(p.code)}
                  className="inline-flex items-center gap-1 font-mono font-black text-xs px-3 py-2 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)]"
                >
                  {copiedCode === p.code ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {p.code}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Reward Rules */}
      {pricingSettings.rewardRulesEnabled && rewardRules.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-black text-slate-900 text-sm">চলমান অটো রিওয়ার্ড অফার</h3>
          <div className="space-y-2">
            {rewardRules.map((r) => (
              <div key={r.id} className="rounded-2xl border border-sky-200 bg-sky-50/50 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-black text-sky-950">{r.title}</span>
                  <span className="text-sky-800 ml-2">
                    ({VOUCHER_TRIGGER_LABEL_BN[r.triggerType]}
                    {r.triggerType !== 'first_order'
                      ? `: ${r.triggerType === 'monthly_spend' ? `৳${r.triggerThreshold}` : `${r.triggerThreshold}টি`}`
                      : ''}
                    )
                  </span>
                </div>
                <span className="font-black text-emerald-700">
                  {formatDiscountLabel(r.discountType, r.discountValue, r.maxDiscountAmount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
