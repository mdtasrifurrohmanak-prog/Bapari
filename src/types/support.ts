export type SupportButtonIcon = 'headset' | 'message' | 'phone' | 'support';

export type SupportCornerPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left';

export type SupportPanelStyle = 'rounded' | 'elevated' | 'sharp';

export interface FloatingSupportSettings {
  enabled: boolean;
  visible: boolean;
  buttonTitle: string;
  buttonIcon: SupportButtonIcon;
  buttonBgColor: string;
  buttonIconColor: string;
  defaultPosition: SupportCornerPosition;
  mobilePosition: SupportCornerPosition;
  desktopPosition: SupportCornerPosition;
  panelHeading: string;
  panelDescription: string;
  panelBgColor: string;
  panelTextColor: string;
  panelStyle: SupportPanelStyle;
  phoneEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappDefaultMessage: string;
  messengerEnabled: boolean;
  /** Dedicated Messenger chat URL (e.g., https://m.me/username). Never inferred from Facebook Page URL. */
  messengerUrl: string;
  emailEnabled: boolean;
  updatedAt: string;
  updatedByUid: string;
}

export interface StoredSupportPosition {
  xRatio: number;
  yRatio: number;
}
