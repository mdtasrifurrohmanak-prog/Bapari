import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AdminAuditLog,
  Product,
  ProductCost,
  PurchaseCategory,
  PurchaseDocumentChunk,
  PurchaseDocumentMeta,
  PurchaseDocumentType,
  PurchaseEntry,
  PurchaseExpenseItem,
  PurchaseExpenseType,
  PurchaseLineItem,
  PurchaseOverheadAllocationMode,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import { getDhakaDateString } from '../utils/dhakaTime';
import { roundMoney } from '../utils/money';
import {
  base64ToBlob,
  buildDefaultCategoryObjects,
  buildDefaultExpenseTypeObjects,
  calculatePurchaseTotals,
  computeWeightedAverageCost,
  formatPurchaseSummaryText,
  prepareDocumentForPrivateStorage,
  slugifyCategoryName,
} from '../utils/purchases';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function logPurchaseAudit(
  action: AdminAuditLog['action'],
  summary: string,
  count: number,
  actor: UserRoleProfile
): void {
  const id = `aud_${generateId()}`;
  const entry: AdminAuditLog = {
    id,
    action,
    summary: summary.slice(0, 300),
    count,
    actorUid: actor.uid,
    actorName: actor.displayName.slice(0, 120),
    createdAt: new Date().toISOString(),
  };
  setDoc(doc(db, 'adminAuditLogs', id), entry).catch((e) =>
    console.warn('Non-blocking purchase audit log error:', e)
  );
}

// ---------------------------------------------------------------------------
// Subscriptions (STRICTLY Owner-Only)
// ---------------------------------------------------------------------------

export function subscribePurchaseCategories(
  onData: (list: PurchaseCategory[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'purchaseCategories'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PurchaseCategory)
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name, 'bn'));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'purchaseCategories');
    }
  );
}

export function subscribePurchaseExpenseTypes(
  onData: (list: PurchaseExpenseType[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'purchaseExpenseTypes'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PurchaseExpenseType)
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name, 'bn'));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'purchaseExpenseTypes');
    }
  );
}

export function subscribePurchases(
  onData: (list: PurchaseEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'purchases'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PurchaseEntry)
        .sort((a, b) => {
          const cmp = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
          if (cmp !== 0) return cmp;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'purchases');
    }
  );
}

export function subscribePurchaseDocumentsForPurchase(
  purchaseId: string,
  onData: (list: PurchaseDocumentMeta[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'purchaseDocuments'),
    where('purchaseId', '==', purchaseId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PurchaseDocumentMeta)
        .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, `purchaseDocuments?purchaseId=${purchaseId}`);
    }
  );
}

export function subscribeOrphanedPurchaseDocuments(
  onData: (list: PurchaseDocumentMeta[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'purchaseDocuments'),
    where('isOrphaned', '==', true),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PurchaseDocumentMeta)
        .sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Orphaned purchase docs read warning:', err);
    }
  );
}

// ---------------------------------------------------------------------------
// One-Time Default Setup (Idempotent, Owner-Only)
// ---------------------------------------------------------------------------

