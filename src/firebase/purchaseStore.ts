import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
  increment,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  PurchaseDocType,
  PurchaseDocumentChunk,
  PurchaseDocumentMeta,
  PurchaseFormInput,
  PurchaseRecord,
  UserRoleProfile,
} from '../types/business';
import {
  computePurchaseTotals,
  preparePurchaseDocumentFile,
  reassembleChunksToBlob,
  sliceUtf8Bytes,
} from '../utils/purchases';
import { db, handleFirestoreError, OperationType } from './config';

function makePurchaseId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pur_${Date.now()}_${rand}`;
}

function makeDocId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pdoc_${Date.now()}_${rand}`;
}

function makeChunkId(index: number): string {
  return `c_${String(index).padStart(4, '0')}`;
}

export function subscribePurchases(
  onData: (purchases: PurchaseRecord[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(collection(db, 'purchases'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseRecord, 'id'>) }))
        .sort((a, b) => {
          const byDate = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
          if (byDate !== 0) return byDate;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
      onData(items);
    },
    (err) => {
      if (onError) {
        const msg = err instanceof Error ? err.message : 'ক্রয় হিসাব লোড করা যায়নি।';
        onError(msg);
      } else {
        handleFirestoreError(err, OperationType.LIST, 'purchases');
      }
    }
  );
}

export async function createPurchase(
  input: PurchaseFormInput,
  actor: UserRoleProfile
): Promise<PurchaseRecord> {
  const id = makePurchaseId();
  const nowIso = new Date().toISOString();
  const totals = computePurchaseTotals(input);

  const supplierName = sliceUtf8Bytes(input.supplierName.trim(), 240);
  const category = sliceUtf8Bytes(input.category.trim(), 120);
  const extraCostNote = sliceUtf8Bytes(input.extraCostNote.trim(), 600);
  const createdByName = sliceUtf8Bytes(actor.displayName || actor.email || 'মালিক', 120);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) {
    throw new Error('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
  }
  if (!supplierName) {
    throw new Error('দোকান বা সাপ্লায়ারের নাম লিখুন।');
  }
  if (!category) {
    throw new Error('পণ্যের ক্যাটাগরি নির্বাচন বা উল্লেখ করুন।');
  }
  if (totals.quantity <= 0) {
    throw new Error('মোট পিসের সংখ্যা কমপক্ষে ১ হতে হবে।');
  }

  const record: PurchaseRecord = {
    id,
    purchaseDate: input.purchaseDate,
    supplierName,
    category,
    quantity: totals.quantity,
    productCost: totals.productCost,
    parcelCost: totals.parcelCost,
    transportCost: totals.transportCost,
    foodCost: totals.foodCost,
    otherCost: totals.otherCost,
    otherExpensesTotal: totals.otherExpensesTotal,
    totalCost: totals.totalCost,
    costPerPiece: totals.costPerPiece,
    extraCostNote,
    documentCount: 0,
    createdByUid: actor.uid,
    createdByName,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'purchases', id), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `purchases/${id}`);
  }
}

