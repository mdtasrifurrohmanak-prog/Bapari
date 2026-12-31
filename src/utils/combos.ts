import type { ComboCategorySlot, ComboOffer, ComboOrderItem, CustomerProduct } from '../types/business';
import { getDhakaDateString } from './dhakaTime';
import {
  getColorsForSize,
  getOrderedColors,
  getOrderedSizes,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  isProductInStock,
} from './variants';

export const MAX_COMBO_COVER_IMAGE_LEN = 420_000;

export interface ComboSelectionEntry {
  productId: string;
  selectedSize: string;
  selectedColor: string;
}

export type ComboSelectionsMap = Record<string, ComboSelectionEntry[]>;

export interface ComboCategoryProgress {
  slot: ComboCategorySlot;
  selectedCount: number;
  completeCount: number;
  requiredCount: number;
  isComplete: boolean;
  missingVariantCount: number;
}

export interface ComboProgressSummary {
  categories: ComboCategoryProgress[];
  totalRequiredSlots: number;
  completedRequiredSlots: number;
  totalRequiredItems: number;
  completedRequiredItems: number;
  remainingRequiredItems: number;
  allRequiredComplete: boolean;
  hasMissingVariant: boolean;
  totalSelectedItems: number;
}

export function sortComboOffers(items: ComboOffer[]): ComboOffer[] {
  return [...items].sort((a, b) => {
    const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export function sortComboCategories(slots: ComboCategorySlot[]): ComboCategorySlot[] {
  return [...slots].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
}

export function getComboDateStatus(
  combo: Pick<ComboOffer, 'active' | 'startDate' | 'endDate'>,
  todayDhaka = getDhakaDateString()
): 'active' | 'inactive' | 'scheduled' | 'expired' {
  if (!combo.active) return 'inactive';
  const start = (combo.startDate || '').trim();
  const end = (combo.endDate || '').trim();
  if (start && todayDhaka < start) return 'scheduled';
  if (end && todayDhaka > end) return 'expired';
  return 'active';
}

export function isComboCurrentlyActive(
  combo: Pick<ComboOffer, 'active' | 'startDate' | 'endDate'>,
  todayDhaka = getDhakaDateString()
): boolean {
  return getComboDateStatus(combo, todayDhaka) === 'active';
}

export function formatComboValidityBn(combo: Pick<ComboOffer, 'startDate' | 'endDate'>): string {
  const start = (combo.startDate || '').trim();
  const end = (combo.endDate || '').trim();
  if (start && end) return `${start} থেকে ${end}`;
  if (start) return `${start} থেকে চলমান`;
  if (end) return `মেয়াদ: ${end} পর্যন্ত`;
  return 'সীমিত সময়ের অফার';
}

/**
 * Checks whether a selection entry has all required structured Size & Color variants
 * chosen AND backed by positive live stock.
 */
export function isComboVariantSelectionValid(
  product: CustomerProduct | undefined,
  entry: ComboSelectionEntry
): boolean {
  if (!product) return false;
  if (!isProductInStock(product)) return false;
  if (!hasStructuredVariants(product)) return true;

  const needSize = hasStructuredSizes(product);
  const needColor = hasStructuredColors(product);

  const size = (entry.selectedSize || '').trim();
  const color = (entry.selectedColor || '').trim();

  if (needSize && !size) return false;
  if (needColor && !color) return false;

  const stock = getVariantStock(product, size, color);
  return stock !== null && stock > 0;
}

/**
 * Computes default initial Size/Color that are guaranteed in stock (or '' if user must pick).
 */
export function pickDefaultInStockVariant(product: CustomerProduct): {
  selectedSize: string;
  selectedColor: string;
} {
  if (!hasStructuredVariants(product)) {
    return {
      selectedSize: (product.size || '').trim(),
      selectedColor: (product.color || '').trim(),
    };
  }

  const sizes = getOrderedSizes(product);
  const colors = getOrderedColors(product);

  if (sizes.length > 0 && colors.length > 0) {
    for (const s of sizes) {
      const avail = getColorsForSize(product, s).find((c) => c.stock > 0);
      if (avail) {
        return { selectedSize: s, selectedColor: avail.color };
      }
    }
    return { selectedSize: '', selectedColor: '' };
  }

  if (sizes.length > 0) {
    const availSize = sizes.find((s) => (getVariantStock(product, s, '') ?? 0) > 0) || '';
    return { selectedSize: availSize, selectedColor: '' };
  }

  if (colors.length > 0) {
    const availColor = colors.find((c) => (getVariantStock(product, '', c) ?? 0) > 0) || '';
    return { selectedSize: '', selectedColor: availColor };
  }

  return { selectedSize: '', selectedColor: '' };
}

/**
 * Evaluates live selection progress for every category slot in a combo.
 * Enforces:
 * - Required slots must reach exact `selectCount`
 * - Every selected item must have valid in-stock Size & Color variants
 */
export function getComboProgressSummary(
  combo: ComboOffer,
  selections: ComboSelectionsMap,
  productsById: Map<string, CustomerProduct>
): ComboProgressSummary {
  const orderedSlots = sortComboCategories(combo.categories);
  let totalRequiredSlots = 0;
  let completedRequiredSlots = 0;
  let totalRequiredItems = 0;
  let completedRequiredItems = 0;
  let totalSelectedItems = 0;
  let hasMissingVariant = false;

  const categories: ComboCategoryProgress[] = orderedSlots.map((slot) => {
    const rawList = selections[slot.id] ?? [];
    const selectedCount = rawList.length;
    totalSelectedItems += selectedCount;

    let completeCount = 0;
    let missingVariantCount = 0;
    for (const entry of rawList) {
      const prod = productsById.get(entry.productId);
      if (isComboVariantSelectionValid(prod, entry)) {
        completeCount += 1;
      } else {
        missingVariantCount += 1;
      }
    }
    if (missingVariantCount > 0) {
      hasMissingVariant = true;
    }

    const requiredCount = Math.max(1, Math.floor(Number(slot.selectCount) || 1));
    const isComplete = slot.required
      ? completeCount === requiredCount && selectedCount === requiredCount
      : missingVariantCount === 0 && selectedCount <= requiredCount;

    if (slot.required) {
      totalRequiredSlots += 1;
      totalRequiredItems += requiredCount;
      completedRequiredItems += Math.min(completeCount, requiredCount);
      if (isComplete) {
        completedRequiredSlots += 1;
      }
    }

    return {
      slot,
      selectedCount,
      completeCount,
      requiredCount,
      isComplete,
      missingVariantCount,
    };
  });

  const allRequiredComplete =
    totalRequiredSlots > 0
      ? completedRequiredSlots === totalRequiredSlots && !hasMissingVariant
      : totalSelectedItems > 0 && !hasMissingVariant;

  return {
    categories,
    totalRequiredSlots,
    completedRequiredSlots,
    totalRequiredItems,
    completedRequiredItems,
    remainingRequiredItems: Math.max(0, totalRequiredItems - completedRequiredItems),
    allRequiredComplete,
    hasMissingVariant,
    totalSelectedItems,
  };
}

/**
 * Sums the individual reference selling prices of selected products (display-only "value" badge).
 * Never used for actual combo billing — billing is ALWAYS locked to `combo.fixedPrice`.
 */
export function computeSelectedReferenceValue(
  selections: ComboSelectionsMap,
  productsById: Map<string, CustomerProduct>
): number {
  let sum = 0;
  for (const entries of Object.values(selections)) {
    for (const entry of entries) {
      const price = Number(productsById.get(entry.productId)?.sellingPrice ?? 0);
      if (Number.isFinite(price) && price > 0) sum += price;
    }
  }
  return sum;
}

/**
 * Groups ComboOrderItems by productId so Firestore transactions read & write
 * each product document exactly once, even when the same product is chosen in
 * multiple slots or combos.
 */
export function groupComboItemsByProductId(items: ComboOrderItem[]): Map<string, ComboOrderItem[]> {
  const map = new Map<string, ComboOrderItem[]>();
  for (const item of items) {
    const pid = item.productId.trim();
    if (!pid) continue;
    const list = map.get(pid) ?? [];
    list.push(item);
    map.set(pid, list);
  }
  return map;
}

/**
 * Client-side JPEG cover image compressor keeping Combo Offer docs safely
 * under Firestore's 1MB document limit on the Spark Free Plan.
 */
export async function compressComboCoverImage(file: File): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  const hasExt = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name || '');
  if (!mime.startsWith('image/') && !(mime === '' && hasExt)) {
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

    const maxDim = 960;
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

    const qualities = [0.82, 0.72, 0.6, 0.48];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= MAX_COMBO_COVER_IMAGE_LEN) {
        return dataUrl;
      }
    }

    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.7));
    smallCanvas.height = Math.max(1, Math.round(height * 0.7));
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) throw new Error('ছবি কম্প্রেস করা যায়নি।');
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    const smallUrl = smallCanvas.toDataURL('image/jpeg', 0.62);
    if (smallUrl.length > MAX_COMBO_COVER_IMAGE_LEN) {
      throw new Error('ছবিটির সাইজ অনেক বড়। অনুগ্রহ করে ছোট আকারের ছবি দিন।');
    }
    return smallUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
