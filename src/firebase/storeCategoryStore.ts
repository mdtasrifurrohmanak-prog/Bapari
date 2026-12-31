import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QuerySnapshot,
  type DocumentData,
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
import { auth, db, OperationType } from './config';

const STORE_CATEGORIES_COL = collection(db, 'storeCategories');

export interface StoreCategoryInput {
  nameBn: string;
  nameEn: string;
  imageDataUrl: string;
  sortOrder?: number;
  active?: boolean;
}

export interface StoreCategorySyncMeta {
  fromFallback: boolean;
}

function getFirestoreErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

function formatCategoryErrorMessage(err: unknown, fallbackBn: string): string {
  const code = getFirestoreErrorCode(err);
  if (code === 'permission-denied') {
    return 'অনুমতি নেই (permission-denied)। অনুগ্রহ করে ভেরিফাইড মালিক (Owner) অ্যাকাউন্ট দিয়ে পুনরায় লগইন করুন।';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Firestore সার্ভারের সাথে সংযোগ পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
  }
  if (code === 'resource-exhausted') {
    return 'Firebase কোটা সীমা পূর্ণ হয়েছে অথবা ডাটার সাইজ বেশি। অনুগ্রহ করে ছোট ছবি দিয়ে চেষ্টা করুন।';
  }
  if (code === 'invalid-argument') {
    return 'অবৈধ তথ্য বা ছবির ফরম্যাট। অনুগ্রহ করে সঠিক নাম ও ছবি দিয়ে আবার চেষ্টা করুন।';
  }
  if (code === 'not-found') {
    return 'ক্যাটাগরিটি ডাটাবেসে পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
  }
  if (err instanceof Error && err.message) {
    // Preserve readable validation errors thrown directly by our store helpers
    const trimmed = err.message.trim();
    if (!trimmed.startsWith('{')) {
      return code ? `${trimmed} (${code})` : trimmed;
    }
  }
  return code ? `${fallbackBn} (${code})` : fallbackBn;
}

function logAndWrapCategoryError(err: unknown, operationType: OperationType, path: string, fallbackBn: string): never {
  const errInfo = {
    code: getFirestoreErrorCode(err) || null,
    error: err instanceof Error ? err.message : String(err),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
    },
  };
  console.error('StoreCategory Firestore Error:', errInfo);
  throw new Error(formatCategoryErrorMessage(err, fallbackBn));
}

function parseCategorySnapshot(snap: QuerySnapshot<DocumentData>): StoreCategory[] {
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
  return sortStoreCategories(items);
}

function requireVerifiedOwnerUid(actor: UserRoleProfile, actionLabel: string): string {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error(`শুধুমাত্র মালিক (Owner) ${actionLabel} পারবেন।`);
  }
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) {
    throw new Error('আপনার লগইন সেশন পাওয়া যায়নি। অনুগ্রহ করে পুনরায় লগইন করুন।');
  }
  return currentUid;
}

export function subscribeStoreCategories(
  onData: (categories: StoreCategory[], meta?: StoreCategorySyncMeta) => void,
  onError?: (err: unknown) => void,
  includeInactive = false
): Unsubscribe {
  let disposed = false;
  let activeUnsub: Unsubscribe | null = null;
  let fallbackStarted = false;

  const attachPublicFallback = () => {
    if (disposed || fallbackStarted) return;
    fallbackStarted = true;
    const publicQuery = query(STORE_CATEGORIES_COL, where('active', '==', true));
    activeUnsub = onSnapshot(
      publicQuery,
      (snap) => {
        if (disposed) return;
        onData(parseCategorySnapshot(snap), { fromFallback: true });
      },
      (fallbackErr) => {
        if (disposed) return;
        console.error('subscribeStoreCategories public fallback error:', fallbackErr);
        onError?.(fallbackErr);
      }
    );
  };

  const target = includeInactive
    ? STORE_CATEGORIES_COL
    : query(STORE_CATEGORIES_COL, where('active', '==', true));

  activeUnsub = onSnapshot(
    target,
    (snap) => {
      if (disposed) return;
      onData(parseCategorySnapshot(snap), { fromFallback: false });
    },
    (err) => {
      if (disposed) return;
      console.error('subscribeStoreCategories error:', err);
      onError?.(err);
      if (includeInactive) {
        attachPublicFallback();
      }
    }
  );

  return () => {
    disposed = true;
    activeUnsub?.();
  };
}

/**
 * Ensures the 3 built-in categories exist as real Firestore documents before Admin's
 * first edit/add/reorder/delete so existing categories are never lost.
 * Uses getDocsFromServer to avoid overwriting real cloud categories from a stale empty cache.
 */
