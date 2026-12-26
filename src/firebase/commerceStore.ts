import {
  collection,
  deleteDoc,
  doc,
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
  CustomerAccountProfile,
  CustomerOrder,
  CustomerSavedAddress,
  Invoice,
  NavigationSettings,
  OrderRequest,
  PaymentSettings,
  ProductReview,
  PromoVoucher,
  SalesProfitLedgerEntry,
  UserRoleProfile,
  VoucherRedemption,
  VoucherRule,
} from '../types/business';
import {
  getDefaultNavigationSettings,
  getDefaultPaymentSettings,
} from '../utils/commerce';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function logAuditWrite(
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
    console.warn('Non-blocking audit log error:', e)
  );
}

// ---------------------------------------------------------------------------
// Commerce Config: Payments & Navigation (Public Read, Owner Write)
// ---------------------------------------------------------------------------

export function subscribePaymentSettings(
  onData: (settings: PaymentSettings) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'commerceConfig', 'payments'),
    (snap) => {
      if (!snap.exists()) {
        onData(getDefaultPaymentSettings());
        return;
      }
      const defaults = getDefaultPaymentSettings();
      const raw = snap.data() as Partial<PaymentSettings>;
      onData({
        ...defaults,
        ...raw,
        id: 'payments',
        cod: { ...defaults.cod, ...(raw.cod ?? {}) },
        bkash: { ...defaults.bkash, ...(raw.bkash ?? {}) },
        nagad: { ...defaults.nagad, ...(raw.nagad ?? {}) },
        manual: { ...defaults.manual, ...(raw.manual ?? {}) },
      });
    },
    (err) => {
      console.warn('Payment settings read fallback:', err);
      onData(getDefaultPaymentSettings());
    }
  );
}

export async function savePaymentSettings(
  settings: PaymentSettings,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('পেমেন্ট সেটিংস পরিবর্তনের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const payload: PaymentSettings = {
    ...settings,
    id: 'payments',
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };
  try {
    await setDoc(doc(db, 'commerceConfig', 'payments'), stripUndefined({ ...payload }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'commerceConfig/payments');
  }
}

export function subscribeNavigationSettings(
  onData: (settings: NavigationSettings) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'commerceConfig', 'navigation'),
    (snap) => {
      if (!snap.exists()) {
        onData(getDefaultNavigationSettings());
        return;
      }
      const defaults = getDefaultNavigationSettings();
      const raw = snap.data() as Partial<NavigationSettings>;
      onData({ ...defaults, ...raw, id: 'navigation' });
    },
    (err) => {
      console.warn('Navigation settings read fallback:', err);
      onData(getDefaultNavigationSettings());
    }
  );
}

export async function saveNavigationSettings(
  settings: NavigationSettings,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('নেভিগেশন সেটিংস পরিবর্তনের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const payload: NavigationSettings = {
    ...settings,
    id: 'navigation',
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };
  try {
    await setDoc(doc(db, 'commerceConfig', 'navigation'), stripUndefined({ ...payload }));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'commerceConfig/navigation');
  }
}

// ---------------------------------------------------------------------------
// Promo Vouchers & Auto-Reward Rules
// ---------------------------------------------------------------------------

export function subscribeVouchers(
  onData: (items: PromoVoucher[]) => void,
  onlyActive = false
): Unsubscribe {
  const colRef = collection(db, 'vouchers');
  const q = onlyActive
    ? query(colRef, where('active', '==', true), limit(100))
    : query(colRef, limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PromoVoucher)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('Vouchers listener warning:', err);
      onData([]);
    }
  );
}

