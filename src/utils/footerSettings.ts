import type { BusinessSettings } from '../types/business';
import type {
  FooterContactItem,
  FooterContactType,
  FooterLayoutDensity,
  FooterPolicyItem,
  FooterQuickLinkItem,
  FooterQuickLinkType,
  FooterSocialItem,
  FooterSocialPlatform,
  WebsiteFooterSettings,
} from '../types/footer';

export const MAX_FOOTER_LOGO_LEN = 250_000;
export const MAX_FOOTER_CONTACTS = 20;
export const MAX_FOOTER_QUICK_LINKS = 25;
export const MAX_FOOTER_POLICIES = 20;
export const MAX_FOOTER_SOCIALS = 12;
export const MAX_FOOTER_POLICY_CONTENT_LEN = 25_000;
export const MAX_FOOTER_URL_LEN = 500;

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

function toAsciiDigits(raw: string): string {
  return raw.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
}

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim()) ? raw.trim() : fallback;
}

export function sanitizeFooterId(raw: unknown, prefix: string, index: number): string {
  const clean =
    typeof raw === 'string' ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  return clean || `${prefix}_${index + 1}`;
}

export function sanitizeSafeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, MAX_FOOTER_URL_LEN);
  }
  const candidate =
    /^(https?:\/\/|mailto:|tel:)/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    ) {
      return parsed.toString().slice(0, MAX_FOOTER_URL_LEN);
    }
  } catch {
    return '';
  }
  return '';
}

export function getContactHref(item: FooterContactItem): string {
  const val = item.value.trim();
  const customUrl = item.url.trim();
  if (item.type === 'phone') {
    const digits = toAsciiDigits(val).replace(/[^\d+]/g, '');
    if (!digits) return '';
    if (digits.startsWith('0') && digits.length === 11) return `tel:+88${digits}`;
    return `tel:${digits}`;
  }
  if (item.type === 'whatsapp') {
    if (customUrl) return sanitizeSafeHttpUrl(customUrl);
    const digits = toAsciiDigits(val).replace(/\D/g, '');
    if (!digits) return '';
    const waNumber = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
    return `https://wa.me/${waNumber}`;
  }
  if (item.type === 'email') {
    if (!val) return '';
    return `mailto:${val}`;
  }
  if (item.type === 'address') {
    if (customUrl) return sanitizeSafeHttpUrl(customUrl);
    if (!val) return '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(val)}`;
  }
  if (customUrl) return sanitizeSafeHttpUrl(customUrl);
  return '';
}

export function getSocialHref(item: FooterSocialItem): string {
  const url = item.url.trim();
  if (!url) return '';
  if (item.platform === 'whatsapp' && !/^https?:\/\//i.test(url)) {
    const digits = toAsciiDigits(url).replace(/\D/g, '');
    if (!digits) return '';
    const waNumber = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
    return `https://wa.me/${waNumber}`;
  }
  return sanitizeSafeHttpUrl(url);
}

export function formatFooterCopyright(
  copyright: WebsiteFooterSettings['copyright'],
  fallbackShopName = 'BAPARI SHOP'
): string {
  const currentYear = String(new Date().getFullYear());
  const year = copyright.autoYear
    ? currentYear
    : copyright.manualYear.trim() || currentYear;
  const raw = copyright.text.trim() || `© {year} ${fallbackShopName}. All Rights Reserved.`;
  if (raw.includes('{year}')) {
    return raw.replace(/\{year\}/g, year);
  }
  if (/\b20\d{2}\b/.test(raw) && copyright.autoYear) {
    return raw.replace(/\b20\d{2}\b/, currentYear);
  }
  return raw;
}

export function slugifyFooterTitle(raw: string): string {
  const base = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `page-${Date.now()}`;
}

