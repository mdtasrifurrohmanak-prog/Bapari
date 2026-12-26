import type {
  CustomerGroupTarget,
  CustomerOrder,
  CustomerProduct,
  DiscountValueType,
  NavigationSettings,
  PaymentMethodConfig,
  PaymentSettings,
  Product,
  ProductScheduledDiscount,
  PromoVoucher,
  StorefrontPaymentMethod,
  VoucherRedemption,
  VoucherRule,
} from '../types/business';
import { getDhakaDateString } from './dhakaTime';
import { mulMoney, parsePositivePrice, roundMoney } from './money';

export const BD_DIVISIONS = [
  'ঢাকা',
  'চট্টগ্রাম',
  'রাজশাহী',
  'খুলনা',
  'বরিশাল',
  'সিলেট',
  'রংপুর',
  'ময়মনসিংহ',
] as const;

export function getDefaultPaymentMethodConfig(
  method: StorefrontPaymentMethod
): PaymentMethodConfig {
  switch (method) {
    case 'cod':
      return {
        enabled: true,
        labelBn: 'Cash on Delivery (COD)',
        accountNumber: '',
        accountType: '',
        instructions: 'পণ্য হাতে পেয়ে ডেলিভারি ম্যানের কাছে টাকা পরিশোধ করবেন।',
        discountType: 'fixed',
        discountValue: 0,
        additionalCharge: 0,
        deliveryAdvanceDiscount: 0,
        minOrderAmount: 0,
        customerGroup: 'all',
      };
    case 'bkash':
      return {
        enabled: true,
        labelBn: 'bKash Advance Payment',
        accountNumber: '',
        accountType: 'Personal',
        instructions: 'Send Money করার পর Transaction ID লিখে সাবমিট করুন। মালিক যাচাই করার পর অর্ডার Paid হিসেবে নিশ্চিত হবে।',
        discountType: 'fixed',
        discountValue: 0,
        additionalCharge: 0,
        deliveryAdvanceDiscount: 0,
        minOrderAmount: 0,
        customerGroup: 'all',
      };
    case 'nagad':
      return {
        enabled: true,
        labelBn: 'Nagad Advance Payment',
        accountNumber: '',
        accountType: 'Personal',
        instructions: 'Send Money করার পর Transaction ID লিখে সাবমিট করুন। মালিক যাচাই করার পর অর্ডার Paid হিসেবে নিশ্চিত হবে।',
        discountType: 'fixed',
        discountValue: 0,
        additionalCharge: 0,
        deliveryAdvanceDiscount: 0,
        minOrderAmount: 0,
        customerGroup: 'all',
      };
    case 'manual':
      return {
        enabled: false,
        labelBn: 'Manual Payment Verification',
        accountNumber: '',
        accountType: 'Bank / Rocket',
        instructions: 'নির্ধারিত নম্বরে টাকা পাঠিয়ে Transaction ID অথবা রেফারেন্স নম্বর লিখে সাবমিট করুন।',
        discountType: 'fixed',
        discountValue: 0,
        additionalCharge: 0,
        deliveryAdvanceDiscount: 0,
        minOrderAmount: 0,
        customerGroup: 'all',
      };
  }
}

export function getDefaultPaymentSettings(): PaymentSettings {
  return {
    id: 'payments',
    cod: getDefaultPaymentMethodConfig('cod'),
    bkash: getDefaultPaymentMethodConfig('bkash'),
    nagad: getDefaultPaymentMethodConfig('nagad'),
    manual: getDefaultPaymentMethodConfig('manual'),
    discountPriority: 'scheduled_then_payment_then_voucher',
    updatedAt: '',
    updatedByUid: '',
  };
}

