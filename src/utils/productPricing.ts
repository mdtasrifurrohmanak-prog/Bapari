import type {
  ProductColorVariant,
  ProductDiscount,
  ProductDiscountType,
  ProductSizeStock,
} from '../types/business';
import { roundMoney } from './money';

export const PRODUCT_SIZE_PRESETS: Array<{ id: string; label: string; sizes: string[] }> = [
  { id: 'numeric', label: '38–46 (পাঞ্জাবি / জুতা)', sizes: ['38', '40', '42', '44', '46'] },
  { id: 'alpha', label: 'S–XXL (পোশাক)', sizes: ['S', 'M', 'L', 'XL', 'XXL'] },
];

export const COLOR_SWATCH_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Black', hex: '#111827' },
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Navy Blue', hex: '#1E3A5F' },
  { name: 'Golden', hex: '#C9A227' },
  { name: 'Olive Green', hex: '#3F6212' },
  { name: 'Emerald', hex: '#0D3B26' },
  { name: 'Brown', hex: '#78350F' },
  { name: 'Beige', hex: '#D6C7A9' },
  { name: 'Sky Blue', hex: '#0284C7' },
  { name: 'Grey', hex: '#6B7280' },
  { name: 'Pink', hex: '#DB2777' },
];

export function isValidHexColor(value: string | undefined | null): boolean {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeHexColor(value: string | undefined | null, fallback = '#0D3B26'): string {
  const clean = (value ?? '').trim();
  return isValidHexColor(clean) ? clean.toUpperCase() : fallback;
}

export function sanitizeProductColorVariants(
  raw?: ProductColorVariant[] | null
): ProductColorVariant[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const result: ProductColorVariant[] = [];
  for (const item of raw) {
    if (!item) continue;
    const name = (item.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!name) continue;
    const nameKey = name.toLowerCase();
    if (seenNames.has(nameKey)) continue;
    let id = (item.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!id || seenIds.has(id)) {
      id = `clr_${result.length + 1}_${nameKey.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'c'}`;
    }
    if (seenIds.has(id)) {
      id = `clr_${Date.now().toString(36)}_${result.length + 1}`;
    }
    seenIds.add(id);
    seenNames.add(nameKey);
    const extraPrice = roundMoney(Math.max(0, Number(item.extraPrice) || 0));
    const stockQuantity = Math.max(0, Math.floor(Number(item.stockQuantity) || 0));
    const cleanImageId = (item.imageId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    result.push({
      id,
      name,
      hex: normalizeHexColor(item.hex, '#111827'),
      extraPrice: Number.isFinite(extraPrice) ? extraPrice : 0,
      stockQuantity: Number.isFinite(stockQuantity) ? stockQuantity : 0,
      hasImage: Boolean(item.hasImage && cleanImageId),
      imageId: item.hasImage && cleanImageId ? cleanImageId : '',
    });
    if (result.length >= 30) break;
  }
  return result;
}

export function sanitizeProductSizeStocks(
  raw?: ProductSizeStock[] | null
): ProductSizeStock[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: ProductSizeStock[] = [];
  for (const item of raw) {
    if (!item) continue;
    const size = (item.size ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!size) continue;
    const key = size.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const stockQuantity = Math.max(0, Math.floor(Number(item.stockQuantity) || 0));
    result.push({
      size,
      stockQuantity: Number.isFinite(stockQuantity) ? stockQuantity : 0,
    });
    if (result.length >= 40) break;
  }
  return result;
}

export function sanitizeProductDiscount(
  raw?: Partial<ProductDiscount> | null
): ProductDiscount | undefined {
  if (!raw) return undefined;
  const type: ProductDiscountType = raw.type === 'fixed' ? 'fixed' : 'percentage';
  const rawVal = Number(raw.value);
  const clampedVal = Number.isFinite(rawVal)
    ? type === 'percentage'
      ? Math.min(100, Math.max(0, rawVal))
      : Math.max(0, rawVal)
    : 0;
  const value = roundMoney(clampedVal);
  const startAt = typeof raw.startAt === 'string' ? raw.startAt.trim().slice(0, 64) : '';
  const endAt = typeof raw.endAt === 'string' ? raw.endAt.trim().slice(0, 64) : '';
  const enabled = Boolean(raw.enabled) && value > 0;
  if (!enabled && value === 0 && !startAt && !endAt) {
    return undefined;
  }
  return {
    enabled,
    type,
    value,
    startAt,
    endAt,
  };
}

/**
 * Returns whether a product discount is currently active at `now`.
 * Expired or future-scheduled discounts automatically evaluate to false so
 * the original selling price applies automatically without manual edits.
 */
export function isProductDiscountActive(
  discount?: ProductDiscount | null,
  now: Date = new Date()
): boolean {
  if (!discount || !discount.enabled) return false;
  const val = Number(discount.value) || 0;
  if (val <= 0) return false;
  const nowMs = now.getTime();
  if (discount.startAt) {
    const startMs = Date.parse(discount.startAt);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return false;
    }
  }
  if (discount.endAt) {
    const endMs = Date.parse(discount.endAt);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return false;
    }
  }
  return true;
}

