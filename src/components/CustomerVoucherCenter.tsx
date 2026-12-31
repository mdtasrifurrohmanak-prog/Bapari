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
      <div className="rounded-3xl bg-[#111111] text-white p-5 flex items-start justify-between gap-3 border border-[#D6B36A]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1C1812] text-[#E8CC8A] text-xs font-bold mb-1.5">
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
              ? 'bg-[#278A57]/15 border-[#278A57]/45 text-[#68D391]'
              : 'bg-[#D64545]/15 border-[#D64545]/45 text-[#FCA5A5]'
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
        <div className="rounded-2xl bg-[#1C1C1C] border border-[#332A1D] p-3 text-center">
          <div className="text-[11px] font-bold text-[#B9B3A7]">৭ দিনে ডেলিভারি</div>
          <div className="text-lg font-black text-[#F5F0E6] mt-0.5">{stats.last7DaysCount}টি</div>
        </div>
        <div className="rounded-2xl bg-[#1C1C1C] border border-[#332A1D] p-3 text-center">
          <div className="text-[11px] font-bold text-[#B9B3A7]">৩০ দিনে ডেলিভারি</div>
          <div className="text-lg font-black text-[#F5F0E6] mt-0.5">{stats.last30DaysCount}টি</div>
        </div>
        <div className="rounded-2xl bg-[#1C1C1C] border border-[#332A1D] p-3 text-center">
          <div className="text-[11px] font-bold text-[#B9B3A7]">৩০ দিনে কেনাকাটা</div>
          <div className="text-lg font-black text-[#68D391] mt-0.5">৳{Math.round(stats.last30DaysSpend)}</div>
        </div>
      </div>

      {/* Customer's own vouchers */}
      <div className="space-y-2.5">
        <h3 className="font-black text-[#F5F0E6] flex items-center gap-2 text-sm sm:text-base">
          <Gift className="w-4 h-4 text-emerald-600" />
          আমার ভাউচারসমূহ ({customerVouchers.length})
        </h3>
        {customerVouchers.length === 0 ? (
          <div className="bg-[#1C1C1C] rounded-2xl border border-dashed border-[#4A3A24] p-5 text-center text-xs text-[#B9B3A7]">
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
                    isActive ? 'border-[#278A57]/55 shadow-sm' : 'border-[#332A1D] opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#278A57]/15 text-[#68D391] border border-[#278A57]/45">
                        {VOUCHER_SOURCE_LABEL_BN[cv.source]}
                      </span>
                      <div className="font-black text-[#F5F0E6] mt-1.5">{cv.title}</div>
                      {cv.description && <p className="text-xs text-[#B9B3A7] mt-0.5">{cv.description}</p>}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-[#68D391]">
                        {formatDiscountLabel(cv.discountType, cv.discountValue, cv.maxDiscountAmount)}
                      </div>
                      <span
                        className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          cv.status === 'used'
                            ? 'bg-[#222222] text-[#B9B3A7]'
                            : expired
                              ? 'bg-[#D64545]/15 text-[#F87171]'
                              : 'bg-[#278A57]/20 text-[#68D391]'
                        }`}
                      >
                        {cv.status === 'used' ? 'ব্যবহৃত' : expired ? 'মেয়াদোত্তীর্ণ' : 'সক্রিয়'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-[#2B241A] flex items-center justify-between text-[11px] text-[#B9B3A7]">
                    <div>
                      মিনিমাম ৳{cv.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(cv.expiresAt)}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(cv.code)}
                      className="inline-flex items-center gap-1 font-mono font-bold text-[#F5F0E6] px-2 py-1 rounded-lg bg-[#222222] hover:bg-[#278A57]/20"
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
          <h3 className="font-black text-[#F5F0E6] flex items-center gap-2 text-sm sm:text-base">
            <Sparkles className="w-4 h-4 text-amber-500" />
            সংগ্রহযোগ্য ভাউচার
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {claimableVouchers.map((v) => (
              <div key={v.id} className="rounded-2xl border border-[#D6B36A]/40 bg-[#D6B36A]/12 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-black text-[#F5F0E6] text-sm">{v.title}</div>
                  <div className="text-xs font-bold text-[#68D391] mt-0.5">
                    {formatDiscountLabel(v.discountType, v.discountValue, v.maxDiscountAmount)}
                  </div>
                  <div className="text-[11px] text-[#B9B3A7] mt-0.5">
                    মিনিমাম অর্ডার ৳{v.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(v.expiresAt)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleClaim(v)}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-[#111111] text-[#E8CC8A] text-xs font-extrabold disabled:opacity-60"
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
          <h3 className="font-black text-[#F5F0E6] flex items-center gap-2 text-sm sm:text-base">
            <Tag className="w-4 h-4 text-emerald-600" />
            চলমান প্রোমো কোড
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activePromos.map((p) => (
              <div key={p.id} className="rounded-2xl border border-[#332A1D] bg-[#1C1C1C] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-[#F5F0E6]">{p.title}</div>
                  <div className="text-xs font-bold text-[#68D391]">
                    {formatDiscountLabel(p.discountType, p.discountValue, p.maxDiscountAmount)}
                  </div>
                  <div className="text-[11px] text-[#B9B3A7]">
                    মিনিমাম ৳{p.minOrderAmount || 0} · মেয়াদ {formatShortDateBn(p.expiresAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(p.code)}
                  className="inline-flex items-center gap-1 font-mono font-black text-xs px-3 py-2 rounded-xl bg-[#111111] text-[#E8CC8A]"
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
          <h3 className="font-black text-[#F5F0E6] text-sm">চলমান অটো রিওয়ার্ড অফার</h3>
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
                <span className="font-black text-[#68D391]">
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