export function getDefaultNavigationSettings(): NavigationSettings {
  return {
    id: 'navigation',
    showHome: true,
    showShoes: true,
    showSandals: true,
    showPanjabi: true,
    showThreePiece: true,
    showAllProducts: true,
    showOffers: true,
    showContact: true,
    showAbout: true,
    showBottomNav: true,
    contactMessage: 'যেকোনো পণ্য বা অর্ডার সম্পর্কে জানতে সরাসরি কল করুন অথবা WhatsApp-এ মেসেজ দিন।',
    updatedAt: '',
    updatedByUid: '',
  };
}

/**
 * Parse a YYYY-MM-DD + HH:mm pair in Asia/Dhaka (+06:00) into UTC epoch milliseconds.
 */
export function parseDhakaDateTimeMs(dateStr: string, timeStr = '00:00'): number | null {
  const cleanDate = (dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  const cleanTime = /^\d{2}:\d{2}$/.test((timeStr || '').trim()) ? timeStr.trim() : '00:00';
  const parsed = Date.parse(`${cleanDate}T${cleanTime}:00+06:00`);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface EvaluatedScheduledDiscount {
  active: boolean;
  originalPrice: number;
  discountedPrice: number;
  savingsPerUnit: number;
  percentOff: number;
  remainingMs: number;
  discountType: DiscountValueType;
  discountValue: number;
  endsAtMs: number | null;
}

export function evaluateScheduledDiscount(
  product: Pick<Product | CustomerProduct, 'sellingPrice' | 'scheduledDiscount'>,
  nowMs = Date.now()
): EvaluatedScheduledDiscount {
  const originalPrice = roundMoney(parsePositivePrice(product.sellingPrice) ?? 0);
  const sd: ProductScheduledDiscount | undefined = product.scheduledDiscount;
  if (!sd || !sd.enabled || originalPrice <= 0 || Number(sd.discountValue) <= 0) {
    return {
      active: false,
      originalPrice,
      discountedPrice: originalPrice,
      savingsPerUnit: 0,
      percentOff: 0,
      remainingMs: 0,
      discountType: 'fixed',
      discountValue: 0,
      endsAtMs: null,
    };
  }

  const startMs = parseDhakaDateTimeMs(sd.startDate, sd.startTime || '00:00');
  const endMs = parseDhakaDateTimeMs(sd.endDate, sd.endTime || '23:59');
  if (startMs === null || endMs === null || endMs <= startMs) {
    return {
      active: false,
      originalPrice,
      discountedPrice: originalPrice,
      savingsPerUnit: 0,
      percentOff: 0,
      remainingMs: 0,
      discountType: sd.discountType,
      discountValue: Number(sd.discountValue),
      endsAtMs: endMs,
    };
  }

  if (nowMs < startMs || nowMs > endMs) {
    return {
      active: false,
      originalPrice,
      discountedPrice: originalPrice,
      savingsPerUnit: 0,
      percentOff: 0,
      remainingMs: 0,
      discountType: sd.discountType,
      discountValue: Number(sd.discountValue),
      endsAtMs: endMs,
    };
  }

  const rawDiscount =
    sd.discountType === 'percent'
      ? (originalPrice * Math.min(99, Number(sd.discountValue))) / 100
      : Number(sd.discountValue);

  const savingsPerUnit = roundMoney(Math.max(0, Math.min(originalPrice - 1, rawDiscount)));
  const discountedPrice = roundMoney(Math.max(1, originalPrice - savingsPerUnit));
  const percentOff =
    originalPrice > 0 ? Math.round((savingsPerUnit / originalPrice) * 100) : 0;

  return {
    active: savingsPerUnit > 0,
    originalPrice,
    discountedPrice,
    savingsPerUnit,
    percentOff,
    remainingMs: Math.max(0, endMs - nowMs),
    discountType: sd.discountType,
    discountValue: Number(sd.discountValue),
    endsAtMs: endMs,
  };
}

export function formatCountdownShortBn(ms: number): string {
  if (ms <= 0) return 'শেষ';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days} দিন ${hrs} ঘণ্টা`;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isCustomerEligibleForGroup(
  group: CustomerGroupTarget,
  opts: { isRegistered: boolean; completedOrdersCount: number }
): boolean {
  if (group === 'all') return true;
  if (group === 'registered') return opts.isRegistered;
  if (group === 'guest') return !opts.isRegistered;
  if (group === 'returning') return opts.completedOrdersCount > 0;
  return true;
}

export function validateVoucher(params: {
  voucher: PromoVoucher | null | undefined;
  orderSubtotal: number;
  customerPhone: string;
  customerUid?: string;
  redemptions: VoucherRedemption[];
  todayStr?: string;
}): { valid: boolean; error?: string; discountAmount: number } {
  const { voucher, orderSubtotal, customerPhone, customerUid, redemptions } = params;
  if (!voucher) {
    return { valid: false, error: 'প্রোমো কোডটি পাওয়া যায়নি।', discountAmount: 0 };
  }
  if (!voucher.active) {
    return { valid: false, error: 'এই ভাউচারটি বর্তমানে নিষ্ক্রিয় রয়েছে।', discountAmount: 0 };
  }
  const today = params.todayStr || getDhakaDateString();
  if (voucher.startDate && today < voucher.startDate) {
    return { valid: false, error: `এই ভাউচারটি ${voucher.startDate} তারিখ থেকে চালু হবে।`, discountAmount: 0 };
  }
  if (voucher.expiryDate && today > voucher.expiryDate) {
    return { valid: false, error: 'এই ভাউচারের মেয়াদ শেষ হয়ে গেছে।', discountAmount: 0 };
  }
  if (voucher.assignedToPhone && customerPhone && voucher.assignedToPhone !== customerPhone) {
    return { valid: false, error: 'এই ভাউচারটি অন্য কাস্টমার অ্যাকাউন্টের জন্য সংরক্ষিত।', discountAmount: 0 };
  }
  if (voucher.assignedToUid && customerUid && voucher.assignedToUid !== customerUid) {
    return { valid: false, error: 'এই ভাউচারটি অন্য অ্যাকাউন্টের জন্য সংরক্ষিত।', discountAmount: 0 };
  }
  if (voucher.minPurchaseAmount > 0 && orderSubtotal < voucher.minPurchaseAmount) {
    return {
      valid: false,
      error: `এই ভাউচার ব্যবহারের জন্য ন্যূনতম ৳${voucher.minPurchaseAmount} টাকার পণ্য হতে হবে।`,
      discountAmount: 0,
    };
  }
  if (voucher.totalUsageLimit > 0 && voucher.totalUsedCount >= voucher.totalUsageLimit) {
    return { valid: false, error: 'এই ভাউচারের মোট ব্যবহারের সীমা শেষ হয়ে গেছে।', discountAmount: 0 };
  }
  if (voucher.perCustomerUsageLimit > 0) {
    const usedByCustomer = redemptions.filter(
      (r) =>
        r.voucherId === voucher.id &&
        ((customerPhone && r.customerPhone === customerPhone) ||
          (customerUid && r.customerUid === customerUid))
    ).length;
    if (usedByCustomer >= voucher.perCustomerUsageLimit) {
      return { valid: false, error: 'আপনি এই ভাউচারটি সর্বোচ্চ সংখ্যকবার ব্যবহার করে ফেলেছেন।', discountAmount: 0 };
    }
  }

  const raw =
    voucher.discountType === 'percent'
      ? (orderSubtotal * Math.min(99, voucher.discountValue)) / 100
      : voucher.discountValue;
  const cappedByMax =
    voucher.maxDiscount > 0 ? Math.min(raw, voucher.maxDiscount) : raw;
  const discountAmount = roundMoney(Math.max(0, Math.min(orderSubtotal, cappedByMax)));
  return { valid: true, discountAmount };
}

export interface CheckoutPriceBreakdown {
  originalUnitPrice: number;
  effectiveUnitPrice: number;
  originalSubtotal: number;
  scheduledDiscountTotal: number;
  productSubtotalAfterScheduled: number;
  deliveryCharge: number;
  paymentDiscount: number;
  paymentAdditionalCharge: number;
  voucherDiscount: number;
  totalDiscount: number;
  grandTotal: number;
  payableAdvanceAmount: number;
  dueOnDeliveryAmount: number;
}

export function calculateCheckoutBreakdown(params: {
  product: Pick<Product | CustomerProduct, 'sellingPrice' | 'scheduledDiscount'>;
  quantity: number;
  deliveryCharge: number;
  paymentMethod: StorefrontPaymentMethod;
  paymentAdvanceMode: 'full' | 'delivery_only';
  paymentSettings: PaymentSettings;
  isRegistered: boolean;
  completedOrdersCount: number;
  appliedVoucherDiscount: number;
  nowMs?: number;
}): CheckoutPriceBreakdown {
  const qty = Math.max(1, Math.floor(Number(params.quantity) || 1));
  const sched = evaluateScheduledDiscount(params.product, params.nowMs);
  const originalSubtotal = mulMoney(qty, sched.originalPrice);
  const scheduledDiscountTotal = sched.active ? mulMoney(qty, sched.savingsPerUnit) : 0;
  const productSubtotalAfterScheduled = roundMoney(Math.max(0, originalSubtotal - scheduledDiscountTotal));
  const deliveryCharge = roundMoney(Math.max(0, params.deliveryCharge));

  const cfg = params.paymentSettings[params.paymentMethod];
  const eligibleGroup = isCustomerEligibleForGroup(cfg.customerGroup, {
    isRegistered: params.isRegistered,
    completedOrdersCount: params.completedOrdersCount,
  });
  const meetsMin = cfg.minOrderAmount <= 0 || productSubtotalAfterScheduled >= cfg.minOrderAmount;

  let paymentDiscount = 0;
  let paymentAdditionalCharge = 0;

  if (cfg.enabled && eligibleGroup && meetsMin) {
    paymentAdditionalCharge = roundMoney(Math.max(0, cfg.additionalCharge || 0));
    if (
      params.paymentMethod !== 'cod' &&
      params.paymentAdvanceMode === 'delivery_only' &&
      (cfg.deliveryAdvanceDiscount ?? 0) > 0
    ) {
      paymentDiscount = roundMoney(
        Math.max(0, Math.min(productSubtotalAfterScheduled, cfg.deliveryAdvanceDiscount ?? 0))
      );
    } else if (cfg.discountValue > 0) {
      const rawPayDisc =
        cfg.discountType === 'percent'
          ? (productSubtotalAfterScheduled * Math.min(99, cfg.discountValue)) / 100
          : cfg.discountValue;
      paymentDiscount = roundMoney(Math.max(0, Math.min(productSubtotalAfterScheduled, rawPayDisc)));
    }
  }

  let voucherDiscount = roundMoney(Math.max(0, params.appliedVoucherDiscount || 0));

  // Enforce Admin discount priority so discounts never unfairly double-stack
  const mode = params.paymentSettings.discountPriority || 'scheduled_then_payment_then_voucher';
  let finalScheduled = scheduledDiscountTotal;
  let finalPaymentDisc = paymentDiscount;
  let finalVoucherDisc = voucherDiscount;

  if (mode === 'best_single') {
    const maxVal = Math.max(finalScheduled, finalPaymentDisc, finalVoucherDisc);
    if (maxVal === finalScheduled) {
      finalPaymentDisc = 0;
      finalVoucherDisc = 0;
    } else if (maxVal === finalPaymentDisc) {
      finalScheduled = 0;
      finalVoucherDisc = 0;
    } else {
      finalScheduled = 0;
      finalPaymentDisc = 0;
    }
  } else {
    // Prevent combined discount from exceeding product subtotal (leaving minimum ৳0 product cost)
    const afterSched = Math.max(0, originalSubtotal - finalScheduled);
    finalPaymentDisc = Math.min(finalPaymentDisc, afterSched);
    const afterPay = Math.max(0, afterSched - finalPaymentDisc);
    finalVoucherDisc = Math.min(finalVoucherDisc, afterPay);
  }

  const totalDiscount = roundMoney(finalScheduled + finalPaymentDisc + finalVoucherDisc);
  const grandTotal = roundMoney(
    Math.max(0, originalSubtotal - totalDiscount + deliveryCharge + paymentAdditionalCharge)
  );

  let payableAdvanceAmount = 0;
  let dueOnDeliveryAmount = grandTotal;
  if (params.paymentMethod !== 'cod') {
    if (params.paymentAdvanceMode === 'delivery_only') {
      payableAdvanceAmount = Math.min(grandTotal, deliveryCharge);
      dueOnDeliveryAmount = roundMoney(Math.max(0, grandTotal - payableAdvanceAmount));
    } else {
      payableAdvanceAmount = grandTotal;
      dueOnDeliveryAmount = 0;
    }
  }

  return {
    originalUnitPrice: sched.originalPrice,
    effectiveUnitPrice: roundMoney(Math.max(0, (originalSubtotal - finalScheduled) / qty)),
    originalSubtotal,
    scheduledDiscountTotal: finalScheduled,
    productSubtotalAfterScheduled: roundMoney(Math.max(0, originalSubtotal - finalScheduled)),
    deliveryCharge,
    paymentDiscount: finalPaymentDisc,
    paymentAdditionalCharge,
    voucherDiscount: finalVoucherDisc,
    totalDiscount,
    grandTotal,
    payableAdvanceAmount,
    dueOnDeliveryAmount,
  };
}

export function computeVoucherEligibilityForCustomer(params: {
  rules: VoucherRule[];
  orders: CustomerOrder[];
  existingVouchers: PromoVoucher[];
  customerPhone: string;
  customerUid?: string;
}): Array<{ rule: VoucherRule; earned: boolean; reason: string; existingVoucher?: PromoVoucher }> {
  const delivered = params.orders.filter(
    (o) =>
      o.status === 'DELIVERED' &&
      ((params.customerPhone && o.customerPhone === params.customerPhone) ||
        (params.customerUid && o.customerUid === params.customerUid))
  );
  const totalSpend = delivered.reduce((sum, o) => sum + Number(o.finalTotal || 0), 0);
  const activeRules = params.rules.filter((r) => r.active);

  return activeRules.map((rule) => {
    let earned = false;
    let reason = '';
    if (rule.triggerType === 'first_order') {
      earned = delivered.length === 0;
      reason = earned ? 'আপনার প্রথম অর্ডারের জন্য প্রস্তুত!' : 'প্রথম অর্ডার সম্পন্ন হয়েছে';
    } else if (rule.triggerType === 'completed_orders_count') {
      earned = delivered.length >= rule.thresholdValue;
      reason = earned
        ? `${rule.thresholdValue}টি অর্ডার সম্পন্ন হওয়ায় আনলক হয়েছে!`
        : `আরো ${Math.max(0, rule.thresholdValue - delivered.length)}টি অর্ডার সম্পন্ন হলে পাবেন`;
    } else {
      earned = totalSpend >= rule.thresholdValue;
      reason = earned
        ? `৳${rule.thresholdValue}+ কেনাকাটার লক্ষ্য পূরণ হয়েছে!`
        : `আরো ৳${Math.max(0, Math.round(rule.thresholdValue - totalSpend))} কেনাকাটা হলে পাবেন`;
    }

    const existingVoucher = params.existingVouchers.find(
      (v) =>
        v.code.startsWith((rule.codePrefix || '').toUpperCase()) &&
        ((params.customerPhone && v.assignedToPhone === params.customerPhone) ||
          (params.customerUid && v.assignedToUid === params.customerUid))
    );

    return { rule, earned, reason, existingVoucher };
  });
}

export function triggerJsonBackupDownload(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
