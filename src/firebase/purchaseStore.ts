import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  MainCategory,
  Product,
  PurchaseBatchItem,
  PurchaseDocType,
  PurchaseDocumentChunk,
  PurchaseDocumentMeta,
  PurchaseFormInput,
  PurchaseRecord,
  PurchaseReturnFormInput,
  PurchaseReturnRecord,
  RefundStatus,
  PaymentMethod,
  UserRoleProfile,
} from '../types/business';
import { inferMainCategory, isValidMainCategory } from '../utils/categories';
import { roundMoney } from '../utils/money';
import {
  aggregateStockDeltasByProductId,
  computeMultiProductBatchTotals,
  computePurchaseTotals,
  preparePurchaseDocumentFile,
  reassembleChunksToBlob,
  sliceUtf8Bytes,
} from '../utils/purchases';
import { restoreProductStock } from '../utils/variants';
import { db, handleFirestoreError, OperationType } from './config';

export function makePurchaseId(): string {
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

function sanitizeBatchItems(rawItems?: PurchaseBatchItem[]): PurchaseBatchItem[] | undefined {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return undefined;
  return rawItems.slice(0, 50).map((it, idx) => {
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    const unitCost = roundMoney(Math.max(0, Number(it.unitCost) || 0));
    const lineTotal = roundMoney(qty * unitCost);
    const cleaned: PurchaseBatchItem = {
      itemId: sliceUtf8Bytes((it.itemId || `bi_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_'), 64) || `bi_${idx + 1}`,
      productName: sliceUtf8Bytes((it.productName || 'পণ্য').trim(), 180) || 'পণ্য',
      isCustom: Boolean(it.isCustom),
      quantity: qty,
      unitCost,
      lineTotal,
    };
    if (it.productId?.trim()) cleaned.productId = sliceUtf8Bytes(it.productId.trim(), 128);
    if (it.productCode?.trim()) cleaned.productCode = sliceUtf8Bytes(it.productCode.trim(), 64);
    if (isValidMainCategory(it.mainCategory)) cleaned.mainCategory = it.mainCategory;
    if (it.category?.trim()) cleaned.category = sliceUtf8Bytes(it.category.trim(), 120);
    if (typeof it.sellingPrice === 'number' && Number.isFinite(it.sellingPrice) && it.sellingPrice >= 0) {
      cleaned.sellingPrice = roundMoney(it.sellingPrice);
    }
    if (typeof it.snapshotStock === 'number' && Number.isFinite(it.snapshotStock) && it.snapshotStock >= 0) {
      cleaned.snapshotStock = Math.floor(it.snapshotStock);
    }
    if (it.supplierName?.trim()) cleaned.supplierName = sliceUtf8Bytes(it.supplierName.trim(), 180);
    if (it.size?.trim()) cleaned.size = sliceUtf8Bytes(it.size.trim(), 64);
    if (it.color?.trim()) cleaned.color = sliceUtf8Bytes(it.color.trim(), 64);
    if (it.costSource === 'product_cost' || it.costSource === 'last_purchase' || it.costSource === 'manual') {
      cleaned.costSource = it.costSource;
    }
    return cleaned;
  });
}

function resolveMainCategoryField(input: { mainCategory?: MainCategory; category: string }): MainCategory {
  if (isValidMainCategory(input.mainCategory)) return input.mainCategory;
  const c = (input.category || '').trim().toLowerCase();
  if (c.includes('পাঞ্জাবি') || c.includes('panjabi')) return 'panjabi';
  if (c.includes('থ্রি') || c.includes('three')) return 'three-piece';
  return 'shoes';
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
  const sanitizedItems = sanitizeBatchItems(input.items);
  const itemsQty = sanitizedItems
    ? sanitizedItems.reduce((sum, it) => sum + it.quantity, 0)
    : input.quantity;
  const itemsProductCost = sanitizedItems
    ? roundMoney(sanitizedItems.reduce((sum, it) => sum + it.lineTotal, 0))
    : input.productCost;

  const totals = computePurchaseTotals({
    quantity: itemsQty,
    productCost: itemsProductCost,
    parcelCost: input.parcelCost,
    transportCost: input.transportCost,
    foodCost: input.foodCost,
    otherCost: input.otherCost,
  });

  const supplierName = sliceUtf8Bytes(input.supplierName.trim() || 'পাইকারি ক্রয়', 240);
  const category = sliceUtf8Bytes(input.category.trim(), 120);
  const mainCategory = resolveMainCategoryField(input);
  const extraCostNote = sliceUtf8Bytes(input.extraCostNote.trim(), 600);
  const createdByName = sliceUtf8Bytes(actor.displayName || actor.email || 'মালিক', 120);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) {
    throw new Error('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
  }
  if (!category) {
    throw new Error('পণ্যের ক্যাটাগরি নির্বাচন করুন।');
  }
  if (totals.quantity <= 0) {
    throw new Error('মোট পিসের সংখ্যা কমপক্ষে ১ হতে হবে।');
  }

  const record: PurchaseRecord = {
    id,
    purchaseDate: input.purchaseDate,
    supplierName,
    category,
    mainCategory,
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
    ...(sanitizedItems ? { items: sanitizedItems } : {}),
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

export interface MultiProductPurchaseSaveResult {
  purchase: PurchaseRecord;
  alreadySaved: boolean;
  updatedProductsCount: number;
}

/**
 * Atomically saves a multi-product purchase batch under ONE `purchases/{purchaseId}` record,
 * increments each selected product's `stockQuantity` inside the same Firestore transaction,
 * and writes immutable `stockMovements` audit entries (`type: 'restock'`).
 *
 * Guarantees:
 * - Idempotent: passing the same `purchaseId` on double-click/retry returns `alreadySaved: true`
 *   with ZERO duplicate stock additions.
 * - Atomic: if any read/write fails, ZERO partial stock updates occur.
 * - Snapshot-safe: item `unitCost`, `quantity`, `lineTotal`, `sellingPrice`, and `snapshotStock`
 *   are permanently stored on the purchase record; future `productCosts` edits never affect history.
 * - Preserves `productCosts` and `sellingPrice` completely untouched.
 */
export async function createMultiProductPurchaseWithStockUpdate(
  params: {
    purchaseId?: string;
    input: PurchaseFormInput;
    actor: UserRoleProfile;
  }
): Promise<MultiProductPurchaseSaveResult> {
  const { input, actor } = params;
  const rawId = (params.purchaseId || '').trim();
  const id = rawId && /^[a-zA-Z0-9_-]{4,128}$/.test(rawId) ? rawId : makePurchaseId();
  const nowIso = new Date().toISOString();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) {
    throw new Error('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
  }
  const category = sliceUtf8Bytes(input.category.trim(), 120);
  if (!category) {
    throw new Error('পণ্যের ক্যাটাগরি নির্বাচন করুন।');
  }

  const rawItems = Array.isArray(input.items) ? input.items : [];
  if (rawItems.length === 0) {
    throw new Error('অন্তত একটি প্রোডাক্ট নির্বাচন করুন।');
  }
  if (rawItems.length > 50) {
    throw new Error('একটি ক্রয় ব্যাচে সর্বোচ্চ ৫০টি প্রোডাক্ট যুক্ত করা যায়।');
  }

  const sanitizedItems = sanitizeBatchItems(rawItems) || [];
  if (sanitizedItems.length === 0) {
    throw new Error('অন্তত একটি প্রোডাক্ট নির্বাচন করুন।');
  }

  const totals = computeMultiProductBatchTotals(sanitizedItems, {
    parcelCost: input.parcelCost,
    transportCost: input.transportCost,
    foodCost: input.foodCost,
    otherCost: input.otherCost,
  });

  if (totals.quantity <= 0) {
    throw new Error('মোট ক্রয়কৃত পিসের সংখ্যা কমপক্ষে ১ হতে হবে।');
  }

  const supplierName = sliceUtf8Bytes(input.supplierName.trim() || 'পাইকারি ক্রয়', 240);
  const mainCategory = resolveMainCategoryField(input);
  const extraCostNote = sliceUtf8Bytes(input.extraCostNote.trim(), 600);
  const createdByName = sliceUtf8Bytes(actor.displayName || actor.email || 'মালিক', 120);

  const stockDeltas = aggregateStockDeltasByProductId(sanitizedItems);
  const purchaseRef = doc(db, 'purchases', id);

  try {
    return await runTransaction(db, async (tx) => {
      // 1. Idempotency gate: prevent duplicate stock additions on double-submit or retry
      const existingPurchaseSnap = await tx.get(purchaseRef);
      if (existingPurchaseSnap.exists()) {
        return {
          purchase: existingPurchaseSnap.data() as PurchaseRecord,
          alreadySaved: true,
          updatedProductsCount: 0,
        };
      }

      // 2. Read ALL selected product documents BEFORE performing any writes
      const productSnaps = await Promise.all(
        stockDeltas.map((delta) => tx.get(doc(db, 'products', delta.productId)))
      );

      // Build live stock snapshot map directly from transaction reads
      const liveStockByProductId = new Map<string, number>();
      productSnaps.forEach((snap, idx) => {
        if (snap.exists()) {
          const data = snap.data() as Product;
          const prevStock = Math.max(0, Number(data.stockQuantity) || 0);
          liveStockByProductId.set(stockDeltas[idx].productId, prevStock);
        }
      });

      // Attach exact pre-purchase stock snapshot to every batch item (immutable history)
      const itemsWithExactSnapshot: PurchaseBatchItem[] = sanitizedItems.map((item) => {
        if (item.productId && liveStockByProductId.has(item.productId)) {
          return {
            ...item,
            snapshotStock: Math.floor(liveStockByProductId.get(item.productId) || 0),
          };
        }
        return item;
      });

      const record: PurchaseRecord = {
        id,
        purchaseDate: input.purchaseDate,
        supplierName,
        category,
        mainCategory,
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
        items: itemsWithExactSnapshot,
        documentCount: 0,
        createdByUid: actor.uid,
        createdByName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // 3. Atomically write the single Purchase Batch record
      tx.set(purchaseRef, record);

      // 4. Atomically increment ONLY selected products' stockQuantity + log restock movement
      let updatedProductsCount = 0;
      productSnaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        const delta = stockDeltas[idx];
        const prod = snap.data() as Product;
        const previousStock = Math.max(0, Number(prod.stockQuantity) || 0);
        const newStock = previousStock + delta.quantityDelta;

        // Strictly conforms to firestore.rules isValidStockOnlyUpdate
        tx.update(snap.ref, {
          stockQuantity: newStock,
          updatedAt: nowIso,
        });

        const movId = sliceUtf8Bytes(`mov_${id}_${idx}`, 120);
        const noteText = sliceUtf8Bytes(
          `ক্রয় ব্যাচ স্টক যুক্ত (${supplierName} • ${input.purchaseDate})`,
          300
        );
        const resolvedCat: MainCategory = isValidMainCategory(delta.mainCategory)
          ? delta.mainCategory
          : inferMainCategory(prod);

        tx.set(doc(db, 'stockMovements', movId), {
          id: movId,
          productId: delta.productId,
          productCode: sliceUtf8Bytes(prod.code || delta.productCode || '', 64),
          productName: sliceUtf8Bytes(prod.name || delta.productName || 'পণ্য', 160),
          mainCategory: resolvedCat,
          type: 'restock',
          quantityDelta: delta.quantityDelta,
          previousStock,
          newStock,
          note: noteText,
          createdByUid: actor.uid,
          createdByName,
          createdAt: nowIso,
        });

        updatedProductsCount += 1;
      });

      return {
        purchase: record,
        alreadySaved: false,
        updatedProductsCount,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `purchases/${id}`);
  }
}

export async function updatePurchase(
  purchaseId: string,
  input: PurchaseFormInput
): Promise<void> {
  const nowIso = new Date().toISOString();
  const sanitizedItems = sanitizeBatchItems(input.items);
  const itemsQty = sanitizedItems
    ? sanitizedItems.reduce((sum, it) => sum + it.quantity, 0)
    : input.quantity;
  const itemsProductCost = sanitizedItems
    ? roundMoney(sanitizedItems.reduce((sum, it) => sum + it.lineTotal, 0))
    : input.productCost;

  const totals = computePurchaseTotals({
    quantity: itemsQty,
    productCost: itemsProductCost,
    parcelCost: input.parcelCost,
    transportCost: input.transportCost,
    foodCost: input.foodCost,
    otherCost: input.otherCost,
  });

  const supplierName = sliceUtf8Bytes(input.supplierName.trim() || 'পাইকারি ক্রয়', 240);
  const category = sliceUtf8Bytes(input.category.trim(), 120);
  const mainCategory = resolveMainCategoryField(input);
  const extraCostNote = sliceUtf8Bytes(input.extraCostNote.trim(), 600);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) {
    throw new Error('সঠিক ক্রয়ের তারিখ নির্বাচন করুন।');
  }
  if (!category) {
    throw new Error('পণ্যের ক্যাটাগরি নির্বাচন করুন।');
  }
  if (totals.quantity <= 0) {
    throw new Error('মোট পিসের সংখ্যা কমপক্ষে ১ হতে হবে।');
  }

  try {
    const patch: Record<string, unknown> = {
      purchaseDate: input.purchaseDate,
      supplierName,
      category,
      mainCategory,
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
    };
    if (sanitizedItems) {
      patch.items = sanitizedItems;
    }
    await updateDoc(doc(db, 'purchases', purchaseId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${purchaseId}`);
  }
}

export async function attachProductsToPurchase(
  purchase: PurchaseRecord,
  newItems: PurchaseBatchItem[]
): Promise<void> {
  if (!Array.isArray(newItems) || newItems.length === 0) {
    throw new Error('অন্তত একটি প্রোডাক্ট নির্বাচন করুন।');
  }

  // Drop legacy auto-generated placeholder item when real catalog products are attached
  const existingRealItems = Array.isArray(purchase.items)
    ? purchase.items.filter((it) => !it.itemId?.startsWith('legacy_'))
    : [];

  const combined = [...existingRealItems, ...newItems];
  if (combined.length > 50) {
    throw new Error('একটি ক্রয় রেকর্ডে সর্বোচ্চ ৫০টি প্রোডাক্ট যুক্ত করা যায়।');
  }

  const sanitizedItems = sanitizeBatchItems(combined) || [];
  const itemsQty = sanitizedItems.reduce((sum, it) => sum + it.quantity, 0);
  const itemsProductCost = roundMoney(sanitizedItems.reduce((sum, it) => sum + it.lineTotal, 0));

  // If attached items carry costs, auto-update productCost; otherwise preserve manual productCost
  const effectiveProductCost =
    itemsProductCost > 0 ? itemsProductCost : Math.max(0, Number(purchase.productCost) || 0);
  const effectiveQty = Math.max(1, itemsQty);

  const totals = computePurchaseTotals({
    quantity: effectiveQty,
    productCost: effectiveProductCost,
    parcelCost: purchase.parcelCost || 0,
    transportCost: purchase.transportCost || 0,
    foodCost: purchase.foodCost || 0,
    otherCost: purchase.otherCost || 0,
  });

  try {
    await updateDoc(doc(db, 'purchases', purchase.id), {
      items: sanitizedItems,
      quantity: totals.quantity,
      productCost: totals.productCost,
      otherExpensesTotal: totals.otherExpensesTotal,
      totalCost: totals.totalCost,
      costPerPiece: totals.costPerPiece,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchases/${purchase.id}`);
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

function makeReturnRecordId(input: PurchaseReturnFormInput): string {
  const safeSlug = (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  if (input.sourceType === 'order' && input.orderId?.trim()) {
    return `ret_ord_${safeSlug(input.orderId.trim())}_${input.returnType === 'courier_return' ? 'cr' : 'cu'}`;
  }
  if (input.sourceType === 'invoice' && input.invoiceId?.trim()) {
    return `ret_inv_${safeSlug(input.invoiceId.trim())}_${input.returnType === 'courier_return' ? 'cr' : 'cu'}`;
  }
  const rand = Math.random().toString(36).slice(2, 8);
  return `ret_man_${Date.now()}_${rand}`;
}

export function subscribePurchaseReturns(
  onData: (records: PurchaseReturnRecord[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(collection(db, 'purchaseReturnRecords'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PurchaseReturnRecord, 'id'>) }))
        .sort((a, b) => {
          const byDate = (b.returnDate || '').localeCompare(a.returnDate || '');
          if (byDate !== 0) return byDate;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
      onData(items);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err.message : 'রিটার্ন ও রিফান্ড হিসাব লোড করা যায়নি।');
      } else {
        handleFirestoreError(err, OperationType.LIST, 'purchaseReturnRecords');
      }
    }
  );
}

export async function createPurchaseReturnRecord(
  input: PurchaseReturnFormInput,
  actor: UserRoleProfile
): Promise<{ record: PurchaseReturnRecord; stockRestoredNow: boolean }> {
  const recordId = makeReturnRecordId(input);
  const recordRef = doc(db, 'purchaseReturnRecords', recordId);

  // Guard against duplicate recording of the same order/invoice return type
  const existingSnap = await getDoc(recordRef);
  if (existingSnap.exists()) {
    throw new Error('এই অর্ডার বা ইনভয়েসের জন্য একই ধরনের রিটার্ন/রিফান্ড রেকর্ড ইতিমধ্যে সংরক্ষিত আছে। অনুগ্রহ করে তালিকা থেকে সেটি আপডেট করুন।');
  }

  const nowIso = new Date().toISOString();
  const returnQty = Math.max(1, Math.floor(Number(input.returnQuantity) || 1));
  const courierCharge = roundMoney(Math.max(0, Number(input.courierCharge) || 0));
  const returnCharge = roundMoney(Math.max(0, Number(input.returnCharge) || 0));
  const otherLoss = roundMoney(Math.max(0, Number(input.otherLoss) || 0));
  const totalReturnExpense = roundMoney(courierCharge + returnCharge + otherLoss);
  const originalSaleAmount = roundMoney(Math.max(0, Number(input.originalSaleAmount) || 0));
  const refundAmount = roundMoney(Math.max(0, Number(input.refundAmount) || 0));
  const returnDate = /^\d{4}-\d{2}-\d{2}$/.test(input.returnDate)
    ? input.returnDate
    : nowIso.slice(0, 10);
  const purchaseDate =
    input.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)
      ? input.purchaseDate
      : '';

  const productName = sliceUtf8Bytes((input.productName || 'পণ্য').trim(), 180) || 'পণ্য';
  const productCode = sliceUtf8Bytes((input.productCode || '').trim(), 60);
  const productId = sliceUtf8Bytes((input.productId || '').trim(), 120);
  const orderId = sliceUtf8Bytes((input.orderId || '').trim(), 120);
  const orderNumber = sliceUtf8Bytes((input.orderNumber || '').trim(), 60);
  const invoiceId = sliceUtf8Bytes((input.invoiceId || '').trim(), 120);
  const invoiceNumber = sliceUtf8Bytes((input.invoiceNumber || '').trim(), 60);
  const purchaseId = sliceUtf8Bytes((input.purchaseId || '').trim(), 120);
  const dedupeKey = sliceUtf8Bytes(
    input.sourceType === 'order' && orderId
      ? `ord_${orderId}_${input.returnType}`
      : input.sourceType === 'invoice' && invoiceId
        ? `inv_${invoiceId}_${input.returnType}`
        : recordId,
    170
  );

  const shouldAttemptStockRestore =
    input.stockCondition === 'resellable' &&
    Boolean(input.restoreSellableStock) &&
    Boolean(productId);

  let stockRestoredNow = false;

  const record: PurchaseReturnRecord = {
    id: recordId,
    dedupeKey,
    sourceType: input.sourceType,
    orderId,
    orderNumber,
    invoiceId,
    invoiceNumber,
    productId,
    productCode,
    productName,
    mainCategory: input.mainCategory,
    purchaseId,
    purchaseDate,
    returnDate,
    returnType: input.returnType,
    returnQuantity: returnQty,
    originalSaleAmount,
    refundAmount: input.returnType === 'customer_return' ? refundAmount : 0,
    refundStatus:
      input.returnType === 'customer_return' ? input.refundStatus : 'none',
    refundMethod:
      input.returnType === 'customer_return' ? input.refundMethod : '',
    refundReference: sliceUtf8Bytes((input.refundReference || '').trim(), 110),
    courierCharge,
    returnCharge,
    otherLoss,
    totalReturnExpense,
    stockCondition: input.stockCondition,
    stockAdjusted: false,
    reason: sliceUtf8Bytes((input.reason || '').trim(), 380),
    note: sliceUtf8Bytes((input.note || '').trim(), 560),
    createdByUid: actor.uid,
    createdByName: sliceUtf8Bytes(actor.displayName || actor.email || 'মালিক', 110),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await runTransaction(db, async (tx) => {
      const checkExisting = await tx.get(recordRef);
      if (checkExisting.exists()) {
        throw new Error('এই অর্ডার বা ইনভয়েসের রিটার্ন রেকর্ড ইতিমধ্যে রয়েছে।');
      }

      if (shouldAttemptStockRestore) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (prodSnap.exists()) {
          const prod = prodSnap.data() as Product;
          const restored = restoreProductStock(prod, '', '', returnQty);
          const prodUpdate: Record<string, unknown> = {
            stockQuantity: restored.newStock,
            updatedAt: nowIso,
          };
          if (restored.nextVariants) {
            prodUpdate.variants = restored.nextVariants;
          }
          tx.update(prodRef, prodUpdate);

          const movId = `mov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          tx.set(doc(db, 'stockMovements', movId), {
            id: movId,
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            mainCategory: inferMainCategory(prod),
            type: 'return_restore',
            quantityDelta: returnQty,
            previousStock: restored.previousStock,
            newStock: restored.newStock,
            ...(invoiceNumber ? { invoiceNumber } : {}),
            note: sliceUtf8Bytes(
              `রিটার্ন পণ্য বিক্রয়যোগ্য স্টকে ফেরত (${orderNumber || invoiceNumber || 'ম্যানুয়াল'})`,
              280
            ),
            createdByUid: actor.uid,
            createdByName: sliceUtf8Bytes(actor.displayName || actor.email || 'মালিক', 110),
            createdAt: nowIso,
          });
          record.stockAdjusted = true;
          stockRestoredNow = true;
        }
      }

      tx.set(recordRef, record);
    });
    return { record, stockRestoredNow };
  } catch (err) {
    if (err instanceof Error && err.message.includes('ইতিমধ্যে')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `purchaseReturnRecords/${recordId}`);
  }
}

export async function updatePurchaseReturnRefund(
  recordId: string,
  patch: {
    refundAmount: number;
    refundStatus: RefundStatus;
    refundMethod: PaymentMethod | '';
    refundReference: string;
    courierCharge: number;
    returnCharge: number;
    otherLoss: number;
    note: string;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const courierCharge = roundMoney(Math.max(0, Number(patch.courierCharge) || 0));
  const returnCharge = roundMoney(Math.max(0, Number(patch.returnCharge) || 0));
  const otherLoss = roundMoney(Math.max(0, Number(patch.otherLoss) || 0));
  const totalReturnExpense = roundMoney(courierCharge + returnCharge + otherLoss);
  const refundAmount = roundMoney(Math.max(0, Number(patch.refundAmount) || 0));

  try {
    await updateDoc(doc(db, 'purchaseReturnRecords', recordId), {
      refundAmount,
      refundStatus: patch.refundStatus,
      refundMethod: patch.refundMethod,
      refundReference: sliceUtf8Bytes((patch.refundReference || '').trim(), 110),
      courierCharge,
      returnCharge,
      otherLoss,
      totalReturnExpense,
      note: sliceUtf8Bytes((patch.note || '').trim(), 560),
      updatedAt: nowIso,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchaseReturnRecords/${recordId}`);
  }
}

export async function deletePurchaseReturnRecord(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'purchaseReturnRecords', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `purchaseReturnRecords/${recordId}`);
  }
}
