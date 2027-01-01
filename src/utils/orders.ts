import type { InvoiceStatus, OrderRequestStatus, OrderStatus } from '../types/business';
import { getDhakaDateString } from './dhakaTime';
import { mulMoney, roundMoney } from './money';

export interface DeliveryOption {
  id: string;
  labelBn: string;
  subtitleBn: string;
  charge: number;
}

export const DELIVERY_OPTIONS: DeliveryOption[] = [
  {
    id: 'inside_dhaka',
    labelBn: 'ঢাকার ভেতরে হোম ডেলিভারি',
    subtitleBn: '১–২ কার্যদিবস',
    charge: 70,
  },
  {
    id: 'outside_dhaka',
    labelBn: 'ঢাকার বাইরে হোম ডেলিভারি',
    subtitleBn: '২–৪ কার্যদিবস (কুরিয়ার)',
    charge: 130,
  },
  {
    id: 'pickup',
    labelBn: 'দোকান থেকে সংগ্রহ (Pickup)',
    subtitleBn: 'কোনো ডেলিভারি চার্জ নেই',
    charge: 0,
  },
];

export const ALLOWED_DIRECT_DELIVERY_CHARGES = [0, 70, 130] as const;

export interface OrderPricingBreakdown {
  unitPrice: number;
  quantity: number;
  productTotal: number;
  deliveryCharge: number;
  otherCharges: number;
  discount: number;
  finalTotal: number;
}

export function calculateOrderTotal(params: {
  unitPrice: number;
  quantity: number;
  deliveryCharge: number;
  otherCharges?: number;
  discount: number;
}): OrderPricingBreakdown {
  const unitPrice = roundMoney(Math.max(0, Number(params.unitPrice) || 0));
  const quantity = Math.max(1, Math.floor(Number(params.quantity) || 1));
  const productTotal = mulMoney(quantity, unitPrice);
  const deliveryCharge = roundMoney(Math.max(0, Number(params.deliveryCharge) || 0));
  const otherCharges = roundMoney(Math.max(0, Number(params.otherCharges) || 0));
  const maxDiscount = roundMoney(productTotal + deliveryCharge + otherCharges);
  const rawDiscount = roundMoney(Math.max(0, Number(params.discount) || 0));
  const discount = Math.min(rawDiscount, maxDiscount);
  const finalTotal = roundMoney(Math.max(0, productTotal + deliveryCharge + otherCharges - discount));
  return {
    unitPrice,
    quantity,
    productTotal,
    deliveryCharge,
    otherCharges,
    discount,
    finalTotal,
  };
}

export function generateShortCode(prefix: 'REQ' | 'ORD'): string {
  const datePart = getDhakaDateString().replace(/-/g, '');
  const randBytes = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randBytes);
  } else {
    randBytes[0] = Math.floor(Math.random() * 1_000_000);
  }
  const suffix = String(randBytes[0] % 100000).padStart(5, '0');
  return `${prefix}-${datePart}-${suffix}`;
}

export function buildCustomerIdFromPhone(normalizedPhone: string): string {
  const digits = normalizedPhone.replace(/\D/g, '').slice(0, 24);
  return `cust_${digits || 'guest'}`;
}

export function isOfferExpired(offerExpiry: string): boolean {
  if (!offerExpiry) return false;
  const expiryMs = Date.parse(offerExpiry);
  if (!Number.isFinite(expiryMs)) return false;
  return Date.now() > expiryMs;
}

export const ORDER_STATUS_META: Record<
  OrderRequestStatus,
  { labelBn: string; shortBn: string; badgeClass: string; dotColor: string }
> = {
  PENDING_ADMIN_REVIEW: {
    labelBn: 'অ্যাডমিন যাচাইয়ের অপেক্ষায়',
    shortBn: 'যাচাই চলছে',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  AWAITING_CUSTOMER_CONFIRMATION: {
    labelBn: 'কাস্টমার কনফার্মেশনের অপেক্ষায়',
    shortBn: 'কনফার্ম করুন',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    dotColor: 'bg-blue-500',
  },
  CONFIRMED: {
    labelBn: 'অর্ডার কনফার্ম হয়েছে',
    shortBn: 'কনফার্মড',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotColor: 'bg-emerald-600',
  },
  PROCESSING: {
    labelBn: 'প্রস্তুত করা হচ্ছে',
    shortBn: 'প্রসেসিং',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotColor: 'bg-indigo-500',
  },
  READY_FOR_DELIVERY: {
    labelBn: 'ডেলিভারির জন্য প্রস্তুত',
    shortBn: 'প্রস্তুত',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    dotColor: 'bg-teal-600',
  },
  SHIPPED: {
    labelBn: 'কুরিয়ারে পাঠানো হয়েছে',
    shortBn: 'পাঠানো হয়েছে',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    dotColor: 'bg-purple-600',
  },
  DELIVERED: {
    labelBn: 'ডেলিভারি সম্পন্ন',
    shortBn: 'ডেলিভার্ড',
    badgeClass: 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)] border-[var(--theme-border-strong)]',
    dotColor: 'bg-[var(--theme-btn-primary)]',
  },
  CUSTOMER_CANCELLED: {
    labelBn: 'কাস্টমার বাতিল করেছেন',
    shortBn: 'বাতিল (কাস্টমার)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotColor: 'bg-rose-500',
  },
  ADMIN_CANCELLED: {
    labelBn: 'দোকান থেকে বাতিল করা হয়েছে',
    shortBn: 'বাতিল (দোকান)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotColor: 'bg-rose-600',
  },
};

