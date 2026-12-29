import type { PromoBanner } from '../types/business';

export const MAX_BANNER_IMAGE_DATA_URL_LEN = 450_000;
export const MAX_BANNER_LINK_URL_LEN = 400;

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