export async function ensureDefaultPurchaseCatalog(actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') return;
  try {
    const [catsSnap, expsSnap] = await Promise.all([
      getDocs(query(collection(db, 'purchaseCategories'), limit(1))),
      getDocs(query(collection(db, 'purchaseExpenseTypes'), limit(1))),
    ]);

    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    let hasWrites = false;

    if (catsSnap.empty) {
      for (const cat of buildDefaultCategoryObjects(nowIso)) {
        batch.set(doc(db, 'purchaseCategories', cat.id), cat);
      }
      hasWrites = true;
    }

    if (expsSnap.empty) {
      for (const exp of buildDefaultExpenseTypeObjects(nowIso)) {
        batch.set(doc(db, 'purchaseExpenseTypes', exp.id), exp);
      }
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Default purchase catalog seed skipped:', err);
  }
}

// ---------------------------------------------------------------------------
// Category CRUD (Owner-Only)
// ---------------------------------------------------------------------------

export async function savePurchaseCategory(input: {
  id?: string;
  name: string;
  defaultUnitLabel: string;
  sortOrder?: number;
  existing?: PurchaseCategory;
  actor: UserRoleProfile;
}): Promise<PurchaseCategory> {
  if (input.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্যাটাগরি পরিবর্তন করতে পারবেন।');
  }
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('ক্যাটাগরির নাম লিখুন।');
  const unitLabel = (input.defaultUnitLabel.trim() || 'পিস').slice(0, 24);
  const nowIso = new Date().toISOString();
  const id = input.id || `cat_${generateId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const docData: PurchaseCategory = stripUndefined({
    id,
    name,
    slug: input.existing?.slug || slugifyCategoryName(name),
    defaultUnitLabel: unitLabel,
    sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : input.existing?.sortOrder ?? 50,
    isDefault: input.existing?.isDefault ?? false,
    createdAt: input.existing?.createdAt || nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, 'purchaseCategories', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, input.existing ? OperationType.UPDATE : OperationType.CREATE, `purchaseCategories/${id}`);
  }
}

export async function deletePurchaseCategory(
  categoryId: string,
  purchases: PurchaseEntry[],
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্যাটাগরি মুছে ফেলতে পারবেন।');
  }
  const usedCount = purchases.filter(
    (p) => p.categoryId === categoryId || p.items?.some((it) => it.categoryId === categoryId)
  ).length;
  if (usedCount > 0) {
    throw new Error(`এই ক্যাটাগরিতে ${usedCount}টি ক্রয় এন্ট্রি আছে। আগে সেগুলোর ক্যাটাগরি পরিবর্তন করুন।`);
  }
  try {
    await deleteDoc(doc(db, 'purchaseCategories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchaseCategories/${categoryId}`);
  }
}

// ---------------------------------------------------------------------------
// Expense Type CRUD (Owner-Only)
// ---------------------------------------------------------------------------

export async function savePurchaseExpenseType(input: {
  id?: string;
  name: string;
  sortOrder?: number;
  existing?: PurchaseExpenseType;
  actor: UserRoleProfile;
}): Promise<PurchaseExpenseType> {
  if (input.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) খরচের ধরন পরিবর্তন করতে পারবেন।');
  }
  const name = input.name.trim().slice(0, 100);
  if (!name) throw new Error('খরচের ধরনের নাম লিখুন।');
  const nowIso = new Date().toISOString();
  const id = input.id || `exp_${generateId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const docData: PurchaseExpenseType = stripUndefined({
    id,
    name,
    sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : input.existing?.sortOrder ?? 50,
    isDefault: input.existing?.isDefault ?? false,
    createdAt: input.existing?.createdAt || nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, 'purchaseExpenseTypes', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, input.existing ? OperationType.UPDATE : OperationType.CREATE, `purchaseExpenseTypes/${id}`);
  }
}

export async function deletePurchaseExpenseType(
  typeId: string,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) খরচের ধরন মুছে ফেলতে পারবেন।');
  }
  try {
    await deleteDoc(doc(db, 'purchaseExpenseTypes', typeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchaseExpenseTypes/${typeId}`);
  }
}

// ---------------------------------------------------------------------------
// Purchase Entry CRUD (Owner-Only, NO File Blobs Stored Here)
// ---------------------------------------------------------------------------

