import categoryShoesImg from '../assets/images/category_shoes_1797941661120.jpg';
import categoryPanjabiImg from '../assets/images/category_panjabi_1797941658703.jpg';
import categoryThreePieceImg from '../assets/images/category_three_piece_1797941660858.jpg';
import type { MainCategory } from '../types/business';

export type { MainCategory };

export interface MainCategoryMeta {
  id: MainCategory;
  labelBn: string;
  labelEn: string;
  fullLabel: string;
  shortCode: string;
  image: string;
  imagePosition: string;
  taglineBn: string;
  subCategories: string[];
  defaultSubCategory: string;
  sizePlaceholder: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  activeTabClass: string;
}

export const DEFAULT_SHOP_NAME = 'Bapari Shop';
export const DEFAULT_SHOP_NAME_BN = 'Bapari Shop';
export const DEFAULT_SHOP_SUBTITLE = 'জুতা · পাঞ্জাবি · থ্রি পিস';

export const MAIN_CATEGORIES: MainCategoryMeta[] = [
  {
    id: 'shoes',
    labelBn: 'জুতা',
    labelEn: 'Shoes',
    fullLabel: 'জুতা (Shoes)',
    shortCode: 'SH',
    image: categoryShoesImg,
    imagePosition: 'object-center',
    taglineBn: 'লেদার, স্নিকার্স, স্যান্ডেল ও লোফার',
    subCategories: [
      'Shoes',
      'Keds',
      'Sandals',
      'Slippers',
      'Loafers',
      'Boots',
      'Kids',
      'Other',
    ],
    defaultSubCategory: 'Shoes',
    sizePlaceholder: 'যেমন: 39-44 বা 42',
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-800',
    accentBorder: 'border-amber-200',
    activeTabClass: 'bg-slate-900 text-white border-slate-900 shadow-xs',
  },
  {
    id: 'panjabi',
    labelBn: 'পাঞ্জাবি',
    labelEn: 'Panjabi',
    fullLabel: 'পাঞ্জাবি (Panjabi)',
    shortCode: 'PJ',
    image: categoryPanjabiImg,
    imagePosition: 'object-[center_35%]',
    taglineBn: 'সুতি, সিল্ক, সেমি-লং ও কাবলি সেট',
    subCategories: [
      'Cotton Panjabi',
      'Silk Panjabi',
      'Semi-Long',
      'Kabli Set',
      'Embroidered',
      'Kids Panjabi',
      'Festival',
      'Other',
    ],
    defaultSubCategory: 'Cotton Panjabi',
    sizePlaceholder: 'যেমন: 38, 40, 42, 44 বা M/L/XL',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-800',
    accentBorder: 'border-emerald-200',
    activeTabClass: 'bg-emerald-700 text-white border-emerald-700 shadow-xs',
  },
  {
    id: 'three-piece',
    labelBn: 'থ্রি পিস',
    labelEn: 'Three Piece',
    fullLabel: 'থ্রি পিস (Three Piece)',
    shortCode: 'TP',
    image: categoryThreePieceImg,
    imagePosition: 'object-[center_20%]',
    taglineBn: 'লন, সুতি, জর্জেট ও পার্টি ওয়্যার',
    subCategories: [
      'Cotton Three Piece',
      'Lawn',
      'Georgette',
      'Silk',
      'Party Wear',
      'Embroidered',
      'Printed',
      'Other',
    ],
    defaultSubCategory: 'Cotton Three Piece',
    sizePlaceholder: 'যেমন: Unstitched / S, M, L, XL',
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-800',
    accentBorder: 'border-teal-200',
    activeTabClass: 'bg-teal-700 text-white border-teal-700 shadow-xs',
  },
];

export const MAIN_CATEGORY_MAP: Record<MainCategory, MainCategoryMeta> = {
  shoes: MAIN_CATEGORIES[0],
  panjabi: MAIN_CATEGORIES[1],
  'three-piece': MAIN_CATEGORIES[2],
};

export function isValidMainCategory(value: unknown): value is MainCategory {
  return value === 'shoes' || value === 'panjabi' || value === 'three-piece';
}

export function getCategoryMeta(id: MainCategory): MainCategoryMeta {
  return MAIN_CATEGORY_MAP[id] || MAIN_CATEGORIES[0];
}

export function getSubCategories(id: MainCategory): string[] {
  return getCategoryMeta(id).subCategories;
}

export function getCategoryImage(id: MainCategory): string {
  return getCategoryMeta(id).image;
}

