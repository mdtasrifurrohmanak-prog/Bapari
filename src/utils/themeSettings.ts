import type {
  PanelColorPalette,
  ThemeColorFieldMeta,
  ThemeColorKey,
  ThemeFieldGroupId,
  ThemePreset,
  ThemeSettings,
} from '../types/theme';

export const THEME_SETTINGS_DOC_PATH = 'businessSettings/theme';
export const THEME_CACHE_STORAGE_KEY = 'bapari_theme_settings_v1';
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const THEME_COLOR_KEYS: readonly ThemeColorKey[] = [
  'background',
  'headerBg',
  'footerBg',
  'navBg',
  'sidebarBg',
  'primaryButton',
  'secondaryButton',
  'buttonText',
  'cardBg',
  'productCardBg',
  'primaryText',
  'secondaryText',
  'heading',
  'icon',
  'border',
  'inputBg',
  'notification',
  'success',
  'warning',
  'error',
  'badge',
  'popupBg',
] as const;

export const THEME_GROUPS: { id: ThemeFieldGroupId; titleBn: string; titleEn: string }[] = [
  { id: 'layout', titleBn: 'ব্যাকগ্রাউন্ড ও লেআউট', titleEn: 'Canvas & Layout' },
  { id: 'buttons', titleBn: 'বাটন ও অ্যাকশন', titleEn: 'Buttons & Actions' },
  { id: 'surfaces', titleBn: 'কার্ড, ইনপুট ও পপআপ', titleEn: 'Cards & Surfaces' },
  { id: 'typography', titleBn: 'টেক্সট, হেডিং ও আইকন', titleEn: 'Typography & Icons' },
  { id: 'status', titleBn: 'নোটিফিকেশন, ব্যাজ ও স্ট্যাটাস', titleEn: 'Status & Highlights' },
];