export async function savePurchaseEntry(input: {
  existing?: PurchaseEntry;
  purchaseDate: string;
  categoryId: string;
  categoryName: string;
  items: Array<
    Pick<
      PurchaseLineItem,
      | 'id'
      | 'productName'
      | 'categoryId'
      | 'categoryName'
      | 'quantity'
      | 'unitLabel'
      | 'unitPrice'
      | 'manualOverhead'
      | 'linkedProductId'
      | 'linkedProductCode'
      | 'linkedStockSynced'
      | 'syncedAt'
      | 'syncedQty'
      | 'syncedCostMethod'
    >
  >;
  expenses: PurchaseExpenseItem[];
  overheadAllocationMode: PurchaseOverheadAllocationMode;
  supplierName: string;
  supplierPhone?: string;
  memoNumber?: string;
  note?: string;
  actor: UserRoleProfile;
}): Promise<PurchaseEntry> {
  if (input.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) মাল ক্রয়ের হিসাব সংরক্ষণ করতে পারবেন।');
  }
  const purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)
    ? input.purchaseDate
    : getDhakaDateString();

  const validItems = input.items.filter((it) => it.productName.trim() && Number(it.quantity) > 0);
  if (validItems.length === 0) {
    throw new Error('অন্তত একটি পণ্যের নাম এবং সঠিক পরিমাণ লিখুন।');
  }

  const cleanExpenses = input.expenses
    .filter((ex) => ex.typeName.trim() && Number(ex.amount) > 0)
    .map((ex) =>
      stripUndefined({
        id: ex.id || `ex_${generateId().slice(0, 12)}`,
        typeId: ex.typeId || 'exp_other',
        typeName: ex.typeName.trim().slice(0, 100),
        amount: roundMoney(Number(ex.amount)),
        note: ex.note?.trim().slice(0, 200) || undefined,
      })
    );

  const calc = calculatePurchaseTotals({
    items: validItems.map((it) => ({
      ...it,
      productName: it.productName.trim().slice(0, 160),
      categoryId: it.categoryId || input.categoryId,
      categoryName: (it.categoryName || input.categoryName).slice(0, 80),
      unitLabel: (it.unitLabel || 'পিস').slice(0, 24),
    })),
    expenses: cleanExpenses,
    allocationMode: input.overheadAllocationMode,
  });

  if (calc.totalQuantity <= 0) {
    throw new Error('পণ্যের মোট পরিমাণ ০-এর বেশি হতে হবে।');
  }

  const nowIso = new Date().toISOString();
  const id = input.existing?.id || `pur_${generateId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const summaryProductName =
    calc.items.length === 1
      ? calc.items[0].productName
      : `${calc.items[0].productName} + আরও ${calc.items.length - 1}টি`;
  const primaryUnitLabel = calc.items.length === 1 ? calc.items[0].unitLabel : 'পিস/জোড়া';

  // Preserve exact documentCount from existing record so edits never wipe doc count
  const docCount = input.existing?.documentCount ?? 0;

  const entry: PurchaseEntry = stripUndefined({
    id,
    purchaseDate,
    categoryId: input.categoryId,
    categoryName: input.categoryName.trim().slice(0, 80),
    productName: summaryProductName.slice(0, 200),
    quantity: calc.totalQuantity,
    unitLabel: primaryUnitLabel.slice(0, 24),
    unitPurchasePrice: calc.weightedUnitPurchasePrice,
    itemsSubtotal: calc.itemsSubtotal,
    items: calc.items,
    expenses: cleanExpenses,
    overheadAllocationMode: input.overheadAllocationMode,
    totalExtraExpenses: calc.totalExtraExpenses,
    grandTotalCost: calc.grandTotalCost,
    effectiveUnitCost: calc.effectiveUnitCost,
    supplierName: (input.supplierName.trim() || 'উল্লেখ নেই').slice(0, 160),
    supplierPhone: input.supplierPhone?.trim().slice(0, 40) || undefined,
    memoNumber: input.memoNumber?.trim().slice(0, 80) || undefined,
    note: input.note?.trim().slice(0, 600) || undefined,
    documentCount: docCount,
    stockSyncStatus: calc.stockSyncStatus,
    createdByUid: input.existing?.createdByUid || input.actor.uid,
    createdByName: (input.existing?.createdByName || input.actor.displayName).slice(0, 120),
    createdAt: input.existing?.createdAt || nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, 'purchases', id), entry);
    return entry;
  } catch (err) {
    handleFirestoreError(err, input.existing ? OperationType.UPDATE : OperationType.CREATE, `purchases/${id}`);
  }
}

export async function deletePurchaseEntry(params: {
  purchase: PurchaseEntry;
  documentAction: 'keep' | 'delete_docs';
  actor: UserRoleProfile;
}): Promise<{ keptDocs: number; deletedDocs: number }> {
  if (params.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্রয় এন্ট্রি মুছে ফেলতে পারবেন।');
  }

  const docsQuery = query(
    collection(db, 'purchaseDocuments'),
    where('purchaseId', '==', params.purchase.id),
    limit(100)
  );
  const docsSnap = await getDocs(docsQuery);
  const nowIso = new Date().toISOString();
  const summary = formatPurchaseSummaryText(params.purchase).slice(0, 200);

  let keptDocs = 0;
  let deletedDocs = 0;

  try {
    if (params.documentAction === 'keep') {
      const batch = writeBatch(db);
      for (const docSnap of docsSnap.docs) {
        batch.update(docSnap.ref, {
          purchaseId: '',
          isOrphaned: true,
          parentPurchaseSummary: summary,
          updatedAt: nowIso,
        });
        keptDocs += 1;
      }
      batch.delete(doc(db, 'purchases', params.purchase.id));
      await batch.commit();
    } else {
      // Delete chunks first for every linked document, then delete doc metadata + purchase
      for (const docSnap of docsSnap.docs) {
        const meta = docSnap.data() as PurchaseDocumentMeta;
        const chunksSnap = await getDocs(
          query(collection(db, 'purchaseDocuments', meta.id, 'chunks'), limit(20))
        );
        const docBatch = writeBatch(db);
        for (const chunkSnap of chunksSnap.docs) {
          docBatch.delete(chunkSnap.ref);
        }
        docBatch.delete(docSnap.ref);
        await docBatch.commit();
        deletedDocs += 1;
      }
      await deleteDoc(doc(db, 'purchases', params.purchase.id));
    }

    logPurchaseAudit(
      'purchase_deleted',
      `ক্রয় মুছে ফেলা হয়েছে: ${summary} (${params.documentAction === 'keep' ? `ডকুমেন্ট সংরক্ষিত: ${keptDocs}টি` : `ডকুমেন্টসহ মুছে ফেলা: ${deletedDocs}টি`})`,
      1,
      params.actor
    );

    return { keptDocs, deletedDocs };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchases/${params.purchase.id}`);
  }
}

