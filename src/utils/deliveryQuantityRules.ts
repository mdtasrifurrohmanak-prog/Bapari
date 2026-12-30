import type { QuantityDeliveryConfig, QuantityDeliveryRule } from '../types/business';
import { roundMoney } from './money';

export interface QuantityDeliveryCalculation {
  selectedQuantity: number;
  charge: number;
  matchedRule: QuantityDeliveryRule | null;
  usedDefault: boolean;
  labelBn: string;
}

export const DEMO_QUANTITY_DELIVERY_PRESET: Array<{
  minQuantity: number;
  maxQuantity: number | null;
  charge: number;
  label: string;
}> = [
  { minQuantity: 1, maxQuantity: 1, charge: 60, label: '১টি পণ্যের ডেলিভারি' },
  { minQuantity: 2, maxQuantity: 2, charge: 70, label: '২টি পণ্যের ডেলিভারি' },
  { minQuantity: 3, maxQuantity: 3, charge: 80, label: '৩টি পণ্যের ডেলিভারি' },
  { minQuantity: 4, maxQuantity: 4, charge: 90, label: '৪টি পণ্যের ডেলিভারি' },
  { minQuantity: 5, maxQuantity: null, charge: 100, label: '৫টি বা তার বেশি পণ্য' },
];

export function getDefaultQuantityDeliveryConfig(): QuantityDeliveryConfig {
  return {
    enabled: true,
    defaultCharge: 100,
    updatedAt: '',
    updatedByUid: '',
  };
}

export function normalizeQuantityDeliveryConfig(
  raw?: Partial<QuantityDeliveryConfig> | null
): QuantityDeliveryConfig {
  const defaults = getDefaultQuantityDeliveryConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const chargeNum = Number(raw.defaultCharge);
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    defaultCharge:
      Number.isFinite(chargeNum) && chargeNum >= 0
        ? Math.min(100000, roundMoney(chargeNum))
        : defaults.defaultCharge,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export function formatRuleRangeBn(rule: Pick<QuantityDeliveryRule, 'minQuantity' | 'maxQuantity'>): string {
  const min = Math.max(1, Math.floor(Number(rule.minQuantity) || 1));
  if (rule.maxQuantity === null || rule.maxQuantity === undefined) {
    return `${min}+ টি পণ্য`;
  }
  const max = Math.max(min, Math.floor(Number(rule.maxQuantity) || min));
  if (min === max) {
    return `${min} টি পণ্য`;
  }
  return `${min}–${max} টি পণ্য`;
}

export function sortQuantityDeliveryRules(rules: QuantityDeliveryRule[]): QuantityDeliveryRule[] {
  return [...rules].sort((a, b) => {
    if (a.minQuantity !== b.minQuantity) return a.minQuantity - b.minQuantity;
    const aMax = a.maxQuantity === null ? Number.POSITIVE_INFINITY : a.maxQuantity;
    const bMax = b.maxQuantity === null ? Number.POSITIVE_INFINITY : b.maxQuantity;
    if (aMax !== bMax) return aMax - bMax;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id.localeCompare(b.id);
  });
}

export function validateQuantityRuleInput(input: {
  minQuantity: number;
  maxQuantity: number | null;
  charge: number;
  label?: string;
}): string | null {
  const min = Number(input.minQuantity);
  if (!Number.isInteger(min) || min < 1 || min > 10000) {
    return 'ন্যূনতম পরিমাণ ১ থেকে ১০,০০০-এর মধ্যে একটি পূর্ণসংখ্যা হতে হবে।';
  }
  if (input.maxQuantity !== null) {
    const max = Number(input.maxQuantity);
    if (!Number.isInteger(max) || max < min || max > 10000) {
      return 'সর্বোচ্চ পরিমাণ ন্যূনতম পরিমাণের সমান বা বড় হতে হবে (সর্বোচ্চ ১০,০০০)।';
    }
  }
  const charge = Number(input.charge);
  if (!Number.isFinite(charge) || charge < 0 || charge > 100000) {
    return 'ডেলিভারি চার্জ ০ থেকে ১,০০,০০০ টাকার মধ্যে হতে হবে।';
  }
  if ((input.label ?? '').trim().length > 80) {
    return 'রুলের নাম ৮০ অক্ষরের মধ্যে হতে হবে।';
  }
  return null;
}

/**
 * Finds overlapping active rule ranges to warn the admin before saving.
 */
export function findOverlappingRule(
  candidate: { id?: string; minQuantity: number; maxQuantity: number | null; active: boolean },
  existingRules: QuantityDeliveryRule[]
): QuantityDeliveryRule | null {
  if (!candidate.active) return null;
  const cMin = candidate.minQuantity;
  const cMax = candidate.maxQuantity === null ? Number.POSITIVE_INFINITY : candidate.maxQuantity;
  for (const r of existingRules) {
    if (!r.active) continue;
    if (candidate.id && r.id === candidate.id) continue;
    const rMin = r.minQuantity;
    const rMax = r.maxQuantity === null ? Number.POSITIVE_INFINITY : r.maxQuantity;
    if (cMin <= rMax && rMin <= cMax) {
      return r;
    }
  }
  return null;
}

/**
 * Dynamically calculates delivery charge for a given selected total quantity.
 * Priority: exact/narrowest active matching rule -> fallback to config.defaultCharge.
 */
export function calculateQuantityDeliveryCharge(params: {
  selectedQuantity: number;
  rules: QuantityDeliveryRule[];
  config: QuantityDeliveryConfig;
}): QuantityDeliveryCalculation {
  const qty = Math.max(0, Math.floor(Number(params.selectedQuantity) || 0));
  if (qty === 0) {
    return {
      selectedQuantity: 0,
      charge: 0,
      matchedRule: null,
      usedDefault: false,
      labelBn: 'কোনো পণ্য নির্বাচিত নয়',
    };
  }

  const normalizedConfig = normalizeQuantityDeliveryConfig(params.config);
  if (!normalizedConfig.enabled) {
    return {
      selectedQuantity: qty,
      charge: normalizedConfig.defaultCharge,
      matchedRule: null,
      usedDefault: true,
      labelBn: 'ডিফল্ট ডেলিভারি চার্জ',
    };
  }

  const matching = params.rules
    .filter((r) => r.active)
    .filter((r) => {
      const min = Math.max(1, Math.floor(Number(r.minQuantity) || 1));
      if (qty < min) return false;
      if (r.maxQuantity === null || r.maxQuantity === undefined) return true;
      return qty <= Math.floor(Number(r.maxQuantity));
    })
    .sort((a, b) => {
      // Prefer tighter/specific range first, then higher minQuantity
      const aSpan = a.maxQuantity === null ? Number.POSITIVE_INFINITY : a.maxQuantity - a.minQuantity;
      const bSpan = b.maxQuantity === null ? Number.POSITIVE_INFINITY : b.maxQuantity - b.minQuantity;
      if (aSpan !== bSpan) return aSpan - bSpan;
      return b.minQuantity - a.minQuantity;
    });

  if (matching.length > 0) {
    const matched = matching[0];
    const label = matched.label.trim() || formatRuleRangeBn(matched);
    return {
      selectedQuantity: qty,
      charge: roundMoney(Math.max(0, Number(matched.charge) || 0)),
      matchedRule: matched,
      usedDefault: false,
      labelBn: label,
    };
  }

  return {
    selectedQuantity: qty,
    charge: normalizedConfig.defaultCharge,
    matchedRule: null,
    usedDefault: true,
    labelBn: 'ডিফল্ট ডেলিভারি চার্জ',
  };
}