export async function savePromoVoucher(
  voucher: Omit<PromoVoucher, 'createdAt' | 'updatedAt' | 'totalUsedCount'> & {
    createdAt?: string;
    totalUsedCount?: number;
  },
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('ভাউচার সংরক্ষণের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const nowIso = new Date().toISOString();
  const id = voucher.id || `vch_${generateId()}`;
  const cleanCode = voucher.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (cleanCode.length < 3) {
    throw new Error('প্রোমো কোডে অন্তত ৩টি ইংরেজি অক্ষর বা সংখ্যা দিন।');
  }
  const payload: PromoVoucher = stripUndefined({
    id,
    name: voucher.name.trim().slice(0, 120),
    code: cleanCode,
    discountType: voucher.discountType,
    discountValue: Math.max(0, Number(voucher.discountValue) || 0),
    minPurchaseAmount: Math.max(0, Number(voucher.minPurchaseAmount) || 0),
    maxDiscount: Math.max(0, Number(voucher.maxDiscount) || 0),
    startDate: voucher.startDate || '',
    expiryDate: voucher.expiryDate || '',
    totalUsageLimit: Math.max(0, Math.floor(Number(voucher.totalUsageLimit) || 0)),
    totalUsedCount: Math.max(0, Math.floor(Number(voucher.totalUsedCount) || 0)),
    perCustomerUsageLimit: Math.max(0, Math.floor(Number(voucher.perCustomerUsageLimit) || 0)),
    active: Boolean(voucher.active),
    isAutoRuleReward: voucher.isAutoRuleReward || false,
    assignedToPhone: voucher.assignedToPhone?.trim() || undefined,
    assignedToUid: voucher.assignedToUid?.trim() || undefined,
    description: voucher.description?.trim().slice(0, 300) || undefined,
    createdAt: voucher.createdAt || nowIso,
    updatedAt: nowIso,
  });
  try {
    await setDoc(doc(db, 'vouchers', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vouchers/${id}`);
  }
}

export async function deletePromoVoucher(voucherId: string, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('ভাউচার ডিলিটের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  try {
    await deleteDoc(doc(db, 'vouchers', voucherId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vouchers/${voucherId}`);
  }
}

export function subscribeVoucherRules(onData: (items: VoucherRule[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'voucherRules'), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as VoucherRule)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('Voucher rules listener warning:', err);
      onData([]);
    }
  );
}

export async function saveVoucherRule(
  rule: Omit<VoucherRule, 'createdAt' | 'updatedAt'> & { createdAt?: string },
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('অটো-ভাউচার রুল পরিবর্তনের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const nowIso = new Date().toISOString();
  const id = rule.id || `vrl_${generateId()}`;
  const payload: VoucherRule = {
    id,
    name: rule.name.trim().slice(0, 120),
    triggerType: rule.triggerType,
    thresholdValue: Math.max(0, Number(rule.thresholdValue) || 0),
    codePrefix: (rule.codePrefix || 'BAPARI').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) || 'BAPARI',
    discountType: rule.discountType,
    discountValue: Math.max(0, Number(rule.discountValue) || 0),
    minPurchaseAmount: Math.max(0, Number(rule.minPurchaseAmount) || 0),
    maxDiscount: Math.max(0, Number(rule.maxDiscount) || 0),
    validDays: Math.max(1, Math.min(365, Math.floor(Number(rule.validDays) || 30))),
    active: Boolean(rule.active),
    createdAt: rule.createdAt || nowIso,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'voucherRules', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `voucherRules/${id}`);
  }
}

export async function deleteVoucherRule(ruleId: string, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  try {
    await deleteDoc(doc(db, 'voucherRules', ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `voucherRules/${ruleId}`);
  }
}

export function subscribeCustomerVoucherRedemptions(
  customerPhone: string,
  onData: (items: VoucherRedemption[]) => void
): Unsubscribe {
  if (!customerPhone) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'voucherRedemptions'), where('customerPhone', '==', customerPhone), limit(100)),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as VoucherRedemption));
    },
    (err) => {
      console.warn('Voucher redemptions listener warning:', err);
      onData([]);
    }
  );
}

// ---------------------------------------------------------------------------
// Customer Product Reviews (1 Review per Order+Product, Verified Purchase)
// ---------------------------------------------------------------------------

export function subscribeAllReviews(
  onData: (items: ProductReview[]) => void,
  includeHidden = false
): Unsubscribe {
  const q = includeHidden
    ? query(collection(db, 'productReviews'), limit(300))
    : query(collection(db, 'productReviews'), where('hidden', '==', false), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ProductReview)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('Reviews listener warning:', err);
      onData([]);
    }
  );
}

