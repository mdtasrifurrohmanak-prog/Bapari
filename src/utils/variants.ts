import type { CustomerProduct, Product, ProductVariant } from '../types/business';

export type VariantAwareProduct = Pick<
  Product | CustomerProduct,
  'size' | 'color' | 'sizes' | 'colors' | 'variants'
> & {
  stockQuantity?: number;
  inStock?: boolean;
};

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
 * sizes or colors, preserving existing stock numbers for matching pairs.
 */
export function syncVariantsWithSizesAndColors(
  rawSizes: string[],
  rawColors: string[],
  existingVariants: ProductVariant[]
): ProductVariant[] {
  const sizes = dedupeOrderedStrings(rawSizes);
  const colors = dedupeOrderedStrings(rawColors);

  const stockLookup = new Map<string, number>();
  for (const v of existingVariants) {
    const key = `${normalizeVariantLabel(v.size)}::${normalizeVariantLabel(v.color)}`;
    stockLookup.set(key, Math.max(0, Math.floor(Number(v.stock) || 0)));
  }

  if (sizes.length === 0 && colors.length === 0) {
    return [];
  }

  const sizeList = sizes.length > 0 ? sizes : [''];
  const colorList = colors.length > 0 ? colors : [''];

  const next: ProductVariant[] = [];
  for (const size of sizeList) {
    for (const color of colorList) {
      const key = `${normalizeVariantLabel(size)}::${normalizeVariantLabel(color)}`;
      next.push({
        size,
        color,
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
    cleaned.push({
      size,
      color,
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
 * the owner's insertion order, with their live stock count.
 */
export function getColorsForSize(
  product: VariantAwareProduct,
  selectedSize: string
): Array<{ color: string; stock: number }> {
  if (!hasStructuredVariants(product)) return [];
  const normSize = normalizeVariantLabel(selectedSize);
  const matching = product.variants!.filter((v) => {
    if (normSize) return normalizeVariantLabel(v.size) === normSize;
    return v.size.trim() === '';
  });

  const colorOrder = getOrderedColors(product);
  const byNorm = new Map<string, { color: string; stock: number }>();
  for (const v of matching) {
    const cleanColor = v.color.trim();
    if (!cleanColor) continue;
    byNorm.set(normalizeVariantLabel(cleanColor), {
      color: cleanColor,
      stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
    });
  }

  const ordered: Array<{ color: string; stock: number }> = [];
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

  const variants = product.variants!.map((v) => ({
    size: v.size,
    color: v.color,
    stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
  }));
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

  const variants = product.variants!.map((v) => ({
    size: v.size,
    color: v.color,
    stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
  }));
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
