export type TryOn3DGender = 'male' | 'female' | 'unisex';
export type TryOn3DAvatarGender = 'male' | 'female';

export type TryOn3DCategory =
  | 'avatar'
  | 'panjabi'
  | 'pajama'
  | 'three_piece'
  | 'salwar'
  | 'kamiz'
  | 'orna'
  | 'shoes'
  | 'watch'
  | 'glasses'
  | 'accessories';

export type TryOn3DWearableCategory = Exclude<TryOn3DCategory, 'avatar'>;

export type TryOn3DStorageMode = 'indexeddb' | 'firestore_chunked' | 'url';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TryOn3DTransform {
  position: Vec3;
  rotation: Vec3; // degrees for ergonomic Admin sliders
  scale: Vec3;
  uniformScale: number;
  fitOffset: number; // fine vertical / surface fit nudge (-0.6..0.6)
}

export interface TryOn3DCompatibilityReport {
  compatible: boolean;
  level: 'ok' | 'warning' | 'error';
  hasSkeleton: boolean;
  skinnedMeshCount: number;
  meshCount: number;
  boneCount: number;
  matchedBones: string[];
  boneNames?: string[];
  avatarMatchPercent?: number;
  modelHeight: number;
  message: string;
}

export interface TryOn3DAsset {
  id: string;
  name: string;
  gender: TryOn3DGender;
  category: TryOn3DCategory;
  storageMode: TryOn3DStorageMode;
  externalUrl?: string;
  fileName: string;
  fileSizeBytes: number;
  chunkCount?: number;
  mimeType: string;
  linkedProductId?: string;
  colorTint?: string;
  isDefaultAvatar?: boolean;
  transform: TryOn3DTransform;
  compatibility?: TryOn3DCompatibilityReport;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface TryOn3DSelectionItem {
  category: TryOn3DWearableCategory;
  gender: TryOn3DAvatarGender;
  productId?: string;
  assetId?: string;
  name: string;
  price?: number;
  regularPrice?: number;
  colorHex?: string;
  imageUrl?: string;
  size?: string;
  colorName?: string;
}

export type TryOn3DSelections = Partial<Record<TryOn3DWearableCategory, TryOn3DSelectionItem>>;

export type TryOn3DCameraPreset = 'front' | 'back' | 'left' | 'right' | 'reset';

export interface TryOn3DCategoryMeta {
  id: TryOn3DCategory;
  labelBn: string;
  labelEn: string;
}

export const TRYON_3D_CATEGORIES: TryOn3DCategoryMeta[] = [
  { id: 'avatar', labelBn: 'অ্যাভাটার', labelEn: 'Avatar' },
  { id: 'panjabi', labelBn: 'পাঞ্জাবি', labelEn: 'Panjabi' },
  { id: 'pajama', labelBn: 'পায়জামা', labelEn: 'Pajama' },
  { id: 'three_piece', labelBn: 'থ্রি-পিস', labelEn: 'Three Piece' },
  { id: 'salwar', labelBn: 'সালোয়ার', labelEn: 'Salwar' },
  { id: 'kamiz', labelBn: 'কামিজ', labelEn: 'Kamiz' },
  { id: 'orna', labelBn: 'ওড়না', labelEn: 'Orna / Dupatta' },
  { id: 'shoes', labelBn: 'জুতা', labelEn: 'Shoes' },
  { id: 'watch', labelBn: 'ঘড়ি', labelEn: 'Watch' },
  { id: 'glasses', labelBn: 'চশমা', labelEn: 'Glasses' },
  { id: 'accessories', labelBn: 'অন্যান্য Accessories', labelEn: 'Accessories' },
];

export const TRYON_3D_MALE_WEARABLE_CATEGORIES: Array<{
  id: TryOn3DWearableCategory;
  labelBn: string;
  labelEn: string;
}> = [
  { id: 'panjabi', labelBn: 'পাঞ্জাবি', labelEn: 'Panjabi' },
  { id: 'pajama', labelBn: 'পায়জামা', labelEn: 'Pajama' },
  { id: 'shoes', labelBn: 'জুতা', labelEn: 'Shoes' },
  { id: 'watch', labelBn: 'ঘড়ি', labelEn: 'Watch' },
  { id: 'glasses', labelBn: 'চশমা', labelEn: 'Glasses' },
];

export const TRYON_3D_FEMALE_WEARABLE_CATEGORIES: Array<{
  id: TryOn3DWearableCategory;
  labelBn: string;
  labelEn: string;
}> = [
  { id: 'three_piece', labelBn: 'থ্রি-পিস', labelEn: 'Three Piece' },
  { id: 'salwar', labelBn: 'সালোয়ার', labelEn: 'Salwar' },
  { id: 'kamiz', labelBn: 'কামিজ', labelEn: 'Kamiz' },
  { id: 'orna', labelBn: 'ওড়না', labelEn: 'Orna' },
  { id: 'shoes', labelBn: 'জুতা', labelEn: 'Shoes' },
  { id: 'accessories', labelBn: 'Accessories', labelEn: 'Accessories' },
];

export function getWearableCategoriesForGender(gender: TryOn3DAvatarGender) {
  return gender === 'female'
    ? TRYON_3D_FEMALE_WEARABLE_CATEGORIES
    : TRYON_3D_MALE_WEARABLE_CATEGORIES;
}

export const TRYON_3D_WEARABLE_CATEGORIES = [
  ...TRYON_3D_MALE_WEARABLE_CATEGORIES,
  ...TRYON_3D_FEMALE_WEARABLE_CATEGORIES.filter(
    (c) => !TRYON_3D_MALE_WEARABLE_CATEGORIES.some((m) => m.id === c.id)
  ),
];

export const DEFAULT_TRYON_3D_TRANSFORM: TryOn3DTransform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
  uniformScale: 1,
  fitOffset: 0,
};
