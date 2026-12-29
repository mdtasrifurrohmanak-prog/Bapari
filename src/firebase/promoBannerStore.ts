import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { PromoBanner, UserRoleProfile } from '../types/business';
import {
  getSafeBannerHref,
  MAX_BANNER_IMAGE_DATA_URL_LEN,
  sanitizeBannerLinkUrl,
  sortPromoBanners,
} from '../utils/promoBanners';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

const PROMO_BANNERS_COL = collection(db, 'promoBanners');

export function subscribePromoBanners(
  onData: (banners: PromoBanner[]) => void,
  onError?: (err: unknown) => void,
  includeInactive = false
): Unsubscribe {
  const target = includeInactive
    ? PROMO_BANNERS_COL
    : query(PROMO_BANNERS_COL, where('active', '==', true));

  return onSnapshot(
    target,
    (snap) => {
      const items: PromoBanner[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<PromoBanner>;
        const imageDataUrl = typeof data.imageDataUrl === 'string' ? data.imageDataUrl.trim() : '';
        if (!imageDataUrl) return;
        items.push({
          id: docSnap.id,
          imageDataUrl,
          linkUrl: getSafeBannerHref(typeof data.linkUrl === 'string' ? data.linkUrl : ''),
          sortOrder: Number.isFinite(Number(data.sortOrder)) ? Math.max(0, Number(data.sortOrder)) : 0,
          active: typeof data.active === 'boolean' ? data.active : true,
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
          updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
        });
      });
      onData(sortPromoBanners(items));
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribePromoBanners error:', err);
    }
  );
}

export interface PromoBannerInput {
  imageDataUrl: string;
  linkUrl?: string;
  sortOrder?: number;
  active?: boolean;
}

export async function createPromoBanner(
  input: PromoBannerInput,
  actor: UserRoleProfile
): Promise<PromoBanner> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) প্রোমোশনাল ব্যানার আপলোড করতে পারবেন।');
  }

  const imageDataUrl = input.imageDataUrl.trim();
  if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
    throw new Error('অনুগ্রহ করে একটি সঠিক ব্যানার ছবি আপলোড করুন।');
  }
  if (imageDataUrl.length > MAX_BANNER_IMAGE_DATA_URL_LEN) {
    throw new Error('ব্যানার ছবির সাইজ সীমার বাইরে। অনুগ্রহ করে ছোট ছবি আপলোড করুন।');
  }

  const linkUrl = sanitizeBannerLinkUrl(input.linkUrl ?? '');
  const nowIso = new Date().toISOString();
  const id = `bnr_${generateId()}`;

  const docData: PromoBanner = {
    id,
    imageDataUrl,
    linkUrl,
    sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.max(0, Number(input.sortOrder)) : 0,
    active: input.active !== false,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(doc(db, 'promoBanners', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `promoBanners/${id}`);
  }
}

export async function updatePromoBanner(
  id: string,
  patch: Partial<Pick<PromoBannerInput, 'imageDataUrl' | 'linkUrl' | 'sortOrder' | 'active'>>,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ব্যানার পরিবর্তন করতে পারবেন।');
  }

  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ব্যানার ID।');

  const payload: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };

  if (patch.imageDataUrl !== undefined) {
    const img = patch.imageDataUrl.trim();
    if (!img || !img.startsWith('data:image/') || img.length > MAX_BANNER_IMAGE_DATA_URL_LEN) {
      throw new Error('অবৈধ ব্যানার ছবি।');
    }
    payload.imageDataUrl = img;
  }
  if (patch.linkUrl !== undefined) {
    payload.linkUrl = sanitizeBannerLinkUrl(patch.linkUrl);
  }
  if (patch.sortOrder !== undefined) {
    payload.sortOrder = Number.isFinite(Number(patch.sortOrder))
      ? Math.max(0, Number(patch.sortOrder))
      : 0;
  }
  if (patch.active !== undefined) {
    payload.active = Boolean(patch.active);
  }

  try {
    await updateDoc(doc(db, 'promoBanners', cleanId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `promoBanners/${cleanId}`);
  }
}

export async function deletePromoBanner(id: string, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ব্যানার মুছে ফেলতে পারবেন।');
  }

  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ব্যানার ID।');

  try {
    await deleteDoc(doc(db, 'promoBanners', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `promoBanners/${cleanId}`);
  }
}
