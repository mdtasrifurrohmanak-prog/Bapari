import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { UserRoleProfile } from '../types/business';
import type { FloatingSupportSettings } from '../types/support';
import {
  getDefaultFloatingSupportSettings,
  getSafeMessengerChatUrl,
  normalizeFloatingSupportSettings,
} from '../utils/supportSettings';
import { db, handleFirestoreError, OperationType } from './config';

const SUPPORT_SETTINGS_DOC = doc(db, 'businessSettings', 'support');

export function subscribeFloatingSupportSettings(
  onData: (settings: FloatingSupportSettings) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    SUPPORT_SETTINGS_DOC,
    (snap) => {
      if (snap.exists()) {
        onData(
          normalizeFloatingSupportSettings(snap.data() as Partial<FloatingSupportSettings>)
        );
      } else {
        onData(getDefaultFloatingSupportSettings());
      }
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeFloatingSupportSettings error:', err);
    }
  );
}

export async function saveFloatingSupportSettings(
  input: Omit<FloatingSupportSettings, 'updatedAt' | 'updatedByUid'>,
  actor: UserRoleProfile
): Promise<FloatingSupportSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) Floating Support Settings পরিবর্তন করতে পারবেন।');
  }

  const trimmedMessenger = input.messengerUrl.trim();
  if (trimmedMessenger && !getSafeMessengerChatUrl(trimmedMessenger)) {
    throw new Error(
      'সঠিক Messenger Chat URL দিন (যেমন: https://m.me/yourpage অথবা https://www.messenger.com/t/yourpage)। শুধু Facebook Page লিংক ব্যবহার করা যাবে না।'
    );
  }

  const nowIso = new Date().toISOString();
  const normalized = normalizeFloatingSupportSettings({
    ...input,
    messengerUrl: trimmedMessenger ? getSafeMessengerChatUrl(trimmedMessenger) : '',
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  });

  const payload: FloatingSupportSettings = {
    enabled: normalized.enabled,
    visible: normalized.visible,
    buttonTitle: normalized.buttonTitle,
    buttonIcon: normalized.buttonIcon,
    buttonBgColor: normalized.buttonBgColor,
    buttonIconColor: normalized.buttonIconColor,
    defaultPosition: normalized.defaultPosition,
    mobilePosition: normalized.mobilePosition,
    desktopPosition: normalized.desktopPosition,
    panelHeading: normalized.panelHeading,
    panelDescription: normalized.panelDescription,
    panelBgColor: normalized.panelBgColor,
    panelTextColor: normalized.panelTextColor,
    panelStyle: normalized.panelStyle,
    phoneEnabled: normalized.phoneEnabled,
    whatsappEnabled: normalized.whatsappEnabled,
    whatsappDefaultMessage: normalized.whatsappDefaultMessage,
    messengerEnabled: normalized.messengerEnabled,
    messengerUrl: normalized.messengerUrl,
    emailEnabled: normalized.emailEnabled,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(SUPPORT_SETTINGS_DOC, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/support');
  }
}