export const THEME_COLOR_FIELDS: ThemeColorFieldMeta[] = [
  {
    key: 'background',
    index: 1,
    labelEn: 'Website Background Color',
    labelBn: 'ওয়েবসাইট ব্যাকগ্রাউন্ড',
    hintBn: 'মূল পেজের ব্যাকগ্রাউন্ড (Soft Off-White)',
    group: 'layout',
    panels: ['customer', 'admin'],
  },
  {
    key: 'headerBg',
    index: 2,
    labelEn: 'Header Background Color',
    labelBn: 'হেডার ব্যাকগ্রাউন্ড',
    hintBn: 'উপরের নেভিগেশন ও ব্র্যান্ড হেডার বার',
    group: 'layout',
    panels: ['customer', 'admin'],
  },
  {
    key: 'footerBg',
    index: 3,
    labelEn: 'Footer Background Color',
    labelBn: 'ফুটার ব্যাকগ্রাউন্ড',
    hintBn: 'ওয়েবসাইটের নিচের ফুটার অংশ',
    group: 'layout',
    panels: ['customer'],
  },
  {
    key: 'navBg',
    index: 4,
    labelEn: 'Navigation Bar Color',
    labelBn: 'নেভিগেশন বার',
    hintBn: 'মোবাইল বটম নেভিগেশন ও ট্যাব বার',
    group: 'layout',
    panels: ['customer', 'admin'],
  },
  {
    key: 'sidebarBg',
    index: 5,
    labelEn: 'Sidebar Color',
    labelBn: 'সাইডবার ব্যাকগ্রাউন্ড',
    hintBn: 'অ্যাডমিন প্যানেলের বাম পাশের মেনু বার',
    group: 'layout',
    panels: ['admin'],
  },
  {
    key: 'primaryButton',
    index: 6,
    labelEn: 'Primary Button Color',
    labelBn: 'প্রাইমারি বাটন',
    hintBn: 'মূল কনফার্ম, সেভ ও প্রধান অ্যাকশন বাটন',
    group: 'buttons',
    panels: ['customer', 'admin'],
  },
  {
    key: 'secondaryButton',
    index: 7,
    labelEn: 'Secondary Button Color',
    labelBn: 'সেকেন্ডারি / হাইলাইট বাটন',
    hintBn: 'অর্ডার করুন ও বিশেষ CTA বাটন',
    group: 'buttons',
    panels: ['customer', 'admin'],
  },
  {
    key: 'buttonText',
    index: 8,
    labelEn: 'Button Text Color',
    labelBn: 'বাটন টেক্সট',
    hintBn: 'প্রাইমারি ও সেকেন্ডারি বাটনের লেখার রং',
    group: 'buttons',
    panels: ['customer', 'admin'],
  },
  {
    key: 'cardBg',
    index: 9,
    labelEn: 'Card Background Color',
    labelBn: 'কার্ড ব্যাকগ্রাউন্ড',
    hintBn: 'সাধারণ কার্ড, প্যানেল ও টেবিল বক্স',
    group: 'surfaces',
    panels: ['customer', 'admin'],
  },
  {
    key: 'productCardBg',
    index: 10,
    labelEn: 'Product Card Color',
    labelBn: 'প্রোডাক্ট কার্ড',
    hintBn: 'ক্যাটালগের প্রতিটি পণ্যের কার্ড ব্যাকগ্রাউন্ড',
    group: 'surfaces',
    panels: ['customer'],
  },
  {
    key: 'primaryText',
    index: 11,
    labelEn: 'Primary Text Color',
    labelBn: 'প্রাইমারি টেক্সট',
    hintBn: 'মূল প্যারাগ্রাফ, প্রোডাক্টের দাম ও বিবরণ',
    group: 'typography',
    panels: ['customer', 'admin'],
  },
  {
    key: 'secondaryText',
    index: 12,
    labelEn: 'Secondary Text Color',
    labelBn: 'সেকেন্ডারি টেক্সট',
    hintBn: 'সাবটাইটেল, হেল্পার লেখা ও হালকা তথ্য',
    group: 'typography',
    panels: ['customer', 'admin'],
  },
  {
    key: 'heading',
    index: 13,
    labelEn: 'Heading Color',
    labelBn: 'হেডিং কালার',
    hintBn: 'শিরোনাম ও সেকশন টাইটেল',
    group: 'typography',
    panels: ['customer', 'admin'],
  },
  {
    key: 'icon',
    index: 14,
    labelEn: 'Icon Color',
    labelBn: 'আইকন কালার',
    hintBn: 'সাধারণ UI ও অ্যাকশন আইকন',
    group: 'typography',
    panels: ['customer', 'admin'],
  },
  {
    key: 'border',
    index: 15,
    labelEn: 'Border Color',
    labelBn: 'বর্ডার কালার',
    hintBn: 'কার্ড, ইনপুট ও ডিভাইডার লাইন',
    group: 'surfaces',
    panels: ['customer', 'admin'],
  },
  {
    key: 'inputBg',
    index: 16,
    labelEn: 'Input Field Color',
    labelBn: 'ইনপুট ফিল্ড',
    hintBn: 'সার্চ বার, টেক্সটবক্স ও ড্রপডাউন ব্যাকগ্রাউন্ড',
    group: 'surfaces',
    panels: ['customer', 'admin'],
  },
  {
    key: 'notification',
    index: 17,
    labelEn: 'Notification Color',
    labelBn: 'নোটিফিকেশন কালার',
    hintBn: 'নোটিফিকেশন ব্যাজ ও অ্যালার্ট হাইলাইট',
    group: 'status',
    panels: ['customer', 'admin'],
  },
  {
    key: 'success',
    index: 18,
    labelEn: 'Success Color',
    labelBn: 'সাকসেস কালার',
    hintBn: 'স্টক আছে, পরিশোধিত ও সফল মেসেজ',
    group: 'status',
    panels: ['customer', 'admin'],
  },
  {
    key: 'warning',
    index: 19,
    labelEn: 'Warning Color',
    labelBn: 'ওয়ার্নং কালার',
    hintBn: 'লো স্টক, পেন্ডিং ও সতর্কবার্তা',
    group: 'status',
    panels: ['customer', 'admin'],
  },
  {
    key: 'error',
    index: 20,
    labelEn: 'Error Color',
    labelBn: 'এরর কালার',
    hintBn: 'বাতিল, বকেয়া, স্টক শেষ ও ভুল বার্তা',
    group: 'status',
    panels: ['customer', 'admin'],
  },
  {
    key: 'badge',
    index: 21,
    labelEn: 'Badge Color',
    labelBn: 'ব্যাজ কালার',
    hintBn: 'কাউন্টার, অফার ও ডিসকাউন্ট ব্যাজ',
    group: 'status',
    panels: ['customer', 'admin'],
  },
  {
    key: 'popupBg',
    index: 22,
    labelEn: 'Popup Background Color',
    labelBn: 'পপআপ / মডাল ব্যাকগ্রাউন্ড',
    hintBn: 'মডাল, ড্রয়ার ও পপআপ কার্ডের ব্যাকগ্রাউন্ড',
    group: 'surfaces',
    panels: ['customer', 'admin'],
  },
];