export async function submitOrUpdateProductReview(params: {
  order: CustomerOrder;
  customerPhone: string;
  customerUid?: string;
  rating: number;
  comment: string;
  photoDataUrl?: string;
}): Promise<ProductReview> {
  const { order, customerPhone, customerUid } = params;
  if (order.status !== 'DELIVERED') {
    throw new Error('অর্ডার ডেলিভারি সম্পন্ন হলে রিভিউ দিতে পারবেন।');
  }
  const matchesOwner =
    (customerPhone && order.customerPhone === customerPhone) ||
    (customerUid && order.customerUid === customerUid);
  if (!matchesOwner) {
    throw new Error('আপনি শুধুমাত্র নিজের কেনা পণ্যের রিভিউ দিতে পারবেন।');
  }
  const rating = Math.max(1, Math.min(5, Math.round(Number(params.rating) || 0)));
  if (rating < 1 || rating > 5) {
    throw new Error('১ থেকে ৫ স্টারের মধ্যে রেটিং নির্বাচন করুন।');
  }
  const comment = params.comment.trim().slice(0, 800);
  if (!comment) {
    throw new Error('অনুগ্রহ করে পণ্যটি সম্পর্কে আপনার মতামত লিখুন।');
  }
  const safePhoto =
    params.photoDataUrl && params.photoDataUrl.length <= 380000
      ? params.photoDataUrl
      : undefined;

  const id = `rev_${order.id}_${order.productId}`.slice(0, 128);
  const nowIso = new Date().toISOString();
  const ref = doc(db, 'productReviews', id);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const existing = snap.exists() ? (snap.data() as ProductReview) : null;
      const docData: ProductReview = stripUndefined({
        id,
        productId: order.productId,
        productName: order.productName.slice(0, 160),
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerPhone: order.customerPhone,
        customerUid: customerUid || order.customerUid || undefined,
        customerName: order.customerName.slice(0, 120),
        rating,
        comment,
        photoDataUrl: safePhoto ?? existing?.photoDataUrl ?? undefined,
        verifiedPurchase: true,
        hidden: existing?.hidden ?? false,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
      tx.set(ref, docData);
      return docData;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `productReviews/${id}`);
  }
}

export async function toggleReviewVisibility(
  review: ProductReview,
  hidden: boolean,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('রিভিউ লুকানো বা দেখানোর অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  try {
    await updateDoc(doc(db, 'productReviews', review.id), {
      hidden,
      updatedAt: new Date().toISOString(),
    });
    logAuditWrite(
      'review_hidden',
      `রিভিউ ${hidden ? 'লুকানো হয়েছে' : 'পুনরায় প্রদর্শন করা হয়েছে'} (${review.productName} - ${review.customerName})`,
      1,
      actor
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `productReviews/${review.id}`);
  }
}

export async function deleteProductReview(
  review: ProductReview,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('রিভিউ মুছে ফেলার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  try {
    await deleteDoc(doc(db, 'productReviews', review.id));
    logAuditWrite(
      'review_deleted',
      `রিভিউ মুছে ফেলা হয়েছে (${review.productName} - ${review.customerName})`,
      1,
      actor
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `productReviews/${review.id}`);
  }
}

// ---------------------------------------------------------------------------
// Customer Accounts & Saved Delivery Addresses
// ---------------------------------------------------------------------------

export function subscribeCustomerAccount(
  uid: string | undefined,
  onData: (profile: CustomerAccountProfile | null) => void
): Unsubscribe {
  if (!uid) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'customerAccounts', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CustomerAccountProfile) : null);
    },
    (err) => {
      console.warn('Customer account read warning:', err);
      onData(null);
    }
  );
}

export function subscribeAllCustomerAccounts(
  onData: (items: CustomerAccountProfile[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'customerAccounts'), limit(300)),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CustomerAccountProfile)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('All customer accounts listener warning:', err);
      onData([]);
    }
  );
}

