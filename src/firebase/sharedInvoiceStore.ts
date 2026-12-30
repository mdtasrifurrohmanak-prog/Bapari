import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  BusinessSettings,
  Invoice,
  SharedInvoiceRecord,
  UserRoleProfile,
} from '../types/business';

function generateSecureShareToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildPublicInvoiceShareUrl(token: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/?invoiceShare=${encodeURIComponent(token)}`;
}

function buildCustomerSafeSnapshot(
  token: string,
  invoice: Invoice,
  settings: BusinessSettings,
  actorUid: string,
  existingCreatedAt?: string
): SharedInvoiceRecord {
  const nowIso = new Date().toISOString();
  return {
    token,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber.slice(0, 64),
    invoiceType: invoice.invoiceType,
    invoiceDate: invoice.invoiceDate.slice(0, 20),
    invoiceTime: invoice.invoiceTime.slice(0, 20),
    customerName: invoice.customerName.slice(0, 160),
    customerPhone: (invoice.customerPhone || '').slice(0, 40),
    deliveryAddress: (invoice.deliveryAddress || '').slice(0, 400),
    deliveryOption: (invoice.deliveryOption || '').slice(0, 120),
    items: (invoice.items || []).slice(0, 100).map((it) => ({
      id: it.id,
      ...(it.productCode ? { productCode: it.productCode.slice(0, 64) } : {}),
      description: it.description.slice(0, 200),
      ...(it.selectedSize ? { selectedSize: it.selectedSize.slice(0, 48) } : {}),
      ...(it.selectedColor ? { selectedColor: it.selectedColor.slice(0, 48) } : {}),
      quantity: Math.max(0, Number(it.quantity) || 0),
      unitPrice: Math.max(0, Number(it.unitPrice) || 0),
      lineTotal: Math.max(0, Number(it.lineTotal) || 0),
    })),
    simpleDescription: (invoice.simpleDescription || '').slice(0, 300),
    subtotal: Math.max(0, Number(invoice.subtotal) || 0),
    discount: Math.max(0, Number(invoice.discount) || 0),
    deliveryCharge: Math.max(0, Number(invoice.deliveryCharge) || 0),
    otherCharges: Math.max(0, Number(invoice.otherCharges) || 0),
    grandTotal: Math.max(0, Number(invoice.grandTotal) || 0),
    totalPaid: Math.max(0, Number(invoice.totalPaid) || 0),
    dueAmount: Math.max(0, Number(invoice.dueAmount) || 0),
    advanceAmount: Math.max(0, Number(invoice.advanceAmount) || 0),
    status: invoice.status,
    shopName: (settings.shopName || 'BAPARI SHOP').slice(0, 120),
    shopSubtitle: (settings.shopSubtitle || '').slice(0, 120),
    shopAddress: (settings.address || '').slice(0, 300),
    shopPhone: (settings.phone || '').slice(0, 40),
    shopLogoDataUrl: (settings.logoDataUrl || '').slice(0, 450000),
    invoiceFooter: (settings.invoiceFooter || '').slice(0, 400),
    revoked: invoice.status === 'cancelled',
    createdByUid: actorUid,
    createdAt: existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Reuses an existing share token for this invoice (and refreshes snapshot) or creates
 * a brand new cryptographically random 64-hex token document with zero purchase cost / admin fields.
 */
export async function getOrCreateSharedInvoiceLink(
  invoice: Invoice,
  settings: BusinessSettings,
  actor: UserRoleProfile
): Promise<{ token: string; url: string; record: SharedInvoiceRecord }> {
  try {
    const q = query(
      collection(db, 'sharedInvoices'),
      where('invoiceId', '==', invoice.id)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const existingDoc = snap.docs[0];
      const existingData = existingDoc.data() as SharedInvoiceRecord;
      const token = existingData.token || existingDoc.id;
      const refreshed = buildCustomerSafeSnapshot(
        token,
        invoice,
        settings,
        existingData.createdByUid || actor.uid,
        existingData.createdAt
      );
      await updateDoc(doc(db, 'sharedInvoices', token), {
        ...refreshed,
      });
      return {
        token,
        url: buildPublicInvoiceShareUrl(token),
        record: refreshed,
      };
    }

    const token = generateSecureShareToken();
    const record = buildCustomerSafeSnapshot(token, invoice, settings, actor.uid);
    await setDoc(doc(db, 'sharedInvoices', token), record);
    return {
      token,
      url: buildPublicInvoiceShareUrl(token),
      record,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sharedInvoices');
    throw err;
  }
}

export async function fetchSharedInvoiceByToken(
  token: string
): Promise<SharedInvoiceRecord | null> {
  const clean = token.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(clean)) return null;
  try {
    const snap = await getDoc(doc(db, 'sharedInvoices', clean));
    if (!snap.exists()) return null;
    const data = snap.data() as SharedInvoiceRecord;
    if (data.revoked) return null;
    return data;
  } catch {
    return null;
  }
}

export async function revokeSharedInvoicesForInvoice(invoiceId: string): Promise<void> {
  if (!invoiceId) return;
  try {
    const q = query(
      collection(db, 'sharedInvoices'),
      where('invoiceId', '==', invoiceId)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const nowIso = new Date().toISOString();
    for (const d of snap.docs) {
      await updateDoc(d.ref, {
        status: 'cancelled',
        revoked: true,
        updatedAt: nowIso,
      });
    }
  } catch {
    // Non-fatal: invoice cancel itself already succeeded
  }
}
