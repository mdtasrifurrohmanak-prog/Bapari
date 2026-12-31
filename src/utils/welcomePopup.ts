import type {
  ComboOffer,
  CustomerProduct,
  StoreCategory,
  WelcomePopupDestinationType,
  WelcomePopupSettings,
} from '../types/business';

export const WELCOME_POPUP_DOC_PATH = 'businessSettings/welcomePopup';
export const MAX_WELCOME_POPUP_IMAGE_LEN = 450_000;
export const MAX_WELCOME_POPUP_URL_LEN = 400;
export const MAX_WELCOME_POPUP_TARGET_ID_LEN = 128;
export const MAX_WELCOME_POPUP_ALT_LEN = 160;

export const MIN_POPUP_WIDTH_PX = 240;
export const MAX_POPUP_WIDTH_PX = 820;
export const MIN_POPUP_HEIGHT_PX = 180;
export const MAX_POPUP_HEIGHT_PX = 780;
export const MIN_POPUP_DELAY_SEC = 0;
export const MAX_POPUP_DELAY_SEC = 60;
export const MIN_POPUP_REPEAT_DAYS = 0;
export const MAX_POPUP_REPEAT_DAYS = 365;

export const WELCOME_POPUP_STORAGE_KEY = 'bapari_welcome_popup_dismissed_v1';
export const WELCOME_POPUP_SESSION_KEY = 'bapari_welcome_popup_session_v1';

export const VALID_DESTINATION_TYPES = new Set<WelcomePopupDestinationType>([
  'none',
  'combo',
  'product',
  'category',
  'custom_url',
]);

export function getDefaultWelcomePopupSettings(): WelcomePopupSettings {
  return {
    enabled: false,
    imageDataUrl: '',
    widthPx: 480,
    heightPx: 480,
    destinationType: 'none',
    destinationTargetId: '',
    customUrl: '',
    delaySeconds: 1,
    repeatAfterDays: 1,
    altText: '',
    revision: 1,
    updatedAt: '',
    updatedByUid: '',
  };
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function sanitizeWelcomePopupCustomUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > MAX_WELCOME_POPUP_URL_LEN) {
    throw new Error(`লিঙ্ক URL সর্বোচ্চ ${MAX_WELCOME_POPUP_URL_LEN} অক্ষরের হতে হবে।`);
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs or javascript: URIs
  }
  throw new Error('সঠিক URL লিখুন (https://..., http://..., অথবা /...)।');
}

export function getSafeWelcomePopupUrl(raw: string): string {
  try {
    return sanitizeWelcomePopupCustomUrl(raw);
  } catch {
    return '';
  }
}

export function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function normalizeWelcomePopupSettings(
  raw: Partial<WelcomePopupSettings> | null | undefined
): WelcomePopupSettings {
  const defaults = getDefaultWelcomePopupSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  const destType: WelcomePopupDestinationType = VALID_DESTINATION_TYPES.has(
    raw.destinationType as WelcomePopupDestinationType
  )
    ? (raw.destinationType as WelcomePopupDestinationType)
    : 'none';

  const img = typeof raw.imageDataUrl === 'string' ? raw.imageDataUrl.trim() : '';
  const validImg =
    img && (img.startsWith('data:image/') || img.startsWith('https://') || (img.startsWith('/') && !img.startsWith('//')))
      ? img
      : '';

  return {
    enabled: Boolean(raw.enabled),
    imageDataUrl: validImg,
    widthPx: clampInt(raw.widthPx, MIN_POPUP_WIDTH_PX, MAX_POPUP_WIDTH_PX, defaults.widthPx),
    heightPx: clampInt(raw.heightPx, MIN_POPUP_HEIGHT_PX, MAX_POPUP_HEIGHT_PX, defaults.heightPx),
    destinationType: destType,
    destinationTargetId:
      typeof raw.destinationTargetId === 'string'
        ? raw.destinationTargetId.trim().slice(0, MAX_WELCOME_POPUP_TARGET_ID_LEN)
        : '',
    customUrl: typeof raw.customUrl === 'string' ? getSafeWelcomePopupUrl(raw.customUrl) : '',
    delaySeconds: clampInt(raw.delaySeconds, MIN_POPUP_DELAY_SEC, MAX_POPUP_DELAY_SEC, defaults.delaySeconds),
    repeatAfterDays: clampInt(
      raw.repeatAfterDays,
      MIN_POPUP_REPEAT_DAYS,
      MAX_POPUP_REPEAT_DAYS,
      defaults.repeatAfterDays
    ),
    altText:
      typeof raw.altText === 'string' ? raw.altText.trim().slice(0, MAX_WELCOME_POPUP_ALT_LEN) : '',
    revision: clampInt(raw.revision, 1, 1_000_000, 1),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

interface DismissalRecord {
  dismissedAt: number;
  revision: number;
}

function readDismissal(storage: Storage | null | undefined, key: string): DismissalRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DismissalRecord>;
    if (
      typeof parsed.dismissedAt === 'number' &&
      Number.isFinite(parsed.dismissedAt) &&
      typeof parsed.revision === 'number' &&
      Number.isFinite(parsed.revision)
    ) {
      return { dismissedAt: parsed.dismissedAt, revision: parsed.revision };
    }
    return null;
  } catch {
    return null;
  }
}

export interface StorageLikePair {
  local?: Storage | null;
  session?: Storage | null;
}

function getBrowserStorages(override?: StorageLikePair): StorageLikePair {
  if (override) return override;
  if (typeof window === 'undefined') return { local: null, session: null };
  let local: Storage | null = null;
  let session: Storage | null = null;
  try {
    local = window.localStorage;
  } catch {
    local = null;
  }
  try {
    session = window.sessionStorage;
  } catch {
    session = null;
  }
  return { local, session };
}

