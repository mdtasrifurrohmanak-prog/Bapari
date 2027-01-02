import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  TryOn3DAsset,
  TryOn3DCategory,
  TryOn3DGender,
  TryOn3DTransform,
} from '../types/tryon3d';
import { DEFAULT_TRYON_3D_TRANSFORM } from '../types/tryon3d';

interface TryOn3DBinaryDB extends DBSchema {
  models: {
    key: string;
    value: {
      assetId: string;
      buffer: ArrayBuffer;
      fileName: string;
      mimeType: string;
      updatedAt: string;
    };
  };
}

const DB_NAME = 'bapari_3d_assets_v1';
const DB_VERSION = 1;
const STORE_NAME = 'models';

// Keep chunk size safely under Firestore 1 MiB document limit (with overhead margin)
export const TRYON_CHUNK_CHAR_SIZE = 420_000;
export const TRYON_MAX_CLOUD_BYTES = 2_400_000; // ~2.4 MB max for Spark-Free Firestore chunk sync
export const TRYON_MAX_LOCAL_BYTES = 45_000_000; // ~45 MB max in browser IndexedDB

let dbPromise: Promise<IDBPDatabase<TryOn3DBinaryDB>> | null = null;

function getBinaryDb(): Promise<IDBPDatabase<TryOn3DBinaryDB>> {
  if (!dbPromise) {
    dbPromise = openDB<TryOn3DBinaryDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'assetId' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveLocal3DModelBuffer(params: {
  assetId: string;
  buffer: ArrayBuffer;
  fileName: string;
  mimeType: string;
}): Promise<void> {
  const db = await getBinaryDb();
  await db.put(STORE_NAME, {
    assetId: params.assetId,
    buffer: params.buffer,
    fileName: params.fileName,
    mimeType: params.mimeType,
    updatedAt: new Date().toISOString(),
  });
}

export async function getLocal3DModelBuffer(assetId: string): Promise<ArrayBuffer | null> {
  try {
    const db = await getBinaryDb();
    const row = await db.get(STORE_NAME, assetId);
    return row?.buffer ?? null;
  } catch {
    return null;
  }
}

export async function deleteLocal3DModelBuffer(assetId: string): Promise<void> {
  try {
    const db = await getBinaryDb();
    await db.delete(STORE_NAME, assetId);
  } catch {
    // Non-fatal
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function splitBase64IntoChunks(base64: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += TRYON_CHUNK_CHAR_SIZE) {
    chunks.push(base64.slice(i, i + TRYON_CHUNK_CHAR_SIZE));
  }
  return chunks;
}

export function validateModelFile(file: File): { valid: boolean; error?: string; mimeType: string } {
  const name = file.name.toLowerCase();
  const isGlb = name.endsWith('.glb');
  const isGltf = name.endsWith('.gltf');
  if (!isGlb && !isGltf) {
    return {
      valid: false,
      error: 'শুধুমাত্র .GLB বা .GLTF ফরম্যাটের 3D মডেল আপলোড করা যাবে।',
      mimeType: '',
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'ফাইলটি খালি। অনুগ্রহ করে একটি সঠিক 3D মডেল ফাইল নির্বাচন করুন।',
      mimeType: '',
    };
  }
  if (file.size > TRYON_MAX_LOCAL_BYTES) {
    return {
      valid: false,
      error: 'ফাইলের সাইজ খুব বড় (সর্বোচ্চ ৪৫ MB)। মডেলটি compress করে আবার চেষ্টা করুন বা External URL ব্যবহার করুন।',
      mimeType: '',
    };
  }
  return {
    valid: true,
    mimeType: isGlb ? 'model/gltf-binary' : 'model/gltf+json',
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function cloneTransform(t?: Partial<TryOn3DTransform>): TryOn3DTransform {
  return {
    position: {
      x: Number.isFinite(t?.position?.x) ? Number(t!.position!.x) : DEFAULT_TRYON_3D_TRANSFORM.position.x,
      y: Number.isFinite(t?.position?.y) ? Number(t!.position!.y) : DEFAULT_TRYON_3D_TRANSFORM.position.y,
      z: Number.isFinite(t?.position?.z) ? Number(t!.position!.z) : DEFAULT_TRYON_3D_TRANSFORM.position.z,
    },
    rotation: {
      x: Number.isFinite(t?.rotation?.x) ? Number(t!.rotation!.x) : DEFAULT_TRYON_3D_TRANSFORM.rotation.x,
      y: Number.isFinite(t?.rotation?.y) ? Number(t!.rotation!.y) : DEFAULT_TRYON_3D_TRANSFORM.rotation.y,
      z: Number.isFinite(t?.rotation?.z) ? Number(t!.rotation!.z) : DEFAULT_TRYON_3D_TRANSFORM.rotation.z,
    },
    scale: {
      x: Number.isFinite(t?.scale?.x) && Number(t!.scale!.x) > 0 ? Number(t!.scale!.x) : 1,
      y: Number.isFinite(t?.scale?.y) && Number(t!.scale!.y) > 0 ? Number(t!.scale!.y) : 1,
      z: Number.isFinite(t?.scale?.z) && Number(t!.scale!.z) > 0 ? Number(t!.scale!.z) : 1,
    },
    uniformScale:
      Number.isFinite(t?.uniformScale) && Number(t!.uniformScale) > 0 ? Number(t!.uniformScale) : 1,
    fitOffset: Number.isFinite(t?.fitOffset) ? Number(t!.fitOffset) : 0,
  };
}

export function getTryOnCategoryLabelBn(category: TryOn3DCategory): string {
  switch (category) {
    case 'avatar':
      return 'অ্যাভাটার';
    case 'panjabi':
      return 'পাঞ্জাবি';
    case 'pajama':
      return 'পায়জামা';
    case 'three_piece':
      return 'থ্রি-পিস';
    case 'salwar':
      return 'সালোয়ার';
    case 'kamiz':
      return 'কামিজ';
    case 'orna':
      return 'ওড়না';
    case 'shoes':
      return 'জুতা';
    case 'watch':
      return 'ঘড়ি';
    case 'glasses':
      return 'চশমা';
    case 'accessories':
      return 'Accessories';
  }
}

export function getTryOnGenderLabelBn(gender: TryOn3DGender): string {
  switch (gender) {
    case 'male':
      return 'পুরুষ';
    case 'female':
      return 'মহিলা';
    case 'unisex':
      return 'উভয় (Unisex)';
  }
}

export function isValidExternalModelUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function inferGenderFromCategory(category: TryOn3DCategory): TryOn3DGender {
  if (
    category === 'three_piece' ||
    category === 'salwar' ||
    category === 'kamiz' ||
    category === 'orna'
  ) {
    return 'female';
  }
  return 'male';
}

export function sanitizeTryOn3DAsset(raw: Partial<TryOn3DAsset> & { id: string }): TryOn3DAsset {
  const validCategories: TryOn3DCategory[] = [
    'avatar',
    'panjabi',
    'pajama',
    'three_piece',
    'salwar',
    'kamiz',
    'orna',
    'shoes',
    'watch',
    'glasses',
    'accessories',
  ];
  const category = validCategories.includes(raw.category as TryOn3DCategory)
    ? (raw.category as TryOn3DCategory)
    : 'panjabi';
  const validGenders: TryOn3DGender[] = ['male', 'female', 'unisex'];
  const gender: TryOn3DGender = validGenders.includes(raw.gender as TryOn3DGender)
    ? (raw.gender as TryOn3DGender)
    : inferGenderFromCategory(category);
  return {
    id: raw.id,
    name: String(raw.name || '3D Model').slice(0, 120),
    gender,
    category,
    storageMode:
      raw.storageMode === 'firestore_chunked' || raw.storageMode === 'url'
        ? raw.storageMode
        : 'indexeddb',
    externalUrl: raw.externalUrl ? String(raw.externalUrl).slice(0, 1000) : undefined,
    fileName: String(raw.fileName || 'model.glb').slice(0, 160),
    fileSizeBytes: Math.max(0, Number(raw.fileSizeBytes) || 0),
    chunkCount:
      typeof raw.chunkCount === 'number' && raw.chunkCount > 0
        ? Math.floor(raw.chunkCount)
        : undefined,
    mimeType: String(raw.mimeType || 'model/gltf-binary').slice(0, 80),
    linkedProductId: raw.linkedProductId ? String(raw.linkedProductId).slice(0, 128) : undefined,
    colorTint: raw.colorTint ? String(raw.colorTint).slice(0, 32) : undefined,
    isDefaultAvatar: raw.isDefaultAvatar === true,
    transform: cloneTransform(raw.transform),
    compatibility: raw.compatibility,
    active: raw.active !== false,
    sortOrder: Number.isFinite(raw.sortOrder) ? Number(raw.sortOrder) : 0,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    updatedByUid: raw.updatedByUid || '',
  };
}
