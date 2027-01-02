import type { CustomerProduct, Product, ProductVariant } from '../types/business';

export type VariantAwareProduct = Pick<
  Product | CustomerProduct,
  'size' | 'color' | 'sizes' | 'colors' | 'variants'
> & {
  stockQuantity?: number;
  inStock?: boolean;
};

const VARIANT_HEX_RE = /^#[0-9a-fA-F]{6}$/;

const COMMON_COLOR_HEX_MAP: Array<[string[], string]> = [
  [['black', 'কালো', 'জেট ব্ল্যাক', 'jet black', 'charcoal'], '#1A1D1B'],
  [['white', 'সাদা', 'pure white', 'milk white'], '#FFFFFF'],
  [['off white', 'off-white', 'cream', 'ivory', 'অফ হোয়াইট', 'অফ-হোয়াইট', 'ক্রিম', 'আইভরি'], '#F4EFE4'],
  [['red', 'লাল', 'crimson', 'scarlet'], '#C8282B'],
  [['maroon', 'মেরুন', 'burgundy', 'wine', 'বার্গান্ডি'], '#6F1D2B'],
  [['navy', 'navy blue', 'নেভি', 'নেভি ব্লু', 'midnight'], '#1B2D4F'],
  [['royal blue', 'blue', 'নীল', 'রয়েল ব্লু', 'ডেনিম'], '#2356B0'],
  [['sky', 'sky blue', 'আকাশি', 'aqua', 'cyan'], '#4AA8D8'],
  [['forest', 'dark green', 'bottle green', 'ডিপ গ্রিন', 'ফরেস্ট গ্রিন'], '#15332F'],
  [['olive', 'অলিভ', 'moss', 'sage'], '#556B2F'],
  [['green', 'সবুজ', 'emerald', 'mint', 'পেস্তা'], '#1E7E4E'],
  [['teal', 'টিল', 'sea green'], '#116B6B'],
  [['yellow', 'হলুদ', 'mustard', 'মাস্টার্ড', 'সরিষা'], '#D9A426'],
  [['gold', 'golden', 'সোনালি', 'গোল্ড', 'champagne'], '#C69C4D'],
  [['orange', 'কমলা', 'burnt orange', 'terracotta', 'rust'], '#D95D28'],
  [['pink', 'গোলাপি', 'rose', 'blush', 'রানি'], '#DB5B85'],
  [['peach', 'পিচ', 'coral', 'কোরাল'], '#E98D72'],
  [['purple', 'violet', 'বেগুনি', 'lavender', 'plum'], '#6D3FA0'],
  [['brown', 'chocolate', 'coffee', 'বাদামি', 'কফি', 'চকোলেট', 'tan'], '#6E4731'],
  [['beige', 'khaki', 'sand', 'camel', 'বেইজ', 'খাকি', 'বিস্কুট'], '#CDB798'],
  [['ash', 'gray', 'grey', 'slate', 'ধূসর', 'ছাই', 'অ্যাশ'], '#7B8285'],
  [['silver', 'সিলভার', 'platinum'], '#C7CDD1'],
];