export const PAYMENT_STATUS_LABEL_BN: Record<InvoiceStatus, { labelBn: string; className: string }> = {
  unpaid: { labelBn: 'অপরিশোধিত', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  partial: { labelBn: 'আংশিক পরিশোধিত', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  paid: { labelBn: 'পরিশোধিত', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelled: { labelBn: 'বাতিল', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

export const TRACKING_TIMELINE_STEPS: Array<{ status: OrderRequestStatus; labelBn: string }> = [
  { status: 'PENDING_ADMIN_REVIEW', labelBn: 'অর্ডার রিকোয়েস্ট জমা হয়েছে' },
  { status: 'AWAITING_CUSTOMER_CONFIRMATION', labelBn: 'চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠানো হয়েছে' },
  { status: 'CONFIRMED', labelBn: 'অর্ডার কনফার্ম হয়েছে' },
  { status: 'PROCESSING', labelBn: 'প্রস্তুত করা হচ্ছে (Processing)' },
  { status: 'READY_FOR_DELIVERY', labelBn: 'ডেলিভারির জন্য প্রস্তুত' },
  { status: 'SHIPPED', labelBn: 'ডেলিভারিতে পাঠানো হয়েছে (Shipped)' },
  { status: 'DELIVERED', labelBn: 'ডেলিভারি সম্পন্ন হয়েছে (Delivered)' },
];

export function getTrackingStepIndex(status: OrderRequestStatus): number {
  const idx = TRACKING_TIMELINE_STEPS.findIndex((s) => s.status === status);
  return idx;
}

export const NEXT_ADMIN_ORDER_STATUSES: Array<{ status: OrderStatus; labelBn: string }> = [
  { status: 'PROCESSING', labelBn: 'প্রস্তুত করা হচ্ছে (Processing)' },
  { status: 'READY_FOR_DELIVERY', labelBn: 'ডেলিভারির জন্য প্রস্তুত' },
  { status: 'SHIPPED', labelBn: 'পাঠানো হয়েছে (Shipped)' },
  { status: 'DELIVERED', labelBn: 'ডেলিভারি সম্পন্ন (Delivered)' },
];

export const BD_DISTRICTS: string[] = [
  'ঢাকা', 'গাজীপুর', 'নারায়ণগঞ্জ', 'নরসিংদী', 'মানিকগঞ্জ', 'মুন্সীগঞ্জ', 'টাঙ্গাইল', 'কিশোরগঞ্জ', 'মাদারীপুর', 'শরীয়তপুর', 'গোপালগঞ্জ', 'ফরিদপুর', 'রাজবাড়ী',
  'চট্টগ্রাম', 'কক্সবাজার', 'কুমিল্লা', 'ব্রাহ্মণবাড়িয়া', 'চাঁদপুর', 'ফেনী', 'লক্ষ্মীপুর', 'নোয়াখালী', 'রাঙ্গামাটি', 'খাগড়াছড়ি', 'বান্দরবান',
  'রাজশাহী', 'বগুড়া', 'পাবনা', 'সিরাজগঞ্জ', 'নাটোর', 'নওগাঁ', 'জয়পুরহাট', 'চাঁপাইনবাবগঞ্জ',
  'খুলনা', 'যশোর', 'সাতক্ষীরা', 'বাগেরহাট', 'ঝিনাইদহ', 'কুষ্টিয়া', 'চুয়াডাঙ্গা', 'মেহেরপুর', 'মাগুরা', 'নড়াইল',
  'সিলেট', 'মৌলভীবাজার', 'হবিগঞ্জ', 'সুনামগঞ্জ',
  'রংপুর', 'দিনাজপুর', 'নীলফামারী', 'লালমনিরহাট', 'কুড়িগ্রাম', 'গাইবান্ধা', 'ঠাকুরগাঁও', 'পঞ্চগড়',
  'বরিশাল', 'পটুয়াখালী', 'ভোলা', 'পিরোজপুর', 'বরগুনা', 'ঝালকাঠি',
  'ময়মনসিংহ', 'জামালপুর', 'নেত্রকোনা', 'শেরপুর',
];

export function isWebNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestWebNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isWebNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function triggerOptionalBrowserNotification(title: string, body: string): void {
  if (!isWebNotificationSupported()) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/favicon-32x32.png',
    });
  } catch {
    // Ignore when blocked by browser/webview
  }
}

// ---------------------------------------------------------------------------
// Customer Cancellation & 24-Hour Return / Refund Policy Helpers
// ---------------------------------------------------------------------------

export const RETURN_WINDOW_HOURS = 24;
export const RETURN_WINDOW_MS = RETURN_WINDOW_HOURS * 60 * 60 * 1000;

export const RETURN_REASONS: string[] = [
  'ভুল সাইজ পেয়েছি',
  'ভুল রঙ বা ডিজাইন পেয়েছি',
  'পণ্যে ত্রুটি / ড্যামেজ আছে',
  'বিবরণের সাথে মিল নেই',
  'অন্যান্য কারণ',
];

export const RETURN_STATUS_META: Record<
  'NONE' | 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'RECEIVED',
  { labelBn: string; className: string }
> = {
  NONE: { labelBn: 'কোনো রিটার্ন নেই', className: 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]' },
  REQUESTED: { labelBn: 'রিটার্ন রিকোয়েস্ট পর্যালোচনাধীন', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  APPROVED: { labelBn: 'রিটার্ন অনুমোদিত', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  REJECTED: { labelBn: 'রিটার্ন প্রত্যাখ্যাত', className: 'bg-rose-50 text-rose-800 border-rose-200' },
  RECEIVED: { labelBn: 'রিটার্ন পণ্য গ্রহণ করা হয়েছে', className: 'bg-blue-50 text-blue-800 border-blue-200' },
};

export const REFUND_STATUS_META: Record<
  'none' | 'pending' | 'refunded',
  { labelBn: string; className: string }
> = {
  none: { labelBn: 'প্রযোজ্য নয়', className: 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)] border-[var(--theme-border)]' },
  pending: { labelBn: 'রিফান্ড প্রক্রিয়াধীন', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  refunded: { labelBn: 'রিফান্ড সম্পন্ন', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
};

/** Customers can cancel anytime before status becomes SHIPPED (Courier Shipped). */
export function canCustomerCancelStatus(status: OrderRequestStatus): boolean {
  return (
    status === 'PENDING_ADMIN_REVIEW' ||
    status === 'AWAITING_CUSTOMER_CONFIRMATION' ||
    status === 'CONFIRMED' ||
    status === 'PROCESSING' ||
    status === 'READY_FOR_DELIVERY'
  );
}

/** Extract millisecond epoch from a Firestore Timestamp or ISO date string. */
export function resolveTimestampMs(value: unknown, fallbackIso?: string): number | null {
  if (value && typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) {
      return maybe.seconds * 1000;
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (fallbackIso && fallbackIso.trim()) {
    const ms = Date.parse(fallbackIso);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}

/** Remaining milliseconds inside the 24-hour return window (0 if expired or missing). */
export function getReturnWindowRemainingMs(
  deliveredAtServer: unknown,
  deliveredAtIso?: string,
  nowMs: number = Date.now()
): number {
  const deliveredMs = resolveTimestampMs(deliveredAtServer, deliveredAtIso);
  if (!deliveredMs) return 0;
  return Math.max(0, deliveredMs + RETURN_WINDOW_MS - nowMs);
}

/** Format remaining milliseconds cleanly in Bangla HH:MM:SS. */
export function formatRemainingDurationBn(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)} ঘণ্টা ${pad(minutes)} মি. ${pad(seconds)} সে.`;
}

/**
 * Policy-locked refundable product amount:
 * - Original delivery charge is NON-REFUNDABLE
 * - Return courier charge is paid by Bapari Shop (0 for customer)
 * - Only product value (unitPrice * qty minus discount allocated to product) is refunded.
 */
export function calculateRefundableProductAmount(params: {
  adminFinalPrice: number;
  quantity: number;
  discount: number;
}): number {
  const productTotal = mulMoney(
    Math.max(1, Math.floor(Number(params.quantity) || 1)),
    Math.max(0, Number(params.adminFinalPrice) || 0)
  );
  const discount = roundMoney(Math.max(0, Number(params.discount) || 0));
  return roundMoney(Math.max(0, productTotal - Math.min(discount, productTotal)));
}