async function ensureDefaultsSeededInCloud(authUid: string): Promise<StoreCategory[]> {
  let snap: QuerySnapshot<DocumentData>;
  try {
    snap = await getDocsFromServer(STORE_CATEGORIES_COL);
  } catch (err) {
    const code = getFirestoreErrorCode(err);
    const isOffline =
      code === 'unavailable' && typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      snap = await getDocs(STORE_CATEGORIES_COL);
      if (snap.empty) {
        throw new Error('ইন্টারনেট সংযোগ নেই। অনলাইনে এসে ক্যাটাগরি সেভ করুন।');
      }
    } else {
      throw err;
    }
  }

  if (!snap.empty) {
    return parseCategorySnapshot(snap);
  }

  const nowIso = new Date().toISOString();
  const defaults = getDefaultStoreCategories().map((cat) => ({
    ...cat,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: authUid,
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
  const authUid = requireVerifiedOwnerUid(actor, 'নতুন ক্যাটাগরি যুক্ত করতে');
  const nameBn = input.nameBn.trim().slice(0, 80);
  const nameEn = input.nameEn.trim().slice(0, 80);
  if (!nameBn && !nameEn) {
    throw new Error('বাংলা বা ইংরেজি — অন্তত একটি নাম দিন।');
  }
  const imageDataUrl = validateCategoryImageUrl(input.imageDataUrl);

  try {
    const existing = await ensureDefaultsSeededInCloud(authUid);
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
      updatedByUid: authUid,
    };

    await setDoc(doc(db, 'storeCategories', id), docData);
    return docData;
  } catch (err) {
    logAndWrapCategoryError(err, OperationType.WRITE, 'storeCategories', 'ক্যাটাগরি যুক্ত করা যায়নি।');
  }
}

export async function updateStoreCategory(
  id: string,
  patch: Partial<Pick<StoreCategoryInput, 'nameBn' | 'nameEn' | 'imageDataUrl' | 'sortOrder' | 'active'>>,
  actor: UserRoleProfile
): Promise<void> {
  const authUid = requireVerifiedOwnerUid(actor, 'ক্যাটাগরি পরিবর্তন করতে');
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ক্যাটাগরি ID।');

  try {
    const existing = await ensureDefaultsSeededInCloud(authUid);
    const current = existing.find((c) => c.id === cleanId);
    if (!current) {
      throw new Error('এই ক্যাটাগরিটি ডাটাবেসে পাওয়া যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।');
    }

    const nextNameBn = patch.nameBn !== undefined ? patch.nameBn.trim().slice(0, 80) : current.nameBn;
    const nextNameEn = patch.nameEn !== undefined ? patch.nameEn.trim().slice(0, 80) : current.nameEn;
    if (!nextNameBn && !nextNameEn) {
      throw new Error('বাংলা বা ইংরেজি — অন্তত একটি নাম থাকতে হবে।');
    }

    const payload: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedByUid: authUid,
    };
    if (patch.nameBn !== undefined) payload.nameBn = nextNameBn;
    if (patch.nameEn !== undefined) payload.nameEn = nextNameEn;
    if ((patch.nameBn !== undefined || patch.nameEn !== undefined) && !current.isBuiltIn) {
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
    logAndWrapCategoryError(
      err,
      OperationType.WRITE,
      `storeCategories/${cleanId}`,
      'ক্যাটাগরি আপডেট করা যায়নি।'
    );
  }
}

export async function reorderStoreCategories(
  orderedIds: string[],
  actor: UserRoleProfile
): Promise<void> {
  const authUid = requireVerifiedOwnerUid(actor, 'ক্যাটাগরির অবস্থান পরিবর্তন করতে');
  try {
    const existing = await ensureDefaultsSeededInCloud(authUid);
    const existingSet = new Set(existing.map((c) => c.id));
    const validIds = orderedIds.filter((catId) => existingSet.has(catId));
    if (validIds.length === 0) return;

    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    validIds.forEach((catId, index) => {
      batch.update(doc(db, 'storeCategories', catId), {
        sortOrder: index,
        updatedAt: nowIso,
        updatedByUid: authUid,
      });
    });
    await batch.commit();
  } catch (err) {
    logAndWrapCategoryError(
      err,
      OperationType.WRITE,
      'storeCategories',
      'ক্যাটাগরির অবস্থান পরিবর্তন করা যায়নি।'
    );
  }
}

export async function deleteStoreCategory(id: string, actor: UserRoleProfile): Promise<void> {
  const authUid = requireVerifiedOwnerUid(actor, 'ক্যাটাগরি মুছে ফেলতে');
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ক্যাটাগরি ID।');

  try {
    await ensureDefaultsSeededInCloud(authUid);
    await deleteDoc(doc(db, 'storeCategories', cleanId));
  } catch (err) {
    logAndWrapCategoryError(
      err,
      OperationType.DELETE,
      `storeCategories/${cleanId}`,
      'ক্যাটাগরি মুছে ফেলা যায়নি।'
    );
  }
}
