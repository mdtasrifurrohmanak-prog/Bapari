import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { CustomerInvoiceTrashEntry } from '../types/business';
import {
  INVOICE_TRASH_RETENTION_MS,
  isTrashExpired,
} from '../utils/invoiceTrash';
import { db } from './config';

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('নিরাপদ যাচাইয়ের জন্য আধুনিক ব্রাউজার (HTTPS) ব্যবহার করুন।');
  }
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashCustomerPhone(normalizedPhone: string): Promise<string> {
  return sha256Hex(`bapari_inv_phone_v1:${normalizedPhone.trim()}`);
}

export async function buildCustomerInvoiceTrashId(
  normalizedPhone: string,
  requestDocId: string
): Promise<string> {
  return sha256Hex(`bapari_inv_trash_v1:${normalizedPhone.trim()}:${requestDocId.trim()}`);
}

export function subscribeCustomerInvoiceTrash(
  normalizedPhone: string,
  onData: (entries: CustomerInvoiceTrashEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  let cancelled = false;
  let innerUnsub: Unsubscribe | null = null;

  hashCustomerPhone(normalizedPhone)
    .then((phoneHash) => {
      if (cancelled) return;
      const q = query(
        collection(db, 'customerInvoiceTrash'),
        where('customerPhoneHash', '==', phoneHash)
      );
      innerUnsub = onSnapshot(
        q,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as CustomerInvoiceTrashEntry)
            .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
          onData(list);
        },
        (err) => {
          console.error('subscribeCustomerInvoiceTrash error:', err);
          onError?.(err);
        }
      );
    })
    .catch((err) => {
      console.error('hashCustomerPhone error:', err);
      onError?.(err);
    });

  return () => {
    cancelled = true;
    innerUnsub?.();
  };
}

/**
 * Moves a customer's confirmed invoice into the 7-day soft-delete Recycle Bin.
 * Strictly isolated: NEVER modifies /invoices, /orders, /orderRequests, stock, or accounting.
 */
export async function moveCustomerConfirmedInvoiceToTrash(input: {
  normalizedPhone: string;
  requestDocId: string;
  orderId: string;
  invoiceNumber: string;
  productName: string;
  totalAmount: number;
}): Promise<void> {
  const [phoneHash, trashId] = await Promise.all([
    hashCustomerPhone(input.normalizedPhone),
    buildCustomerInvoiceTrashId(input.normalizedPhone, input.requestDocId),
  ]);
  const ref = doc(db, 'customerInvoiceTrash', trashId);
  const snap = await getDoc(ref);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = Timestamp.fromMillis(nowMs + INVOICE_TRASH_RETENTION_MS);

  const safeInvoiceNumber = (input.invoiceNumber || input.requestDocId).trim().slice(0, 64);
  const safeProductName = (input.productName || 'পণ্য').trim().slice(0, 160);
  const safeAmount = Math.max(0, Math.min(100_000_000, Number(input.totalAmount) || 0));

  if (snap.exists()) {
    const existing = snap.data() as CustomerInvoiceTrashEntry;
    if (existing.status === 'permanently_deleted') {
      throw new Error('এই ইনভয়েসটি আগেই স্থায়ীভাবে মুছে ফেলা হয়েছে।');
    }
    if (existing.status === 'trashed') {
      return;
    }
    await updateDoc(ref, {
      status: 'trashed',
      totalAmount: safeAmount,
      deletedAt: nowIso,
      deletedAtServer: serverTimestamp(),
      expiresAt,
      updatedAt: nowIso,
    });
    return;
  }

  await setDoc(ref, {
    id: trashId,
    customerPhoneHash: phoneHash,
    requestDocId: input.requestDocId,
    orderId: (input.orderId || '').slice(0, 128),
    invoiceNumber: safeInvoiceNumber,
    productName: safeProductName,
    totalAmount: safeAmount,
    kind: 'confirmed_trash',
    status: 'trashed',
    deletedAt: nowIso,
    deletedAtServer: serverTimestamp(),
    expiresAt,
    updatedAt: nowIso,
  });
}

/**
 * Recovers a confirmed invoice strictly BEFORE its server-enforced 7-day deadline.
 */
