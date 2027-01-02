import type { ProductDiscountType } from '../types/business';
import { formatBDT, parsePositivePrice, roundMoney } from './money';

export interface ProductPricingInput {
  regularPrice?: number;
  sellingPrice?: number;
  discountEnabled?: boolean;
  discountType?: ProductDiscountType;
  discountAmount?: number;
}

export interface ComputedProductPricing {
  hasFixedPrice: boolean;
  hasDiscount: boolean;
  regularPrice?: number;
  finalPrice?: number;
  discountEnabled: boolean;
  discountType: ProductDiscountType;
  discountAmount: number;
  savingsAmount: number;
  badgeLabel: string;
}

function parseNonNegativeNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? roundMoney(value) : 0;
  }
  if (typeof value === 'string') {
    const cleaned = value
      .replace(/[০-৯]/g, (ch) => {
        const idx = '০১২৩৪৫৬৭৮৯'.indexOf(ch);
        return idx >= 0 ? String(idx) : ch;
      })
      .replace(/[,৳%\s]/g, '');
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
  }
  return 0;
}

export function formatDiscountPercentLabel(percent: number): string {
  const clean = roundMoney(percent);
  const text = Math.abs(clean % 1) > 0.001 ? clean.toFixed(1).replace(/\.0$/, '') : String(Math.round(clean));
  return `${text}% OFF`;
}

/**
 * Single source of truth for Regular Price, Discount Calculation, and Badge text.
 * Guarantees:
 * - Final price is never below 0 and never above Regular Price.
 * - Legacy products (only sellingPrice set, no regularPrice/discount fields) continue seamlessly.
 * - Discount badge & strikethrough only activate when savings > 0 and finalPrice < regularPrice.
 */
export function computeProductPricing(input: ProductPricingInput): ComputedProductPricing {
  const discountType: ProductDiscountType =
    input.discountType === 'percent' ? 'percent' : 'fixed';
  const discountEnabled = input.discountEnabled === true;

  const parsedRegular = parsePositivePrice(input.regularPrice);
  const parsedSelling = parsePositivePrice(input.sellingPrice);
  const baseRegular = parsedRegular ?? parsedSelling;

  if (baseRegular === undefined) {
    return {
      hasFixedPrice: false,
      hasDiscount: false,
      regularPrice: undefined,
      finalPrice: undefined,
      discountEnabled: false,
      discountType,
      discountAmount: 0,
      savingsAmount: 0,
      badgeLabel: '',
    };
  }

  const rawDiscount = parseNonNegativeNumber(input.discountAmount);

  if (!discountEnabled || rawDiscount <= 0) {
    return {
      hasFixedPrice: true,
      hasDiscount: false,
      regularPrice: baseRegular,
      finalPrice: baseRegular,
      discountEnabled: false,
      discountType,
      discountAmount: 0,
      savingsAmount: 0,
      badgeLabel: '',
    };
  }

  let effectiveDiscountInput = rawDiscount;
  let savings = 0;

  if (discountType === 'percent') {
    effectiveDiscountInput = Math.min(100, Math.max(0, rawDiscount));
    savings = roundMoney((baseRegular * effectiveDiscountInput) / 100);
  } else {
    effectiveDiscountInput = Math.min(baseRegular, Math.max(0, rawDiscount));
    savings = roundMoney(effectiveDiscountInput);
  }

  savings = Math.min(baseRegular, Math.max(0, savings));
  const finalPrice = roundMoney(Math.max(0, Math.min(baseRegular, baseRegular - savings)));

  if (savings <= 0 || finalPrice >= baseRegular) {
    return {
      hasFixedPrice: true,
      hasDiscount: false,
      regularPrice: baseRegular,
      finalPrice: baseRegular,
      discountEnabled: false,
      discountType,
      discountAmount: 0,
      savingsAmount: 0,
      badgeLabel: '',
    };
  }

  const badgeLabel =
    discountType === 'percent'
      ? formatDiscountPercentLabel(effectiveDiscountInput)
      : `${formatBDT(savings)} OFF`;

  return {
    hasFixedPrice: true,
    hasDiscount: true,
    regularPrice: baseRegular,
    finalPrice,
    discountEnabled: true,
    discountType,
    discountAmount: effectiveDiscountInput,
    savingsAmount: savings,
    badgeLabel,
  };
}

export function resolveDisplayPricing(product: ProductPricingInput): ComputedProductPricing {
  // If explicit discount fields are active on a product, calculate from regularPrice.
  if (product.discountEnabled === true && parsePositivePrice(product.regularPrice) !== undefined) {
    return computeProductPricing(product);
  }
  // Fallback: if regularPrice is strictly higher than sellingPrice even without flag
  const reg = parsePositivePrice(product.regularPrice);
  const sell = parsePositivePrice(product.sellingPrice);
  if (reg !== undefined && sell !== undefined && sell < reg) {
    const savings = roundMoney(reg - sell);
    const derivedPercent = roundMoney((savings / reg) * 100);
    return {
      hasFixedPrice: true,
      hasDiscount: true,
      regularPrice: reg,
      finalPrice: sell,
      discountEnabled: true,
      discountType: product.discountType === 'percent' ? 'percent' : 'fixed',
      discountAmount:
        product.discountType === 'percent'
          ? parseNonNegativeNumber(product.discountAmount) || derivedPercent
          : parseNonNegativeNumber(product.discountAmount) || savings,
      savingsAmount: savings,
      badgeLabel:
        product.discountType === 'percent'
          ? formatDiscountPercentLabel(parseNonNegativeNumber(product.discountAmount) || derivedPercent)
          : `${formatBDT(savings)} OFF`,
    };
  }
  return computeProductPricing({
    regularPrice: reg ?? sell,
    sellingPrice: sell ?? reg,
    discountEnabled: false,
    discountType: product.discountType,
    discountAmount: 0,
  });
}
