import type {
  CustomerOrder,
  CustomerVoucher,
  DiscountValueType,
  OrderPaymentPlan,
  PaymentPricingSettings,
  VoucherDefinition,
} from '../types/business';
import { roundMoney } from './money';

export function getDefaultPaymentPricingSettings(): PaymentPricingSettings {
  return {
    codExtraCharge: 0,
    deliveryAdvanceDiscountType: 'fixed',
    deliveryAdvanceDiscountValue: 0,
    fullAdvanceDiscountType: 'fixed',
    fullAdvanceDiscountValue: 0,
    rewardRulesEnabled: true,
    updatedAt: '',
    updatedByUid: '',
  };
}

export function normalizePaymentPricingSettings(
  raw?: Partial<PaymentPricingSettings> | null
): PaymentPricingSettings {
  const def = getDefaultPaymentPricingSettings();
  if (!raw) return def;
  const toSafeNum = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  };
  const toType = (v: unknown): DiscountValueType => (v === 'percent' ? 'percent' : 'fixed');
  const dVal = toSafeNum(raw.deliveryAdvanceDiscountValue);
  const fVal = toSafeNum(raw.fullAdvanceDiscountValue);
  const dType = toType(raw.deliveryAdvanceDiscountType);
  const fType = toType(raw.fullAdvanceDiscountType);

  return {
    codExtraCharge: toSafeNum(raw.codExtraCharge),
    deliveryAdvanceDiscountType: dType,
    deliveryAdvanceDiscountValue: dType === 'percent' ? Math.min(100, dVal) : dVal,
    fullAdvanceDiscountType: fType,
    fullAdvanceDiscountValue: fType === 'percent' ? Math.min(100, fVal) : fVal,
    rewardRulesEnabled: raw.rewardRulesEnabled !== false,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export function normalizePromoCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function isIsoExpired(expiresAt?: string, nowMs = Date.now()): boolean {
  const clean = (expiresAt || '').trim();
  if (!clean) return false;
  // Support YYYY-MM-DD by treating end of day (23:59:59 Bangladesh time +06:00)
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? Date.parse(`${clean}T23:59:59+06:00`)
    : Date.parse(clean);
  if (Number.isNaN(parsed)) return false;
  return nowMs > parsed;
}

export function calculateDiscountAmount(params: {
  discountType: DiscountValueType;
  discountValue: number;
  baseAmount: number;
  maxDiscountAmount?: number;
}): number {
  const base = Math.max(0, roundMoney(params.baseAmount || 0));
  const value = Math.max(0, Number(params.discountValue) || 0);
  if (base <= 0 || value <= 0) return 0;

  let raw =
    params.discountType === 'percent'
      ? (base * Math.min(100, value)) / 100
      : value;

  const cap = Number(params.maxDiscountAmount) || 0;
  if (cap > 0 && raw > cap) {
    raw = cap;
  }
  if (raw > base) {
    raw = base;
  }
  return roundMoney(Math.max(0, raw));
}

export interface CheckoutPricingResult {
  productSubtotal: number;
  deliveryCharge: number;
  codExtraCharge: number;
  benefitDiscount: number;
  paymentDiscount: number;
  totalDiscount: number;
  finalTotal: number;
  payNowAmount: number;
  dueOnDeliveryAmount: number;
}

export function computeCheckoutPricing(params: {
  unitPrice: number;
  quantity: number;
  deliveryCharge: number;
  paymentPlan: OrderPaymentPlan;
  pricingSettings: PaymentPricingSettings;
  benefit?: {
    discountType: DiscountValueType;
    discountValue: number;
    minOrderAmount: number;
    maxDiscountAmount: number;
  } | null;
}): CheckoutPricingResult {
  const productSubtotal = roundMoney(Math.max(0, params.unitPrice) * Math.max(0, params.quantity));
  const deliveryCharge = roundMoney(Math.max(0, params.deliveryCharge));
  const codExtraCharge =
    params.paymentPlan === 'cod'
      ? roundMoney(Math.max(0, params.pricingSettings.codExtraCharge || 0))
      : 0;

  let benefitDiscount = 0;
  if (params.benefit && productSubtotal >= Math.max(0, params.benefit.minOrderAmount || 0)) {
    benefitDiscount = calculateDiscountAmount({
      discountType: params.benefit.discountType,
      discountValue: params.benefit.discountValue,
      baseAmount: productSubtotal,
      maxDiscountAmount: params.benefit.maxDiscountAmount,
    });
  }

  const afterBenefitSubtotal = roundMoney(Math.max(0, productSubtotal - benefitDiscount));
  const grossBeforePaymentDiscount = roundMoney(afterBenefitSubtotal + deliveryCharge);

  let paymentDiscount = 0;
  if (params.paymentPlan === 'delivery_advance') {
    paymentDiscount = calculateDiscountAmount({
      discountType: params.pricingSettings.deliveryAdvanceDiscountType,
      discountValue: params.pricingSettings.deliveryAdvanceDiscountValue,
      baseAmount: grossBeforePaymentDiscount,
    });
  } else if (params.paymentPlan === 'full_advance') {
    paymentDiscount = calculateDiscountAmount({
      discountType: params.pricingSettings.fullAdvanceDiscountType,
      discountValue: params.pricingSettings.fullAdvanceDiscountValue,
      baseAmount: grossBeforePaymentDiscount,
    });
  }

  // Total discount can never exceed productSubtotal + deliveryCharge
  const rawTotalDiscount = roundMoney(benefitDiscount + paymentDiscount);
  const maxDiscountAllowed = roundMoney(productSubtotal + deliveryCharge);
  const totalDiscount = Math.min(rawTotalDiscount, maxDiscountAllowed);
  const finalTotal = roundMoney(
    Math.max(0, productSubtotal + deliveryCharge + codExtraCharge - totalDiscount)
  );

  let payNowAmount = 0;
  let dueOnDeliveryAmount = finalTotal;
  if (params.paymentPlan === 'delivery_advance') {
    payNowAmount = Math.min(deliveryCharge, finalTotal);
    dueOnDeliveryAmount = roundMoney(Math.max(0, finalTotal - payNowAmount));
  } else if (params.paymentPlan === 'full_advance') {
    payNowAmount = finalTotal;
    dueOnDeliveryAmount = 0;
  }

  return {
    productSubtotal,
    deliveryCharge,
    codExtraCharge,
    benefitDiscount: Math.min(benefitDiscount, maxDiscountAllowed),
    paymentDiscount: roundMoney(Math.max(0, totalDiscount - Math.min(benefitDiscount, maxDiscountAllowed))),
    totalDiscount,
    finalTotal,
    payNowAmount,
    dueOnDeliveryAmount,
  };
}

export interface BenefitValidationResult {
  valid: boolean;
  reason?: string;
  discountAmount: number;
}

export function validateCustomerVoucherForSubtotal(
  voucher: CustomerVoucher,
  customerPhone: string,
  productSubtotal: number,
  nowMs = Date.now()
): BenefitValidationResult {
  if (voucher.customerPhone !== customerPhone) {
    return { valid: false, reason: 'এই ভাউচারটি আপনার মোবাইল নম্বরের জন্য প্রযোজ্য নয়।', discountAmount: 0 };
  }
  if (voucher.status === 'used') {
    return { valid: false, reason: 'এই ভাউচারটি ইতিমধ্যেই ব্যবহার করা হয়েছে।', discountAmount: 0 };
  }
  if (voucher.status === 'expired' || isIsoExpired(voucher.expiresAt, nowMs)) {
    return { valid: false, reason: 'এই ভাউচারটির মেয়াদ শেষ হয়ে গেছে।', discountAmount: 0 };
  }
  if (productSubtotal < (voucher.minOrderAmount || 0)) {
    return {
      valid: false,
      reason: `এই ভাউচারটি ব্যবহার করতে কমপক্ষে ৳${voucher.minOrderAmount} টাকার পণ্য কিনতে হবে।`,
      discountAmount: 0,
    };
  }
  const discountAmount = calculateDiscountAmount({
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    baseAmount: productSubtotal,
    maxDiscountAmount: voucher.maxDiscountAmount,
  });
  return { valid: true, discountAmount };
}

export function validatePromoForSubtotal(
  promo: VoucherDefinition,
  productSubtotal: number,
  customerUsedCount = 0,
  nowMs = Date.now()
): BenefitValidationResult {
  if (!promo.active) {
    return { valid: false, reason: 'এই প্রোমো কোডটি বর্তমানে বন্ধ রয়েছে।', discountAmount: 0 };
  }
  if (promo.voucherKind !== 'promo') {
    return { valid: false, reason: 'সঠিক প্রোমো কোড লিখুন।', discountAmount: 0 };
  }
  if (isIsoExpired(promo.expiresAt, nowMs)) {
    return { valid: false, reason: 'এই প্রোমো কোডটির মেয়াদ শেষ হয়ে গেছে।', discountAmount: 0 };
  }
  if (promo.usageLimit > 0 && promo.usedCount >= promo.usageLimit) {
    return { valid: false, reason: 'এই প্রোমো কোডের ব্যবহারের সীমা শেষ হয়ে গেছে।', discountAmount: 0 };
  }
  if (promo.perCustomerLimit > 0 && customerUsedCount >= promo.perCustomerLimit) {
    return { valid: false, reason: 'আপনি এই প্রোমো কোডটি ইতিমধ্যেই সর্বোচ্চ বার ব্যবহার করেছেন।', discountAmount: 0 };
  }
  if (productSubtotal < (promo.minOrderAmount || 0)) {
    return {
      valid: false,
      reason: `এই প্রোমো কোডের জন্য কমপক্ষে ৳${promo.minOrderAmount} টাকার পণ্য প্রয়োজন।`,
      discountAmount: 0,
    };
  }
  const discountAmount = calculateDiscountAmount({
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    baseAmount: productSubtotal,
    maxDiscountAmount: promo.maxDiscountAmount,
  });
  return { valid: true, discountAmount };
}

export function formatDiscountLabel(
  discountType: DiscountValueType,
  discountValue: number,
  maxDiscountAmount = 0
): string {
  if (discountType === 'percent') {
    const cap = maxDiscountAmount > 0 ? ` (সর্বোচ্চ ৳${maxDiscountAmount})` : '';
    return `${discountValue}% ছাড়${cap}`;
  }
  return `৳${discountValue} ছাড়`;
}

export function buildRewardPeriodKeys(nowDate = new Date()): {
  weekKey: string;
  monthKey: string;
} {
  // Shift to Bangladesh time (UTC+6)
  const dhakaMs = nowDate.getTime() + 6 * 60 * 60 * 1000;
  const d = new Date(dhakaMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const monthKey = `M${year}-${month}`;

  // ISO-style week number based on UTC-shifted Dhaka date
  const temp = new Date(Date.UTC(year, d.getUTCMonth(), d.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekKey = `W${temp.getUTCFullYear()}-${String(weekNo).padStart(2, '0')}`;

  return { weekKey, monthKey };
}

export function computeDeliveredStatsForCustomer(
  deliveredOrders: CustomerOrder[],
  nowMs = Date.now()
): {
  totalDeliveredCount: number;
  last7DaysCount: number;
  last30DaysCount: number;
  last30DaysSpend: number;
} {
  const ms7 = 7 * 24 * 60 * 60 * 1000;
  const ms30 = 30 * 24 * 60 * 60 * 1000;
  let totalDeliveredCount = 0;
  let last7DaysCount = 0;
  let last30DaysCount = 0;
  let last30DaysSpend = 0;

  for (const o of deliveredOrders) {
    if (o.status !== 'DELIVERED') continue;
    totalDeliveredCount += 1;
    const tsRaw = o.deliveredAt || o.updatedAt || o.createdAt;
    const ts = tsRaw ? Date.parse(tsRaw) : 0;
    const age = ts > 0 ? Math.max(0, nowMs - ts) : 0;
    if (ts > 0 && age <= ms7) {
      last7DaysCount += 1;
    }
    if (ts > 0 && age <= ms30) {
      last30DaysCount += 1;
      last30DaysSpend += Math.max(0, Number(o.finalTotal) || 0);
    }
  }

  return {
    totalDeliveredCount,
    last7DaysCount,
    last30DaysCount,
    last30DaysSpend: roundMoney(last30DaysSpend),
  };
}

export function sanitizeDocIdSegment(raw: string, maxLen = 40): string {
  return (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, maxLen) || 'item';
}

export function isValidPaymentPlanLabel(plan?: OrderPaymentPlan): string {
  if (plan === 'delivery_advance') return 'ডেলিভারি চার্জ অগ্রিম';
  if (plan === 'full_advance') return 'সম্পূর্ণ অগ্রিম পেমেন্ট';
  return 'Cash on Delivery (COD)';
}

export const VOUCHER_SOURCE_LABEL_BN: Record<CustomerVoucher['source'], string> = {
  first_order: 'প্রথম অর্ডার রিওয়ার্ড',
  weekly_reward: 'সাপ্তাহিক রিওয়ার্ড',
  monthly_reward: 'মাসিক রিওয়ার্ড',
  admin_gift: 'অ্যাডমিন গিফট ভাউচার',
  claimed: 'সংগৃহীত ভাউচার',
};

export const VOUCHER_TRIGGER_LABEL_BN: Record<VoucherDefinition['triggerType'], string> = {
  none: 'ম্যানুয়াল / প্রোমো',
  first_order: 'প্রথম অর্ডার ডেলিভারি',
  weekly_orders: '৭ দিনে নির্দিষ্ট অর্ডার',
  monthly_orders: 'মাসে নির্দিষ্ট অর্ডার',
  monthly_spend: 'মাসে নির্দিষ্ট কেনাকাটা',
};

export function createVoucherExpiryIso(validityDays: number, nowMs = Date.now()): string {
  const days = Math.floor(Number(validityDays) || 0);
  if (days <= 0) return '';
  return new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
}

export function formatShortDateBn(iso?: string): string {
  if (!iso) return 'মেয়াদহীন';
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(iso.trim())
    ? Date.parse(`${iso.trim()}T23:59:59+06:00`)
    : Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Dhaka',
    }).format(new Date(ts));
  } catch {
    return iso.slice(0, 10);
  }
}