export async function saveCustomerAccountProfile(
  profile: CustomerAccountProfile
): Promise<void> {
  const nowIso = new Date().toISOString();
  const payload: CustomerAccountProfile = stripUndefined({
    ...profile,
    fullName: profile.fullName.trim().slice(0, 160),
    mobileNumber: profile.mobileNumber.trim().slice(0, 40),
    email: profile.email.trim().slice(0, 160),
    division: profile.division.trim().slice(0, 80),
    district: profile.district.trim().slice(0, 80),
    upazila: profile.upazila.trim().slice(0, 80),
    villageArea: profile.villageArea.trim().slice(0, 160),
    addressDetails: profile.addressDetails.trim().slice(0, 300),
    fullAddress: profile.fullAddress.trim().slice(0, 400),
    addresses: profile.addresses.slice(0, 15).map((a) => ({
      ...a,
      label: a.label.trim().slice(0, 40) || 'Home',
      recipientName: a.recipientName.trim().slice(0, 160),
      contactPhone: a.contactPhone.trim().slice(0, 40),
      division: a.division.trim().slice(0, 80),
      district: a.district.trim().slice(0, 80),
      upazila: a.upazila.trim().slice(0, 80),
      villageArea: a.villageArea.trim().slice(0, 160),
      addressDetails: a.addressDetails.trim().slice(0, 300),
      fullAddress: a.fullAddress.trim().slice(0, 400),
    })),
    updatedAt: nowIso,
    createdAt: profile.createdAt || nowIso,
  });
  try {
    await setDoc(doc(db, 'customerAccounts', profile.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customerAccounts/${profile.uid}`);
  }
}

export async function upsertSavedAddress(
  profile: CustomerAccountProfile,
  address: CustomerSavedAddress
): Promise<CustomerAccountProfile> {
  const existing = profile.addresses ?? [];
  const exists = existing.some((a) => a.id === address.id);
  let nextAddresses = exists
    ? existing.map((a) => (a.id === address.id ? address : a))
    : [...existing, address];
  const makeDefault = address.isDefault || nextAddresses.length === 1;
  if (makeDefault) {
    nextAddresses = nextAddresses.map((a) => ({ ...a, isDefault: a.id === address.id }));
  }
  const defaultAddr = nextAddresses.find((a) => a.isDefault) ?? nextAddresses[0];
  const updated: CustomerAccountProfile = {
    ...profile,
    addresses: nextAddresses,
    defaultAddressId: defaultAddr?.id || '',
    updatedAt: new Date().toISOString(),
  };
  await saveCustomerAccountProfile(updated);
  return updated;
}

export async function removeSavedAddress(
  profile: CustomerAccountProfile,
  addressId: string
): Promise<CustomerAccountProfile> {
  let nextAddresses = (profile.addresses ?? []).filter((a) => a.id !== addressId);
  if (nextAddresses.length > 0 && !nextAddresses.some((a) => a.isDefault)) {
    nextAddresses = nextAddresses.map((a, idx) => ({ ...a, isDefault: idx === 0 }));
  }
  const defaultAddr = nextAddresses.find((a) => a.isDefault);
  const updated: CustomerAccountProfile = {
    ...profile,
    addresses: nextAddresses,
    defaultAddressId: defaultAddr?.id || '',
    updatedAt: new Date().toISOString(),
  };
  await saveCustomerAccountProfile(updated);
  return updated;
}

// ---------------------------------------------------------------------------
// Owner Payment Verification (Approve / Reject bKash, Nagad, Manual)
// ---------------------------------------------------------------------------

export async function reviewCustomerPaymentByOwner(params: {
  order: CustomerOrder;
  decision: 'approve' | 'reject';
  reason?: string;
  actor: UserRoleProfile;
}): Promise<void> {
  const { order, decision, actor } = params;
  if (actor.role !== 'owner') {
    throw new Error('পেমেন্ট যাচাই করার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const nowIso = new Date().toISOString();
  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, reqSnap] = await Promise.all([tx.get(orderRef), tx.get(reqRef)]);
      if (!orderSnap.exists()) throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      const fresh = orderSnap.data() as CustomerOrder;

      if (decision === 'approve') {
        const paidAmt = Math.min(
          fresh.finalTotal,
          Number(fresh.paymentAdvanceAmount ?? fresh.finalTotal) || fresh.finalTotal
        );
        const dueAmt = Math.max(0, Math.round((fresh.finalTotal - paidAmt) * 100) / 100);
        const payStatus = dueAmt <= 0 ? 'paid' : 'partial';
        const patch: Record<string, unknown> = {
          paymentVerificationStatus: 'approved',
          paymentStatus: payStatus,
          totalPaid: paidAmt,
          dueAmount: dueAmt,
          paymentVerifiedAt: nowIso,
          paymentVerifiedByName: actor.displayName.slice(0, 120),
          paymentRejectReason: '',
          updatedAt: nowIso,
        };
        tx.update(orderRef, patch);
        if (reqSnap.exists()) {
          tx.update(reqRef, {
            paymentVerificationStatus: 'approved',
            paymentStatus: payStatus,
            totalPaid: paidAmt,
            dueAmount: dueAmt,
            updatedAt: nowIso,
          });
        }
      } else {
        const reason = (params.reason ?? '').trim().slice(0, 300) || 'Transaction ID যাচাই করা যায়নি';
        const patch: Record<string, unknown> = {
          paymentVerificationStatus: 'rejected',
          paymentStatus: 'unpaid',
          totalPaid: 0,
          dueAmount: fresh.finalTotal,
          paymentVerifiedAt: nowIso,
          paymentVerifiedByName: actor.displayName.slice(0, 120),
          paymentRejectReason: reason,
          updatedAt: nowIso,
        };
        tx.update(orderRef, patch);
        if (reqSnap.exists()) {
          tx.update(reqRef, {
            paymentVerificationStatus: 'rejected',
            paymentStatus: 'unpaid',
            totalPaid: 0,
            dueAmount: fresh.finalTotal,
            updatedAt: nowIso,
          });
        }
      }
    });

    const ntfId = generateId();
    await setDoc(doc(db, 'notifications', ntfId), {
      id: ntfId,
      recipientType: 'customer',
      customerPhone: order.customerPhone,
      eventType: decision === 'approve' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
      title:
        decision === 'approve'
          ? `পেমেন্ট যাচাই সম্পন্ন (${order.orderNumber})`
          : `পেমেন্ট যাচাই বাতিল (${order.orderNumber})`,
      message:
        decision === 'approve'
          ? `আপনার ${order.paymentMethod?.toUpperCase()} পেমেন্ট (TrxID: ${order.paymentTransactionId || '—'}) সফলভাবে অনুমোদিত হয়েছে।`
          : `আপনার পেমেন্ট যাচাই করা যায়নি। কারণ: ${(params.reason ?? '').trim() || 'Transaction ID মেলেনি'}`,
      requestDocId: order.requestDocId,
      requestId: order.requestId,
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      read: false,
      createdAt: nowIso,
    }).catch(() => {});

    logAuditWrite(
      decision === 'approve' ? 'payment_approved' : 'payment_rejected',
      `অর্ডার ${order.orderNumber} পেমেন্ট ${decision === 'approve' ? 'অনুমোদিত' : 'প্রত্যাখ্যাত'} (${order.paymentMethod} / ${order.paymentTransactionId || '—'})`,
      1,
      actor
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// ---------------------------------------------------------------------------
// Owner-Only Archive / Trash / Restore / Bulk / Clear All / Permanent Delete
// (NEVER touches products, stockQuantity, or customers!)
// ---------------------------------------------------------------------------

async function commitChunked(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const fn of ops.slice(i, i + CHUNK_SIZE)) {
      fn(batch);
    }
    await batch.commit();
  }
}

export async function archiveOrdersByOwner(
  ordersToArchive: CustomerOrder[],
  orderRequests: OrderRequest[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') {
    throw new Error('অর্ডার আর্কাইভ বা ডিলিট করার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const nowIso = new Date().toISOString();
  const reqById = new Map(orderRequests.map((r) => [r.id, r]));
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const ord of ordersToArchive) {
    ops.push((b) =>
      b.update(doc(db, 'orders', ord.id), {
        isArchived: true,
        archivedAt: nowIso,
        archivedByUid: actor.uid,
        updatedAt: nowIso,
      })
    );
    if (ord.requestDocId && reqById.has(ord.requestDocId)) {
      ops.push((b) =>
        b.update(doc(db, 'orderRequests', ord.requestDocId), {
          isArchived: true,
          archivedAt: nowIso,
          archivedByUid: actor.uid,
          updatedAt: nowIso,
        })
      );
    }
  }
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    ordersToArchive.length > 1 ? 'bulk_archive' : 'archive_order',
    `${ordersToArchive.length}টি অর্ডার Trash/Archive-এ পাঠানো হয়েছে (স্টক/প্রোডাক্ট/কাস্টমার অপরিবর্তিত)।`,
    ordersToArchive.length,
    actor
  );
  return ordersToArchive.length;
}

export async function restoreOrdersByOwner(
  ordersToRestore: CustomerOrder[],
  orderRequests: OrderRequest[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const nowIso = new Date().toISOString();
  const reqById = new Map(orderRequests.map((r) => [r.id, r]));
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const ord of ordersToRestore) {
    ops.push((b) =>
      b.update(doc(db, 'orders', ord.id), {
        isArchived: false,
        archivedAt: '',
        archivedByUid: '',
        updatedAt: nowIso,
      })
    );
    if (ord.requestDocId && reqById.has(ord.requestDocId)) {
      ops.push((b) =>
        b.update(doc(db, 'orderRequests', ord.requestDocId), {
          isArchived: false,
          archivedAt: '',
          archivedByUid: '',
          updatedAt: nowIso,
        })
      );
    }
  }
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    'restore_order',
    `${ordersToRestore.length}টি অর্ডার Trash থেকে পুনরুদ্ধার (Restore) করা হয়েছে।`,
    ordersToRestore.length,
    actor
  );
  return ordersToRestore.length;
}

export async function permanentlyDeleteOrdersByOwner(
  ordersToDelete: CustomerOrder[],
  orderRequests: OrderRequest[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') {
    throw new Error('স্থায়ীভাবে ডিলিটের অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const reqIds = new Set(orderRequests.map((r) => r.id));
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const ord of ordersToDelete) {
    ops.push((b) => b.delete(doc(db, 'orders', ord.id)));
    if (ord.requestDocId && reqIds.has(ord.requestDocId)) {
      ops.push((b) => b.delete(doc(db, 'orderRequests', ord.requestDocId)));
    }
  }
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    ordersToDelete.length > 1 ? 'bulk_delete_permanent' : 'delete_order_permanent',
    `${ordersToDelete.length}টি অর্ডার স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
    ordersToDelete.length,
    actor
  );
  return ordersToDelete.length;
}

export async function archiveInvoicesByOwner(
  invoicesToArchive: Invoice[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const nowIso = new Date().toISOString();
  const ops = invoicesToArchive.map(
    (inv) => (b: ReturnType<typeof writeBatch>) =>
      b.update(doc(db, 'invoices', inv.id), {
        isArchived: true,
        archivedAt: nowIso,
        archivedByUid: actor.uid,
        updatedAt: nowIso,
      })
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    invoicesToArchive.length > 1 ? 'bulk_archive' : 'archive_invoice',
    `${invoicesToArchive.length}টি ইনভয়েস Trash/Archive-এ পাঠানো হয়েছে।`,
    invoicesToArchive.length,
    actor
  );
  return invoicesToArchive.length;
}

export async function restoreInvoicesByOwner(
  invoicesToRestore: Invoice[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const nowIso = new Date().toISOString();
  const ops = invoicesToRestore.map(
    (inv) => (b: ReturnType<typeof writeBatch>) =>
      b.update(doc(db, 'invoices', inv.id), {
        isArchived: false,
        archivedAt: '',
        archivedByUid: '',
        updatedAt: nowIso,
      })
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    'restore_invoice',
    `${invoicesToRestore.length}টি ইনভয়েস পুনরুদ্ধার (Restore) করা হয়েছে।`,
    invoicesToRestore.length,
    actor
  );
  return invoicesToRestore.length;
}

export async function permanentlyDeleteInvoicesByOwner(
  invoicesToDelete: Invoice[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const ops = invoicesToDelete.map(
    (inv) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'invoices', inv.id))
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    invoicesToDelete.length > 1 ? 'bulk_delete_permanent' : 'delete_invoice_permanent',
    `${invoicesToDelete.length}টি ইনভয়েস স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
    invoicesToDelete.length,
    actor
  );
  return invoicesToDelete.length;
}

export async function archiveLedgerEntriesByOwner(
  entries: SalesProfitLedgerEntry[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const nowIso = new Date().toISOString();
  const ops = entries.map(
    (e) => (b: ReturnType<typeof writeBatch>) =>
      b.update(doc(db, 'salesProfitLedger', e.id), {
        isArchived: true,
        archivedAt: nowIso,
        archivedByUid: actor.uid,
        updatedAt: nowIso,
      })
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    'archive_ledger',
    `${entries.length}টি সেলস/প্রফিট রেকর্ড Archive-এ পাঠানো হয়েছে।`,
    entries.length,
    actor
  );
  return entries.length;
}

export async function restoreLedgerEntriesByOwner(
  entries: SalesProfitLedgerEntry[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const nowIso = new Date().toISOString();
  const ops = entries.map(
    (e) => (b: ReturnType<typeof writeBatch>) =>
      b.update(doc(db, 'salesProfitLedger', e.id), {
        isArchived: false,
        archivedAt: '',
        archivedByUid: '',
        updatedAt: nowIso,
      })
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    'restore_ledger',
    `${entries.length}টি সেলস/প্রফিট রেকর্ড পুনরুদ্ধার করা হয়েছে।`,
    entries.length,
    actor
  );
  return entries.length;
}

export async function permanentlyDeleteLedgerEntriesByOwner(
  entries: SalesProfitLedgerEntry[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const ops = entries.map(
    (e) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(db, 'salesProfitLedger', e.id))
  );
  if (!ops.length) return 0;
  await commitChunked(ops);
  logAuditWrite(
    'delete_ledger_permanent',
    `${entries.length}টি সেলস/প্রফিট রেকর্ড স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
    entries.length,
    actor
  );
  return entries.length;
}

export async function clearAllRecordsToArchiveByOwner(params: {
  orders: CustomerOrder[];
  orderRequests: OrderRequest[];
  invoices: Invoice[];
  ledgerEntries: SalesProfitLedgerEntry[];
  actor: UserRoleProfile;
}): Promise<number> {
  if (params.actor.role !== 'owner') throw new Error('অনুমতি নেই।');
  const activeOrders = params.orders.filter((o) => !o.isArchived);
  const activeInvoices = params.invoices.filter((i) => !i.isArchived);
  const activeLedger = params.ledgerEntries.filter((l) => !l.isArchived);
  const c1 = await archiveOrdersByOwner(activeOrders, params.orderRequests, params.actor);
  const c2 = await archiveInvoicesByOwner(activeInvoices, params.actor);
  const c3 = await archiveLedgerEntriesByOwner(activeLedger, params.actor);
  const total = c1 + c2 + c3;
  if (total > 0) {
    logAuditWrite(
      'clear_all_archive',
      `সবগুলো রেকর্ড (${c1} অর্ডার, ${c2} ইনভয়েস, ${c3} সেলস রেকর্ড) Trash/Archive-এ পাঠানো হয়েছে।`,
      total,
      params.actor
    );
  }
  return total;
}

export function subscribeAdminAuditLogs(
  onData: (items: AdminAuditLog[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'adminAuditLogs'), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as AdminAuditLog)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (err) => {
      console.warn('Audit logs listener warning:', err);
      onData([]);
    }
  );
}
