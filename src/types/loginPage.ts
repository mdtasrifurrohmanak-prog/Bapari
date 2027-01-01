export type LoginOverlayTone = 'dark' | 'light';

export interface LoginPageSettings {
  /** Primary / Desktop custom compressed image data URL ('' = bundled AI 16:9 fashion photo) */
  bgImageDataUrl: string;
  /** Optional Mobile-specific (9:16) custom compressed image data URL ('' = falls back to bgImageDataUrl or bundled AI 9:16 photo) */
  bgMobileImageDataUrl: string;
  /** When true, hides background photos and displays pure gradient backdrop */
  bgImageRemoved: boolean;
  /** Blur filter strength in px (0–30) */
  bgBlurPx: number;
  /** Overlay mode: dark forest scrim or soft luminous light veil */
  bgOverlayTone: LoginOverlayTone;
  /** Hex overlay color applied over the background photo */
  bgOverlayColor: string;
  /** Overlay opacity percentage (0–95) */
  bgOverlayOpacity: number;
  /** Soft fade gradient intensity transitioning hero image into the login card (0–100) */
  bgGradientStrength: number;
  /** Image brightness percentage (30–150) */
  bgBrightness: number;
  /** Background image opacity percentage (0–100) */
  bgOpacity: number;
  /** Desktop horizontal focal point percentage (0–100) */
  bgDesktopPositionX: number;
  /** Desktop vertical focal point percentage (0–100) */
  bgDesktopPositionY: number;
  /** Mobile horizontal focal point percentage (0–100) */
  bgMobilePositionX: number;
  /** Mobile vertical focal point percentage (0–100) */
  bgMobilePositionY: number;
  /** Outer page background color surrounding the unified login card */
  pageBgColor: string;
  /** Hex background color of the unified login card */
  cardBgColor: string;
  /** Login card background opacity percentage (50–100; lower = more translucent) */
  cardOpacity: number;
  /** Hex border color of the unified login card and subtle dividers */
  cardBorderColor: string;
  /** Hex background color of the brand logo container */
  logoBgColor: string;
  /** Hex background color of the input fields */
  inputBgColor: string;
  /** Hex background color of the primary login CTA button & active tab indicator */
  buttonColor: string;
  /** Hex text/icon color of the primary login CTA button */
  buttonTextColor: string;
  updatedAt: string;
  updatedByUid: string;
}

export type SaveLoginPageSettingsInput = Omit<
  LoginPageSettings,
  'updatedAt' | 'updatedByUid'
>;
