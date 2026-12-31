import {
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  UserRoleProfile,
  WelcomePopupDestinationType,
  WelcomePopupSettings,
} from '../types/business';
import {
  clampInt,
  getDefaultWelcomePopupSettings,
  MAX_WELCOME_POPUP_ALT_LEN,
  MAX_WELCOME_POPUP_IMAGE_LEN,
  MAX_WELCOME_POPUP_TARGET_ID_LEN,
  MAX_POPUP_DELAY_SEC,
  MAX_POPUP_HEIGHT_PX,
  MAX_POPUP_REPEAT_DAYS,
  MAX_POPUP_WIDTH_PX,
  MIN_POPUP_DELAY_SEC,
  MIN_POPUP_HEIGHT_PX,
  MIN_POPUP_REPEAT_DAYS,
  MIN_POPUP_WIDTH_PX,
  normalizeWelcomePopupSettings,
  sanitizeWelcomePopupCustomUrl,
  VALID_DESTINATION_TYPES,
  WELCOME_POPUP_DOC_PATH,
} from '../utils/welcomePopup';
import { db, handleFirestoreError, OperationType } from './config';

const WELCOME_POPUP_DOC_REF = doc(db, 'businessSettings', 'welcomePopup');

export function subscribeWelcomePopupSettings(
  onData: (settings: WelcomePopupSettings | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    WELCOME_POPUP_DOC_REF,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Partial<WelcomePopupSettings>;
      onData(normalizeWelcomePopupSettings(data));
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeWelcomePopupSettings error:', err);
    }
  );
}

export interface SaveWelcomePopupInput {
  enabled: boolean;
  imageDataUrl: string;
  widthPx: number;
  heightPx: number;
  destinationType: WelcomePopupDestinationType;
  destinationTargetId: string;
  customUrl: string;
  delaySeconds: number;
  repeatAfterDays: number;
  altText: string;
  /** Current saved revision (used to increment cleanly when resetting customer dismissals). */
  previousRevision?: number;
  /** If true, increments revision so previously dismissed users see the updated popup again. */
  bumpRevision?: boolean;
}

export async function saveWelcomePopupSettings(
  input: SaveWelcomePopupInput,
  actor: UserRoleProfile
): Promise<WelcomePopupSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) Welcome Popup Banner পরিবর্তন করতে পারবেন।');
  }

  const imageDataUrl = input.imageDataUrl.trim();
  if (!imageDataUrl) {
    throw new Error('অনুগ্রহ করে প্রথমে একটি ব্যানার ছবি আপলোড করুন।');
  }
  const validImagePrefix =
    imageDataUrl.startsWith('data:image/') ||
    imageDataUrl.startsWith('https://') ||
    (imageDataUrl.startsWith('/') && !imageDataUrl.startsWith('//'));
  if (!validImagePrefix) {
    throw new Error('ব্যানার ছবির ফরম্যাট সঠিক নয়। JPEG, PNG বা WebP ছবি আপলোড করুন।');
  }
  if (imageDataUrl.length > MAX_WELCOME_POPUP_IMAGE_LEN) {
    throw new Error('ব্যানার ছবির সাইজ সীমার বাইরে। অনুগ্রহ করে ছোট ছবি আপলোড করুন।');
  }

  const destinationType: WelcomePopupDestinationType = VALID_DESTINATION_TYPES.has(
    input.destinationType
  )
    ? input.destinationType
    : 'none';

  let destinationTargetId = input.destinationTargetId
    .trim()
    .slice(0, MAX_WELCOME_POPUP_TARGET_ID_LEN);
  let customUrl = '';

  if (destinationType === 'custom_url') {
    customUrl = sanitizeWelcomePopupCustomUrl(input.customUrl);
    if (!customUrl) {
      throw new Error('Custom URL নির্বাচন করলে একটি সঠিক লিঙ্ক লিখতে হবে।');
    }
    destinationTargetId = '';
  } else if (destinationType === 'none') {
    destinationTargetId = '';
  } else {
    if (!destinationTargetId) {
      if (destinationType === 'combo') {
        throw new Error('অনুগ্রহ করে একটি কম্বো অফার নির্বাচন করুন।');
      }
      if (destinationType === 'product') {
        throw new Error('অনুগ্রহ করে একটি নির্দিষ্ট পণ্য নির্বাচন করুন।');
      }
      if (destinationType === 'category') {
        throw new Error('অনুগ্রহ করে একটি ক্যাটাগরি নির্বাচন করুন।');
      }
    }
  }

  const prevRev = clampInt(input.previousRevision ?? 1, 1, 1_000_000, 1);
  const nextRev = input.bumpRevision ? prevRev + 1 : prevRev;

  const defaults = getDefaultWelcomePopupSettings();
  const payload: WelcomePopupSettings = {
    enabled: Boolean(input.enabled),
    imageDataUrl,
    widthPx: clampInt(input.widthPx, MIN_POPUP_WIDTH_PX, MAX_POPUP_WIDTH_PX, defaults.widthPx),
    heightPx: clampInt(input.heightPx, MIN_POPUP_HEIGHT_PX, MAX_POPUP_HEIGHT_PX, defaults.heightPx),
    destinationType,
    destinationTargetId,
    customUrl,
    delaySeconds: clampInt(
      input.delaySeconds,
      MIN_POPUP_DELAY_SEC,
      MAX_POPUP_DELAY_SEC,
      defaults.delaySeconds
    ),
    repeatAfterDays: clampInt(
      input.repeatAfterDays,
      MIN_POPUP_REPEAT_DAYS,
      MAX_POPUP_REPEAT_DAYS,
      defaults.repeatAfterDays
    ),
    altText: input.altText.trim().slice(0, MAX_WELCOME_POPUP_ALT_LEN),
    revision: nextRev,
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(WELCOME_POPUP_DOC_REF, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, WELCOME_POPUP_DOC_PATH);
  }
}

export async function deleteWelcomePopupSettings(actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) Welcome Popup Banner মুছে ফেলতে পারবেন।');
  }

  try {
    await deleteDoc(WELCOME_POPUP_DOC_REF);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, WELCOME_POPUP_DOC_PATH);
  }
}
