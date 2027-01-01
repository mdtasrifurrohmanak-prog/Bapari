import type { FooterContactItem, WebsiteFooterSettings } from '../types/footer';
import type {
  FloatingSupportSettings,
  StoredSupportPosition,
  SupportButtonIcon,
  SupportCornerPosition,
  SupportPanelStyle,
} from '../types/support';

export const SUPPORT_POS_STORAGE_KEY = 'bapari_support_btn_pos_v1';
export const SUPPORT_BTN_SIZE_PX = 52;
export const SUPPORT_VIEWPORT_MARGIN_PX = 12;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const BENGALI_DIGITS: Record<string, string> = {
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

const VALID_ICONS = new Set<SupportButtonIcon>(['headset', 'message', 'phone', 'support']);
const VALID_POSITIONS = new Set<SupportCornerPosition>([
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
]);
const VALID_PANEL_STYLES = new Set<SupportPanelStyle>(['rounded', 'elevated', 'sharp']);

function toAsciiDigits(raw: string): string {
  return raw.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
}

function sanitizeHex(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim()) ? raw.trim() : fallback;
}

export function getDefaultFloatingSupportSettings(): FloatingSupportSettings {
  return {
    enabled: true,
    visible: true,
    buttonTitle: 'Contact Support',
    buttonIcon: 'headset',
    buttonBgColor: '#15332F',
    buttonIconColor: '#FFFFFF',
    defaultPosition: 'bottom-right',
    mobilePosition: 'bottom-right',
    desktopPosition: 'bottom-right',
    panelHeading: 'Contact Support',
    panelDescription: 'যেকোনো প্রশ্ন বা অর্ডার সহায়তার জন্য সরাসরি যোগাযোগ করুন।',
    panelBgColor: '#FFFFFF',
    panelTextColor: '#202522',
    panelStyle: 'rounded',
    phoneEnabled: true,
    whatsappEnabled: true,
    whatsappDefaultMessage: 'আসসালামু আলাইকুম, আমি BAPARI SHOP থেকে কিছু জানতে চাই।',
    messengerEnabled: true,
    messengerUrl: '',
    emailEnabled: true,
    updatedAt: '',
    updatedByUid: '',
  };
}

export function normalizeFloatingSupportSettings(
  raw: Partial<FloatingSupportSettings> | null | undefined
): FloatingSupportSettings {
  const defaults = getDefaultFloatingSupportSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    visible: typeof raw.visible === 'boolean' ? raw.visible : defaults.visible,
    buttonTitle:
      typeof raw.buttonTitle === 'string'
        ? raw.buttonTitle.trim().slice(0, 60) || defaults.buttonTitle
        : defaults.buttonTitle,
    buttonIcon: VALID_ICONS.has(raw.buttonIcon as SupportButtonIcon)
      ? (raw.buttonIcon as SupportButtonIcon)
      : defaults.buttonIcon,
    buttonBgColor: sanitizeHex(raw.buttonBgColor, defaults.buttonBgColor),
    buttonIconColor: sanitizeHex(raw.buttonIconColor, defaults.buttonIconColor),
    defaultPosition: VALID_POSITIONS.has(raw.defaultPosition as SupportCornerPosition)
      ? (raw.defaultPosition as SupportCornerPosition)
      : defaults.defaultPosition,
    mobilePosition: VALID_POSITIONS.has(raw.mobilePosition as SupportCornerPosition)
      ? (raw.mobilePosition as SupportCornerPosition)
      : defaults.mobilePosition,
    desktopPosition: VALID_POSITIONS.has(raw.desktopPosition as SupportCornerPosition)
      ? (raw.desktopPosition as SupportCornerPosition)
      : defaults.desktopPosition,
    panelHeading:
      typeof raw.panelHeading === 'string'
        ? raw.panelHeading.trim().slice(0, 80) || defaults.panelHeading
        : defaults.panelHeading,
    panelDescription:
      typeof raw.panelDescription === 'string'
        ? raw.panelDescription.trim().slice(0, 240)
        : defaults.panelDescription,
    panelBgColor: sanitizeHex(raw.panelBgColor, defaults.panelBgColor),
    panelTextColor: sanitizeHex(raw.panelTextColor, defaults.panelTextColor),
    panelStyle: VALID_PANEL_STYLES.has(raw.panelStyle as SupportPanelStyle)
      ? (raw.panelStyle as SupportPanelStyle)
      : defaults.panelStyle,
    phoneEnabled:
      typeof raw.phoneEnabled === 'boolean' ? raw.phoneEnabled : defaults.phoneEnabled,
    whatsappEnabled:
      typeof raw.whatsappEnabled === 'boolean' ? raw.whatsappEnabled : defaults.whatsappEnabled,
    whatsappDefaultMessage:
      typeof raw.whatsappDefaultMessage === 'string'
        ? raw.whatsappDefaultMessage.trim().slice(0, 400)
        : defaults.whatsappDefaultMessage,
    messengerEnabled:
      typeof raw.messengerEnabled === 'boolean' ? raw.messengerEnabled : defaults.messengerEnabled,
    messengerUrl:
      typeof raw.messengerUrl === 'string'
        ? raw.messengerUrl.trim().slice(0, 500)
        : defaults.messengerUrl,
    emailEnabled:
      typeof raw.emailEnabled === 'boolean' ? raw.emailEnabled : defaults.emailEnabled,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

/**
 * Validates that a Messenger chat URL is an explicit Messenger link
 * (m.me / messenger.com / facebook.com/messages/t/...), NOT just a Facebook Page URL.
 */
export function getSafeMessengerChatUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    const isMessengerHost =
      host === 'm.me' ||
      host === 'www.m.me' ||
      host === 'messenger.com' ||
      host === 'www.messenger.com' ||
      host === 'fb.com' ||
      ((host === 'facebook.com' || host === 'www.facebook.com' || host === 'm.facebook.com') &&
        path.startsWith('/messages/'));
    if (!isMessengerHost) return '';
    // Ensure a handle/thread path is present
    if (!path || path === '/' || path === '/messages' || path === '/messages/') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function isPlainFacebookPageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (getSafeMessengerChatUrl(trimmed)) return false;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(candidate).hostname.toLowerCase();
    return host === 'facebook.com' || host === 'www.facebook.com' || host === 'm.facebook.com';
  } catch {
    return false;
  }
}

