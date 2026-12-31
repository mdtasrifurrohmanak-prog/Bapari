import categoryShoesImg from '../assets/images/category_shoes_1797941661120.jpg';
import categoryPanjabiImg from '../assets/images/category_panjabi_1797941658703.jpg';
import categoryThreePieceImg from '../assets/images/category_three_piece_1797941660858.jpg';
import type { CustomerProduct, StoreCategory } from '../types/business';
import { inferMainCategory, isValidMainCategory } from './categories';

export const MAX_CATEGORY_IMAGE_DATA_URL_LEN = 450_000;

export const BUILTIN_CATEGORY_IMAGES: Record<string, string> = {
  'builtin:shoes': categoryShoesImg,
  'builtin:panjabi': categoryPanjabiImg,
  'builtin:three-piece': categoryThreePieceImg,
};

export function resolveCategoryImageSrc(imageDataUrl: string | undefined | null): string {
  const raw = (imageDataUrl || '').trim();
  if (!raw) return categoryShoesImg;
  if (raw in BUILTIN_CATEGORY_IMAGES) {
    return BUILTIN_CATEGORY_IMAGES[raw];
  }
  return raw;
}

export function getDefaultStoreCategories(): StoreCategory[] {
  const baseTs = '2025-01-01T00:00:00.000Z';
  return [
    {
      id: 'shoes',
      slug: 'shoes',
      nameBn: 'জুতা',
      nameEn: 'Shoes',
      imageDataUrl: 'builtin:shoes',
      sortOrder: 0,
      active: true,
      isBuiltIn: true,
      createdAt: baseTs,
      updatedAt: baseTs,
      updatedByUid: 'system',
    },
    {
      id: 'panjabi',
      slug: 'panjabi',
      nameBn: 'পাঞ্জাবি',
      nameEn: 'Panjabi',
      imageDataUrl: 'builtin:panjabi',
      sortOrder: 1,
      active: true,
      isBuiltIn: true,
      createdAt: baseTs,
      updatedAt: baseTs,
      updatedByUid: 'system',
    },
    {
      id: 'three-piece',
      slug: 'three-piece',
      nameBn: 'থ্রি পিস',
      nameEn: 'Three Piece',
      imageDataUrl: 'builtin:three-piece',
      sortOrder: 2,
      active: true,
      isBuiltIn: true,
      createdAt: baseTs,
      updatedAt: baseTs,
      updatedByUid: 'system',
    },
  ];
}

export function sortStoreCategories(items: StoreCategory[]): StoreCategory[] {
  return [...items].sort((a, b) => {
    const diff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (diff !== 0) return diff;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

/**
 * Shows the 3 built-in categories seamlessly until Admin saves categories in Firestore.
 * Once Firestore has at least one saved category document, Firestore becomes the single
 * source of truth so Admin can rename, replace images, reorder, hide, or delete any category.
 */
export function resolveActiveStoreCategories(
  cloudCategories: StoreCategory[],
  options?: { includeInactive?: boolean }
): StoreCategory[] {
  const source = cloudCategories.length > 0 ? cloudCategories : getDefaultStoreCategories();
  const sorted = sortStoreCategories(source);
  if (options?.includeInactive) return sorted;
  return sorted.filter((cat) => cat.active !== false);
}

/**
 * Returns the category label in the active UI language, falling back to the other language
 * whenever the preferred language name is blank.
 */
export function getCategoryDisplayName(
  category: Pick<StoreCategory, 'nameBn' | 'nameEn'>,
  lang: 'bn' | 'en'
): string {
  const bn = (category.nameBn || '').trim();
  const en = (category.nameEn || '').trim();
  if (lang === 'en') {
    return en || bn || 'Category';
  }
  return bn || en || 'ক্যাটাগরি';
}

export function slugifyCategory(nameEn: string, nameBn: string): string {
  const base = (nameEn || '').trim().toLowerCase();
  const cleaned = base
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (cleaned) return cleaned;
  // Fallback deterministic ASCII slug for Bengali-only categories
  const hash = Array.from(nameBn || 'cat').reduce((acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0), 0);
  return `cat-${hash.toString(36).slice(0, 10)}`;
}

function normalizeCategorySearchText(value: string | undefined | null): string {
  return (value || '')
    .normalize('NFC')
    // Canonicalize Bengali nukta precomposed vs decomposed forms (ড়/ড়, ঢ়/ঢ়, য়/য়)
    .replace(/\u09DC/g, '\u09A1\u09BC')
    .replace(/\u09DD/g, '\u09A2\u09BC')
    .replace(/\u09DF/g, '\u09AF\u09BC')
    .trim()
    .toLowerCase();
}

/**
 * Checks whether a storefront product belongs to a selected StoreCategory.
 * Built-in categories ('shoes', 'panjabi', 'three-piece') preserve exact existing inferMainCategory matching.
 * Custom categories (e.g. belt, watch, wallet) match product category, code, name, or description case-insensitively
 * with Bengali nukta normalization.
 */
export function matchesStoreCategory(
  product: Pick<CustomerProduct, 'mainCategory' | 'category' | 'code' | 'name' | 'description'>,
  category: Pick<StoreCategory, 'id' | 'slug' | 'nameBn' | 'nameEn'>
): boolean {
  if (isValidMainCategory(category.id)) {
    return inferMainCategory(product) === category.id;
  }

  const prodCat = normalizeCategorySearchText(product.category);
  const prodCode = normalizeCategorySearchText(product.code);
  const prodName = normalizeCategorySearchText(product.name);
  const prodDesc = normalizeCategorySearchText(product.description);
  const prodMain = normalizeCategorySearchText(product.mainCategory);

  const tokens = [category.id, category.slug, category.nameEn, category.nameBn]
    .map((t) => normalizeCategorySearchText(t))
    .filter((t) => t.length >= 2 && !t.startsWith('cat_'));

  if (tokens.length === 0) return false;

  for (const token of tokens) {
    if (prodMain === token || prodCat === token) return true;
    if (prodCat.includes(token) || prodName.includes(token) || prodCode.includes(token)) return true;
    if (token.length >= 3 && prodDesc.includes(token)) return true;
  }
  return false;
}

/**
 * Compresses an uploaded category photo client-side (square-friendly up to 640px)
 * so it stays cleanly under Firestore's 1MB limit on the Spark Free Plan.
 */
export async function compressCategoryImage(file: File): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  const hasImageExtension = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
  if (!mime.startsWith('image/') && !(mime === '' && hasImageExtension)) {
    throw new Error('অনুগ্রহ করে একটি সঠিক ছবি ফাইল (JPG, PNG বা WebP) নির্বাচন করুন।');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি।'));
      el.src = objectUrl;
    });

    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ছবি প্রসেস করা যায়নি।');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.84, 0.72, 0.6, 0.48];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= MAX_CATEGORY_IMAGE_DATA_URL_LEN) {
        return dataUrl;
      }
    }

    // Extra downscale pass for very dense images
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.65));
    smallCanvas.height = Math.max(1, Math.round(height * 0.65));
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) throw new Error('ছবি কম্প্রেস করা যায়নি।');
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    const smallUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
    if (smallUrl.length > MAX_CATEGORY_IMAGE_DATA_URL_LEN) {
      throw new Error('ছবিটির সাইজ অনেক বড়। অনুগ্রহ করে ছোট আকারের ছবি নির্বাচন করুন।');
    }
    return smallUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
