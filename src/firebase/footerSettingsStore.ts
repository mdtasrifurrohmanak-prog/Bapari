import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { BusinessSettings, UserRoleProfile } from '../types/business';
import type { WebsiteFooterSettings } from '../types/footer';
import {
  getDefaultFooterSettings,
  normalizeFooterSettings,
} from '../utils/footerSettings';
import { db, handleFirestoreError, OperationType } from './config';

const FOOTER_SETTINGS_DOC = doc(db, 'businessSettings', 'footer');

export function subscribeFooterSettings(
  onData: (settings: WebsiteFooterSettings | null) => void,
  shopSettingsFallback?: Partial<BusinessSettings>,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    FOOTER_SETTINGS_DOC,
    (snap) => {
      if (snap.exists()) {
        onData(
          normalizeFooterSettings(
            snap.data() as Partial<WebsiteFooterSettings>,
            shopSettingsFallback
          )
        );
      } else {
        onData(null);
      }
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeFooterSettings error:', err);
    }
  );
}

export async function saveFooterSettings(
  input: Omit<WebsiteFooterSettings, 'updatedAt' | 'updatedByUid'>,
  actor: UserRoleProfile,
  shopSettingsFallback?: Partial<BusinessSettings>
): Promise<WebsiteFooterSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) Footer Settings পরিবর্তন করতে পারবেন।');
  }

  const nowIso = new Date().toISOString();
  const normalized = normalizeFooterSettings(
    {
      ...input,
      updatedAt: nowIso,
      updatedByUid: actor.uid,
    },
    shopSettingsFallback
  );

  // Strip undefined and ensure strict schema keys matching firestore.rules
  const payload: WebsiteFooterSettings = {
    shopInfo: {
      visible: normalized.shopInfo.visible,
      showLogo: normalized.shopInfo.showLogo,
      showName: normalized.shopInfo.showName,
      showTagline: normalized.shopInfo.showTagline,
      logoDataUrl: normalized.shopInfo.logoDataUrl,
      businessName: normalized.shopInfo.businessName,
      tagline: normalized.shopInfo.tagline,
    },
    contactSection: {
      visible: normalized.contactSection.visible,
      heading: normalized.contactSection.heading,
      items: normalized.contactSection.items.map((item, idx) => ({
        id: item.id,
        type: item.type,
        label: item.label,
        value: item.value,
        url: item.url,
        visible: item.visible,
        sortOrder: idx,
      })),
    },
    quickLinksSection: {
      visible: normalized.quickLinksSection.visible,
      heading: normalized.quickLinksSection.heading,
      items: normalized.quickLinksSection.items.map((item, idx) => ({
        id: item.id,
        title: item.title,
        linkType: item.linkType,
        url: item.url,
        content: item.content,
        active: item.active,
        sortOrder: idx,
      })),
    },
    policySection: {
      visible: normalized.policySection.visible,
      heading: normalized.policySection.heading,
      items: normalized.policySection.items.map((item, idx) => ({
        id: item.id,
        title: item.title,
        slug: item.slug,
        content: item.content,
        active: item.active,
        sortOrder: idx,
      })),
    },
    socialSection: {
      visible: normalized.socialSection.visible,
      heading: normalized.socialSection.heading,
      items: normalized.socialSection.items.map((item, idx) => ({
        id: item.id,
        platform: item.platform,
        label: item.label,
        url: item.url,
        visible: item.visible,
        sortOrder: idx,
      })),
    },
    copyright: {
      visible: normalized.copyright.visible,
      text: normalized.copyright.text,
      autoYear: normalized.copyright.autoYear,
      manualYear: normalized.copyright.manualYear,
    },
    design: {
      bgColor: normalized.design.bgColor,
      textColor: normalized.design.textColor,
      mutedTextColor: normalized.design.mutedTextColor,
      accentColor: normalized.design.accentColor,
      layoutDensity: normalized.design.layoutDensity,
    },
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(FOOTER_SETTINGS_DOC, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/footer');
  }
}
