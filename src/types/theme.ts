export type ThemePanelKey = 'customer' | 'admin';

export interface PanelColorPalette {
  background: string;
  headerBg: string;
  footerBg: string;
  navBg: string;
  sidebarBg: string;
  primaryButton: string;
  secondaryButton: string;
  buttonText: string;
  cardBg: string;
  productCardBg: string;
  primaryText: string;
  secondaryText: string;
  heading: string;
  icon: string;
  border: string;
  inputBg: string;
  notification: string;
  success: string;
  warning: string;
  error: string;
  badge: string;
  popupBg: string;
}

export type ThemeColorKey = keyof PanelColorPalette;

export interface ThemeSettings {
  presetId: string;
  customer: PanelColorPalette;
  admin: PanelColorPalette;
  updatedAt: string;
  updatedByUid: string;
}

export type SaveThemeSettingsInput = Pick<
  ThemeSettings,
  'presetId' | 'customer' | 'admin'
>;

export interface ThemePreset {
  id: string;
  nameBn: string;
  nameEn: string;
  descriptionBn: string;
  swatches: [string, string, string, string, string];
  customer: PanelColorPalette;
  admin: PanelColorPalette;
}

export type ThemeFieldGroupId =
  | 'layout'
  | 'buttons'
  | 'surfaces'
  | 'typography'
  | 'status';

export interface ThemeColorFieldMeta {
  key: ThemeColorKey;
  index: number;
  labelEn: string;
  labelBn: string;
  hintBn: string;
  group: ThemeFieldGroupId;
  /** Which panels noticeably display this token */
  panels: ThemePanelKey[];
}
