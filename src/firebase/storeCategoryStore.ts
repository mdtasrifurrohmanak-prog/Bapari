import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { StoreCategory, UserRoleProfile } from '../types/business';
import {
  MAX_CATEGORY_IMAGE_DATA_URL_LEN,
  getDefaultStoreCategories,
  slugifyCategory,
  sortStoreCategories,
} from '../utils/storeCategories';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

const STORE_CATEGORIES_COL = collection(db, 'storeCategories');

export interface StoreCategoryInput {
  nameBn: string;
  nameEn: string;
  imageDataUrl: string;
  sortOrder?: number;
  active?: boolean;
}

export function subscribeStoreCategories(
  onData: (categories: StoreCategory[]) => void,
  onError?: (err: unknown) => void,
  includeInactive = false
): Unsubscribe {
  const target = includeInactive
    ? STORE_CATEGORIES_COL
    : query(STORE_CATEGORIES_COL, where('active', '==', true));

  return onSnapshot(
    target,
    (snap) => {
      const items: StoreCategory[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<StoreCategory>;
        const imageDataUrl = typeof data.imageDataUrl === 'string' ? data.imageDataUrl.trim() : '';
        const nameBn = typeof data.nameBn === 'string' ? data.nameBn.trim() : '';
        const nameEn = typeof data.nameEn === 'string' ? data.nameEn.trim() : '';
        if (!imageDataUrl || (!nameBn && !nameEn)) return;
        items.push({
          id: docSnap.id,
          slug: typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : docSnap.id,
          nameBn,
          nameEn,
          imageDataUrl,
          sortOrder: Number.isFinite(Number(data.sortOrder)) ? Math.max(0, Number(data.sortOrder)) : 0,
          active: typeof data.active === 'boolean' ? data.active : true,
          ...(typeof data.isBuiltIn === 'boolean' ? { isBuiltIn: data.isBuiltIn } : {}),
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
          updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
        });
      });
      onData(sortStoreCategories(items));
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeStoreCategories error:', err);
    }
  );
}

/**
 * Ensures the 3 built-in categories exist as real Firestore documents before Admin's
 * first edit/add/reorder/delete so existing categories are never lost.
 */
async function ensureDefaultsSeededInCloud(actor: UserRoleProfile): Promise<StoreCategory[]> {
  const snap = await getDocs(STORE_CATEGORIES_COL);
  if (!snap.empty) {
    return snap.docs.map((d) => d.data() as StoreCategory);
  }
  const nowIso = new Date().toISOString();
  const defaults = getDefaultStoreCategories().map((cat) => ({
    ...cat,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  }));
  const batch = writeBatch(db);
  for (const cat of defaults) {
    batch.set(doc(db, 'storeCategories', cat.id), cat);
  }
  await batch.commit();
  return defaults;
}

function validateCategoryImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('অনুগ্রহ করে একটি ক্যাটাগরি ছবি আপলোড করুন।');
  }
  if (trimmed.length > MAX_CATEGORY_IMAGE_DATA_URL_LEN) {
    throw new Error('ছবির সাইজ সীমার বাইরে। অনুগ্রহ করে ছোট ছবি আপলোড করুন।');
  }
  const isAllowed =
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    /^builtin:(shoes|panjabi|three-piece)$/.test(trimmed);
  if (!isAllowed) {
    throw new Error('অবৈধ ছবির ফরম্যাট।');
  }
  return trimmed;
}

export async function createStoreCategory(
  input: StoreCategoryInput,
  actor: UserRoleProfile
): Promise<StoreCategory> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) নতুন ক্যাটাগরি যুক্ত করতে পারবেন।');
  }
  const nameBn = input.nameBn.trim().slice(0, 80);
  const nameEn = input.nameEn.trim().slice(0, 80);
  if (!nameBn && !nameEn) {
    throw new Error('বাংলা বা ইংরেজি — অন্তত একটি নাম দিন।');
  }
  const imageDataUrl = validateCategoryImageUrl(input.imageDataUrl);

  try {
    const existing = await ensureDefaultsSeededInCloud(actor);
    const maxOrder = existing.reduce((acc, c) => Math.max(acc, Number(c.sortOrder) || 0), -1);
    const id = `cat_${generateId()}`;
    const slug = slugifyCategory(nameEn, nameBn);
    const nowIso = new Date().toISOString();

    const docData: StoreCategory = {
      id,
      slug,
      nameBn,
      nameEn,
      imageDataUrl,
      sortOrder: Number.isFinite(Number(input.sortOrder))
        ? Math.max(0, Number(input.sortOrder))
        : maxOrder + 1,
      active: input.active !== false,
      isBuiltIn: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByUid: actor.uid,
    };

    await setDoc(doc(db, 'storeCategories', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'storeCategories');
    throw err;
  }
}

export async function updateStoreCategory(
  id: string,
  patch: Partial<Pick<StoreCategoryInput, 'nameBn' | 'nameEn' | 'imageDataUrl' | 'sortOrder' | 'active'>>,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্যাটাগরি পরিবর্তন করতে পারবেন।');
  }
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ক্যাটাগরি ID।');

  try {
    const existing = await ensureDefaultsSeededInCloud(actor);
    const current = existing.find((c) => c.id === cleanId);
    const nextNameBn = patch.nameBn !== undefined ? patch.nameBn.trim().slice(0, 80) : current?.nameBn ?? '';
    const nextNameEn = patch.nameEn !== undefined ? patch.nameEn.trim().slice(0, 80) : current?.nameEn ?? '';
    if (!nextNameBn && !nextNameEn) {
      throw new Error('বাংলা বা ইংরেজি — অন্তত একটি নাম থাকতে হবে।');
    }

    const payload: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedByUid: actor.uid,
    };
    if (patch.nameBn !== undefined) payload.nameBn = nextNameBn;
    if (patch.nameEn !== undefined) payload.nameEn = nextNameEn;
    if ((patch.nameBn !== undefined || patch.nameEn !== undefined) && !current?.isBuiltIn) {
      payload.slug = slugifyCategory(nextNameEn, nextNameBn);
    }
    if (patch.imageDataUrl !== undefined) {
      payload.imageDataUrl = validateCategoryImageUrl(patch.imageDataUrl);
    }
    if (patch.sortOrder !== undefined) {
      payload.sortOrder = Number.isFinite(Number(patch.sortOrder))
        ? Math.max(0, Number(patch.sortOrder))
        : 0;
    }
    if (patch.active !== undefined) {
      payload.active = Boolean(patch.active);
    }

    await updateDoc(doc(db, 'storeCategories', cleanId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `storeCategories/${cleanId}`);
    throw err;
  }
}

export async function reorderStoreCategories(
  orderedIds: string[],
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্যাটাগরির অবস্থান পরিবর্তন করতে পারবেন।');
  }
  try {
    await ensureDefaultsSeededInCloud(actor);
    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    orderedIds.forEach((catId, index) => {
      batch.update(doc(db, 'storeCategories', catId), {
        sortOrder: index,
        updatedAt: nowIso,
        updatedByUid: actor.uid,
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'storeCategories');
    throw err;
  }
}

export async function deleteStoreCategory(id: string, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্যাটাগরি মুছে ফেলতে পারবেন।');
  }
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ক্যাটাগরি ID।');

  try {
    await ensureDefaultsSeededInCloud(actor);
    await deleteDoc(doc(db, 'storeCategories', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `storeCategories/${cleanId}`);
    throw err;
  }
}