// ---------------------------------------------------------------------------
// Private Chunked Document Storage (Owner-Only, ZERO Public URLs!)
// ---------------------------------------------------------------------------

export async function uploadPurchaseDocument(params: {
  purchaseId: string;
  file: File;
  name: string;
  docType: PurchaseDocumentType;
  docNumber?: string;
  actor: UserRoleProfile;
}): Promise<PurchaseDocumentMeta> {
  if (params.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ডকুমেন্ট আপলোড করতে পারবেন।');
  }

  const prepared = await prepareDocumentForPrivateStorage(params.file);
  const docId = `pdoc_${generateId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const nowIso = new Date().toISOString();
  const cleanName = (params.name.trim() || prepared.originalFileName || 'ডকুমেন্ট').slice(0, 160);
  const cleanDocNumber = (params.docNumber?.trim() || '').slice(0, 100);

  const meta: PurchaseDocumentMeta = {
    id: docId,
    purchaseId: params.purchaseId,
    isOrphaned: false,
    name: cleanName,
    docType: params.docType,
    docNumber: cleanDocNumber,
    mimeType: prepared.mimeType,
    originalFileName: prepared.originalFileName.slice(0, 160),
    fileSizeBytes: prepared.fileSizeBytes,
    chunkCount: prepared.chunks.length,
    uploadedAt: nowIso,
    uploadedByUid: params.actor.uid,
    uploadedByName: params.actor.displayName.slice(0, 120),
    updatedAt: nowIso,
  };

  try {
    // Write chunks and metadata in batches (always well under Firestore 500-op limit)
    const batch = writeBatch(db);
    batch.set(doc(db, 'purchaseDocuments', docId), meta);
    prepared.chunks.forEach((chunkData, idx) => {
      const chunkDoc: PurchaseDocumentChunk = { index: idx, data: chunkData };
      batch.set(doc(db, 'purchaseDocuments', docId, 'chunks', String(idx)), chunkDoc);
    });
    if (params.purchaseId) {
      batch.update(doc(db, 'purchases', params.purchaseId), {
        documentCount: increment(1),
        updatedAt: nowIso,
      });
    }
    await batch.commit();
    return meta;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `purchaseDocuments/${docId}`);
  }
}

export async function updatePurchaseDocumentMeta(params: {
  documentMeta: PurchaseDocumentMeta;
  name: string;
  docType: PurchaseDocumentType;
  docNumber: string;
  actor: UserRoleProfile;
}): Promise<void> {
  if (params.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ডকুমেন্টের তথ্য পরিবর্তন করতে পারবেন।');
  }
  const cleanName = params.name.trim().slice(0, 160);
  if (!cleanName) throw new Error('ডকুমেন্টের নাম লিখুন।');
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'purchaseDocuments', params.documentMeta.id), {
      name: cleanName,
      docType: params.docType,
      docNumber: params.docNumber.trim().slice(0, 100),
      updatedAt: nowIso,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchaseDocuments/${params.documentMeta.id}`);
  }
}