/**
 * Extracts live contact items from Footer Settings without duplicating data.
 * Reads items even if the Footer section itself is hidden so visibility stays independent.
 */
export function extractSupportContactsFromFooter(footerSettings: WebsiteFooterSettings): {
  phones: FooterContactItem[];
  whatsapps: FooterContactItem[];
  emails: FooterContactItem[];
} {
  const items = footerSettings?.contactSection?.items ?? [];
  return {
    phones: items.filter((item) => item.type === 'phone' && item.value.trim()),
    whatsapps: items.filter((item) => item.type === 'whatsapp' && item.value.trim()),
    emails: items.filter((item) => item.type === 'email' && item.value.trim()),
  };
}

export function buildSupportPhoneHref(rawPhone: string): string {
  const digits = toAsciiDigits(rawPhone.trim()).replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) return `tel:+88${digits}`;
  return `tel:${digits}`;
}

export function buildSupportWhatsAppHref(item: FooterContactItem, defaultMessage: string): string {
  const textQuery = defaultMessage.trim()
    ? `?text=${encodeURIComponent(defaultMessage.trim())}`
    : '';
  const digits = toAsciiDigits(item.value.trim()).replace(/\D/g, '');
  if (digits) {
    const waNumber = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
    return `https://wa.me/${waNumber}${textQuery}`;
  }
  const custom = item.url.trim();
  if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(custom)) {
    try {
      const parsed = new URL(custom);
      if (defaultMessage.trim() && !parsed.searchParams.has('text')) {
        parsed.searchParams.set('text', defaultMessage.trim());
      }
      return parsed.toString();
    } catch {
      return custom;
    }
  }
  return '';
}

export function buildSupportEmailHref(rawEmail: string): string {
  const clean = rawEmail.trim();
  return clean ? `mailto:${clean}` : '';
}

export function getCornerCoordinates(
  position: SupportCornerPosition,
  viewportW: number,
  viewportH: number,
  isMobile: boolean
): { x: number; y: number } {
  const margin = SUPPORT_VIEWPORT_MARGIN_PX;
  // On mobile, leave generous clearance above the 64px fixed bottom navigation bar
  const bottomOffset = isMobile ? 80 : 24;
  const topOffset = isMobile ? 76 : 24;

  const maxX = Math.max(margin, viewportW - SUPPORT_BTN_SIZE_PX - margin);
  const maxY = Math.max(margin, viewportH - SUPPORT_BTN_SIZE_PX - bottomOffset);

  if (position === 'top-left') return { x: margin, y: Math.min(maxY, topOffset) };
  if (position === 'top-right') return { x: maxX, y: Math.min(maxY, topOffset) };
  if (position === 'bottom-left') return { x: margin, y: maxY };
  return { x: maxX, y: maxY };
}

export function clampSupportCoords(
  x: number,
  y: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  const margin = SUPPORT_VIEWPORT_MARGIN_PX;
  const maxX = Math.max(margin, viewportW - SUPPORT_BTN_SIZE_PX - margin);
  const maxY = Math.max(margin, viewportH - SUPPORT_BTN_SIZE_PX - margin);
  return {
    x: Math.min(maxX, Math.max(margin, x)),
    y: Math.min(maxY, Math.max(margin, y)),
  };
}

export function loadStoredSupportPosition(bucket: 'mobile' | 'desktop'): StoredSupportPosition | null {
  try {
    const raw = window.localStorage.getItem(SUPPORT_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Record<'mobile' | 'desktop', StoredSupportPosition>>;
    const entry = parsed?.[bucket];
    if (
      entry &&
      typeof entry.xRatio === 'number' &&
      typeof entry.yRatio === 'number' &&
      Number.isFinite(entry.xRatio) &&
      Number.isFinite(entry.yRatio)
    ) {
      return {
        xRatio: Math.min(1, Math.max(0, entry.xRatio)),
        yRatio: Math.min(1, Math.max(0, entry.yRatio)),
      };
    }
  } catch {
    // Ignore storage read failures
  }
  return null;
}

export function saveStoredSupportPosition(
  bucket: 'mobile' | 'desktop',
  pos: StoredSupportPosition
): void {
  try {
    const raw = window.localStorage.getItem(SUPPORT_POS_STORAGE_KEY);
    const parsed = raw
      ? (JSON.parse(raw) as Partial<Record<'mobile' | 'desktop', StoredSupportPosition>>)
      : {};
    parsed[bucket] = {
      xRatio: Math.min(1, Math.max(0, pos.xRatio)),
      yRatio: Math.min(1, Math.max(0, pos.yRatio)),
    };
    window.localStorage.setItem(SUPPORT_POS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage write failures
  }
}

export function clearStoredSupportPosition(): void {
  try {
    window.localStorage.removeItem(SUPPORT_POS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
