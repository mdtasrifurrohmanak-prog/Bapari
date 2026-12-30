import { collection, getDocs } from 'firebase/firestore';
import type { ProductImageAsset } from '../types/business';
import { db, handleFirestoreError, OperationType } from './config';

export function makeProductImageId(prefix: 'gal' | 'clr' = 'gal'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Fetches all gallery & color-variant images belonging to a single product
 * from `/products/{productId}/images`. Spark Free Plan safe: images are only
 * read when opening the Admin Edit Modal (or a future Customer Details page),
 * keeping product listing queries fast and lightweight.
 */
export async function fetchProductImages(productId: string): Promise<{
  gallery: ProductImageAsset[];
  byColorId: Record<string, ProductImageAsset>;
  all: ProductImageAsset[];
}> {
  if (!productId || !productId.trim()) {
    return { gallery: [], byColorId: {}, all: [] };
  }
  const path = `products/${productId}/images`;
  try {
    const snap = await getDocs(collection(db, 'products', productId, 'images'));
    const all: ProductImageAsset[] = snap.docs
      .map((d) => d.data() as ProductImageAsset)
      .filter((img) => img && typeof img.imageDataUrl === 'string' && img.imageDataUrl.length > 0);

    const gallery = all
      .filter((img) => img.kind === 'gallery')
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    const byColorId: Record<string, ProductImageAsset> = {};
    for (const img of all) {
      if (img.kind === 'color' && img.colorId) {
        byColorId[img.colorId] = img;
      }
    }

    return { gallery, byColorId, all };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
