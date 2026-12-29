export type FooterContactType = 'phone' | 'whatsapp' | 'email' | 'address' | 'other';

export type FooterQuickLinkType = 'page' | 'url' | 'tab';

export type FooterSocialPlatform =
  | 'facebook'
  | 'instagram'
  | 'whatsapp'
  | 'youtube'
  | 'tiktok'
  | 'custom';

export type FooterLayoutDensity = 'compact' | 'comfortable' | 'spacious';

export interface FooterShopInfo {
  visible: boolean;
  showLogo: boolean;
  showName: boolean;
  showTagline: boolean;
  /** Optional custom footer logo data URL. Empty inherits BusinessSettings.logoDataUrl. */
  logoDataUrl: string;
  businessName: string;
  tagline: string;
}

export interface FooterContactItem {
  id: string;
  type: FooterContactType;
  label: string;
  value: string;
  /** Optional custom URL (e.g., Google Maps URL for address or external link for other). */
  url: string;
  visible: boolean;
  sortOrder: number;
}

export interface FooterQuickLinkItem {
  id: string;
  title: string;
  linkType: FooterQuickLinkType;
  /** External/internal URL (for 'url') or customer tab key (for 'tab'). */
  url: string;
  /** Rich formatted page content when linkType === 'page'. */
  content: string;
  active: boolean;
  sortOrder: number;
}

export interface FooterPolicyItem {
  id: string;
  title: string;
  slug: string;
  content: string;
  active: boolean;
  sortOrder: number;
}

export interface FooterSocialItem {
  id: string;
  platform: FooterSocialPlatform;
  label: string;
  url: string;
  visible: boolean;
  sortOrder: number;
}

export interface FooterCopyrightSettings {
  visible: boolean;
  /** Use {year} token or leave autoYear enabled to automatically display the current year. */
  text: string;
  autoYear: boolean;
  manualYear: string;
}

export interface FooterDesignSettings {
  bgColor: string;
  textColor: string;
  mutedTextColor: string;
  accentColor: string;
  layoutDensity: FooterLayoutDensity;
}

export interface WebsiteFooterSettings {
  shopInfo: FooterShopInfo;
  contactSection: {
    visible: boolean;
    heading: string;
    items: FooterContactItem[];
  };
  quickLinksSection: {
    visible: boolean;
    heading: string;
    items: FooterQuickLinkItem[];
  };
  policySection: {
    visible: boolean;
    heading: string;
    items: FooterPolicyItem[];
  };
  socialSection: {
    visible: boolean;
    heading: string;
    items: FooterSocialItem[];
  };
  copyright: FooterCopyrightSettings;
  design: FooterDesignSettings;
  updatedAt: string;
  updatedByUid: string;
}

export interface FooterPageTarget {
  kind: 'policy' | 'link';
  id: string;
  title: string;
  content: string;
}