/**
 * Infers a product's main category while guaranteeing that all legacy
 * shoe products without `mainCategory` remain cleanly inside `'shoes'`.
 */
export function inferMainCategory(item: {
  mainCategory?: string;
  category?: string;
  code?: string;
  name?: string;
}): MainCategory {
  if (isValidMainCategory(item.mainCategory)) {
    return item.mainCategory;
  }
  const combined = `${item.category || ''} ${item.code || ''} ${item.name || ''}`.toLowerCase();
  if (
    /panjabi|punjabi|kabli|পাঞ্জাবি|কাবলি|^pj[\s-_]/i.test(combined) ||
    combined.includes('pj-')
  ) {
    return 'panjabi';
  }
  if (
    /three[\s-_]?piece|3[\s-_]?piece|salwar|kameez|lawn|georgette|থ্রি[\s-_]?পিস|সালোয়ার|কামিজ|জর্জেট|লন|^tp[\s-_]/i.test(
      combined
    ) ||
    combined.includes('tp-')
  ) {
    return 'three-piece';
  }
  return 'shoes';
}

export function inferEntryMainCategory(
  entry: { mainCategory?: string; productId?: string; productCode?: string; productName?: string },
  productsById: Map<string, { mainCategory?: string; category?: string; code?: string; name?: string }>
): MainCategory {
  if (isValidMainCategory(entry.mainCategory)) {
    return entry.mainCategory;
  }
  const prod = entry.productId ? productsById.get(entry.productId) : undefined;
  if (prod) {
    return inferMainCategory(prod);
  }
  return inferMainCategory({
    code: entry.productCode,
    name: entry.productName,
  });
}

export function inferStockMovementCategory(
  move: { mainCategory?: string; productId?: string; productCode?: string; productName?: string },
  productsById: Map<string, { mainCategory?: string; category?: string; code?: string; name?: string }>
): MainCategory {
  if (isValidMainCategory(move.mainCategory)) {
    return move.mainCategory;
  }
  const prod = move.productId ? productsById.get(move.productId) : undefined;
  if (prod) {
    return inferMainCategory(prod);
  }
  return inferMainCategory({
    code: move.productCode,
    name: move.productName,
  });
}

/**
 * Ensures legacy saved Firestore shop names like "BAPARI FASHION" or "BAPARI SHOES"
 * display seamlessly as "BAPARI" without modifying unrelated custom shop names.
 */
export function resolveShopName(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_SHOP_NAME;
  if (/^ব্যাপারী\s+ফ্যাশন$/i.test(trimmed)) {
    return 'Bapari Fashion';
  }
  if (
    /^bapari(\s+(shoes|fashion|shop)(\s+manager)?)?$/i.test(trimmed) ||
    /^ব্যাপারী(\s+(শুজ|সুজ|শপ))?$/i.test(trimmed)
  ) {
    return DEFAULT_SHOP_NAME;
  }
  if (trimmed.includes('ব্যাপারী')) {
    return trimmed
      .replace(/ব্যাপারী\s+ফ্যাশন/g, 'Bapari Fashion')
      .replace(/ব্যাপারী\s+শপ/g, 'Bapari Shop')
      .replace(/ব্যাপারী/g, 'Bapari');
  }
  return trimmed;
}

export function resolveShopSubtitle(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_SHOP_SUBTITLE;
  if (/^(retail\s+footwear|shoe\s+store|জুতা|শুজ)/i.test(trimmed) && !trimmed.includes('পাঞ্জাবি')) {
    return DEFAULT_SHOP_SUBTITLE;
  }
  if (trimmed.includes('ব্যাপারী')) {
    return trimmed
      .replace(/ব্যাপারী\s+ফ্যাশন/g, 'Bapari Fashion')
      .replace(/ব্যাপারী\s+শপ/g, 'Bapari Shop')
      .replace(/ব্যাপারী/g, 'Bapari');
  }
  return trimmed;
}

export function generateCategoryProductCode(
  mainCategory: MainCategory,
  existingProducts: { code?: string; mainCategory?: string; category?: string }[]
): string {
  const prefix = getCategoryMeta(mainCategory).shortCode;
  const maxNum = existingProducts.reduce((acc, p) => {
    const m = (p.code || '').match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > acc) return n;
    }
    return acc;
  }, 100);
  return `${prefix}-${maxNum + 1}`;
}

export function isLegacyShoeBrandName(raw?: string | null): boolean {
  const trimmed = (raw || '').trim();
  return /^bapari\s+shoes$/i.test(trimmed) || /^ব্যাপারী\s+(শুজ|সুজ)$/i.test(trimmed);
}
