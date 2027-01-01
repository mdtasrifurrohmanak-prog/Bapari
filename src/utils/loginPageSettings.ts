import type {
  LoginOverlayTone,
  LoginPageSettings,
  SaveLoginPageSettingsInput,
} from '../types/loginPage';
import { HEX_COLOR_RE } from './themeSettings';

export const LOGIN_PAGE_SETTINGS_DOC_PATH = 'businessSettings/loginPage';
export const LOGIN_PAGE_STORAGE_KEY = 'bapari_login_page_settings_v2';
/**
 * Capped so even if Admin uploads both a Desktop (16:9) AND a Mobile (9:16)
 * photo in the same Firestore doc, total size stays safely under 1 MiB
 * (100% Spark-plan compatible, zero Firebase Storage required).
 */
export const MAX_LOGIN_BG_DATA_URL_LENGTH = 395_000;

export const DEFAULT_LOGIN_DESKTOP_BG_URL =
  '/src/assets/images/login_fashion_desktop_1798826877304.jpg';
export const DEFAULT_LOGIN_MOBILE_BG_URL =
  '/src/assets/images/login_fashion_mobile_1798826877364.jpg';

export const DEFAULT_LOGIN_PAGE_SETTINGS: LoginPageSettings = {
  bgImageDataUrl: '',
  bgMobileImageDataUrl: '',
  bgImageRemoved: false,
  bgBlurPx: 4,
  bgOverlayTone: 'dark',
  bgOverlayColor: '#15332F',
  bgOverlayOpacity: 52,
  bgGradientStrength: 92,
  bgBrightness: 94,
  bgOpacity: 100,
  bgDesktopPositionX: 50,
  bgDesktopPositionY: 44,
  bgMobilePositionX: 50,
  bgMobilePositionY: 40,
  pageBgColor: '#EAE6DC',
  cardBgColor: '#F7F6F2',
  cardOpacity: 96,
  cardBorderColor: '#DDD9CE',
  logoBgColor: '#FFFFFF',
  inputBgColor: '#FFFFFF',
  buttonColor: '#15332F',
  buttonTextColor: '#FFFFFF',
  updatedAt: '',
  updatedByUid: '',
};