/** Returns normalized uppercase #RRGGBB if valid, else empty string. */
export function normalizeColorHex(value: string | undefined | null): string {
  if (!value) return '';
  const clean = value.trim();
  if (VARIANT_HEX_RE.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  return '';
}

/** Resolves a displayable swatch hex from an explicit saved HEX or common BN/EN color name. */
export function resolveColorSwatchHex(
  colorName: string | undefined | null,
  explicitHex?: string | null
): string {
  const valid = normalizeColorHex(explicitHex);
  if (valid) return valid;
  const norm = normalizeVariantLabel(colorName);
  if (!norm) return '#9CA3AF';
  if (VARIANT_HEX_RE.test(norm)) return norm.toUpperCase();
  for (const [keywords, hex] of COMMON_COLOR_HEX_MAP) {
    if (keywords.some((kw) => norm === kw || norm.includes(kw))) {
      return hex;
    }
  }
  return '#8C9490';
}

/** True when a swatch color is very light and needs a visible hairline ring on light backgrounds. */
export function isLightSwatchHex(hex: string): boolean {
  const clean = normalizeColorHex(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.84;
}

/** Normalize a size/color label for case-insensitive trimmed comparisons. */
export function normalizeVariantLabel(value: string | undefined | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Deduplicate string labels case-insensitively while preserving exact insertion order. */
export function dedupeOrderedStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

/** Check whether a product uses the new structured Size × Color variant inventory. */
export function hasStructuredVariants(product: VariantAwareProduct | null | undefined): boolean {
  return Boolean(product && Array.isArray(product.variants) && product.variants.length > 0);
}

/** Check whether a product has structured sizes configured. */
export function hasStructuredSizes(product: VariantAwareProduct | null | undefined): boolean {
  if (!product) return false;
  if (Array.isArray(product.sizes) && product.sizes.length > 0) return true;
  if (Array.isArray(product.variants)) {
    return product.variants.some((v) => v.size.trim().length > 0);
  }
  return false;
}

/** Check whether a product has structured colors configured. */
export function hasStructuredColors(product: VariantAwareProduct | null | undefined): boolean {
  if (!product) return false;
  if (Array.isArray(product.colors) && product.colors.length > 0) return true;
  if (Array.isArray(product.variants)) {
    return product.variants.some((v) => v.color.trim().length > 0);
  }
  return false;
}

/** Sum all variant stocks safely (always non-negative integer). */
export function computeTotalVariantStock(variants: ProductVariant[] | undefined | null): number {
  if (!Array.isArray(variants) || variants.length === 0) return 0;
  let total = 0;
  for (const v of variants) {
    const s = Math.floor(Number(v.stock) || 0);
    if (s > 0) total += s;
  }
  return total;
}

/**
 * Rebuild the Size × Color variant matrix when the owner adds/removes/reorders
 * sizes or colors, preserving existing stock numbers and colorHex values.
 */
export function syncVariantsWithSizesAndColors(
  rawSizes: string[],
  rawColors: string[],
  existingVariants: ProductVariant[],
  colorHexMap?: Record<string, string>
): ProductVariant[] {
  const sizes = dedupeOrderedStrings(rawSizes);
  const colors = dedupeOrderedStrings(rawColors);

  const stockLookup = new Map<string, number>();
  const hexLookup = new Map<string, string>();
  for (const v of existingVariants) {
    const cNorm = normalizeVariantLabel(v.color);
    const key = `${normalizeVariantLabel(v.size)}::${cNorm}`;
    stockLookup.set(key, Math.max(0, Math.floor(Number(v.stock) || 0)));
    const validHex = normalizeColorHex(v.colorHex);
    if (validHex && cNorm) hexLookup.set(cNorm, validHex);
  }
  if (colorHexMap) {
    for (const [rawName, rawHex] of Object.entries(colorHexMap)) {
      const cNorm = normalizeVariantLabel(rawName);
      const validHex = normalizeColorHex(rawHex);
      if (cNorm && validHex) hexLookup.set(cNorm, validHex);
    }
  }

  if (sizes.length === 0 && colors.length === 0) {
    return [];
  }

  const sizeList = sizes.length > 0 ? sizes : [''];
  const colorList = colors.length > 0 ? colors : [''];

  const next: ProductVariant[] = [];
  for (const size of sizeList) {
    for (const color of colorList) {
      const cNorm = normalizeVariantLabel(color);
      const key = `${normalizeVariantLabel(size)}::${cNorm}`;
      const savedHex = cNorm ? hexLookup.get(cNorm) : '';
      next.push({
        size,
        color,
        ...(savedHex ? { colorHex: savedHex } : {}),
        stock: stockLookup.get(key) ?? 0,
      });
    }
  }
  return next;
}

/** Clean & sanitize variants before writing to Firestore. */
export function sanitizeProductVariants(
  rawVariants: ProductVariant[] | undefined
): ProductVariant[] {
  if (!Array.isArray(rawVariants)) return [];
  const seen = new Set<string>();
  const cleaned: ProductVariant[] = [];
  for (const v of rawVariants) {
    const size = (v.size ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
    const color = (v.color ?? '').trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!size && !color) continue;
    const key = `${size.toLowerCase()}::${color.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const validHex = normalizeColorHex(v.colorHex);
    cleaned.push({
      size,
      color,
      ...(validHex ? { colorHex: validHex } : {}),
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    });
    if (cleaned.length >= 200) break;
  }
  return cleaned;
}

/** Ordered list of sizes configured on a product (exact owner insertion order). */
export function getOrderedSizes(product: VariantAwareProduct): string[] {
  if (Array.isArray(product.sizes) && product.sizes.length > 0) {
    return dedupeOrderedStrings(product.sizes);
  }
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return dedupeOrderedStrings(product.variants.map((v) => v.size));
  }
  return [];
}

/** Ordered list of colors configured on a product (exact owner insertion order). */
export function getOrderedColors(product: VariantAwareProduct): string[] {
  if (Array.isArray(product.colors) && product.colors.length > 0) {
    return dedupeOrderedStrings(product.colors);
  }
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return dedupeOrderedStrings(product.variants.map((v) => v.color));
  }
  return [];
}

/** Total stock available for a given size across all its colors. */
export function getTotalStockForSize(product: VariantAwareProduct, size: string): number {
  if (!hasStructuredVariants(product)) {
    return Number(product.stockQuantity ?? (product.inStock ? 99 : 0));
  }
  const target = normalizeVariantLabel(size);
  let total = 0;
  for (const v of product.variants!) {
    if (normalizeVariantLabel(v.size) === target) {
      total += Math.max(0, Math.floor(Number(v.stock) || 0));
    }
  }
  return total;
}

/**
 * For a selected size, return ONLY the colors belonging to that size, preserving
 * the owner's insertion order, with their live stock count and resolved swatch hex.
 */
export function getColorsForSize(
  product: VariantAwareProduct,
  selectedSize: string
): Array<{ color: string; colorHex: string; stock: number }> {
  if (!hasStructuredVariants(product)) return [];
  const normSize = normalizeVariantLabel(selectedSize);
  const matching = product.variants!.filter((v) => {
    if (normSize) return normalizeVariantLabel(v.size) === normSize;
    return v.size.trim() === '';
  });

  // Also build a fallback hex lookup from ANY variant matching the same color name
  const anyHexByNorm = new Map<string, string>();
  for (const v of product.variants!) {
    const norm = normalizeVariantLabel(v.color);
    const valid = normalizeColorHex(v.colorHex);
    if (norm && valid && !anyHexByNorm.has(norm)) {
      anyHexByNorm.set(norm, valid);
    }
  }

  const colorOrder = getOrderedColors(product);
  const byNorm = new Map<string, { color: string; colorHex: string; stock: number }>();
  for (const v of matching) {
    const cleanColor = v.color.trim();
    if (!cleanColor) continue;
    const norm = normalizeVariantLabel(cleanColor);
    const explicitHex = normalizeColorHex(v.colorHex) || anyHexByNorm.get(norm) || '';
    byNorm.set(norm, {
      color: cleanColor,
      colorHex: resolveColorSwatchHex(cleanColor, explicitHex),
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    });
  }

  const ordered: Array<{ color: string; colorHex: string; stock: number }> = [];
  const added = new Set<string>();
  for (const c of colorOrder) {
    const norm = normalizeVariantLabel(c);
    const entry = byNorm.get(norm);
    if (entry && !added.has(norm)) {
      ordered.push(entry);
      added.add(norm);
    }
  }
  for (const [norm, entry] of byNorm.entries()) {
    if (!added.has(norm)) ordered.push(entry);
  }
  return ordered;
}

/** Get the exact stock count for a specific (size, color) combination. */
export function getVariantStock(
  product: VariantAwareProduct,
  selectedSize: string,
  selectedColor: string
): number | null {
  if (!hasStructuredVariants(product)) return null;
  const normSize = normalizeVariantLabel(selectedSize);
  const normColor = normalizeVariantLabel(selectedColor);

  const exact = product.variants!.find(
    (v) =>
      normalizeVariantLabel(v.size) === normSize &&
      normalizeVariantLabel(v.color) === normColor
  );
  if (exact) return Math.max(0, Math.floor(Number(exact.stock) || 0));

  // If product only tracks sizes (color empty in variants), match size alone
  const hasAnyColor = product.variants!.some((v) => v.color.trim().length > 0);
  if (!hasAnyColor && normSize) {
    const sizeOnly = product.variants!.find(
      (v) => normalizeVariantLabel(v.size) === normSize
    );
    if (sizeOnly) return Math.max(0, Math.floor(Number(sizeOnly.stock) || 0));
  }

  // If product only tracks colors (size empty in variants), match color alone
  const hasAnySize = product.variants!.some((v) => v.size.trim().length > 0);
  if (!hasAnySize && normColor) {
    const colorOnly = product.variants!.find(
      (v) => normalizeVariantLabel(v.color) === normColor
    );
    if (colorOnly) return Math.max(0, Math.floor(Number(colorOnly.stock) || 0));
  }

  return 0;
}

/** Human-readable short summary of sizes for legacy `product.size` field (<= 32 chars). */
export function summarizeSizesForLegacyField(sizes: string[], fallback = ''): string {
  const clean = dedupeOrderedStrings(sizes);
  if (clean.length === 0) return fallback.trim().slice(0, 32);
  const joined = clean.join(', ');
  if (joined.length <= 32) return joined;
  return `${clean[0]}–${clean[clean.length - 1]}`.slice(0, 32);
}

/** Human-readable short summary of colors for legacy `product.color` field (<= 48 chars). */
export function summarizeColorsForLegacyField(colors: string[], fallback = ''): string {
  const clean = dedupeOrderedStrings(colors);
  if (clean.length === 0) return fallback.trim().slice(0, 48);
  const joined = clean.join(', ');
  if (joined.length <= 48) return joined;
  let out = '';
  for (const c of clean) {
    const candidate = out ? `${out}, ${c}` : c;
    if (candidate.length > 45) return `${out}...`.slice(0, 48);
    out = candidate;
  }
  return out.slice(0, 48);
}

/** Check whether a customer can still see the product as in stock (variants or legacy). */
export function isProductInStock(product: VariantAwareProduct): boolean {
  if (hasStructuredVariants(product)) {
    return computeTotalVariantStock(product.variants) > 0;
  }
  if (typeof product.stockQuantity === 'number') {
    return product.stockQuantity > 0;
  }
  return Boolean(product.inStock);
}

/**
 * Atomically deduct quantity from a matching variant (and compute new total stock).
 * If the product has no structured variants, deducts from legacy `stockQuantity`.
 */
export function deductProductStock(
  product: Product,
  selectedSize: string,
  selectedColor: string,
  quantity: number
):
  | {
      ok: true;
      previousStock: number;
      newStock: number;
      nextVariants?: ProductVariant[];
      variantMatched: boolean;
      variantPrevious?: number;
      variantNew?: number;
    }
  | {
      ok: false;
      available: number;
      reason: 'not_found_variant' | 'insufficient_variant' | 'insufficient_total';
    } {
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));

  if (!hasStructuredVariants(product)) {
    const previousStock = Math.max(0, Math.floor(Number(product.stockQuantity ?? 0)));
    if (previousStock < qty) {
      return { ok: false, available: previousStock, reason: 'insufficient_total' };
    }
    return {
      ok: true,
      previousStock,
      newStock: previousStock - qty,
      variantMatched: false,
    };
  }

  const variants = product.variants!.map((v) => {
    const validHex = normalizeColorHex(v.colorHex);
    return {
      size: v.size,
      color: v.color,
      ...(validHex ? { colorHex: validHex } : {}),
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    };
  });
  const previousStock = computeTotalVariantStock(variants);
  const normSize = normalizeVariantLabel(selectedSize);
  const normColor = normalizeVariantLabel(selectedColor);
  const hasAnySize = variants.some((v) => v.size.trim().length > 0);
  const hasAnyColor = variants.some((v) => v.color.trim().length > 0);

  const idx = variants.findIndex((v) => {
    const sizeMatch = hasAnySize ? normalizeVariantLabel(v.size) === normSize : true;
    const colorMatch = hasAnyColor ? normalizeVariantLabel(v.color) === normColor : true;
    return sizeMatch && colorMatch;
  });

  if (idx === -1) {
    return { ok: false, available: 0, reason: 'not_found_variant' };
  }

  const variantPrevious = variants[idx].stock;
  if (variantPrevious < qty) {
    return { ok: false, available: variantPrevious, reason: 'insufficient_variant' };
  }

  variants[idx] = { ...variants[idx], stock: variantPrevious - qty };
  const newStock = computeTotalVariantStock(variants);

  return {
    ok: true,
    previousStock,
    newStock,
    nextVariants: variants,
    variantMatched: true,
    variantPrevious,
    variantNew: variantPrevious - qty,
  };
}

/**
 * Restore quantity to a matching variant (and compute new total stock).
 * If the product has no structured variants (or variant was later deleted),
 * restores legacy `stockQuantity` safely.
 */
export function restoreProductStock(
  product: Product,
  selectedSize: string,
  selectedColor: string,
  quantity: number
): {
  previousStock: number;
  newStock: number;
  nextVariants?: ProductVariant[];
  variantMatched: boolean;
} {
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));

  if (!hasStructuredVariants(product)) {
    const previousStock = Math.max(0, Math.floor(Number(product.stockQuantity ?? 0)));
    return {
      previousStock,
      newStock: previousStock + qty,
      variantMatched: false,
    };
  }

  const variants = product.variants!.map((v) => {
    const validHex = normalizeColorHex(v.colorHex);
    return {
      size: v.size,
      color: v.color,
      ...(validHex ? { colorHex: validHex } : {}),
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    };
  });
  const previousStock = computeTotalVariantStock(variants);
  const normSize = normalizeVariantLabel(selectedSize);
  const normColor = normalizeVariantLabel(selectedColor);
  const hasAnySize = variants.some((v) => v.size.trim().length > 0);
  const hasAnyColor = variants.some((v) => v.color.trim().length > 0);

  const idx = variants.findIndex((v) => {
    const sizeMatch = hasAnySize ? normalizeVariantLabel(v.size) === normSize : true;
    const colorMatch = hasAnyColor ? normalizeVariantLabel(v.color) === normColor : true;
    return sizeMatch && colorMatch;
  });

  if (idx !== -1) {
    variants[idx] = { ...variants[idx], stock: variants[idx].stock + qty };
    return {
      previousStock,
      newStock: computeTotalVariantStock(variants),
      nextVariants: variants,
      variantMatched: true,
    };
  }

  // Variant was removed after order was placed — add it back safely with restored stock
  variants.push({
    size: (selectedSize ?? '').trim().slice(0, 32),
    color: (selectedColor ?? '').trim().slice(0, 48),
    stock: qty,
  });
  return {
    previousStock,
    newStock: computeTotalVariantStock(variants),
    nextVariants: variants,
    variantMatched: true,
  };
}

/** Display string for a product's available sizes in cards (ordered). */
export function formatProductSizesPreview(product: VariantAwareProduct): string {
  const ordered = getOrderedSizes(product);
  if (ordered.length > 0) return ordered.join(', ');
  return product.size || '';
}

/** Display string for a product's available colors in cards (ordered). */
export function formatProductColorsPreview(product: VariantAwareProduct): string {
  const ordered = getOrderedColors(product);
  if (ordered.length > 0) return ordered.join(', ');
  return product.color || '';
}
