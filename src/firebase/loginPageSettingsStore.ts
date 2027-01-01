import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { UserRoleProfile } from '../types/business';
import type { LoginPageSettings, SaveLoginPageSettingsInput } from '../types/loginPage';
import {
  getDefaultLoginPageSettings,
  LOGIN_PAGE_SETTINGS_DOC_PATH,
  normalizeLoginPageSettings,
  saveCachedLoginPageSettings,
  toSaveLoginPageInput,
} from '../utils/loginPageSettings';
import { db, handleFirestoreError, OperationType } from './config';

const LOGIN_PAGE_DOC_REF = doc(db, 'businessSettings', 'loginPage');

export function subscribeLoginPageSettings(
  onData: (settings: LoginPageSettings) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    LOGIN_PAGE_DOC_REF,
    (snap) => {
      if (!snap.exists()) {
        const defaults = getDefaultLoginPageSettings();
        saveCachedLoginPageSettings(defaults);
        onData(defaults);
        return;
      }
      const normalized = normalizeLoginPageSettings(snap.data() as Partial<LoginPageSettings>);
      saveCachedLoginPageSettings(normalized);
      onData(normalized);
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeLoginPageSettings error:', err);
    }
  );
}

export async function saveLoginPageSettings(
  input: SaveLoginPageSettingsInput,
  actor: UserRoleProfile
): Promise<LoginPageSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র অ্যাডমিন (Owner) Login Page কাস্টমাইজ করতে পারবেন।');
  }

  const normalized = normalizeLoginPageSettings({
    ...input,
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  });

  try {
    await setDoc(LOGIN_PAGE_DOC_REF, normalized);
    saveCachedLoginPageSettings(normalized);
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, LOGIN_PAGE_SETTINGS_DOC_PATH);
  }
}

export async function resetLoginPageSettingsToDefault(
  actor: UserRoleProfile
): Promise<LoginPageSettings> {
  return saveLoginPageSettings(toSaveLoginPageInput(getDefaultLoginPageSettings()), actor);
}
