import type { CustomerProduct, MainCategory, PromoBanner } from '../types/business';
import { inferMainCategory } from './categories';

export const MAX_BANNER_IMAGE_DATA_URL_LEN = 450_000;
export const MAX_BANNER_LINK_URL_LEN = 400;
const BANNER_SKU_PREFIX = '/?skus=';

export function normalizeSkuCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Splits comma, semicolon, whitespace, or newline separated SKU text into
 * unique, normalized uppercase SKU codes while preserving insertion order.
 */
export function parseSkuInputList(raw: string): string[] {
  const parts = raw.split(/[\s,;|]+/);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const sku = normalizeSkuCode(part).replace(/[^A-Z0-9._-]/g, '');
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    result.push(sku);
  }
  return result;
}

/**
 * Encodes an ordered SKU list into the existing validated `linkUrl` field
 * (`/?skus=PAN-0001,PAN-0004`) so Firestore Security Rules remain 100% unchanged.
 */
export function encodeBannerFeaturedSkus(skus: string[]): string {
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const raw of skus) {
    const sku = normalizeSkuCode(raw).replace(/[^A-Z0-9._-]/g, '');
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    deduped.push(sku);
  }
  if (deduped.length === 0) return '';
  const encoded = `${BANNER_SKU_PREFIX}${deduped.join(',')}`;
  if (encoded.length > MAX_BANNER_LINK_URL_LEN) {
    throw new Error(
      `একটি ব্যানারে সর্বোচ্চ ${MAX_BANNER_LINK_URL_LEN} অক্ষরের SKU তালিকা রাখা যাবে। কিছু SKU কমিয়ে আবার চেষ্টা করুন।`
    );
  }
  return encoded;
}

export function isBannerSkuLink(linkUrl: string): boolean {
  return typeof linkUrl === 'string' && linkUrl.trim().startsWith(BANNER_SKU_PREFIX);
}

export function parseBannerFeaturedSkus(linkUrl: string): string[] {
  if (!isBannerSkuLink(linkUrl)) return [];
  const rawList = linkUrl.trim().slice(BANNER_SKU_PREFIX.length);
  if (!rawList) return [];
  let decoded = rawList;
  try {
    decoded = decodeURIComponent(rawList);
  } catch {
    decoded = rawList;
  }
  return parseSkuInputList(decoded);
}

export function getBannerRelatedHeading(category: MainCategory | null): string {
  if (category === 'shoes') return 'আরও জুতা দেখুন';
  if (category === 'three-piece') return 'আরও থ্রি পিস দেখুন';
  if (category === 'panjabi') return 'আরও পাঞ্জাবি দেখুন';
  return 'অন্যান্য কালেকশন';
}

export interface ResolvedBannerProducts {
  featuredProducts: CustomerProduct[];
  relatedProducts: CustomerProduct[];
  relatedCategory: MainCategory | null;
}

/**
 * Resolves a banner's SKU codes strictly against live active products:
 * - Preserves exact admin SKU order for `featuredProducts`.
 * - Silently skips invalid, missing, deleted, or inactive SKUs (never substitutes).
 * - Deduplicates both sections so no product ever appears twice.
 */
export function resolveBannerProducts(
  skus: string[],
  activeProducts: CustomerProduct[]
): ResolvedBannerProducts {
  const bySku = new Map<string, CustomerProduct>();
  for (const product of activeProducts) {
    const code = normalizeSkuCode(product.code || '');
    if (code && !bySku.has(code)) {
      bySku.set(code, product);
    }
  }

  const featuredProducts: CustomerProduct[] = [];
  const featuredIds = new Set<string>();
  for (const rawSku of skus) {
    const sku = normalizeSkuCode(rawSku);
    const match = bySku.get(sku);
    if (!match || featuredIds.has(match.id)) continue;
    featuredIds.add(match.id);
    featuredProducts.push(match);
  }

  // Determine the dominant related category from matched active featured products.
  // If multiple categories tie (mixed banner), leave null so heading is "অন্যান্য কালেকশন".
  let relatedCategory: MainCategory | null = null;
  if (featuredProducts.length > 0) {
    const counts = new Map<MainCategory, number>();
    for (const p of featuredProducts) {
      const cat = inferMainCategory(p);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    let bestCount = 0;
    let isTie = false;
    for (const [cat, count] of counts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        relatedCategory = cat;
        isTie = false;
      } else if (count === bestCount) {
        isTie = true;
      }
    }
    if (isTie) {
      relatedCategory = null;
    }
  }

  const relatedSeen = new Set<string>(featuredIds);
  const relatedProducts: CustomerProduct[] = [];
  for (const product of activeProducts) {
    if (relatedSeen.has(product.id)) continue;
    if (relatedCategory && inferMainCategory(product) !== relatedCategory) continue;
    relatedSeen.add(product.id);
    relatedProducts.push(product);
  }

  return {
    featuredProducts,
    relatedProducts,
    relatedCategory,
  };
}

export function sanitizeBannerLinkUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_BANNER_LINK_URL_LEN) {
    throw new Error(`লিঙ্ক URL সর্বোচ্চ ${MAX_BANNER_LINK_URL_LEN} অক্ষরের হতে হবে।`);
  }
  // Allow relative internal paths (avoid protocol-relative //evil.com)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL format
  }
  throw new Error('সঠিক লিঙ্ক লিখুন (https://..., http://..., অথবা /...)।');
}

export function getSafeBannerHref(raw: string): string {
  try {
    return sanitizeBannerLinkUrl(raw);
  } catch {
    return '';
  }
}

export function isExternalBannerLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function sortPromoBanners(list: PromoBanner[]): PromoBanner[] {
  return [...list].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}