export async function updatePurchase(
  purchaseId: string,
  input: PurchaseFormInput
): Promise<void> {
  const nowIso = new Date().toISOString();
  const totals = computePurchaseTotals(input);

  const supplierName = sliceUtf8Bytes(input.supplierName.trim(), 240);
  const category = sliceUtf8Bytes(input.category.trim(), 120);
  const extraCostNote = sliceUtf8Bytes(input.extraCostNote.trim(), 600);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) {
    throw new Error('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
  }
  if (!supplierName) {
    throw new Error('দোকান বা সাপ্লায়ারের নাম লিখুন।');
  }
  if (!category) {
    throw new Error('পণ্যের ক্যাটাগরি নির্বাচন বা উল্লেখ করুন।');
  }
  if (totals.quantity <= 0) {
    throw new Error('মোট পিসের সংখ্যা কমপক্ষে ১ হতে হবে।');
  }

  try {
    await updateDoc(doc(db, 'purchases', purchaseId), {
      purchaseDate: input.purchaseDate,
      supplierName,
      category,
      quantity: totals.quantity,
      productCost: totals.productCost,
      parcelCost: totals.parcelCost,
      transportCost: totals.transportCost,
      foodCost: totals.foodCost,
      otherCost: totals.otherCost,
      otherExpensesTotal: totals.otherExpensesTotal,
      totalCost: totals.totalCost,
      costPerPiece: totals.costPerPiece,
      extraCostNote,
      updatedAt: nowIso,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${purchaseId}`);
  }
}

export function subscribePurchaseDocuments(
  purchaseId: string,
  onData: (docs: PurchaseDocumentMeta[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(collection(db, 'purchases', purchaseId, 'documents'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseDocumentMeta, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err.message : 'ডকুমেন্ট তালিকা লোড করা যায়নি।');
      } else {
        handleFirestoreError(err, OperationType.LIST, `purchases/${purchaseId}/documents`);
      }
    }
  );
}

export async function uploadPurchaseDocument(params: {
  purchaseId: string;
  file: File;
  docType: PurchaseDocType;
  actor: UserRoleProfile;
  onProgress?: (percent: number) => void;
}): Promise<PurchaseDocumentMeta> {
  const { purchaseId, file, docType, actor, onProgress } = params;
  onProgress?.(10);

  const prepared = await preparePurchaseDocumentFile(file);
  const docId = makeDocId();
  const nowIso = new Date().toISOString();

  const meta: PurchaseDocumentMeta = {
    id: docId,
    purchaseId,
    fileName: prepared.safeFileName,
    mimeType: prepared.mimeType,
    docType,
    fileSize: prepared.fileSize,
    chunkCount: prepared.chunks.length,
    uploadedByUid: actor.uid,
    createdAt: nowIso,
  };

  try {
    // 1. Create document metadata first so chunk create rules pass parent exists() gate
    await setDoc(doc(db, 'purchases', purchaseId, 'documents', docId), meta);
    onProgress?.(30);

    // 2. Write base64 chunks sequentially (Spark-friendly, easy progress)
    const total = prepared.chunks.length;
    for (let i = 0; i < total; i += 1) {
      const chunkId = makeChunkId(i);
      const chunkDoc: PurchaseDocumentChunk = {
        id: chunkId,
        purchaseId,
        docId,
        chunkIndex: i,
        data: prepared.chunks[i],
        createdAt: nowIso,
      };
      await setDoc(
        doc(db, 'purchases', purchaseId, 'documents', docId, 'chunks', chunkId),
        chunkDoc
      );
      const pct = 30 + Math.round(((i + 1) / total) * 60);
      onProgress?.(pct);
    }

    // 3. Increment parent purchase documentCount
    await updateDoc(doc(db, 'purchases', purchaseId), {
      documentCount: increment(1),
      updatedAt: new Date().toISOString(),
    });
    onProgress?.(100);
    return meta;
  } catch (err) {
    // Clean up orphaned metadata/chunks best-effort on failure
    try {
      const chunkSnap = await getDocs(
        collection(db, 'purchases', purchaseId, 'documents', docId, 'chunks')
      );
      if (!chunkSnap.empty) {
        const batch = writeBatch(db);
        chunkSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'purchases', purchaseId, 'documents', docId));
    } catch {
      // Ignore cleanup errors
    }
    handleFirestoreError(err, OperationType.CREATE, `purchases/${purchaseId}/documents/${docId}`);
  }
}

export async function downloadPurchaseDocumentBlob(
  purchaseId: string,
  docMeta: PurchaseDocumentMeta
): Promise<Blob> {
  try {
    const q = query(
      collection(db, 'purchases', purchaseId, 'documents', docMeta.id, 'chunks'),
      orderBy('chunkIndex', 'asc'),
      limit(20)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      throw new Error('ডকুমেন্টের ডেটা পাওয়া যায়নি।');
    }
    const sorted = snap.docs
      .map((d) => d.data() as PurchaseDocumentChunk)
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    const chunkStrings = sorted.map((c) => c.data || '');
    return reassembleChunksToBlob(chunkStrings, docMeta.mimeType);
  } catch (err) {
    if (err instanceof Error && err.message === 'ডকুমেন্টের ডেটা পাওয়া যায়নি।') {
      throw err;
    }
    handleFirestoreError(
      err,
      OperationType.LIST,
      `purchases/${purchaseId}/documents/${docMeta.id}/chunks`
    );
  }
}

export async function deletePurchaseDocument(
  purchaseId: string,
  docId: string
): Promise<void> {
  try {
    const chunkSnap = await getDocs(
      collection(db, 'purchases', purchaseId, 'documents', docId, 'chunks')
    );
    if (!chunkSnap.empty) {
      const batch = writeBatch(db);
      chunkSnap.docs.forEach((c) => batch.delete(c.ref));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'purchases', purchaseId, 'documents', docId));

    // Recalculate accurate remaining document count
    const remainingSnap = await getDocs(
      query(collection(db, 'purchases', purchaseId, 'documents'), limit(100))
    );
    await updateDoc(doc(db, 'purchases', purchaseId), {
      documentCount: remainingSnap.size,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchases/${purchaseId}/documents/${docId}`);
  }
}

export async function deletePurchase(purchaseId: string): Promise<void> {
  try {
    const docsSnap = await getDocs(
      query(collection(db, 'purchases', purchaseId, 'documents'), limit(100))
    );

    for (const d of docsSnap.docs) {
      const chunkSnap = await getDocs(
        collection(db, 'purchases', purchaseId, 'documents', d.id, 'chunks')
      );
      if (!chunkSnap.empty) {
        const chunkBatch = writeBatch(db);
        chunkSnap.docs.forEach((c) => chunkBatch.delete(c.ref));
        await chunkBatch.commit();
      }
      await deleteDoc(d.ref);
    }

    await deleteDoc(doc(db, 'purchases', purchaseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchases/${purchaseId}`);
  }
}
