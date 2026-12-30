import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type { ProductGalleryImage, UserRoleProfile } from '../types/business';
import { generateId } from '../utils/security';

export const MAX_ADDITIONAL_PRODUCT_IMAGES = 6;
export const MAX_GALLERY_IMAGE_DATA_URL_LEN = 450_000;

export interface GalleryDraftItem {
  /** Existing Firestore doc id, or undefined for newly uploaded images */
  id?: string;
  /** Temp client key for React rendering and reordering */
  clientKey: string;
  imageDataUrl: string;
  sortOrder: number;
}

/**
 * In-memory cache so repeatedly opening the same product modal doesn't waste Firestore reads.
 * Invalidated automatically whenever Admin saves gallery changes.
 */
const galleryCache = new Map<string, ProductGalleryImage[]>();

export function invalidateProductGalleryCache(productId?: string): void {
  if (productId) {
    galleryCache.delete(productId);
  } else {
    galleryCache.clear();
  }
}

export async function fetchProductGalleryImages(
  productId: string,
  options?: { forceRefresh?: boolean }
): Promise<ProductGalleryImage[]> {
  if (!productId) return [];
  if (!options?.forceRefresh && galleryCache.has(productId)) {
    return galleryCache.get(productId)!;
  }

  const colRef = collection(db, 'products', productId, 'gallery');
  try {
    const q = query(colRef, orderBy('sortOrder', 'asc'));
    const snap = await getDocs(q);
    const items: ProductGalleryImage[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<ProductGalleryImage>;
      if (
        typeof data.imageDataUrl === 'string' &&
        data.imageDataUrl.startsWith('data:image/')
      ) {
        items.push({
          id: data.id || docSnap.id,
          productId: data.productId || productId,
          imageDataUrl: data.imageDataUrl,
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : items.length,
          createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
        });
      }
    });
    items.sort((a, b) => a.sortOrder - b.sortOrder);
    galleryCache.set(productId, items);
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `products/${productId}/gallery`);
    return [];
  }
}

/**
 * Atomically syncs additional gallery images for a product inside `/products/{productId}/gallery`.
 * CRITICAL: Never modifies `products/{productId}.imageDataUrl` (the Main Image).
 */
export async function saveProductGalleryImages(
  productId: string,
  draftItems: GalleryDraftItem[],
  previousItems: ProductGalleryImage[],
  actor: UserRoleProfile
): Promise<ProductGalleryImage[]> {
  if (actor.role !== 'owner') {
    throw new Error('অতিরিক্ত ছবি পরিবর্তনের অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }
  const bounded = draftItems.slice(0, MAX_ADDITIONAL_PRODUCT_IMAGES);
  for (const item of bounded) {
    if (!item.imageDataUrl || !item.imageDataUrl.startsWith('data:image/')) {
      throw new Error('অবৈধ ছবির ফরম্যাট। অনুগ্রহ করে PNG/JPG/WebP ছবি নির্বাচন করুন।');
    }
    if (item.imageDataUrl.length > MAX_GALLERY_IMAGE_DATA_URL_LEN) {
      throw new Error('একটি ছবির সাইজ অনেক বড়। অনুগ্রহ করে আরও ছোট ছবি ব্যবহার করুন।');
    }
  }

  const nowIso = new Date().toISOString();
  const prevMap = new Map(previousItems.map((it) => [it.id, it]));
  const keptIds = new Set<string>();
  const batch = writeBatch(db);
  const nextResult: ProductGalleryImage[] = [];

  bounded.forEach((draft, idx) => {
    const existing = draft.id ? prevMap.get(draft.id) : undefined;
    const docId = existing ? existing.id : draft.id || generateId();
    keptIds.add(docId);

    const record: ProductGalleryImage = {
      id: docId,
      productId,
      imageDataUrl: draft.imageDataUrl,
      sortOrder: idx,
      createdByUid: existing?.createdByUid || actor.uid,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const ref = doc(db, 'products', productId, 'gallery', docId);
    if (existing) {
      if (existing.imageDataUrl !== record.imageDataUrl || existing.sortOrder !== record.sortOrder) {
        batch.update(ref, {
          imageDataUrl: record.imageDataUrl,
          sortOrder: record.sortOrder,
          updatedAt: nowIso,
        });
      }
    } else {
      batch.set(ref, record);
    }
    nextResult.push(record);
  });

  // Remove deleted images
  for (const oldItem of previousItems) {
    if (!keptIds.has(oldItem.id)) {
      batch.delete(doc(db, 'products', productId, 'gallery', oldItem.id));
    }
  }

  // Update metadata count on parent product (NEVER touches imageDataUrl / Main Image)
  batch.update(doc(db, 'products', productId), {
    additionalImageCount: nextResult.length,
    updatedAt: nowIso,
  });

  try {
    await batch.commit();
    galleryCache.set(productId, nextResult);
    return nextResult;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${productId}/gallery`);
    throw err;
  }
}

/**
 * Deletes all gallery images under a product (used when deleting the parent product).
 */
export async function deleteAllProductGalleryImages(productId: string): Promise<void> {
  if (!productId) return;
  try {
    const colRef = collection(db, 'products', productId, 'gallery');
    const snap = await getDocs(colRef);
    if (snap.empty) {
      galleryCache.delete(productId);
      return;
    }
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    galleryCache.delete(productId);
  } catch {
    // Non-fatal cleanup error; parent deletion still succeeds
    galleryCache.delete(productId);
  }
}
