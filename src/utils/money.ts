import type { InvoiceStatus, PaymentEntry, PaymentMethod } from '../types/business';

export const PAYMENT_METHOD_META: Record<
  PaymentMethod,
  { id: PaymentMethod; labelBn: string; shortLabel: string; badgeBg: string; badgeText: string }
> = {
  cash: {
    id: 'cash',
    labelBn: 'ক্যাশ (Delivery Man / নগদ)',
    shortLabel: 'ক্যাশ',
    badgeBg: '#ECFDF5',
    badgeText: '#065F46',
  },
  bkash: {
    id: 'bkash',
    labelBn: 'বিকাশ (bKash)',
    shortLabel: 'বিকাশ',
    badgeBg: '#FDF2F8',
    badgeText: '#9D174D',
  },
  nagad: {
    id: 'nagad',
    labelBn: 'নগদ (Nagad)',
    shortLabel: 'নগদ (Nagad)',
    badgeBg: '#FFF7ED',
    badgeText: '#9A3412',
  },
  bank: {
    id: 'bank',
    labelBn: 'ব্যাংক ট্রান্সফার (Bank Transfer)',
    shortLabel: 'ব্যাংক',
    badgeBg: '#EFF6FF',
    badgeText: '#1D4ED8',
  },
  rocket: {
    id: 'rocket',
    labelBn: 'রকেট (Rocket)',
    shortLabel: 'রকেট',
    badgeBg: '#F5F3FF',
    badgeText: '#5B21B6',
  },
  other: {
    id: 'other',
    labelBn: 'অন্যান্য (Other)',
    shortLabel: 'অন্যান্য',
    badgeBg: '#F1F5F9',
    badgeText: '#334155',
  },
};

export const PAYMENT_METHODS_LIST: PaymentMethod[] = ['cash', 'bkash', 'nagad', 'bank', 'rocket', 'other'];

export function toPaisa(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromPaisa(paisa: number): number {
  return Math.round(paisa) / 100;
}

export function roundMoney(amount: number): number {
  return fromPaisa(toPaisa(amount));
}

const BENGALI_NUM_MAP: Record<string, string> = {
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

export function parsePositivePrice(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : undefined;
  }
  if (typeof value === 'string') {
    const ascii = value
      .replace(/[০-৯]/g, (ch) => BENGALI_NUM_MAP[ch] ?? ch)
      .replace(/[,৳\s]/g, '');
    if (!ascii) return undefined;
    const parsed = Number(ascii);
    return Number.isFinite(parsed) && parsed > 0 ? roundMoney(parsed) : undefined;
  }
  return undefined;
}

export function addMoney(...amounts: number[]): number {
  const totalPaisa = amounts.reduce((sum, val) => sum + toPaisa(val), 0);
  return fromPaisa(totalPaisa);
}

export function subMoney(a: number, b: number): number {
  return fromPaisa(toPaisa(a) - toPaisa(b));
}

export function mulMoney(qty: number, unitPrice: number): number {
  if (!Number.isFinite(qty) || !Number.isFinite(unitPrice)) return 0;
  return fromPaisa(Math.round(qty * toPaisa(unitPrice)));
}

export function formatBDT(amount: number, showSymbol = true): string {
  const clean = roundMoney(amount);
  const hasDecimals = Math.abs(clean % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(clean);
  return showSymbol ? `৳${formatted}` : formatted;
}

export function computeInvoiceFinancials(params: {
  subtotal: number;
  discount: number;
  payments: Pick<PaymentEntry, 'amount'>[];
  isCancelled?: boolean;
  allowAdvance?: boolean;
}): {
  subtotal: number;
  discount: number;
  grandTotal: number;
  totalPaid: number;
  dueAmount: number;
  advanceAmount: number;
  status: InvoiceStatus;
  isOverpaid: boolean;
} {
  const subtotalPaisa = Math.max(0, toPaisa(params.subtotal));
  const rawDiscountPaisa = Math.max(0, toPaisa(params.discount));
  const discountPaisa = Math.min(rawDiscountPaisa, subtotalPaisa);
  const grandTotalPaisa = Math.max(0, subtotalPaisa - discountPaisa);
  const totalPaidPaisa = params.payments.reduce((acc, p) => acc + Math.max(0, toPaisa(p.amount)), 0);

  const isOverpaid = totalPaidPaisa > grandTotalPaisa;
  const duePaisa = Math.max(0, grandTotalPaisa - totalPaidPaisa);
  const advancePaisa = params.allowAdvance ? Math.max(0, totalPaidPaisa - grandTotalPaisa) : 0;

  let status: InvoiceStatus;
  if (params.isCancelled) {
    status = 'cancelled';
  } else if (totalPaidPaisa <= 0) {
    status = 'unpaid';
  } else if (duePaisa === 0 && totalPaidPaisa >= grandTotalPaisa) {
    // Strictly PAID only when 0 paisa due remains
    status = 'paid';
  } else {
    status = 'partial';
  }

  return {
    subtotal: fromPaisa(subtotalPaisa),
    discount: fromPaisa(discountPaisa),
    grandTotal: fromPaisa(grandTotalPaisa),
    totalPaid: fromPaisa(totalPaidPaisa),
    dueAmount: fromPaisa(duePaisa),
    advanceAmount: fromPaisa(advancePaisa),
    status,
    isOverpaid,
  };
}