export function getDefaultLoginPageSettings(): LoginPageSettings {
  return { ...DEFAULT_LOGIN_PAGE_SETTINGS };
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function cleanHex(val: unknown, fallback: string): string {
  if (typeof val === 'string') {
    const trimmed = val.trim().toUpperCase();
    if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  }
  return fallback;
}

function cleanBgDataUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (
    trimmed.length <= MAX_LOGIN_BG_DATA_URL_LENGTH &&
    /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function cleanOverlayTone(val: unknown, fallback: LoginOverlayTone): LoginOverlayTone {
  return val === 'light' || val === 'dark' ? val : fallback;
}

export function normalizeLoginPageSettings(
  raw: Partial<LoginPageSettings> | null | undefined
): LoginPageSettings {
  const d = DEFAULT_LOGIN_PAGE_SETTINGS;
  if (!raw || typeof raw !== 'object') {
    return { ...d };
  }

  return {
    bgImageDataUrl: cleanBgDataUrl(raw.bgImageDataUrl),
    bgMobileImageDataUrl: cleanBgDataUrl(raw.bgMobileImageDataUrl),
    bgImageRemoved: Boolean(raw.bgImageRemoved),
    bgBlurPx: clampNumber(raw.bgBlurPx, 0, 30, d.bgBlurPx),
    bgOverlayTone: cleanOverlayTone(raw.bgOverlayTone, d.bgOverlayTone),
    bgOverlayColor: cleanHex(raw.bgOverlayColor, d.bgOverlayColor),
    bgOverlayOpacity: clampNumber(raw.bgOverlayOpacity, 0, 95, d.bgOverlayOpacity),
    bgGradientStrength: clampNumber(raw.bgGradientStrength, 0, 100, d.bgGradientStrength),
    bgBrightness: clampNumber(raw.bgBrightness, 30, 150, d.bgBrightness),
    bgOpacity: clampNumber(raw.bgOpacity, 0, 100, d.bgOpacity),
    bgDesktopPositionX: clampNumber(raw.bgDesktopPositionX, 0, 100, d.bgDesktopPositionX),
    bgDesktopPositionY: clampNumber(raw.bgDesktopPositionY, 0, 100, d.bgDesktopPositionY),
    bgMobilePositionX: clampNumber(raw.bgMobilePositionX, 0, 100, d.bgMobilePositionX),
    bgMobilePositionY: clampNumber(raw.bgMobilePositionY, 0, 100, d.bgMobilePositionY),
    pageBgColor: cleanHex(raw.pageBgColor, d.pageBgColor),
    cardBgColor: cleanHex(raw.cardBgColor, d.cardBgColor),
    cardOpacity: clampNumber(raw.cardOpacity, 50, 100, d.cardOpacity),
    cardBorderColor: cleanHex(raw.cardBorderColor, d.cardBorderColor),
    logoBgColor: cleanHex(raw.logoBgColor, d.logoBgColor),
    inputBgColor: cleanHex(raw.inputBgColor, d.inputBgColor),
    buttonColor: cleanHex(raw.buttonColor, d.buttonColor),
    buttonTextColor: cleanHex(raw.buttonTextColor, d.buttonTextColor),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 64) : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid.slice(0, 128) : '',
  };
}

export function loginPageSettingsEqual(
  a: Pick<LoginPageSettings, keyof SaveLoginPageSettingsInput>,
  b: Pick<LoginPageSettings, keyof SaveLoginPageSettingsInput>
): boolean {
  return (
    a.bgImageDataUrl === b.bgImageDataUrl &&
    a.bgMobileImageDataUrl === b.bgMobileImageDataUrl &&
    a.bgImageRemoved === b.bgImageRemoved &&
    a.bgBlurPx === b.bgBlurPx &&
    a.bgOverlayTone === b.bgOverlayTone &&
    a.bgOverlayColor.toUpperCase() === b.bgOverlayColor.toUpperCase() &&
    a.bgOverlayOpacity === b.bgOverlayOpacity &&
    a.bgGradientStrength === b.bgGradientStrength &&
    a.bgBrightness === b.bgBrightness &&
    a.bgOpacity === b.bgOpacity &&
    a.bgDesktopPositionX === b.bgDesktopPositionX &&
    a.bgDesktopPositionY === b.bgDesktopPositionY &&
    a.bgMobilePositionX === b.bgMobilePositionX &&
    a.bgMobilePositionY === b.bgMobilePositionY &&
    a.pageBgColor.toUpperCase() === b.pageBgColor.toUpperCase() &&
    a.cardBgColor.toUpperCase() === b.cardBgColor.toUpperCase() &&
    a.cardOpacity === b.cardOpacity &&
    a.cardBorderColor.toUpperCase() === b.cardBorderColor.toUpperCase() &&
    a.logoBgColor.toUpperCase() === b.logoBgColor.toUpperCase() &&
    a.inputBgColor.toUpperCase() === b.inputBgColor.toUpperCase() &&
    a.buttonColor.toUpperCase() === b.buttonColor.toUpperCase() &&
    a.buttonTextColor.toUpperCase() === b.buttonTextColor.toUpperCase()
  );
}

export function loadCachedLoginPageSettings(): LoginPageSettings | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOGIN_PAGE_STORAGE_KEY);
    if (!raw) return null;
    return normalizeLoginPageSettings(JSON.parse(raw) as Partial<LoginPageSettings>);
  } catch {
    return null;
  }
}

export function saveCachedLoginPageSettings(settings: LoginPageSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOGIN_PAGE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors (Firestore remains authoritative)
  }
}