export async function deletePurchaseDocument(params: {
  documentMeta: PurchaseDocumentMeta;
  actor: UserRoleProfile;
}): Promise<void> {
  if (params.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ডকুমেন্ট মুছে ফেলতে পারবেন।');
  }
  const nowIso = new Date().toISOString();
  try {
    const chunksSnap = await getDocs(
      query(collection(db, 'purchaseDocuments', params.documentMeta.id, 'chunks'), limit(20))
    );
    const batch = writeBatch(db);
    for (const c of chunksSnap.docs) {
      batch.delete(c.ref);
    }
    batch.delete(doc(db, 'purchaseDocuments', params.documentMeta.id));
    await batch.commit();

    // Update parent purchase documentCount safely without touching financial fields
    if (params.documentMeta.purchaseId) {
      const parentRef = doc(db, 'purchases', params.documentMeta.purchaseId);
      const parentSnap = await getDoc(parentRef);
      if (parentSnap.exists()) {
        const currentCount = Number((parentSnap.data() as PurchaseEntry).documentCount || 0);
        await updateDoc(parentRef, {
          documentCount: Math.max(0, currentCount - 1),
          updatedAt: nowIso,
        });
      }
    }

    logPurchaseAudit(
      'purchase_doc_deleted',
      `ক্রয় ডকুমেন্ট মুছে ফেলা হয়েছে: ${params.documentMeta.name} (${params.documentMeta.docNumber || 'নম্বর নেই'})`,
      1,
      params.actor
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchaseDocuments/${params.documentMeta.id}`);
  }
}

/**
 * Downloads private file chunks directly from Firestore (Owner auth required)
 * and reassembles them into an in-memory Blob. Zero public URLs ever exist!
 */
export async function fetchPurchaseDocumentBlob(meta: PurchaseDocumentMeta): Promise<Blob> {
  try {
    const chunksSnap = await getDocs(
      query(collection(db, 'purchaseDocuments', meta.id, 'chunks'), limit(20))
    );
    if (chunksSnap.empty) {
      throw new Error('ডকুমেন্টের ফাইল ডাটা পাওয়া যায়নি।');
    }
    const ordered = chunksSnap.docs
      .map((d) => d.data() as PurchaseDocumentChunk)
      .sort((a, b) => a.index - b.index);
    const fullBase64 = ordered.map((c) => c.data).join('');
    return base64ToBlob(fullBase64, meta.mimeType || 'application/octet-stream');
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `purchaseDocuments/${meta.id}/chunks`);
  }
}

// ---------------------------------------------------------------------------
// Transactional Inventory & Effective Cost Sync (Prevents Double-Add!)
// ---------------------------------------------------------------------------

export async function syncPurchaseLineItemToInventory(params: {
  purchaseId: string;
  lineItemId: string;
  targetProductId: string;
  costUpdateMode: 'weighted_average' | 'latest_effective' | 'keep_existing';
  actor: UserRoleProfile;
}): Promise<{ newStock: number; newPurchaseCost: number }> {
  if (params.actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) ক্রয় থেকে ইনভেন্টরি স্টক আপডেট করতে পারবেন।');
  }

  const purchaseRef = doc(db, 'purchases', params.purchaseId);
  const productRef = doc(db, 'products', params.targetProductId);
  const costRef = doc(db, 'productCosts', params.targetProductId);
  const movementId = `mov_${generateId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const movementRef = doc(db, 'stockMovements', movementId);
  const nowIso = new Date().toISOString();

  try {
    const result = await runTransaction(db, async (tx) => {
      const [purchaseSnap, productSnap, costSnap] = await Promise.all([
        tx.get(purchaseRef),
        tx.get(productRef),
        tx.get(costRef),
      ]);

      if (!purchaseSnap.exists()) {
        throw new Error('ক্রয় এন্ট্রিটি খুঁজে পাওয়া যায়নি।');
      }
      if (!productSnap.exists()) {
        throw new Error('নির্বাচিত পণ্যটি ইনভেন্টরিতে খুঁজে পাওয়া যায়নি।');
      }

      const purchase = purchaseSnap.data() as PurchaseEntry;
      const product = productSnap.data() as Product;
      const existingCost = costSnap.exists() ? (costSnap.data() as ProductCost) : null;

      const idx = (purchase.items || []).findIndex((it) => it.id === params.lineItemId);
      if (idx < 0) {
        throw new Error('নির্বাচিত ক্রয় আইটেমটি পাওয়া যায়নি।');
      }
      const lineItem = purchase.items[idx];
      if (lineItem.linkedStockSynced) {
        throw new Error('এই আইটেমটি আগেই ইনভেন্টরির স্টকে যোগ করা হয়েছে (ডাবল এন্ট্রি রোধ করা হয়েছে)।');
      }

      const addedQty = Math.max(0, Number(lineItem.quantity) || 0);
      if (addedQty <= 0) {
        throw new Error('যোগ করার মতো সঠিক পরিমাণ নেই।');
      }

      const previousStock = Math.max(0, Number(product.stockQuantity) || 0);
      const newStock = previousStock + addedQty;
      const currentCost = Math.max(0, Number(existingCost?.purchaseCost) || 0);
      const effectiveUnitCost = Math.max(0, roundMoney(Number(lineItem.effectiveUnitCost) || Number(lineItem.unitPrice) || 0));

      let newPurchaseCost = currentCost;
      if (params.costUpdateMode === 'latest_effective') {
        newPurchaseCost = effectiveUnitCost;
      } else if (params.costUpdateMode === 'weighted_average') {
        newPurchaseCost = computeWeightedAverageCost({
          currentStock: previousStock,
          currentUnitCost: currentCost,
          addedQty,
          addedEffectiveUnitCost: effectiveUnitCost,
        });
      }

      // 1. Update Product Stock (Never changes selling price or old sales!)
      tx.update(productRef, {
        stockQuantity: newStock,
        updatedAt: nowIso,
      });

      // 2. Update Private Product Purchase Cost (if selected)
      if (params.costUpdateMode !== 'keep_existing') {
        const nextCostDoc: ProductCost = {
          productId: product.id,
          productCode: product.code,
          productName: product.name,
          purchaseCost: newPurchaseCost,
          supplierName: (purchase.supplierName || existingCost?.supplierName || '').slice(0, 120),
          updatedByUid: params.actor.uid,
          updatedAt: nowIso,
        };
        tx.set(costRef, nextCostDoc);
      }

      // 3. Immutable Stock Movement Audit Record
      const movement: StockMovement = stripUndefined({
        id: movementId,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        mainCategory: product.mainCategory,
        type: 'restock',
        quantityDelta: addedQty,
        previousStock,
        newStock,
        note: `ক্রয় এন্ট্রি (${purchase.purchaseDate}${purchase.memoNumber ? `, মেমো: ${purchase.memoNumber}` : ''}) থেকে স্টক যোগ · প্রকৃত খরচ ৳${effectiveUnitCost}/${lineItem.unitLabel}`.slice(0, 300),
        createdByUid: params.actor.uid,
        createdByName: params.actor.displayName.slice(0, 120),
        createdAt: nowIso,
      });
      tx.set(movementRef, movement);

      // 4. Mark Purchase Line Item as Synced (Prevents Double-Add!)
      const nextItems = purchase.items.map((it, i) =>
        i === idx
          ? stripUndefined({
              ...it,
              linkedProductId: product.id,
              linkedProductCode: product.code,
              linkedStockSynced: true,
              syncedAt: nowIso,
              syncedQty: addedQty,
              syncedCostMethod: params.costUpdateMode,
            })
          : it
      );
      const syncedCount = nextItems.filter((it) => it.linkedStockSynced).length;
      const stockSyncStatus: PurchaseEntry['stockSyncStatus'] =
        syncedCount >= nextItems.length ? 'synced' : 'partial';

      tx.update(purchaseRef, {
        items: nextItems,
        stockSyncStatus,
        updatedAt: nowIso,
      });

      return { newStock, newPurchaseCost, productName: product.name, addedQty };
    });

    logPurchaseAudit(
      'purchase_stock_synced',
      `${result.productName}-এ ${result.addedQty}টি স্টক যোগ হয়েছে (নতুন স্টক: ${result.newStock})`,
      result.addedQty,
      params.actor
    );

    return { newStock: result.newStock, newPurchaseCost: result.newPurchaseCost };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('আগেই') || err.message.includes('খুঁজে'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${params.purchaseId}`);
  }
}