export async function recoverCustomerInvoiceFromTrash(trashId: string): Promise<void> {
  const ref = doc(db, 'customerInvoiceTrash', trashId);
  const nowIso = new Date().toISOString();
  await updateDoc(ref, {
    status: 'recovered',
    updatedAt: nowIso,
  });
}

/**
 * Permanently deletes a trashed confirmed invoice (early or after 7-day expiry),
 * stripping financial details and retaining only minimal non-PII deleted history metadata.
 */
export async function permanentlyPurgeCustomerTrashEntry(trashId: string): Promise<void> {
  const ref = doc(db, 'customerInvoiceTrash', trashId);
  const nowIso = new Date().toISOString();
  await updateDoc(ref, {
    kind: 'expired_history',
    status: 'permanently_deleted',
    totalAmount: 0,
    permanentlyDeletedAt: nowIso,
    updatedAt: nowIso,
  });
}

/**
 * Lazy automatic purge for Spark Free Plan: permanently purges any confirmed_trash
 * records whose 7-day deadline has elapsed whenever the customer opens Orders/Recycle Bin.
 */
export async function autoPurgeExpiredCustomerTrash(
  entries: CustomerInvoiceTrashEntry[]
): Promise<number> {
  const nowMs = Date.now();
  const expired = entries.filter(
    (e) => e.kind === 'confirmed_trash' && e.status === 'trashed' && isTrashExpired(e, nowMs)
  );
  if (expired.length === 0) return 0;

  let purged = 0;
  const nowIso = new Date(nowMs).toISOString();
  for (let i = 0; i < expired.length; i += 400) {
    const chunk = expired.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      batch.update(doc(db, 'customerInvoiceTrash', entry.id), {
        kind: 'expired_history',
        status: 'permanently_deleted',
        totalAmount: 0,
        permanentlyDeletedAt: nowIso,
        updatedAt: nowIso,
      });
      purged += 1;
    }
    await batch.commit();
  }
  return purged;
}

/**
 * Bulk permanently removes customer's own cancelled invoices from their Customer Panel history.
 * Strictly isolated: NEVER alters /invoices, /orders, /orderRequests, stock, or accounting.
 */
export async function bulkDeleteCustomerCancelledInvoices(input: {
  normalizedPhone: string;
  items: Array<{
    requestDocId: string;
    orderId: string;
    invoiceNumber: string;
    productName: string;
  }>;
}): Promise<number> {
  if (input.items.length === 0) return 0;
  const phoneHash = await hashCustomerPhone(input.normalizedPhone);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = Timestamp.fromMillis(nowMs);

  let count = 0;
  for (let i = 0; i < input.items.length; i += 200) {
    const chunk = input.items.slice(i, i + 200);
    const trashIds = await Promise.all(
      chunk.map((item) => buildCustomerInvoiceTrashId(input.normalizedPhone, item.requestDocId))
    );
    const existingSnaps = await Promise.all(
      trashIds.map((trashId) => getDoc(doc(db, 'customerInvoiceTrash', trashId)))
    );
    const batch = writeBatch(db);
    let batchWrites = 0;
    for (let j = 0; j < chunk.length; j += 1) {
      const snap = existingSnaps[j];
      if (snap.exists()) {
        const existingData = snap.data() as Partial<CustomerInvoiceTrashEntry>;
        if (existingData.status === 'permanently_deleted') {
          count += 1;
          continue;
        }
        // Existing confirmed_trash doc in trashed state: skip creating over it cleanly
        continue;
      }
      const item = chunk[j];
      const trashId = trashIds[j];
      const ref = doc(db, 'customerInvoiceTrash', trashId);
      batch.set(ref, {
        id: trashId,
        customerPhoneHash: phoneHash,
        requestDocId: item.requestDocId,
        orderId: (item.orderId || '').slice(0, 128),
        invoiceNumber: (item.invoiceNumber || item.requestDocId).trim().slice(0, 64),
        productName: (item.productName || 'পণ্য').trim().slice(0, 160),
        totalAmount: 0,
        kind: 'cancelled_deleted',
        status: 'permanently_deleted',
        deletedAt: nowIso,
        deletedAtServer: serverTimestamp(),
        expiresAt,
        permanentlyDeletedAt: nowIso,
        updatedAt: nowIso,
      });
      batchWrites += 1;
      count += 1;
    }
    if (batchWrites > 0) {
      await batch.commit();
    }
  }
  return count;
}
