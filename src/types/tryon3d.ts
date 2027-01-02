export type TryOn3DCategory =
  | 'avatar'
  | 'panjabi'
  | 'pajama'
  | 'shoes'
  | 'watch'
  | 'glasses';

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
  fitOffset: number; // fine vertical / surface fit nudge (-0.5..0.5)
}

export interface TryOn3DCompatibilityReport {
  compatible: boolean;
  level: 'ok' | 'warning' | 'error';
  hasSkeleton: boolean;
  skinnedMeshCount: number;
  meshCount: number;
  boneCount: number;
  matchedBones: string[];
  modelHeight: number;
  message: string;
}

export interface TryOn3DAsset {
  id: string;
  name: string;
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

export type TryOn3DWearableCategory = Exclude<TryOn3DCategory, 'avatar'>;

export interface TryOn3DSelectionItem {
  category: TryOn3DWearableCategory;
  productId?: string;
  assetId?: string;
  name: string;
  price?: number;
  regularPrice?: number;
  colorHex: string;
  imageUrl?: string;
  size?: string;
  colorName?: string;
}

export type TryOn3DSelections = Partial<Record<TryOn3DWearableCategory, TryOn3DSelectionItem>>;

export type TryOn3DCameraPreset = 'front' | 'back' | 'left' | 'right' | 'reset';

export const TRYON_3D_CATEGORIES: Array<{
  id: TryOn3DCategory;
  labelBn: string;
  labelEn: string;
}> = [
  { id: 'avatar', labelBn: 'অ্যাভাটার', labelEn: 'Avatar' },
  { id: 'panjabi', labelBn: 'পাঞ্জাবি', labelEn: 'Panjabi' },
  { id: 'pajama', labelBn: 'পায়জামা', labelEn: 'Pajama' },
  { id: 'shoes', labelBn: 'জুতা', labelEn: 'Shoes' },
  { id: 'watch', labelBn: 'ঘড়ি', labelEn: 'Watch' },
  { id: 'glasses', labelBn: 'চশমা', labelEn: 'Glasses' },
];

export const TRYON_3D_WEARABLE_CATEGORIES: Array<{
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

export const DEFAULT_TRYON_3D_TRANSFORM: TryOn3DTransform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
  uniformScale: 1,
  fitOffset: 0,
};
