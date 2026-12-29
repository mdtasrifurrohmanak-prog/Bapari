const STORAGE_PREFIX = 'bapari_wishlist_v1:';

function buildWishlistKey(phoneOrGuest: string): string {
  const normalized = (phoneOrGuest || 'guest').replace(/\s+/g, '').trim() || 'guest';
  return `${STORAGE_PREFIX}${normalized}`;
}

export function loadWishlistIds(phoneOrGuest: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(buildWishlistKey(phoneOrGuest));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function saveWishlistIds(phoneOrGuest: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(ids.filter((item) => typeof item === 'string' && item.length > 0)));
    window.localStorage.setItem(buildWishlistKey(phoneOrGuest), JSON.stringify(unique));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function toggleWishlistId(currentIds: string[], productId: string): string[] {
  if (!productId) return currentIds;
  return currentIds.includes(productId)
    ? currentIds.filter((id) => id !== productId)
    : [productId, ...currentIds];
}
