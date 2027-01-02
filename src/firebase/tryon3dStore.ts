import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import type {
  TryOn3DAsset,
  TryOn3DCategory,
  TryOn3DCompatibilityReport,
  TryOn3DGender,
  TryOn3DTransform,
} from '../types/tryon3d';
import {
  TRYON_MAX_CLOUD_BYTES,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  cloneTransform,
  deleteLocal3DModelBuffer,
  getLocal3DModelBuffer,
  sanitizeTryOn3DAsset,
  saveLocal3DModelBuffer,
  splitBase64IntoChunks,
} from '../utils/tryon3dAssets';
import { generateId } from '../utils/security';

const COLLECTION = 'tryon3dAssets';
const CHUNKS_SUB = 'chunks';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out = {} as T;
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

export function subscribeTryOn3DAssets(
  onData: (assets: TryOn3DAsset[]) => void,
  onError?: (msg: string) => void
): Unsubscribe {
  const q = query(collection(db, COLLECTION), orderBy('sortOrder', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      const list: TryOn3DAsset[] = [];
      snap.forEach((d) => {
        const raw = d.data() as Partial<TryOn3DAsset>;
        list.push(sanitizeTryOn3DAsset({ ...raw, id: d.id }));
      });
      onData(list);
    },
    () => {
      onError?.('3D অ্যাসেট তালিকা লোড করা যায়নি।');
      onData([]);
    }
  );
}

export interface SaveTryOn3DAssetInput {
  id?: string;
  name: string;
  gender: TryOn3DGender;
  category: TryOn3DCategory;
  file?: File;
  fileBuffer?: ArrayBuffer;
  externalUrl?: string;
  linkedProductId?: string;
  colorTint?: string;
  isDefaultAvatar?: boolean;
  transform?: TryOn3DTransform;
  compatibility?: TryOn3DCompatibilityReport;
  active?: boolean;
  sortOrder?: number;
  updatedByUid: string;
}

export async function saveTryOn3DAsset(
  input: SaveTryOn3DAssetInput,
  existing?: TryOn3DAsset,
  allAssets: TryOn3DAsset[] = []
): Promise<{ asset: TryOn3DAsset; cloudSynced: boolean; note: string }> {
  const nowIso = new Date().toISOString();
  const assetId = input.id || existing?.id || `t3d_${generateId()}`;
  const cleanName = input.name.trim().slice(0, 120) || existing?.name || '3D Model';
  const cleanTransform = cloneTransform(input.transform ?? existing?.transform);

  let storageMode = existing?.storageMode ?? 'indexeddb';
  let fileName = existing?.fileName ?? 'model.glb';
  let fileSizeBytes = existing?.fileSizeBytes ?? 0;
  let mimeType = existing?.mimeType ?? 'model/gltf-binary';
  let chunkCount = existing?.chunkCount;
  let externalUrl = input.externalUrl !== undefined ? input.externalUrl.trim() || undefined : existing?.externalUrl;
  let cloudSynced = true;
  let note = '3D মডেল সফলভাবে সংরক্ষিত হয়েছে।';

  let bufferToUpload: ArrayBuffer | null = null;

  if (input.file || input.fileBuffer) {
    bufferToUpload = input.fileBuffer ?? (await input.file!.arrayBuffer());
    fileName = (input.file?.name || fileName).slice(0, 160);
    fileSizeBytes = bufferToUpload.byteLength;
    mimeType = fileName.toLowerCase().endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary';
    externalUrl = undefined;

    // Always cache locally in IndexedDB for instant loading
    await saveLocal3DModelBuffer({
      assetId,
      buffer: bufferToUpload,
      fileName,
      mimeType,
    });

    if (fileSizeBytes <= TRYON_MAX_CLOUD_BYTES) {
      const b64 = arrayBufferToBase64(bufferToUpload);
      const chunks = splitBase64IntoChunks(b64);
      storageMode = 'firestore_chunked';
      chunkCount = chunks.length;

      // Clear previous chunks if replacing
      await deleteAssetChunks(assetId);
      const chunkBatch = writeBatch(db);
      chunks.forEach((data, idx) => {
        chunkBatch.set(doc(db, COLLECTION, assetId, CHUNKS_SUB, String(idx)), {
          index: idx,
          data,
          updatedAt: nowIso,
        });
      });
      await chunkBatch.commit();
      note = '3D মডেল সফলভাবে ক্লাউডে (Firebase Spark Free) সিঙ্ক হয়েছে!';
    } else {
      storageMode = 'indexeddb';
      chunkCount = undefined;
      cloudSynced = false;
      await deleteAssetChunks(assetId);
      note =
        'ফাইলটি ২.৪ MB-এর বড় হওয়ায় এই ব্রাউজারে (IndexedDB) সংরক্ষিত হয়েছে। সব ডিভাইসে দেখাতে ২.৪ MB-এর নিচে compress করুন বা External GLB URL দিন।';
    }
  } else if (externalUrl) {
    storageMode = 'url';
    fileName = externalUrl.split('/').pop()?.split('?')[0]?.slice(0, 160) || 'external-model.glb';
    chunkCount = undefined;
    note = 'External GLB/GLTF URL সফলভাবে সংরক্ষিত হয়েছে!';
  }

  const asset: TryOn3DAsset = sanitizeTryOn3DAsset({
    id: assetId,
    name: cleanName,
    gender: input.gender,
    category: input.category,
    storageMode,
    externalUrl,
    fileName,
    fileSizeBytes,
    chunkCount,
    mimeType,
    linkedProductId:
      input.linkedProductId !== undefined
        ? input.linkedProductId.trim() || undefined
        : existing?.linkedProductId,
    colorTint: input.colorTint !== undefined ? input.colorTint.trim() || undefined : existing?.colorTint,
    isDefaultAvatar:
      input.category === 'avatar'
        ? input.isDefaultAvatar ?? existing?.isDefaultAvatar ?? false
        : false,
    transform: cleanTransform,
    compatibility: input.compatibility ?? existing?.compatibility,
    active: input.active ?? existing?.active ?? true,
    sortOrder: input.sortOrder ?? existing?.sortOrder ?? allAssets.length,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    updatedByUid: input.updatedByUid.slice(0, 128),
  });

  const batch = writeBatch(db);

  // Scope Default Avatar strictly per gender so Male & Female keep independent defaults
  if (asset.category === 'avatar' && asset.isDefaultAvatar) {
    for (const other of allAssets) {
      if (
        other.id !== asset.id &&
        other.category === 'avatar' &&
        other.gender === asset.gender &&
        other.isDefaultAvatar
      ) {
        batch.update(doc(db, COLLECTION, other.id), {
          isDefaultAvatar: false,
          updatedAt: nowIso,
          updatedByUid: input.updatedByUid.slice(0, 128),
        });
      }
    }
  }

  batch.set(doc(db, COLLECTION, asset.id), stripUndefined(asset as unknown as Record<string, unknown>));
  await batch.commit();

  return { asset, cloudSynced, note };
}