export function sortByOrder<T extends { sortOrder: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function reorderListItems<T extends { sortOrder: number }>(
  items: T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((item, idx) => ({ ...item, sortOrder: idx }));
}

export function getDefaultFooterSettings(
  shopSettings?: Partial<BusinessSettings>
): WebsiteFooterSettings {
  const shopName = (shopSettings?.shopName || 'BAPARI SHOP').trim();
  const tagline = (
    shopSettings?.shopSubtitle ||
    'মানসম্মত জুতা, পাঞ্জাবি ও থ্রি পিস — বিশ্বস্ত কেনাকাটার ঠিকানা।'
  ).trim();
  const phone = (shopSettings?.phone || '').trim();
  const address = (shopSettings?.address || '').trim();

  const contacts: FooterContactItem[] = [];
  if (phone) {
    contacts.push({
      id: 'cnt_phone_1',
      type: 'phone',
      label: 'ফোন নম্বর',
      value: phone,
      url: '',
      visible: true,
      sortOrder: 0,
    });
    contacts.push({
      id: 'cnt_wa_1',
      type: 'whatsapp',
      label: 'WhatsApp',
      value: phone,
      url: '',
      visible: true,
      sortOrder: 1,
    });
  }
  if (address) {
    contacts.push({
      id: 'cnt_addr_1',
      type: 'address',
      label: 'দোকানের ঠিকানা',
      value: address,
      url: '',
      visible: true,
      sortOrder: contacts.length,
    });
  }

  return {
    shopInfo: {
      visible: true,
      showLogo: true,
      showName: true,
      showTagline: true,
      logoDataUrl: '',
      businessName: shopName,
      tagline,
    },
    contactSection: {
      visible: true,
      heading: 'যোগাযোগ',
      items: contacts,
    },
    quickLinksSection: {
      visible: true,
      heading: 'প্রয়োজনীয় লিংক',
      items: [
        {
          id: 'lnk_home',
          title: 'হোম',
          linkType: 'tab',
          url: 'catalog',
          content: '',
          active: true,
          sortOrder: 0,
        },
        {
          id: 'lnk_all',
          title: 'সব পণ্য',
          linkType: 'tab',
          url: 'all-products',
          content: '',
          active: true,
          sortOrder: 1,
        },
        {
          id: 'lnk_about',
          title: 'About Us',
          linkType: 'tab',
          url: 'about',
          content: '',
          active: true,
          sortOrder: 2,
        },
        {
          id: 'lnk_orders',
          title: 'অর্ডার ট্র্যাকিং',
          linkType: 'tab',
          url: 'orders',
          content: '',
          active: true,
          sortOrder: 3,
        },
      ],
    },
    policySection: {
      visible: true,
      heading: 'নীতিমালা',
      items: [
        {
          id: 'pol_delivery',
          title: 'Delivery Policy',
          slug: 'delivery-policy',
          content:
            '## ডেলিভারি নীতিমালা\n\n**${shopName}**-এ অর্ডার করার পর আমরা দ্রুততম সময়ে পণ্য পৌঁছে দেওয়ার চেষ্টা করি।\n\n- অর্ডার কনফার্ম করার পর সাধারণত নির্ধারিত এলাকার অনুযায়ী ডেলিভারি সম্পন্ন হয়।\n- ডেলিভারি চার্জ অর্ডারের সময় এলাকা অনুযায়ী স্পষ্টভাবে দেখানো হয়।\n- পণ্য গ্রহণের সময় ডেলিভারি ম্যানের সামনে দেখে নেওয়ার অনুরোধ করা হলো।'.replace(
              '${shopName}',
              shopName
            ),
          active: true,
          sortOrder: 0,
        },
        {
          id: 'pol_return',
          title: 'Return Policy',
          slug: 'return-policy',
          content:
            '## রিটার্ন ও এক্সচেঞ্জ নীতিমালা\n\nপণ্য হাতে পাওয়ার পর কোনো সমস্যা বা সাইজ পরিবর্তনের প্রয়োজন হলে আমাদের সঙ্গে দ্রুত যোগাযোগ করুন।\n\n- পণ্য অব্যবহৃত ও অরিজিনাল অবস্থায় থাকতে হবে।\n- ক্যাশ মেমো বা অর্ডার নম্বর সংরক্ষণ করতে হবে।',
          active: true,
          sortOrder: 1,
        },
        {
          id: 'pol_privacy',
          title: 'Privacy Policy',
          slug: 'privacy-policy',
          content:
            '## প্রাইভেসি পলিসি\n\nআপনার ব্যক্তিগত তথ্য (নাম, ফোন নম্বর ও ঠিকানা) শুধুমাত্র অর্ডার প্রক্রিয়াকরণ, ডেলিভারি ও কাস্টমার সাপোর্টের জন্য ব্যবহার করা হয়। আমরা আপনার তথ্য অন্য কোনো প্রতিষ্ঠানের কাছে বিক্রি করি না।',
          active: true,
          sortOrder: 2,
        },
        {
          id: 'pol_terms',
          title: 'Terms & Conditions',
          slug: 'terms-and-conditions',
          content:
            '## শর্তাবলি\n\n- ওয়েবসাইটে প্রদর্শিত পণ্যের মূল্য ও স্টক যেকোনো সময় পরিবর্তিত হতে পারে।\n- অর্ডার নিশ্চিতকরণের ক্ষেত্রে আমাদের প্রতিনিধি ফোনে বা মেসেজে যোগাযোগ করতে পারেন।',
          active: true,
          sortOrder: 3,
        },
      ],
    },
    socialSection: {
      visible: true,
      heading: 'Follow Us',
      items: [
        {
          id: 'soc_facebook',
          platform: 'facebook',
          label: 'Facebook',
          url: '',
          visible: true,
          sortOrder: 0,
        },
        {
          id: 'soc_instagram',
          platform: 'instagram',
          label: 'Instagram',
          url: '',
          visible: true,
          sortOrder: 1,
        },
        {
          id: 'soc_whatsapp',
          platform: 'whatsapp',
          label: 'WhatsApp',
          url: '',
          visible: true,
          sortOrder: 2,
        },
        {
          id: 'soc_youtube',
          platform: 'youtube',
          label: 'YouTube',
          url: '',
          visible: true,
          sortOrder: 3,
        },
        {
          id: 'soc_tiktok',
          platform: 'tiktok',
          label: 'TikTok',
          url: '',
          visible: true,
          sortOrder: 4,
        },
      ],
    },
    copyright: {
      visible: true,
      text: `© {year} ${shopName}. All Rights Reserved.`,
      autoYear: true,
      manualYear: String(new Date().getFullYear()),
    },
    design: {
      bgColor: '#071A12',
      textColor: '#FFFFFF',
      mutedTextColor: '#B8CEC3',
      accentColor: '#42C995',
      layoutDensity: 'comfortable',
    },
    updatedAt: '',
    updatedByUid: '',
  };
}

const VALID_CONTACT_TYPES = new Set<FooterContactType>([
  'phone',
  'whatsapp',
  'email',
  'address',
  'other',
]);
const VALID_LINK_TYPES = new Set<FooterQuickLinkType>(['page', 'url', 'tab']);
const VALID_SOCIAL_PLATFORMS = new Set<FooterSocialPlatform>([
  'facebook',
  'instagram',
  'whatsapp',
  'youtube',
  'tiktok',
  'custom',
]);
const VALID_DENSITIES = new Set<FooterLayoutDensity>(['compact', 'comfortable', 'spacious']);

export function normalizeFooterSettings(
  raw: Partial<WebsiteFooterSettings> | null | undefined,
  shopSettings?: Partial<BusinessSettings>
): WebsiteFooterSettings {
  const defaults = getDefaultFooterSettings(shopSettings);
  if (!raw || typeof raw !== 'object') return defaults;

  const shopRaw = raw.shopInfo;
  const shopInfo = {
    visible: typeof shopRaw?.visible === 'boolean' ? shopRaw.visible : defaults.shopInfo.visible,
    showLogo: typeof shopRaw?.showLogo === 'boolean' ? shopRaw.showLogo : defaults.shopInfo.showLogo,
    showName: typeof shopRaw?.showName === 'boolean' ? shopRaw.showName : defaults.shopInfo.showName,
    showTagline:
      typeof shopRaw?.showTagline === 'boolean' ? shopRaw.showTagline : defaults.shopInfo.showTagline,
    logoDataUrl:
      typeof shopRaw?.logoDataUrl === 'string' &&
      (shopRaw.logoDataUrl === '' || shopRaw.logoDataUrl.startsWith('data:image/'))
        ? shopRaw.logoDataUrl.slice(0, MAX_FOOTER_LOGO_LEN)
        : '',
    businessName:
      typeof shopRaw?.businessName === 'string'
        ? shopRaw.businessName.trim().slice(0, 120)
        : defaults.shopInfo.businessName,
    tagline:
      typeof shopRaw?.tagline === 'string'
        ? shopRaw.tagline.trim().slice(0, 300)
        : defaults.shopInfo.tagline,
  };

  const contactItems: FooterContactItem[] = Array.isArray(raw.contactSection?.items)
    ? raw.contactSection!.items.slice(0, MAX_FOOTER_CONTACTS).map((item, idx) => ({
        id: sanitizeFooterId(item?.id, 'cnt', idx),
        type: VALID_CONTACT_TYPES.has(item?.type) ? item.type : 'other',
        label: typeof item?.label === 'string' ? item.label.trim().slice(0, 60) : '',
        value: typeof item?.value === 'string' ? item.value.trim().slice(0, 300) : '',
        url: typeof item?.url === 'string' ? item.url.trim().slice(0, MAX_FOOTER_URL_LEN) : '',
        visible: typeof item?.visible === 'boolean' ? item.visible : true,
        sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Math.max(0, Number(item.sortOrder)) : idx,
      }))
    : defaults.contactSection.items;

  const quickLinkItems: FooterQuickLinkItem[] = Array.isArray(raw.quickLinksSection?.items)
    ? raw.quickLinksSection!.items.slice(0, MAX_FOOTER_QUICK_LINKS).map((item, idx) => ({
        id: sanitizeFooterId(item?.id, 'lnk', idx),
        title: typeof item?.title === 'string' ? item.title.trim().slice(0, 80) : '',
        linkType: VALID_LINK_TYPES.has(item?.linkType) ? item.linkType : 'page',
        url: typeof item?.url === 'string' ? item.url.trim().slice(0, MAX_FOOTER_URL_LEN) : '',
        content:
          typeof item?.content === 'string'
            ? item.content.slice(0, MAX_FOOTER_POLICY_CONTENT_LEN)
            : '',
        active: typeof item?.active === 'boolean' ? item.active : true,
        sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Math.max(0, Number(item.sortOrder)) : idx,
      }))
    : defaults.quickLinksSection.items;

  const policyItems: FooterPolicyItem[] = Array.isArray(raw.policySection?.items)
    ? raw.policySection!.items.slice(0, MAX_FOOTER_POLICIES).map((item, idx) => ({
        id: sanitizeFooterId(item?.id, 'pol', idx),
        title: typeof item?.title === 'string' ? item.title.trim().slice(0, 80) : '',
        slug:
          typeof item?.slug === 'string' && item.slug.trim()
            ? item.slug.trim().slice(0, 64)
            : slugifyFooterTitle(typeof item?.title === 'string' ? item.title : `policy-${idx + 1}`),
        content:
          typeof item?.content === 'string'
            ? item.content.slice(0, MAX_FOOTER_POLICY_CONTENT_LEN)
            : '',
        active: typeof item?.active === 'boolean' ? item.active : true,
        sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Math.max(0, Number(item.sortOrder)) : idx,
      }))
    : defaults.policySection.items;

  const socialItems: FooterSocialItem[] = Array.isArray(raw.socialSection?.items)
    ? raw.socialSection!.items.slice(0, MAX_FOOTER_SOCIALS).map((item, idx) => ({
        id: sanitizeFooterId(item?.id, 'soc', idx),
        platform: VALID_SOCIAL_PLATFORMS.has(item?.platform) ? item.platform : 'custom',
        label: typeof item?.label === 'string' ? item.label.trim().slice(0, 48) : '',
        url: typeof item?.url === 'string' ? item.url.trim().slice(0, MAX_FOOTER_URL_LEN) : '',
        visible: typeof item?.visible === 'boolean' ? item.visible : true,
        sortOrder: Number.isFinite(Number(item?.sortOrder)) ? Math.max(0, Number(item.sortOrder)) : idx,
      }))
    : defaults.socialSection.items;

  const cpRaw = raw.copyright;
  const designRaw = raw.design;

  return {
    shopInfo,
    contactSection: {
      visible:
        typeof raw.contactSection?.visible === 'boolean'
          ? raw.contactSection.visible
          : defaults.contactSection.visible,
      heading:
        typeof raw.contactSection?.heading === 'string'
          ? raw.contactSection.heading.trim().slice(0, 80)
          : defaults.contactSection.heading,
      items: sortByOrder(contactItems),
    },
    quickLinksSection: {
      visible:
        typeof raw.quickLinksSection?.visible === 'boolean'
          ? raw.quickLinksSection.visible
          : defaults.quickLinksSection.visible,
      heading:
        typeof raw.quickLinksSection?.heading === 'string'
          ? raw.quickLinksSection.heading.trim().slice(0, 80)
          : defaults.quickLinksSection.heading,
      items: sortByOrder(quickLinkItems),
    },
    policySection: {
      visible:
        typeof raw.policySection?.visible === 'boolean'
          ? raw.policySection.visible
          : defaults.policySection.visible,
      heading:
        typeof raw.policySection?.heading === 'string'
          ? raw.policySection.heading.trim().slice(0, 80)
          : defaults.policySection.heading,
      items: sortByOrder(policyItems),
    },
    socialSection: {
      visible:
        typeof raw.socialSection?.visible === 'boolean'
          ? raw.socialSection.visible
          : defaults.socialSection.visible,
      heading:
        typeof raw.socialSection?.heading === 'string'
          ? raw.socialSection.heading.trim().slice(0, 80)
          : defaults.socialSection.heading,
      items: sortByOrder(socialItems),
    },
    copyright: {
      visible: typeof cpRaw?.visible === 'boolean' ? cpRaw.visible : defaults.copyright.visible,
      text:
        typeof cpRaw?.text === 'string'
          ? cpRaw.text.trim().slice(0, 240)
          : defaults.copyright.text,
      autoYear: typeof cpRaw?.autoYear === 'boolean' ? cpRaw.autoYear : defaults.copyright.autoYear,
      manualYear:
        typeof cpRaw?.manualYear === 'string'
          ? cpRaw.manualYear.trim().slice(0, 12)
          : defaults.copyright.manualYear,
    },
    design: {
      bgColor: sanitizeHexColor(designRaw?.bgColor, defaults.design.bgColor),
      textColor: sanitizeHexColor(designRaw?.textColor, defaults.design.textColor),
      mutedTextColor: sanitizeHexColor(designRaw?.mutedTextColor, defaults.design.mutedTextColor),
      accentColor: sanitizeHexColor(designRaw?.accentColor, defaults.design.accentColor),
      layoutDensity: VALID_DENSITIES.has(designRaw?.layoutDensity as FooterLayoutDensity)
        ? (designRaw!.layoutDensity as FooterLayoutDensity)
        : defaults.design.layoutDensity,
    },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export type PolicyBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'p'; text: string };

/**
 * Pure parser for formatted policy/page content.
 * Supports ## Heading, ### Subheading, - Bullet list, **bold text**, and paragraphs
 * without any HTML injection.
 */
export function parsePolicyBlocks(raw: string): PolicyBlock[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: PolicyBlock[] = [];
  let listBuffer: string[] = [];
  let paraBuffer: string[] = [];

  const flushList = () => {
    if (listBuffer.length > 0) {
      blocks.push({ type: 'ul', items: [...listBuffer] });
      listBuffer = [];
    }
  };

  const flushPara = () => {
    if (paraBuffer.length > 0) {
      blocks.push({ type: 'p', text: paraBuffer.join(' ') });
      paraBuffer = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      flushPara();
      continue;
    }
    if (trimmed.startsWith('### ')) {
      flushList();
      flushPara();
      blocks.push({ type: 'h3', text: trimmed.slice(4).trim() });
      continue;
    }
    if (trimmed.startsWith('## ')) {
      flushList();
      flushPara();
      blocks.push({ type: 'h2', text: trimmed.slice(3).trim() });
      continue;
    }
    if (trimmed.startsWith('# ')) {
      flushList();
      flushPara();
      blocks.push({ type: 'h2', text: trimmed.slice(2).trim() });
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('• ') || trimmed.startsWith('* ')) {
      flushPara();
      listBuffer.push(trimmed.slice(2).trim());
      continue;
    }
    flushList();
    paraBuffer.push(trimmed);
  }

  flushList();
  flushPara();
  return blocks;
}