export const LUXURY_MINIMAL_CUSTOMER_PALETTE: PanelColorPalette = {
  background: '#F7F6F2',
  headerBg: '#15332F',
  footerBg: '#1D2927',
  navBg: '#FFFFFF',
  sidebarBg: '#15332F',
  primaryButton: '#15332F',
  secondaryButton: '#E6531B',
  buttonText: '#FFFFFF',
  cardBg: '#FFFFFF',
  productCardBg: '#FFFFFF',
  primaryText: '#202522',
  secondaryText: '#777C78',
  heading: '#15332F',
  icon: '#15332F',
  border: '#E8E7E2',
  inputBg: '#FFFFFF',
  notification: '#E6531B',
  success: '#1B6B4F',
  warning: '#B45309',
  error: '#B42318',
  badge: '#C84B31',
  popupBg: '#FFFFFF',
};

export const LUXURY_MINIMAL_ADMIN_PALETTE: PanelColorPalette = {
  background: '#F7F6F2',
  headerBg: '#FFFFFF',
  footerBg: '#1D2927',
  navBg: '#FFFFFF',
  sidebarBg: '#15332F',
  primaryButton: '#15332F',
  secondaryButton: '#E6531B',
  buttonText: '#FFFFFF',
  cardBg: '#FFFFFF',
  productCardBg: '#FFFFFF',
  primaryText: '#202522',
  secondaryText: '#777C78',
  heading: '#15332F',
  icon: '#15332F',
  border: '#E8E7E2',
  inputBg: '#FFFFFF',
  notification: '#E6531B',
  success: '#1B6B4F',
  warning: '#B45309',
  error: '#B42318',
  badge: '#C84B31',
  popupBg: '#FFFFFF',
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'luxury-minimal',
    nameBn: 'লাক্সারি মিনিমাল (Default)',
    nameEn: 'Luxury Minimal',
    descriptionBn: 'Soft Off-White, Dark Green, Charcoal ও Burnt Orange',
    swatches: ['#F7F6F2', '#15332F', '#1D2927', '#E6531B', '#C84B31'],
    customer: { ...LUXURY_MINIMAL_CUSTOMER_PALETTE },
    admin: { ...LUXURY_MINIMAL_ADMIN_PALETTE },
  },
  {
    id: 'royal-ivory',
    nameBn: 'পোরসেলিন ও বার্ন্ট রেড',
    nameEn: 'Porcelain & Burnt Red',
    descriptionBn: 'মিনিমাল আইভরি, অবসিডিয়ান ব্ল্যাক ও টেরাকোটা অ্যাকসেন্ট',
    swatches: ['#F8F7F4', '#202020', '#171717', '#C84B31', '#E5E1DA'],
    customer: {
      background: '#F8F7F4',
      headerBg: '#202020',
      footerBg: '#171717',
      navBg: '#FFFFFF',
      sidebarBg: '#202020',
      primaryButton: '#202020',
      secondaryButton: '#C84B31',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#292929',
      secondaryText: '#68645F',
      heading: '#202020',
      icon: '#202020',
      border: '#E5E1DA',
      inputBg: '#FFFFFF',
      notification: '#C84B31',
      success: '#166534',
      warning: '#92400E',
      error: '#B42318',
      badge: '#C84B31',
      popupBg: '#FFFFFF',
    },
    admin: {
      background: '#F8F7F4',
      headerBg: '#FFFFFF',
      footerBg: '#171717',
      navBg: '#FFFFFF',
      sidebarBg: '#202020',
      primaryButton: '#202020',
      secondaryButton: '#C84B31',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#292929',
      secondaryText: '#68645F',
      heading: '#202020',
      icon: '#202020',
      border: '#E5E1DA',
      inputBg: '#FFFFFF',
      notification: '#C84B31',
      success: '#166534',
      warning: '#92400E',
      error: '#B42318',
      badge: '#C84B31',
      popupBg: '#FFFFFF',
    },
  },
  {
    id: 'heritage-emerald',
    nameBn: 'হেরিটেজ এমারেল্ড ও গোল্ড',
    nameEn: 'Heritage Emerald & Gold',
    descriptionBn: 'ডিপ এমারেল্ড সবুজ, ওয়ার্ম স্যান্ড ও অ্যান্টিক গোল্ড',
    swatches: ['#F6F4EE', '#0F3A2B', '#142D26', '#B8860B', '#9A6B25'],
    customer: {
      background: '#F6F4EE',
      headerBg: '#0F3A2B',
      footerBg: '#102820',
      navBg: '#FFFFFF',
      sidebarBg: '#0F3A2B',
      primaryButton: '#0F3A2B',
      secondaryButton: '#9A6B25',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#1C2420',
      secondaryText: '#666E68',
      heading: '#0F3A2B',
      icon: '#0F3A2B',
      border: '#E4DFD3',
      inputBg: '#FFFFFF',
      notification: '#B8860B',
      success: '#166534',
      warning: '#A16207',
      error: '#B42318',
      badge: '#9A6B25',
      popupBg: '#FFFFFF',
    },
    admin: {
      background: '#F6F4EE',
      headerBg: '#FFFFFF',
      footerBg: '#102820',
      navBg: '#FFFFFF',
      sidebarBg: '#0F3A2B',
      primaryButton: '#0F3A2B',
      secondaryButton: '#9A6B25',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#1C2420',
      secondaryText: '#666E68',
      heading: '#0F3A2B',
      icon: '#0F3A2B',
      border: '#E4DFD3',
      inputBg: '#FFFFFF',
      notification: '#B8860B',
      success: '#166534',
      warning: '#A16207',
      error: '#B42318',
      badge: '#9A6B25',
      popupBg: '#FFFFFF',
    },
  },
  {
    id: 'midnight-sapphire',
    nameBn: 'মিডনাইট নেভি ও কপার',
    nameEn: 'Midnight Navy & Copper',
    descriptionBn: 'কুল মিস্ট, ডিপ নেভি ব্লু ও বার্নিশড কপার',
    swatches: ['#F4F6F9', '#14243D', '#1C2F4D', '#C65D2E', '#D9E0E8'],
    customer: {
      background: '#F4F6F9',
      headerBg: '#14243D',
      footerBg: '#101C30',
      navBg: '#FFFFFF',
      sidebarBg: '#14243D',
      primaryButton: '#14243D',
      secondaryButton: '#C65D2E',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#1E293B',
      secondaryText: '#64748B',
      heading: '#14243D',
      icon: '#14243D',
      border: '#DCE2EA',
      inputBg: '#FFFFFF',
      notification: '#C65D2E',
      success: '#166534',
      warning: '#B45309',
      error: '#B42318',
      badge: '#C65D2E',
      popupBg: '#FFFFFF',
    },
    admin: {
      background: '#F4F6F9',
      headerBg: '#FFFFFF',
      footerBg: '#101C30',
      navBg: '#FFFFFF',
      sidebarBg: '#14243D',
      primaryButton: '#14243D',
      secondaryButton: '#C65D2E',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#1E293B',
      secondaryText: '#64748B',
      heading: '#14243D',
      icon: '#14243D',
      border: '#DCE2EA',
      inputBg: '#FFFFFF',
      notification: '#C65D2E',
      success: '#166534',
      warning: '#B45309',
      error: '#B42318',
      badge: '#C65D2E',
      popupBg: '#FFFFFF',
    },
  },
  {
    id: 'warm-espresso',
    nameBn: 'ওয়ার্ম স্যান্ড ও এসপ্রেসো',
    nameEn: 'Warm Sand & Espresso',
    descriptionBn: 'লিনেন বেইজ, ডিপ এসপ্রেসো ও রাস্ট ক্লে',
    swatches: ['#F5F1EB', '#2C211B', '#3D2E25', '#C4502D', '#E4DDD2'],
    customer: {
      background: '#F5F1EB',
      headerBg: '#2C211B',
      footerBg: '#231914',
      navBg: '#FFFFFF',
      sidebarBg: '#2C211B',
      primaryButton: '#2C211B',
      secondaryButton: '#C4502D',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#2A221E',
      secondaryText: '#756860',
      heading: '#2C211B',
      icon: '#2C211B',
      border: '#E4DDD2',
      inputBg: '#FFFFFF',
      notification: '#C4502D',
      success: '#1E6B4B',
      warning: '#B45309',
      error: '#B42318',
      badge: '#C4502D',
      popupBg: '#FFFFFF',
    },
    admin: {
      background: '#F5F1EB',
      headerBg: '#FFFFFF',
      footerBg: '#231914',
      navBg: '#FFFFFF',
      sidebarBg: '#2C211B',
      primaryButton: '#2C211B',
      secondaryButton: '#C4502D',
      buttonText: '#FFFFFF',
      cardBg: '#FFFFFF',
      productCardBg: '#FFFFFF',
      primaryText: '#2A221E',
      secondaryText: '#756860',
      heading: '#2C211B',
      icon: '#2C211B',
      border: '#E4DDD2',
      inputBg: '#FFFFFF',
      notification: '#C4502D',
      success: '#1E6B4B',
      warning: '#B45309',
      error: '#B42318',
      badge: '#C4502D',
      popupBg: '#FFFFFF',
    },
  },
];