/**
 * Determines whether the Welcome Popup Banner should be shown right now.
 * - Requires `enabled === true` and a valid non-empty `imageDataUrl`.
 * - If admin updates the banner and increments `revision`, old dismissals are bypassed.
 * - If `repeatAfterDays === 0`, shows once per browser tab/session (sessionStorage).
 * - If `repeatAfterDays > 0`, hides for `repeatAfterDays * 86_400_000` ms (localStorage).
 */
export function shouldShowWelcomePopup(
  settings: WelcomePopupSettings | null | undefined,
  nowMs = Date.now(),
  storagesOverride?: StorageLikePair
): boolean {
  if (!settings || !settings.enabled || !settings.imageDataUrl.trim()) {
    return false;
  }

  const { local, session } = getBrowserStorages(storagesOverride);
  const currentRev = Math.max(1, Math.round(settings.revision || 1));

  // Always suppress repeat within the same tab session after explicit close/click on same revision
  const sessionRec = readDismissal(session, WELCOME_POPUP_SESSION_KEY);
  if (sessionRec && sessionRec.revision === currentRev) {
    return false;
  }

  if (settings.repeatAfterDays <= 0) {
    return true;
  }

  const localRec = readDismissal(local, WELCOME_POPUP_STORAGE_KEY);
  if (!localRec || localRec.revision !== currentRev) {
    return true;
  }

  const cooldownMs = settings.repeatAfterDays * 24 * 60 * 60 * 1000;
  return nowMs - localRec.dismissedAt >= cooldownMs;
}

export function markWelcomePopupDismissed(
  settings: WelcomePopupSettings,
  nowMs = Date.now(),
  storagesOverride?: StorageLikePair
): void {
  const { local, session } = getBrowserStorages(storagesOverride);
  const record: DismissalRecord = {
    dismissedAt: nowMs,
    revision: Math.max(1, Math.round(settings.revision || 1)),
  };
  const serialized = JSON.stringify(record);

  try {
    session?.setItem(WELCOME_POPUP_SESSION_KEY, serialized);
  } catch {
    // Ignore storage quota/privacy mode failures
  }

  if (settings.repeatAfterDays > 0) {
    try {
      local?.setItem(WELCOME_POPUP_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota/privacy mode failures
    }
  }
}

export type ResolvedWelcomePopupAction =
  | { kind: 'none' }
  | { kind: 'combo'; comboId: string; combo: ComboOffer | null }
  | { kind: 'product'; productId: string; product: CustomerProduct | null }
  | { kind: 'category'; categoryId: string; category: StoreCategory | null }
  | { kind: 'custom_url'; href: string; external: boolean };

export function resolveWelcomePopupAction(
  settings: WelcomePopupSettings,
  context: {
    combos: ComboOffer[];
    products: CustomerProduct[];
    categories: StoreCategory[];
  }
): ResolvedWelcomePopupAction {
  const targetId = settings.destinationTargetId.trim();

  if (settings.destinationType === 'combo') {
    const combo = targetId
      ? context.combos.find((c) => c.id === targetId) ?? null
      : context.combos[0] ?? null;
    return { kind: 'combo', comboId: combo?.id ?? targetId, combo };
  }

  if (settings.destinationType === 'product' && targetId) {
    const product = context.products.find((p) => p.id === targetId) ?? null;
    return { kind: 'product', productId: targetId, product };
  }

  if (settings.destinationType === 'category' && targetId) {
    const category =
      context.categories.find((c) => c.id === targetId || c.slug === targetId) ?? null;
    return { kind: 'category', categoryId: category?.id ?? targetId, category };
  }

  if (settings.destinationType === 'custom_url') {
    const safe = getSafeWelcomePopupUrl(settings.customUrl);
    if (!safe) return { kind: 'none' };
    return { kind: 'custom_url', href: safe, external: isExternalUrl(safe) };
  }

  return { kind: 'none' };
}

export function getWelcomePopupDestinationLabel(
  settings: WelcomePopupSettings,
  context: {
    combos: Array<{ id: string; name: string }>;
    products: Array<{ id: string; name: string; code?: string }>;
    categories: Array<{ id: string; slug: string; nameBn: string; nameEn: string }>;
  }
): string {
  if (settings.destinationType === 'none') return 'কোনো লিঙ্ক নির্ধারিত নেই';
  if (settings.destinationType === 'combo') {
    const found = context.combos.find((c) => c.id === settings.destinationTargetId);
    return found ? `কম্বো অফার: ${found.name}` : 'কম্বো অফার পেজ';
  }
  if (settings.destinationType === 'product') {
    const found = context.products.find((p) => p.id === settings.destinationTargetId);
    return found ? `পণ্য: ${found.name}${found.code ? ` (${found.code})` : ''}` : 'নির্দিষ্ট পণ্য';
  }
  if (settings.destinationType === 'category') {
    const found = context.categories.find(
      (c) => c.id === settings.destinationTargetId || c.slug === settings.destinationTargetId
    );
    return found
      ? `ক্যাটাগরি: ${found.nameBn || found.nameEn}`
      : `ক্যাটাগরি: ${settings.destinationTargetId}`;
  }
  if (settings.destinationType === 'custom_url') {
    return settings.customUrl ? `কাস্টম লিঙ্ক: ${settings.customUrl}` : 'কাস্টম লিঙ্ক';
  }
  return 'কোনো লিঙ্ক নির্ধারিত নেই';
}
