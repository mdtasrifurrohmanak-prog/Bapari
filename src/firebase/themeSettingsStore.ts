import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { UserRoleProfile } from '../types/business';
import type { SaveThemeSettingsInput, ThemeSettings } from '../types/theme';
import {
  getDefaultThemeSettings,
  normalizePalette,
  normalizeThemeSettings,
  saveCachedThemeSettings,
  THEME_SETTINGS_DOC_PATH,
} from '../utils/themeSettings';
import { db, handleFirestoreError, OperationType } from './config';

const THEME_DOC_REF = doc(db, 'businessSettings', 'theme');

export function subscribeThemeSettings(
  onData: (settings: ThemeSettings) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    THEME_DOC_REF,
    (snap) => {
      if (!snap.exists()) {
        const defaults = getDefaultThemeSettings();
        saveCachedThemeSettings(defaults);
        onData(defaults);
        return;
      }
      const normalized = normalizeThemeSettings(snap.data() as Partial<ThemeSettings>);
      saveCachedThemeSettings(normalized);
      onData(normalized);
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeThemeSettings error:', err);
    }
  );
}

export async function saveThemeSettings(
  input: SaveThemeSettingsInput,
  actor: UserRoleProfile
): Promise<ThemeSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র অ্যাডমিন (Owner) ওয়েবসাইটের কালার থিম পরিবর্তন করতে পারবেন।');
  }

  const defaults = getDefaultThemeSettings();
  const payload: ThemeSettings = {
    presetId:
      typeof input.presetId === 'string' && input.presetId.trim()
        ? input.presetId.trim().slice(0, 64)
        : 'custom',
    customer: normalizePalette(input.customer, defaults.customer),
    admin: normalizePalette(input.admin, defaults.admin),
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(THEME_DOC_REF, payload);
    saveCachedThemeSettings(payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, THEME_SETTINGS_DOC_PATH);
  }
}

export async function resetThemeSettingsToDefault(
  actor: UserRoleProfile
): Promise<ThemeSettings> {
  const defaults = getDefaultThemeSettings();
  return saveThemeSettings(
    {
      presetId: defaults.presetId,
      customer: defaults.customer,
      admin: defaults.admin,
    },
    actor
  );
}