export function getProductDiscountScheduleStatus(
  discount?: ProductDiscount | null,
  now: Date = new Date()
): 'inactive' | 'scheduled' | 'active' | 'expired' {
  if (!discount || !discount.enabled || (Number(discount.value) || 0) <= 0) {
    return 'inactive';
  }
  const nowMs = now.getTime();
  if (discount.startAt) {
    const startMs = Date.parse(discount.startAt);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return 'scheduled';
    }
  }
  if (discount.endAt) {
    const endMs = Date.parse(discount.endAt);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return 'expired';
    }
  }
  return 'active';
}

export interface ProductPriceCalculation {
  sellingPrice: number;
  colorExtraPrice: number;
  subtotalBeforeDiscount: number;
  discountActive: boolean;
  discountType: ProductDiscountType | null;
  discountValue: number;
  discountAmount: number;
  finalPrice: number;
  scheduleStatus: 'inactive' | 'scheduled' | 'active' | 'expired';
}

/**
 * Exact pricing formula:
 * Selling Price + Selected Color Extra Price - Applicable Discount.
 * - Percentage discount applies to (Selling Price + Color Extra Price).
 * - Fixed discount subtracts directly from (Selling Price + Color Extra Price).
 * - Final price never drops below 0.
 */
export function calculateProductPrice(params: {
  sellingPrice?: number | null;
  colorExtraPrice?: number | null;
  discount?: ProductDiscount | null;
  now?: Date;
}): ProductPriceCalculation {
  const sellingPrice = roundMoney(Math.max(0, Number(params.sellingPrice) || 0));
  const colorExtraPrice = roundMoney(Math.max(0, Number(params.colorExtraPrice) || 0));
  const subtotalBeforeDiscount = roundMoney(sellingPrice + colorExtraPrice);
  const now = params.now ?? new Date();
  const scheduleStatus = getProductDiscountScheduleStatus(params.discount, now);
  const discountActive = scheduleStatus === 'active' && Boolean(params.discount);

  if (!discountActive || !params.discount) {
    return {
      sellingPrice,
      colorExtraPrice,
      subtotalBeforeDiscount,
      discountActive: false,
      discountType: params.discount?.type ?? null,
      discountValue: params.discount?.value ?? 0,
      discountAmount: 0,
      finalPrice: subtotalBeforeDiscount,
      scheduleStatus,
    };
  }

  const rawDiscountVal = Math.max(0, Number(params.discount.value) || 0);
  const computedDiscount =
    params.discount.type === 'percentage'
      ? roundMoney((subtotalBeforeDiscount * Math.min(100, rawDiscountVal)) / 100)
      : roundMoney(rawDiscountVal);
  const cappedDiscount = Math.min(subtotalBeforeDiscount, Math.max(0, computedDiscount));
  const finalPrice = Math.max(0, roundMoney(subtotalBeforeDiscount - cappedDiscount));

  return {
    sellingPrice,
    colorExtraPrice,
    subtotalBeforeDiscount,
    discountActive: true,
    discountType: params.discount.type,
    discountValue: rawDiscountVal,
    discountAmount: cappedDiscount,
    finalPrice,
    scheduleStatus,
  };
}

/** Convert ISO string into local `YYYY-MM-DDTHH:mm` value for `<input type="datetime-local">`. */
export function isoToDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Convert `<input type="datetime-local">` value back to ISO string (or '' if blank/invalid). */
export function datetimeLocalToIso(localVal: string): string {
  const clean = localVal.trim();
  if (!clean) return '';
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}