export function getDefaultThemeSettings(): ThemeSettings {
  return {
    presetId: 'luxury-minimal',
    customer: { ...LUXURY_MINIMAL_CUSTOMER_PALETTE },
    admin: { ...LUXURY_MINIMAL_ADMIN_PALETTE },
    updatedAt: '',
    updatedByUid: '',
  };
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

export function sanitizeThemeHex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback.toUpperCase();
  const trimmed = value.trim();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed.toUpperCase();
  return fallback.toUpperCase();
}

export function normalizePalette(
  raw: Partial<PanelColorPalette> | null | undefined,
  fallback: PanelColorPalette
): PanelColorPalette {
  const next: PanelColorPalette = { ...fallback };
  if (!raw || typeof raw !== 'object') return next;
  for (const key of THEME_COLOR_KEYS) {
    next[key] = sanitizeThemeHex(raw[key], fallback[key]);
  }
  return next;
}

export function normalizeThemeSettings(
  raw: Partial<ThemeSettings> | null | undefined
): ThemeSettings {
  const defaults = getDefaultThemeSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    presetId:
      typeof raw.presetId === 'string' && raw.presetId.trim()
        ? raw.presetId.trim().slice(0, 64)
        : 'custom',
    customer: normalizePalette(raw.customer, defaults.customer),
    admin: normalizePalette(raw.admin, defaults.admin),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = sanitizeThemeHex(hex, '#15332F').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

export function getAutoContrastText(bgHex: string, darkColor = '#202522', lightColor = '#FFFFFF'): string {
  const contrastWithWhite = getContrastRatio(bgHex, lightColor);
  const contrastWithDark = getContrastRatio(bgHex, darkColor);
  return contrastWithWhite >= contrastWithDark ? lightColor : darkColor;
}

export function isDarkColor(hex: string): boolean {
  return getRelativeLuminance(hex) < 0.35;
}

/**
 * Generates a refined Luxury Dark Mode palette derived from the active panel's
 * light palette so Customer and Admin each preserve their brand accent character
 * while switching to deep charcoal / obsidian surfaces with strong contrast.
 */
export function buildDarkPaletteFromLight(light: PanelColorPalette): PanelColorPalette {
  const darkBg = '#0F1312';
  const darkCard = '#171C1A';
  const darkProductCard = '#1B2220';
  const darkPopup = '#1A201E';
  const darkInput = '#111615';
  const darkNav = '#131917';
  const darkBorder = '#293330';

  const headerBg = isDarkColor(light.headerBg)
    ? mixHex(light.headerBg, '#0A0E0D', 0.38)
    : '#121816';
  const sidebarBg = isDarkColor(light.sidebarBg)
    ? mixHex(light.sidebarBg, '#090D0C', 0.42)
    : '#101614';
  const footerBg = isDarkColor(light.footerBg)
    ? mixHex(light.footerBg, '#080B0A', 0.46)
    : '#0D1211';

  // Lift very dark primary buttons so they stand out cleanly above dark cards
  // while maintaining strong contrast for white button text.
  let primaryButton = light.primaryButton;
  if (getContrastRatio(primaryButton, darkCard) < 2.0) {
    const lifted = mixHex(light.primaryButton, '#FFFFFF', 0.16);
    primaryButton = getContrastRatio(lifted, '#FFFFFF') >= 4.5 ? lifted : mixHex(light.primaryButton, '#3E7A70', 0.36);
  }

  // Slightly brighten accents so they remain crisp on dark surfaces
  const secondaryButton = isDarkColor(light.secondaryButton)
    ? mixHex(light.secondaryButton, '#FFFFFF', 0.12)
    : light.secondaryButton;
  const badge = isDarkColor(light.badge)
    ? mixHex(light.badge, '#FFFFFF', 0.16)
    : light.badge;
  const notification = isDarkColor(light.notification)
    ? mixHex(light.notification, '#FFFFFF', 0.14)
    : light.notification;

  const icon = mixHex(light.icon, '#EBF0ED', 0.72);

  return {
    background: darkBg,
    headerBg,
    footerBg,
    navBg: darkNav,
    sidebarBg,
    primaryButton,
    secondaryButton,
    buttonText: '#FFFFFF',
    cardBg: darkCard,
    productCardBg: darkProductCard,
    primaryText: '#ECEAE4',
    secondaryText: '#A5B0AA',
    heading: '#F6F4EF',
    icon,
    border: darkBorder,
    inputBg: darkInput,
    notification,
    success: '#34D399',
    warning: '#FBBF24',
    error: '#F87171',
    badge,
    popupBg: darkPopup,
  };
}

/**
 * Generates all 22 primary CSS custom properties plus safe derived hover,
 * soft-tint, border, and auto-contrast ink tokens for a panel palette.
 */
export function buildPanelCssVars(p: PanelColorPalette): Record<string, string> {
  const isBgDark = isDarkColor(p.background);
  const isHeaderDark = isDarkColor(p.headerBg);
  const isSidebarDark = isDarkColor(p.sidebarBg);
  const isFooterDark = isDarkColor(p.footerBg);
  const isNavDark = isDarkColor(p.navBg);

  const primaryHover = isDarkColor(p.primaryButton)
    ? mixHex(p.primaryButton, '#FFFFFF', 0.14)
    : mixHex(p.primaryButton, '#000000', 0.12);
  const secondaryHover = isBgDark
    ? mixHex(p.secondaryButton, '#FFFFFF', 0.12)
    : mixHex(p.secondaryButton, '#000000', 0.14);
  const bgSoft = isBgDark
    ? mixHex(p.background, '#FFFFFF', 0.08)
    : mixHex(p.background, '#000000', 0.035);
  const bgHover = isBgDark
    ? mixHex(p.background, '#FFFFFF', 0.12)
    : mixHex(p.background, '#000000', 0.055);
  const bgDisabled = isBgDark
    ? mixHex(p.background, '#FFFFFF', 0.16)
    : mixHex(p.background, '#000000', 0.085);
  const borderStrong = isBgDark
    ? mixHex(p.border, '#FFFFFF', 0.18)
    : mixHex(p.border, '#000000', 0.12);

  // Accent soft tint for highlights, focus rings & subtle badges
  const accentSoft = isBgDark
    ? mixHex(p.secondaryButton, p.cardBg, 0.78)
    : mixHex(p.secondaryButton, '#FFFFFF', 0.88);
  const accentSoftText = isBgDark
    ? mixHex(p.secondaryButton, '#FFFFFF', 0.42)
    : mixHex(p.secondaryButton, '#000000', 0.22);
  const onDarkAccent =
    getContrastRatio(p.sidebarBg, p.secondaryButton) >= 4.5
      ? p.secondaryButton
      : mixHex(p.secondaryButton, '#FFFFFF', 0.52);

  // Status soft backgrounds/borders derived directly from user-picked status hexes
  const successBg = isBgDark
    ? mixHex(p.success, p.cardBg, 0.82)
    : mixHex(p.success, '#FFFFFF', 0.91);
  const successBorder = isBgDark
    ? mixHex(p.success, p.cardBg, 0.55)
    : mixHex(p.success, '#FFFFFF', 0.7);
  const warningBg = isBgDark
    ? mixHex(p.warning, p.cardBg, 0.82)
    : mixHex(p.warning, '#FFFFFF', 0.92);
  const warningBorder = isBgDark
    ? mixHex(p.warning, p.cardBg, 0.55)
    : mixHex(p.warning, '#FFFFFF', 0.72);
  const errorBg = isBgDark
    ? mixHex(p.error, p.cardBg, 0.82)
    : mixHex(p.error, '#FFFFFF', 0.92);
  const errorBorder = isBgDark
    ? mixHex(p.error, p.cardBg, 0.55)
    : mixHex(p.error, '#FFFFFF', 0.74);

  const headerText = isHeaderDark ? '#F5F3EE' : p.heading;
  const headerTextMuted = isHeaderDark ? '#B9C4BF' : p.secondaryText;
  const headerBorder = isHeaderDark
    ? mixHex(p.headerBg, '#FFFFFF', 0.14)
    : p.border;
  const headerControlBg = isHeaderDark
    ? 'rgba(255,255,255,0.12)'
    : bgSoft;

  const sidebarText = isSidebarDark ? '#F5F3EE' : p.heading;
  const sidebarTextMuted = isSidebarDark ? '#B4BFBA' : p.secondaryText;
  const sidebarBorder = isSidebarDark
    ? mixHex(p.sidebarBg, '#FFFFFF', 0.13)
    : p.border;
  const sidebarHoverBg = isSidebarDark
    ? mixHex(p.sidebarBg, '#FFFFFF', 0.1)
    : bgHover;

  const footerText = isFooterDark ? '#F5F3EE' : p.primaryText;
  const footerTextMuted = isFooterDark ? '#B4BFBA' : p.secondaryText;

  const navText = isNavDark ? '#F5F3EE' : p.primaryText;
  const navTextMuted = isNavDark ? '#9EAAA4' : p.secondaryText;
  const navBorder = isNavDark
    ? mixHex(p.navBg, '#FFFFFF', 0.12)
    : p.border;

  const shadowInk = isBgDark ? 'rgba(0, 0, 0, 0.48)' : hexToRgba(p.primaryText, 0.08);
  const shadowInkStrong = isBgDark ? 'rgba(0, 0, 0, 0.64)' : hexToRgba(p.primaryText, 0.16);

  return {
    // 22 core customizable tokens
    '--theme-bg': p.background,
    '--theme-header-bg': p.headerBg,
    '--theme-footer-bg': p.footerBg,
    '--theme-nav-bg': p.navBg,
    '--theme-sidebar-bg': p.sidebarBg,
    '--theme-btn-primary': p.primaryButton,
    '--theme-btn-secondary': p.secondaryButton,
    '--theme-btn-text': p.buttonText,
    '--theme-card': p.cardBg,
    '--theme-product-card': p.productCardBg,
    '--theme-text-primary': p.primaryText,
    '--theme-text-secondary': p.secondaryText,
    '--theme-heading': p.heading,
    '--theme-icon': p.icon,
    '--theme-border': p.border,
    '--theme-input-bg': p.inputBg,
    '--theme-notification': p.notification,
    '--theme-success': p.success,
    '--theme-warning': p.warning,
    '--theme-error': p.error,
    '--theme-badge': p.badge,
    '--theme-popup-bg': p.popupBg,

    // Derived surfaces, hover states & accessible pairings
    '--theme-btn-primary-hover': primaryHover,
    '--theme-btn-secondary-hover': secondaryHover,
    '--theme-bg-soft': bgSoft,
    '--theme-bg-hover': bgHover,
    '--theme-bg-disabled': bgDisabled,
    '--theme-border-strong': borderStrong,
    '--theme-text-muted': isBgDark ? '#9BA7A1' : mixHex(p.secondaryText, p.background, 0.1),
    '--theme-text-placeholder': isBgDark
      ? '#74817B'
      : mixHex(p.secondaryText, '#FFFFFF', 0.25),
    '--theme-accent-soft': accentSoft,
    '--theme-accent-soft-text': accentSoftText,
    '--theme-on-dark-accent': onDarkAccent,
    '--theme-badge-text': getAutoContrastText(p.badge),
    '--theme-notification-text': getAutoContrastText(p.notification),
    '--theme-success-bg': successBg,
    '--theme-success-border': successBorder,
    '--theme-warning-bg': warningBg,
    '--theme-warning-border': warningBorder,
    '--theme-error-bg': errorBg,
    '--theme-error-border': errorBorder,

    // Auto-contrast panel chrome
    '--theme-header-text': headerText,
    '--theme-header-text-muted': headerTextMuted,
    '--theme-header-border': headerBorder,
    '--theme-header-control-bg': headerControlBg,
    '--theme-sidebar-text': sidebarText,
    '--theme-sidebar-text-muted': sidebarTextMuted,
    '--theme-sidebar-border': sidebarBorder,
    '--theme-sidebar-hover': sidebarHoverBg,
    '--theme-footer-text': footerText,
    '--theme-footer-text-muted': footerTextMuted,
    '--theme-nav-text': navText,
    '--theme-nav-text-muted': navTextMuted,
    '--theme-nav-border': navBorder,

    // Ambient soft shadows derived from primary text hue
    '--theme-shadow-card': isBgDark
      ? `0 2px 6px rgba(0, 0, 0, 0.42), 0 8px 22px rgba(0, 0, 0, 0.28)`
      : `0 1px 3px ${shadowInk}, 0 6px 18px ${hexToRgba(p.primaryText, 0.04)}`,
    '--theme-shadow-float': `0 10px 28px ${shadowInkStrong}`,
    '--theme-glow-accent': hexToRgba(p.secondaryButton, isBgDark ? 0.36 : 0.28),
  };
}

export function cssVarsToBlock(selector: string, vars: Record<string, string>): string {
  const decls = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');
  return `${selector} {\n${decls}\n}`;
}

export function loadCachedThemeSettings(): ThemeSettings | null {
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
    return normalizeThemeSettings(parsed);
  } catch {
    return null;
  }
}

export function saveCachedThemeSettings(settings: ThemeSettings): void {
  try {
    window.localStorage.setItem(THEME_CACHE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function palettesEqual(a: PanelColorPalette, b: PanelColorPalette): boolean {
  return THEME_COLOR_KEYS.every((key) => a[key].toUpperCase() === b[key].toUpperCase());
}

export function themeSettingsEqual(a: ThemeSettings, b: ThemeSettings): boolean {
  return (
    a.presetId === b.presetId &&
    palettesEqual(a.customer, b.customer) &&
    palettesEqual(a.admin, b.admin)
  );
}