/**
 * Compresses an uploaded JPG, PNG, or WebP image into a Spark-plan-friendly
 * data URL (<= 395 KB) so both Desktop and Mobile images can persist inside
 * a single Firestore document without requiring paid Firebase Storage.
 */
export async function compressLoginBgImage(file: File): Promise<string> {
  const acceptedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!acceptedTypes.includes(file.type.toLowerCase())) {
    throw new Error('দয়া করে JPG, PNG অথবা WebP ফরম্যাটের ছবি আপলোড করুন।');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া সম্ভব হয়নি।'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি। অন্য একটি ছবি চেষ্টা করুন।'));
    el.onload = () => resolve(el);
    el.src = dataUrl;
  });

  const attempts: Array<{ maxDim: number; mime: 'image/webp' | 'image/jpeg'; quality: number }> = [
    { maxDim: 1600, mime: 'image/webp', quality: 0.8 },
    { maxDim: 1440, mime: 'image/webp', quality: 0.72 },
    { maxDim: 1280, mime: 'image/webp', quality: 0.64 },
    { maxDim: 1120, mime: 'image/webp', quality: 0.56 },
    { maxDim: 1200, mime: 'image/jpeg', quality: 0.74 },
    { maxDim: 1080, mime: 'image/jpeg', quality: 0.64 },
    { maxDim: 920, mime: 'image/jpeg', quality: 0.54 },
    { maxDim: 760, mime: 'image/jpeg', quality: 0.46 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ব্রাউজারে ইমেজ প্রসেসিং সাপোর্ট নেই।');
  }

  for (const attempt of attempts) {
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > attempt.maxDim || height > attempt.maxDim) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * attempt.maxDim) / width));
        width = attempt.maxDim;
      } else {
        width = Math.max(1, Math.round((width * attempt.maxDim) / height));
        height = attempt.maxDim;
      }
    }

    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#15332F';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const encoded = canvas.toDataURL(attempt.mime, attempt.quality);
    if (
      /^data:image\/(webp|jpeg);base64,/i.test(encoded) &&
      encoded.length <= MAX_LOGIN_BG_DATA_URL_LENGTH
    ) {
      return encoded;
    }
  }

  throw new Error('ছবিটি অনেক বড়। অনুগ্রহ করে কম সাইজের JPG, PNG বা WebP ছবি আপলোড করুন।');
}

export function estimateDataUrlKb(dataUrl: string): number {
  if (!dataUrl) return 0;
  const base64Part = dataUrl.split(',')[1] || '';
  return Math.max(1, Math.round((base64Part.length * 0.75) / 1024));
}

export function toSaveLoginPageInput(s: LoginPageSettings): SaveLoginPageSettingsInput {
  return {
    bgImageDataUrl: s.bgImageDataUrl,
    bgMobileImageDataUrl: s.bgMobileImageDataUrl,
    bgImageRemoved: s.bgImageRemoved,
    bgBlurPx: s.bgBlurPx,
    bgOverlayTone: s.bgOverlayTone,
    bgOverlayColor: s.bgOverlayColor,
    bgOverlayOpacity: s.bgOverlayOpacity,
    bgGradientStrength: s.bgGradientStrength,
    bgBrightness: s.bgBrightness,
    bgOpacity: s.bgOpacity,
    bgDesktopPositionX: s.bgDesktopPositionX,
    bgDesktopPositionY: s.bgDesktopPositionY,
    bgMobilePositionX: s.bgMobilePositionX,
    bgMobilePositionY: s.bgMobilePositionY,
    pageBgColor: s.pageBgColor,
    cardBgColor: s.cardBgColor,
    cardOpacity: s.cardOpacity,
    cardBorderColor: s.cardBorderColor,
    logoBgColor: s.logoBgColor,
    inputBgColor: s.inputBgColor,
    buttonColor: s.buttonColor,
    buttonTextColor: s.buttonTextColor,
  };
}