export async function setDefaultTryOnAvatar(
  avatarId: string,
  allAssets: TryOn3DAsset[],
  updatedByUid: string
): Promise<void> {
  const target = allAssets.find((a) => a.id === avatarId);
  if (!target || target.category !== 'avatar') return;
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  for (const asset of allAssets) {
    if (asset.category !== 'avatar' || asset.gender !== target.gender) continue;
    const shouldBeDefault = asset.id === avatarId;
    if (Boolean(asset.isDefaultAvatar) !== shouldBeDefault) {
      batch.update(doc(db, COLLECTION, asset.id), {
        isDefaultAvatar: shouldBeDefault,
        updatedAt: nowIso,
        updatedByUid: updatedByUid.slice(0, 128),
      });
    }
  }
  await batch.commit();
}

async function deleteAssetChunks(assetId: string): Promise<void> {
  try {
    const snap = await getDocs(collection(db, COLLECTION, assetId, CHUNKS_SUB));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch {
    // Non-fatal
  }
}

export async function deleteTryOn3DAsset(assetId: string): Promise<void> {
  await deleteAssetChunks(assetId);
  await deleteDoc(doc(db, COLLECTION, assetId));
  await deleteLocal3DModelBuffer(assetId);
}

/**
 * Loads the GLB/GLTF binary or URL for any TryOn3DAsset.
 * Checks fast local IndexedDB cache first, then Firestore chunks (Spark-Free cross-device sync),
 * then external HTTPS URL.
 */
export async function resolveTryOn3DAssetSource(
  asset: TryOn3DAsset
): Promise<{ type: 'buffer'; buffer: ArrayBuffer } | { type: 'url'; url: string } | null> {
  if (asset.storageMode === 'url' && asset.externalUrl) {
    return { type: 'url', url: asset.externalUrl };
  }

  // 1. Check fast local IndexedDB cache
  const local = await getLocal3DModelBuffer(asset.id);
  if (local && local.byteLength > 0) {
    return { type: 'buffer', buffer: local };
  }

  // 2. Fetch cross-device chunks from Firestore if stored as chunks
  if (asset.storageMode === 'firestore_chunked') {
    const snap = await getDocs(collection(db, COLLECTION, asset.id, CHUNKS_SUB));
    if (!snap.empty) {
      const sorted = snap.docs
        .map((d) => d.data() as { index?: number; data?: string })
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const b64 = sorted.map((c) => c.data ?? '').join('');
      if (b64) {
        const buffer = base64ToArrayBuffer(b64);
        // Warm local cache for instant subsequent visits
        void saveLocal3DModelBuffer({
          assetId: asset.id,
          buffer,
          fileName: asset.fileName,
          mimeType: asset.mimeType,
        });
        return { type: 'buffer', buffer };
      }
    }
  }

  return null;
}
