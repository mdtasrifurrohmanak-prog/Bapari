import {
  collection,
  doc,
  getDoc,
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
  AppNotification,
  BusinessSettings,
  Customer,
  CustomerOrder,
  CustomerProduct,
  Invoice,
  InvoiceItem,
  NotificationEventType,
  OrderRequest,
  OrderStatus,
  OrderStatusHistoryEntry,
  Product,
  ProductCost,
  SalesProfitLedgerEntry,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import { DEFAULT_SHOP_NAME, inferMainCategory } from '../utils/categories';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import { computeInvoiceFinancials, mulMoney, parsePositivePrice, roundMoney } from '../utils/money';
import {
  ALLOWED_DIRECT_DELIVERY_CHARGES,
  buildCustomerIdFromPhone,
  calculateOrderTotal,
  DELIVERY_OPTIONS,
  generateShortCode,
  isOfferExpired,
} from '../utils/orders';
import { generateId, normalizePhone, parseCustomerMobileNumber } from '../utils/security';
import { cancelCloudInvoice } from './cloudStore';
import { db, handleFirestoreError, OperationType } from './config';

function formatInvoiceNumber(prefix: string, seq: number): string {
  const cleanPrefix = (prefix || 'BS-').trim();
  return `${cleanPrefix}${String(seq).padStart(6, '0')}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function buildSafeDeliveryAddress(
  fullAddress: string,
  villageArea: string,
  upazila: string,
  district: string
): string {
  const areaLine = [villageArea, upazila, district].filter(Boolean).join(', ');
  const trimmedFull = fullAddress.trim();
  const combined =
    trimmedFull.length >= 3
      ? trimmedFull
      : trimmedFull
        ? `${trimmedFull}, ${areaLine}`
        : areaLine;
  const safe = combined.trim().slice(0, 400);
  return safe.length >= 3 ? safe : `${safe} - ঠিকানা`.slice(0, 400);
}

export function formatOrderSubmissionError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // Already a clean Bengali / user-facing validation message (not JSON)
  if (!trimmed.startsWith('{')) {
    const lowerPlain = trimmed.toLowerCase();
    if (lowerPlain.includes('permission') || lowerPlain.includes('insufficient')) {
      return 'নিরাপত্তা যাচাইয়ে অর্ডারটি গ্রহণ করা যায়নি (permission-denied)। পণ্যের মূল্য বা স্টক পরিবর্তন হয়ে থাকতে পারে—পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
    }
    if (lowerPlain.includes('quota') || lowerPlain.includes('resource-exhausted')) {
      return 'দৈনিক ডাটাবেস সীমা শেষ হয়ে গেছে (quota-exceeded)। অনুগ্রহ করে কিছুক্ষণ পর বা আগামীকাল আবার চেষ্টা করুন।';
    }
    if (
      lowerPlain.includes('unavailable') ||
      lowerPlain.includes('network') ||
      lowerPlain.includes('offline') ||
      lowerPlain.includes('failed to fetch')
    ) {
      return 'ইন্টারনেট সংযোগের সমস্যার কারণে অর্ডার সম্পন্ন হয়নি (offline)। সংযোগ যাচাই করে আবার চেষ্টা করুন।';
    }
    if (lowerPlain.includes('invalid-argument') || lowerPlain.includes('unsupported field')) {
      return 'তথ্য ফরম্যাটে সমস্যা রয়েছে (invalid-argument)। সব ঘর সঠিকভাবে পূরণ করে আবার চেষ্টা করুন।';
    }
    if (lowerPlain.includes('failed-precondition') || lowerPlain.includes('aborted')) {
      return 'একই সময়ে তথ্য আপডেট হওয়ায় অর্ডারটি সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
    }
    return trimmed;
  }

  let parsedError = trimmed;
  try {
    const obj = JSON.parse(trimmed) as { error?: unknown };
    if (typeof obj.error === 'string' && obj.error.trim()) {
      parsedError = obj.error.trim();
    }
  } catch {
    // Keep raw text fallback for keyword matching
  }

  const lower = parsedError.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return 'নিরাপত্তা যাচাইয়ে অর্ডারটি গ্রহণ করা যায়নি (permission-denied)। পণ্যের মূল্য বা স্টক পরিবর্তন হয়ে থাকতে পারে—পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return 'দৈনিক ডাটাবেস সীমা শেষ হয়ে গেছে (quota-exceeded)। অনুগ্রহ করে কিছুক্ষণ পর বা আগামীকাল আবার চেষ্টা করুন।';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('failed to fetch')
  ) {
    return 'ইন্টারনেট সংযোগের সমস্যার কারণে অর্ডার সম্পন্ন হয়নি (offline)। সংযোগ যাচাই করে আবার চেষ্টা করুন।';
  }
  if (lower.includes('invalid-argument') || lower.includes('unsupported field')) {
    return 'তথ্য ফরম্যাটে সমস্যা রয়েছে (invalid-argument)। সব ঘর সঠিকভাবে পূরণ করে আবার চেষ্টা করুন।';
  }
  if (lower.includes('failed-precondition') || lower.includes('aborted')) {
    return 'একই সময়ে তথ্য আপডেট হওয়ায় অর্ডারটি সম্পন্ন হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
  }
  return fallback;
}

function makeNotification(params: {
  recipientType: 'admin' | 'customer';
  customerPhone?: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  requestDocId?: string;
  requestId?: string;
  orderId?: string;
  invoiceNumber?: string;
  nowIso: string;
}): AppNotification {
  return {
    id: `ntf_${generateId()}`,
    recipientType: params.recipientType,
    customerPhone: (params.customerPhone ?? '').slice(0, 40),
    eventType: params.eventType,
    title: params.title.slice(0, 160),
    message: params.message.slice(0, 500),
    requestDocId: (params.requestDocId ?? '').slice(0, 128),
    requestId: (params.requestId ?? '').slice(0, 64),
    orderId: (params.orderId ?? '').slice(0, 128),
    invoiceNumber: (params.invoiceNumber ?? '').slice(0, 64),
    read: false,
    createdAt: params.nowIso,
  };
}

function makeHistory(params: {
  requestDocId: string;
  requestId: string;
  orderId?: string;
  customerPhone: string;
  fromStatus: string;
  toStatus: string;
  actorType: 'customer' | 'admin' | 'staff' | 'system';
  actorName: string;
  note: string;
  nowIso: string;
}): OrderStatusHistoryEntry {
  return {
    id: `hist_${generateId()}`,
    requestDocId: params.requestDocId.slice(0, 128),
    requestId: params.requestId.slice(0, 64),
    orderId: (params.orderId ?? '').slice(0, 128),
    customerPhone: params.customerPhone.slice(0, 40),
    fromStatus: params.fromStatus.slice(0, 64),
    toStatus: params.toStatus.slice(0, 64),
    actorType: params.actorType,
    actorName: params.actorName.slice(0, 120),
    note: params.note.slice(0, 300),
    createdAt: params.nowIso,
  };
}

// ---------------------------------------------------------------------------
// Real-Time Subscriptions
// ---------------------------------------------------------------------------

export function subscribeOrderRequests(
  onData: (requests: OrderRequest[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orderRequests'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as OrderRequest);
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'orderRequests');
    }
  );
}

export function subscribeCustomerOrderRequests(
  customerPhone: string,
  onData: (requests: OrderRequest[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'orderRequests'),
    where('customerPhone', '==', customerPhone),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as OrderRequest);
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(list);
    },
    () => {
      onError?.('অর্ডার রিকোয়েস্ট লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    }
  );
}

export function subscribeOrders(
  onData: (orders: CustomerOrder[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CustomerOrder);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'orders');
    }
  );
}

export function subscribeCustomerOrders(
  customerPhone: string,
  onData: (orders: CustomerOrder[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'orders'),
    where('customerPhone', '==', customerPhone),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CustomerOrder);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {}
  );
}

export function subscribeOrderHistory(
  requestDocId: string,
  onData: (entries: OrderStatusHistoryEntry[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'orderStatusHistory'),
    where('requestDocId', '==', requestDocId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as OrderStatusHistoryEntry);
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(list);
    },
    () => {}
  );
}

export function subscribeAdminNotifications(
  onData: (notifications: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('recipientType', '==', 'admin'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AppNotification);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {}
  );
}

export function subscribeCustomerNotifications(
  customerPhone: string,
  onData: (notifications: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('recipientType', '==', 'customer'),
    where('customerPhone', '==', customerPhone),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AppNotification);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {}
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch {
    // Non-blocking UI action
  }
}

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    for (let i = 0; i < unread.length; i += 400) {
      const batch = writeBatch(db);
      for (const n of unread.slice(i, i + 400)) {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    }
  } catch {
    // Non-blocking UI action
  }
}

// ---------------------------------------------------------------------------
// Step 2: Customer Order Request Submission (NO confirmation, NO invoice, NO stock deduction)
// ---------------------------------------------------------------------------

export interface SubmitOrderRequestInput {
  product: CustomerProduct;
  customerName: string;
  customerPhone: string;
  sessionPhone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  customerNote?: string;
}

export async function submitCustomerOrderRequest(
  input: SubmitOrderRequestInput
): Promise<OrderRequest> {
  const customerName = input.customerName.trim().slice(0, 160);
  if (!customerName) {
    throw new Error('আপনার পূর্ণ নাম লিখুন।');
  }
  const parsedPhone = parseCustomerMobileNumber(input.customerPhone || input.sessionPhone);
  if (!parsedPhone.valid) {
    throw new Error(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
  }
  // Keep customerPhone anchored to session phone so the customer sees their own request immediately
  const sessionParsed = parseCustomerMobileNumber(input.sessionPhone);
  const ownerPhone = sessionParsed.valid ? sessionParsed.normalized : parsedPhone.normalized;

  const district = input.district.trim().slice(0, 80);
  const upazila = input.upazila.trim().slice(0, 80);
  const villageArea = input.villageArea.trim().slice(0, 160);
  const fullAddress = input.fullAddress.trim();

  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const deliveryAddress = buildSafeDeliveryAddress(fullAddress, villageArea, upazila, district);

  const quantity = Math.floor(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
    throw new Error('পণ্যের পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
  }

  const nowIso = new Date().toISOString();
  const requestDocId = `req_${generateId()}`;
  const requestId = generateShortCode('REQ');
  const customerId = buildCustomerIdFromPhone(ownerPhone);
  const customerNote = (input.customerNote ?? '').trim().slice(0, 500);

  const contactNote =
    parsedPhone.normalized !== ownerPhone
      ? `বিকল্প যোগাযোগ: ${parsedPhone.normalized}${customerNote ? ` · ${customerNote}` : ''}`.slice(0, 500)
      : customerNote;

  // Store lightweight image reference safely under 450KB limit
  const safeImage =
    input.product.imageDataUrl && input.product.imageDataUrl.length <= 440000
      ? input.product.imageDataUrl
      : '';

  const requestDoc: OrderRequest = {
    id: requestDocId,
    requestId,
    customerId,
    customerPhone: ownerPhone,
    customerName,
    district,
    upazila,
    villageArea,
    deliveryAddress,
    productId: input.product.id,
    productCode: (input.product.code || 'ITEM').trim().slice(0, 64),
    productName: (input.product.name || 'Product').trim().slice(0, 160),
    productImageDataUrl: safeImage,
    selectedSize: (input.selectedSize ?? '').trim().slice(0, 64),
    selectedColor: (input.selectedColor ?? '').trim().slice(0, 64),
    quantity,
    customerNote: contactNote,
    requestedAt: nowIso,
    status: 'PENDING_ADMIN_REVIEW',
    adminFinalPrice: 0,
    deliveryCharge: 0,
    discount: 0,
    finalTotal: 0,
    adminNote: '',
    offerVersion: 0,
    offerSentAt: '',
    offerExpiry: '',
    offerSentByUid: '',
    offerSentByName: '',
    confirmedOfferVersion: 0,
    customerResponseAt: '',
    cancelReason: '',
    finalOrderId: '',
    orderNumber: '',
    invoiceId: '',
    invoiceNumber: '',
    paymentStatus: 'unpaid',
    stockDeducted: false,
    stockShortage: false,
    updatedAt: nowIso,
  };

  const history = makeHistory({
    requestDocId,
    requestId,
    customerPhone: ownerPhone,
    fromStatus: 'NONE',
    toStatus: 'PENDING_ADMIN_REVIEW',
    actorType: 'customer',
    actorName: customerName,
    note: `অর্ডার রিকোয়েস্ট জমা (${input.product.name}, পরিমাণ: ${quantity})`,
    nowIso,
  });

  const adminNotification = makeNotification({
    recipientType: 'admin',
    eventType: 'NEW_ORDER_REQUEST',
    title: 'নতুন অর্ডার রিকোয়েস্ট এসেছে।',
    message: `${requestId} · ${customerName} (${ownerPhone}) · ${input.product.name} × ${quantity} · ঠিকানা: ${deliveryAddress}`,
    requestDocId,
    requestId,
    nowIso,
  });

  const customerNotification = makeNotification({
    recipientType: 'customer',
    customerPhone: ownerPhone,
    eventType: 'ORDER_REQUEST_SUBMITTED',
    title: 'অর্ডার রিকোয়েস্ট গ্রহণ করা হয়েছে',
    message: `আপনার রিকোয়েস্ট ${requestId} জমা হয়েছে। দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করে জানানো হবে।`,
    requestDocId,
    requestId,
    nowIso,
  });

  try {
    await setDoc(doc(db, 'orderRequests', requestDocId), stripUndefined({ ...requestDoc }));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orderRequests/${requestDocId}`);
  }

  // Secondary audit/notification writes are non-blocking so they never prevent order submission
  try {
    const secondaryBatch = writeBatch(db);
    secondaryBatch.set(doc(db, 'orderStatusHistory', history.id), stripUndefined({ ...history }));
    secondaryBatch.set(doc(db, 'notifications', adminNotification.id), stripUndefined({ ...adminNotification }));
    secondaryBatch.set(doc(db, 'notifications', customerNotification.id), stripUndefined({ ...customerNotification }));
    await secondaryBatch.commit();
  } catch (secErr) {
    console.error('Non-blocking order request history/notification write failed:', secErr);
  }

  return requestDoc;
}

export interface SubmitDirectCodOrderInput {
  product: CustomerProduct;
  customerName: string;
  customerPhone: string;
  sessionPhone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  deliveryOptionId: string;
  customerNote?: string;
}

export async function submitDirectCodOrder(
  input: SubmitDirectCodOrderInput
): Promise<{ order: CustomerOrder; request: OrderRequest }> {
  const customerName = input.customerName.trim().slice(0, 160);
  if (!customerName) throw new Error('আপনার পূর্ণ নাম লিখুন।');

  const parsedPhone = parseCustomerMobileNumber(input.customerPhone || input.sessionPhone);
  if (!parsedPhone.valid) {
    throw new Error(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
  }
  const sessionParsed = parseCustomerMobileNumber(input.sessionPhone);
  const ownerPhone = sessionParsed.valid ? sessionParsed.normalized : parsedPhone.normalized;

  const district = input.district.trim().slice(0, 80);
  const upazila = input.upazila.trim().slice(0, 80);
  const villageArea = input.villageArea.trim().slice(0, 160);
  const fullAddress = input.fullAddress.trim();
  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const deliveryAddress = buildSafeDeliveryAddress(fullAddress, villageArea, upazila, district);

  const quantity = Math.floor(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
    throw new Error('পণ্যের পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
  }

  const chosenDelivery =
    DELIVERY_OPTIONS.find((opt) => opt.id === input.deliveryOptionId) ?? DELIVERY_OPTIONS[0];
  if (
    !(ALLOWED_DIRECT_DELIVERY_CHARGES as readonly number[]).includes(chosenDelivery.charge)
  ) {
    throw new Error('সঠিক ডেলিভারি অপশন নির্বাচন করুন।');
  }

  const requestDocId = `req_${generateId()}`;
  const orderId = `ord_${requestDocId}`;
  const requestId = generateShortCode('REQ');
  const orderNumber = generateShortCode('ORD');
  const customerId = buildCustomerIdFromPhone(ownerPhone);
  const customerNote = (input.customerNote ?? '').trim().slice(0, 500);
  const contactNote =
    parsedPhone.normalized !== ownerPhone
      ? `বিকল্প যোগাযোগ: ${parsedPhone.normalized}${customerNote ? ` · ${customerNote}` : ''}`.slice(0, 500)
      : customerNote;

  const prodRef = doc(db, 'products', input.product.id);
  const reqRef = doc(db, 'orderRequests', requestDocId);
  const ordRef = doc(db, 'orders', orderId);

  // Pre-check deactivated/missing product so permission-denied on inactive products shows a clear Bengali message
  try {
    const preSnap = await getDoc(prodRef);
    if (!preSnap.exists()) {
      throw new Error('পণ্যটি আর পাওয়া যাচ্ছে না। অনুগ্রহ করে তালিকা রিফ্রেশ করুন।');
    }
    const preProd = preSnap.data() as Product;
    if (!preProd.active) {
      throw new Error('এই পণ্যটি বর্তমানে বন্ধ রয়েছে।');
    }
  } catch (preErr) {
    if (
      preErr instanceof Error &&
      (preErr.message.includes('পণ্যটি আর পাওয়া যাচ্ছে না') ||
        preErr.message.includes('বর্তমানে বন্ধ রয়েছে'))
    ) {
      throw preErr;
    }
    const lower = preErr instanceof Error ? preErr.message.toLowerCase() : String(preErr).toLowerCase();
    if (lower.includes('permission') || lower.includes('insufficient')) {
      throw new Error('দুঃখিত, এই পণ্যটি বর্তমানে বন্ধ বা অনুপলব্ধ রয়েছে। অনুগ্রহ করে তালিকা রিফ্রেশ করুন।');
    }
  }

  try {
    return await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(prodRef);
      if (!prodSnap.exists()) {
        throw new Error('পণ্যটি আর পাওয়া যাচ্ছে না। অনুগ্রহ করে তালিকা রিফ্রেশ করুন।');
      }
      const prod = prodSnap.data() as Product;
      if (!prod.active) {
        throw new Error('এই পণ্যটি বর্তমানে বন্ধ রয়েছে।');
      }
      const liveSellingPrice = parsePositivePrice(prod.sellingPrice) ?? 0;
      if (liveSellingPrice <= 0) {
        throw new Error('এই পণ্যের নির্ধারিত মূল্য এখন পরিবর্তন হয়েছে। অনুগ্রহ করে "অর্ডার রিকোয়েস্ট করুন" ব্যবহার করুন।');
      }
      const liveStock = Number(prod.stockQuantity ?? 0);
      if (liveStock < quantity) {
        throw new Error(
          liveStock <= 0
            ? 'দুঃখিত, এই পণ্যটি বর্তমানে স্টক আউট রয়েছে।'
            : `দুঃখিত, বর্তমানে মাত্র ${liveStock}টি স্টকে রয়েছে।`
        );
      }

      const unitPrice = roundMoney(liveSellingPrice);
      const deliveryCharge = chosenDelivery.charge;
      const pricing = calculateOrderTotal({
        unitPrice,
        quantity,
        deliveryCharge,
        discount: 0,
      });
      const finalTotal = pricing.finalTotal;
      const nowIso = new Date().toISOString();

      const safeImage =
        (prod.imageDataUrl && prod.imageDataUrl.length <= 440000
          ? prod.imageDataUrl
          : input.product.imageDataUrl && input.product.imageDataUrl.length <= 440000
            ? input.product.imageDataUrl
            : '');

      const requestDoc: OrderRequest = {
        id: requestDocId,
        requestId,
        customerId,
        customerPhone: ownerPhone,
        customerName,
        district,
        upazila,
        villageArea,
        deliveryAddress,
        productId: prod.id,
        productCode: (prod.code || input.product.code || 'ITEM').trim().slice(0, 64),
        productName: (prod.name || input.product.name || 'Product').trim().slice(0, 160),
        productImageDataUrl: safeImage,
        selectedSize: (input.selectedSize ?? '').trim().slice(0, 64),
        selectedColor: (input.selectedColor ?? '').trim().slice(0, 64),
        quantity,
        customerNote: contactNote,
        requestedAt: nowIso,
        status: 'CONFIRMED',
        adminFinalPrice: unitPrice,
        deliveryCharge,
        deliveryOption: chosenDelivery.labelBn,
        otherCharges: 0,
        discount: 0,
        finalTotal,
        adminNote: 'নির্ধারিত বিক্রয়মূল্যে সরাসরি ক্যাশ অন ডেলিভারি (COD) অর্ডার।',
        offerVersion: 1,
        offerSentAt: nowIso,
        offerExpiry: '',
        offerSentByUid: 'system',
        offerSentByName: 'Direct Checkout',
        confirmedOfferVersion: 1,
        customerResponseAt: nowIso,
        cancelReason: '',
        finalOrderId: orderId,
        orderNumber,
        invoiceId: '',
        invoiceNumber: '',
        paymentStatus: 'unpaid',
        orderType: 'direct',
        paymentMethod: 'cod',
        totalPaid: 0,
        dueAmount: finalTotal,
        paymentHistory: [],
        stockDeducted: false,
        stockShortage: false,
        updatedAt: nowIso,
      };

      const orderDoc: CustomerOrder = {
        id: orderId,
        orderNumber,
        requestDocId,
        requestId,
        customerId,
        customerPhone: ownerPhone,
        customerName,
        district,
        upazila,
        villageArea,
        deliveryAddress,
        productId: prod.id,
        productCode: (prod.code || input.product.code || 'ITEM').trim().slice(0, 64),
        productName: (prod.name || input.product.name || 'Product').trim().slice(0, 160),
        productImageDataUrl: safeImage,
        selectedSize: (input.selectedSize ?? '').trim().slice(0, 64),
        selectedColor: (input.selectedColor ?? '').trim().slice(0, 64),
        quantity,
        customerNote: contactNote,
        adminNote: 'নির্ধারিত বিক্রয়মূল্যে সরাসরি ক্যাশ অন ডেলিভারি (COD) অর্ডার।',
        adminFinalPrice: unitPrice,
        deliveryCharge,
        deliveryOption: chosenDelivery.labelBn,
        otherCharges: 0,
        discount: 0,
        finalTotal,
        offerVersion: 1,
        status: 'CONFIRMED',
        paymentStatus: 'unpaid',
        orderType: 'direct',
        paymentMethod: 'cod',
        totalPaid: 0,
        dueAmount: finalTotal,
        paymentHistory: [],
        invoiceId: '',
        invoiceNumber: '',
        stockDeducted: false,
        stockShortage: false,
        confirmedAt: nowIso,
        cancelReason: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const history = makeHistory({
        requestDocId,
        requestId,
        orderId,
        customerPhone: ownerPhone,
        fromStatus: 'NONE',
        toStatus: 'CONFIRMED',
        actorType: 'customer',
        actorName: customerName,
        note: `ডাইরেক্ট COD অর্ডার কনফার্ম (${orderNumber}) — ${prod.name} × ${quantity} · মোট ৳${finalTotal}`,
        nowIso,
      });

      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: 'ORDER_CONFIRMED',
        title: `নতুন ডাইরেক্ট COD অর্ডার (${orderNumber})`,
        message: `${customerName} (${ownerPhone}) · ${prod.name} × ${quantity} · মোট ৳${finalTotal} (COD) · ${deliveryAddress}`,
        requestDocId,
        requestId,
        orderId,
        nowIso,
      });

      const custNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: ownerPhone,
        eventType: 'ORDER_CONFIRMED',
        title: `অর্ডার কনফার্ম হয়েছে (${orderNumber})`,
        message: `আপনার "${prod.name}" (×${quantity}) অর্ডারটি কনফার্ম হয়েছে। মোট প্রদেয় (Cash on Delivery): ৳${finalTotal}।`,
        requestDocId,
        requestId,
        orderId,
        nowIso,
      });

      tx.set(reqRef, stripUndefined({ ...requestDoc }));
      tx.set(ordRef, stripUndefined({ ...orderDoc }));

      return { order: orderDoc, request: requestDoc, history, adminNtf, custNtf };
    }).then(async ({ order, request, history, adminNtf, custNtf }) => {
      // Secondary audit/notification writes are non-blocking after atomic order confirmation
      try {
        const secondaryBatch = writeBatch(db);
        secondaryBatch.set(doc(db, 'orderStatusHistory', history.id), stripUndefined({ ...history }));
        secondaryBatch.set(doc(db, 'notifications', adminNtf.id), stripUndefined({ ...adminNtf }));
        secondaryBatch.set(doc(db, 'notifications', custNtf.id), stripUndefined({ ...custNtf }));
        await secondaryBatch.commit();
      } catch (secErr) {
        console.error('Non-blocking direct order history/notification write failed:', secErr);
      }
      return { order, request };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('পণ্যটি আর পাওয়া যাচ্ছে না') ||
        err.message.includes('বর্তমানে বন্ধ রয়েছে') ||
        err.message.includes('নির্ধারিত মূল্য এখন পরিবর্তন হয়েছে') ||
        err.message.includes('দুঃখিত,'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function recordCustomerInquiryNotification(params: {
  product: CustomerProduct;
  customerPhone: string;
  channel: 'whatsapp' | 'call';
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const ntf = makeNotification({
    recipientType: 'admin',
    eventType: 'NEW_INQUIRY',
    title: 'নতুন পণ্যের জিজ্ঞাসা এসেছে',
    message: `${params.customerPhone} (${params.channel === 'whatsapp' ? 'WhatsApp' : 'ফোন কল'}) — ${params.product.name} (${params.product.code})`,
    nowIso,
  });
  try {
    await setDoc(doc(db, 'notifications', ntf.id), ntf);
  } catch {
    // Non-blocking inquiry log
  }
}

// ---------------------------------------------------------------------------
// Step 4: Admin Sets Final Agreed Price & Delivery Charge and Sends Offer
// ---------------------------------------------------------------------------

export async function sendAdminFinalOrderOffer(params: {
  request: OrderRequest;
  unitPrice: number;
  deliveryCharge: number;
  discount: number;
  adminNote: string;
  expiryHours: number;
  actor: UserRoleProfile;
}): Promise<void> {
  const { request, actor } = params;
  if (actor.role !== 'owner' && actor.role !== 'staff') {
    throw new Error('চূড়ান্ত দাম নির্ধারণের অনুমতি নেই।');
  }
  if (
    request.status !== 'PENDING_ADMIN_REVIEW' &&
    request.status !== 'AWAITING_CUSTOMER_CONFIRMATION'
  ) {
    throw new Error('এই রিকোয়েস্টটিতে এখন আর অফার পাঠানো যাবে না।');
  }

  const unitPrice = roundMoney(Number(params.unitPrice));
  const deliveryCharge = roundMoney(Number(params.deliveryCharge));
  const discount = roundMoney(Math.max(0, Number(params.discount) || 0));

  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new Error('পণ্যের চূড়ান্ত একক দাম ০ টাকার বেশি হতে হবে।');
  }
  if (!Number.isFinite(deliveryCharge) || deliveryCharge < 0) {
    throw new Error('ডেলিভারি চার্জ ০ বা তার বেশি হতে হবে।');
  }

  const breakdown = calculateOrderTotal({
    unitPrice,
    quantity: request.quantity,
    deliveryCharge,
    discount,
  });

  if (discount > breakdown.productTotal + breakdown.deliveryCharge) {
    throw new Error('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না।');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const safeHours = Math.max(1, Math.min(336, Math.floor(Number(params.expiryHours) || 48)));
  const expiryIso = new Date(now.getTime() + safeHours * 60 * 60 * 1000).toISOString();
  const nextVersion = (request.offerVersion || 0) + 1;
  const adminNote = params.adminNote.trim().slice(0, 500);

  const isRevision = request.status === 'AWAITING_CUSTOMER_CONFIRMATION' && request.offerVersion > 0;

  const history = makeHistory({
    requestDocId: request.id,
    requestId: request.requestId,
    customerPhone: request.customerPhone,
    fromStatus: request.status,
    toStatus: 'AWAITING_CUSTOMER_CONFIRMATION',
    actorType: actor.role === 'owner' ? 'admin' : 'staff',
    actorName: actor.displayName,
    note: isRevision
      ? `অফার সংশোধন (v${nextVersion}): দর ৳${breakdown.unitPrice}, ডেলিভারি ৳${breakdown.deliveryCharge}, ছাড় ৳${breakdown.discount}, মোট ৳${breakdown.finalTotal}`
      : `চূড়ান্ত দাম পাঠানো হয়েছে: দর ৳${breakdown.unitPrice} × ${request.quantity} + ডেলিভারি ৳${breakdown.deliveryCharge} - ছাড় ৳${breakdown.discount} = ৳${breakdown.finalTotal}`,
    nowIso,
  });

  const customerOfferNtf = makeNotification({
    recipientType: 'customer',
    customerPhone: request.customerPhone,
    eventType: isRevision ? 'FINAL_PRICE_SET' : 'READY_FOR_CONFIRMATION',
    title: isRevision
      ? `সংশোধিত চূড়ান্ত অর্ডার প্রস্তুত (${request.requestId})`
      : `আপনার চূড়ান্ত অর্ডার প্রস্তুত (${request.requestId})`,
    message: `${request.productName} — দাম ৳${breakdown.unitPrice}, ডেলিভারি ৳${breakdown.deliveryCharge}, ছাড় ৳${breakdown.discount}, সর্বমোট ৳${breakdown.finalTotal}। অনুগ্রহ করে অর্ডার পর্যালোচনা ও কনফার্ম করুন।`,
    requestDocId: request.id,
    requestId: request.requestId,
    nowIso,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'orderRequests', request.id), {
    status: 'AWAITING_CUSTOMER_CONFIRMATION',
    adminFinalPrice: breakdown.unitPrice,
    deliveryCharge: breakdown.deliveryCharge,
    discount: breakdown.discount,
    finalTotal: breakdown.finalTotal,
    adminNote,
    offerVersion: nextVersion,
    offerSentAt: nowIso,
    offerExpiry: expiryIso,
    offerSentByUid: actor.uid,
    offerSentByName: actor.displayName.slice(0, 120),
    confirmedOfferVersion: 0,
    stockShortage: false,
    updatedAt: nowIso,
  });
  batch.set(doc(db, 'orderStatusHistory', history.id), history);
  batch.set(doc(db, 'notifications', customerOfferNtf.id), customerOfferNtf);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orderRequests/${request.id}`);
  }
}

// ---------------------------------------------------------------------------
// Step 6: Atomic Customer Final Order Confirmation (Duplicate-Safe!)
// ---------------------------------------------------------------------------

export async function confirmCustomerFinalOrder(params: {
  request: OrderRequest;
  customerPhone: string;
}): Promise<{ orderId: string; orderNumber: string; alreadyConfirmed: boolean }> {
  const { request, customerPhone } = params;
  const sessionParsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = sessionParsed.valid ? sessionParsed.normalized : customerPhone.trim();

  if (request.customerPhone !== callerPhone) {
    throw new Error('আপনি শুধুমাত্র নিজের অর্ডার কনফার্ম করতে পারবেন।');
  }

  const reqRef = doc(db, 'orderRequests', request.id);
  const orderId = `ord_${request.id}`;
  const orderRef = doc(db, 'orders', orderId);
  const prodRef = doc(db, 'products', request.productId);

  let shortageDetected: { available: number; needed: number; req: OrderRequest } | null = null;

  // Guard against deactivated products (active == false) being unreadable to customers under rules
  try {
    await getDoc(prodRef);
  } catch (preErr) {
    const msg = preErr instanceof Error ? preErr.message.toLowerCase() : String(preErr).toLowerCase();
    if (msg.includes('permission') || msg.includes('insufficient')) {
      const nowIso = new Date().toISOString();
      const ntf = makeNotification({
        recipientType: 'admin',
        eventType: 'STOCK_SHORTAGE',
        title: `নিষ্ক্রিয়/স্টক সংকট পণ্যে অর্ডার কনফার্ম হয়নি`,
        message: `${request.requestId} · ${request.productName} (পণ্যটি বর্তমানে নিষ্ক্রিয় বা স্টকে নেই)`,
        requestDocId: request.id,
        requestId: request.requestId,
        nowIso,
      });
      await setDoc(doc(db, 'notifications', ntf.id), ntf).catch(() => {});
      throw new Error('দুঃখিত, এই পণ্যটি বর্তমানে অনুপলব্ধ বা স্টক শেষ। অনুগ্রহ করে দোকানে যোগাযোগ করুন।');
    }
  }

  try {
    const result = await runTransaction(db, async (tx) => {
      const [freshReqSnap, freshOrderSnap, prodSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(orderRef),
        tx.get(prodRef),
      ]);

      if (!freshReqSnap.exists()) {
        throw new Error('অর্ডার রিকোয়েস্টটি খুঁজে পাওয়া যায়নি।');
      }
      const freshReq = freshReqSnap.data() as OrderRequest;

      if (freshReq.customerPhone !== callerPhone) {
        throw new Error('এই অর্ডার কনফার্ম করার অনুমতি আপনার নেই।');
      }

      // Idempotency guard: if customer clicks CONFIRM ORDER twice, return existing order cleanly
      if (freshOrderSnap.exists() || (freshReq.status !== 'AWAITING_CUSTOMER_CONFIRMATION' && freshReq.finalOrderId)) {
        return {
          orderId: freshReq.finalOrderId || orderId,
          orderNumber: freshReq.orderNumber || (freshOrderSnap.data() as CustomerOrder | undefined)?.orderNumber || '',
          alreadyConfirmed: true,
        };
      }

      if (freshReq.status !== 'AWAITING_CUSTOMER_CONFIRMATION') {
        throw new Error('এই অর্ডারটি এখনো কনফার্মেশনের জন্য প্রস্তুত নয় অথবা বাতিল করা হয়েছে।');
      }

      if (freshReq.offerVersion !== request.offerVersion) {
        throw new Error('দোকান থেকে দাম সংশোধন করা হয়েছে। অনুগ্রহ করে নতুন মূল্য দেখে আবার কনফার্ম করুন।');
      }

      if (freshReq.adminFinalPrice <= 0) {
        throw new Error('দোকান থেকে এখনো চূড়ান্ত দাম নির্ধারণ করা হয়নি।');
      }

      if (isOfferExpired(freshReq.offerExpiry)) {
        throw new Error('এই অফারটির মেয়াদ শেষ হয়ে গেছে। নতুন দাম জানতে দোকানে যোগাযোগ করুন।');
      }

      // Live stock validation before confirming
      const nowIso = new Date().toISOString();
      if (!prodSnap.exists()) {
        shortageDetected = { available: 0, needed: freshReq.quantity, req: freshReq };
        tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
        return { orderId: '', orderNumber: '', alreadyConfirmed: false };
      }
      const prod = prodSnap.data() as Product;
      const available = Number(prod.stockQuantity ?? 0);
      if (prod.active === false || available < freshReq.quantity) {
        shortageDetected = { available: prod.active === false ? 0 : available, needed: freshReq.quantity, req: freshReq };
        tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
        return { orderId: '', orderNumber: '', alreadyConfirmed: false };
      }

      const orderNumber = generateShortCode('ORD');
      const orderDoc: CustomerOrder = {
        id: orderId,
        orderNumber,
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        customerId: freshReq.customerId,
        customerPhone: freshReq.customerPhone,
        customerName: freshReq.customerName,
        district: freshReq.district,
        upazila: freshReq.upazila,
        villageArea: freshReq.villageArea,
        deliveryAddress: freshReq.deliveryAddress,
        productId: freshReq.productId,
        productCode: freshReq.productCode,
        productName: freshReq.productName,
        productImageDataUrl: freshReq.productImageDataUrl,
        selectedSize: freshReq.selectedSize,
        selectedColor: freshReq.selectedColor,
        quantity: freshReq.quantity,
        customerNote: freshReq.customerNote,
        adminNote: freshReq.adminNote,
        adminFinalPrice: freshReq.adminFinalPrice,
        deliveryCharge: freshReq.deliveryCharge,
        discount: freshReq.discount,
        finalTotal: freshReq.finalTotal,
        offerVersion: freshReq.offerVersion,
        status: 'CONFIRMED',
        paymentStatus: 'unpaid',
        invoiceId: '',
        invoiceNumber: '',
        stockDeducted: false,
        stockShortage: false,
        confirmedAt: nowIso,
        cancelReason: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const history = makeHistory({
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        orderId,
        customerPhone: freshReq.customerPhone,
        fromStatus: 'AWAITING_CUSTOMER_CONFIRMATION',
        toStatus: 'CONFIRMED',
        actorType: 'customer',
        actorName: freshReq.customerName,
        note: `কাস্টমার চূড়ান্ত অর্ডার কনফার্ম করেছেন (${orderNumber}) · মোট ৳${freshReq.finalTotal}`,
        nowIso,
      });

      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: 'ORDER_CONFIRMED',
        title: `অর্ডার কনফার্ম হয়েছে (${orderNumber})`,
        message: `${freshReq.customerName} (${freshReq.customerPhone}) · ${freshReq.productName} × ${freshReq.quantity} · সর্বমোট ৳${freshReq.finalTotal}`,
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        orderId,
        nowIso,
      });

      const customerNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: freshReq.customerPhone,
        eventType: 'ORDER_CONFIRMED',
        title: `আপনার অর্ডার কনফার্ম হয়েছে (${orderNumber})`,
        message: `${freshReq.productName} × ${freshReq.quantity} · সর্বমোট ৳${freshReq.finalTotal}। আপনার অর্ডারটি এখন প্রক্রিয়াধীন এবং শীঘ্রই অফিসিয়াল ইনভয়েস প্রস্তুত হবে।`,
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        orderId,
        nowIso,
      });

      tx.set(orderRef, orderDoc);
      tx.update(reqRef, {
        status: 'CONFIRMED',
        confirmedOfferVersion: freshReq.offerVersion,
        customerResponseAt: nowIso,
        finalOrderId: orderId,
        orderNumber,
        updatedAt: nowIso,
      });
      tx.set(doc(db, 'orderStatusHistory', history.id), history);
      tx.set(doc(db, 'notifications', adminNtf.id), adminNtf);
      tx.set(doc(db, 'notifications', customerNtf.id), customerNtf);

      return { orderId, orderNumber, alreadyConfirmed: false };
    });

    if (shortageDetected !== null) {
      const s = shortageDetected as { available: number; needed: number; req: OrderRequest };
      const nowIso = new Date().toISOString();
      const ntf = makeNotification({
        recipientType: 'admin',
        eventType: 'STOCK_SHORTAGE',
        title: `স্টক সংকটের কারণে অর্ডার কনফার্ম হয়নি`,
        message: `${s.req.requestId} · ${s.req.productName} (প্রয়োজন: ${s.needed}, বর্তমান স্টক: ${s.available})`,
        requestDocId: s.req.id,
        requestId: s.req.requestId,
        nowIso,
      });
      await setDoc(doc(db, 'notifications', ntf.id), ntf).catch(() => {});
      throw new Error(
        `দুঃখিত, এই পণ্যটির পর্যাপ্ত স্টক নেই (বর্তমান স্টক: ${s.available}টি, প্রয়োজন: ${s.needed}টি)। অনুগ্রহ করে দোকানে যোগাযোগ করুন।`
      );
    }

    return result;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('দুঃখিত') ||
        err.message.includes('মেয়াদ') ||
        err.message.includes('দাম সংশোধন') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('খুঁজে পাওয়া যায়নি') ||
        err.message.includes('প্রস্তুত নয়') ||
        err.message.includes('চূড়ান্ত দাম'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `orderRequests/${request.id}`);
  }
}

// ---------------------------------------------------------------------------
// Step 7: Customer Cancel Order BEFORE Confirmation (no invoice, no stock deduct)
// ---------------------------------------------------------------------------

export async function cancelOrderRequestByCustomer(params: {
  request: OrderRequest;
  customerPhone: string;
  reason?: string;
}): Promise<void> {
  const { request, customerPhone } = params;
  const sessionParsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = sessionParsed.valid ? sessionParsed.normalized : customerPhone.trim();

  if (request.customerPhone !== callerPhone) {
    throw new Error('আপনি শুধুমাত্র নিজের অর্ডার বাতিল করতে পারবেন।');
  }

  const reqRef = doc(db, 'orderRequests', request.id);
  const cleanReason = (params.reason?.trim() || 'কাস্টমার নিজে বাতিল করেছেন').slice(0, 300);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new Error('অর্ডার রিকোয়েস্টটি পাওয়া যায়নি।');
      }
      const fresh = snap.data() as OrderRequest;
      if (fresh.customerPhone !== callerPhone) {
        throw new Error('এই রিকোয়েস্ট বাতিল করার অনুমতি নেই।');
      }
      if (fresh.status === 'CUSTOMER_CANCELLED') {
        return;
      }
      if (
        fresh.status !== 'PENDING_ADMIN_REVIEW' &&
        fresh.status !== 'AWAITING_CUSTOMER_CONFIRMATION'
      ) {
        throw new Error('অর্ডার কনফার্ম হয়ে যাওয়ার পর বাতিল করতে দোকানের সাথে যোগাযোগ করুন।');
      }

      const nowIso = new Date().toISOString();
      const history = makeHistory({
        requestDocId: fresh.id,
        requestId: fresh.requestId,
        customerPhone: fresh.customerPhone,
        fromStatus: fresh.status,
        toStatus: 'CUSTOMER_CANCELLED',
        actorType: 'customer',
        actorName: fresh.customerName,
        note: `কাস্টমার বাতিল করেছেন: ${cleanReason}`,
        nowIso,
      });

      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: 'CUSTOMER_CANCELLED',
        title: `কাস্টমার রিকোয়েস্ট বাতিল করেছেন (${fresh.requestId})`,
        message: `${fresh.customerName} (${fresh.customerPhone}) · ${fresh.productName} · কারণ: ${cleanReason}`,
        requestDocId: fresh.id,
        requestId: fresh.requestId,
        nowIso,
      });

      const custNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: fresh.customerPhone,
        eventType: 'ORDER_CANCELLED',
        title: `অর্ডার রিকোয়েস্ট বাতিল হয়েছে (${fresh.requestId})`,
        message: `${fresh.productName}-এর রিকোয়েস্টটি বাতিল করা হয়েছে। কোনো ইনভয়েস তৈরি হয়নি বা স্টক কাটা হয়নি।`,
        requestDocId: fresh.id,
        requestId: fresh.requestId,
        nowIso,
      });

      tx.update(reqRef, {
        status: 'CUSTOMER_CANCELLED',
        customerResponseAt: nowIso,
        cancelReason: cleanReason,
        updatedAt: nowIso,
      });
      tx.set(doc(db, 'orderStatusHistory', history.id), history);
      tx.set(doc(db, 'notifications', adminNtf.id), adminNtf);
      tx.set(doc(db, 'notifications', custNtf.id), custNtf);
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('কনফার্ম হয়ে যাওয়ার') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `orderRequests/${request.id}`);
  }
}

// ---------------------------------------------------------------------------
// Step 11 & 12: Atomic Idempotent Official Invoice Generation & Stock Deduction
// (Runs exclusively under authorized Admin/Staff session inside runTransaction!)
// ---------------------------------------------------------------------------

export async function finalizeConfirmedOrderWithInvoice(params: {
  order: CustomerOrder;
  settings: BusinessSettings;
  customers: Customer[];
  productCosts: ProductCost[] | null;
  actor: UserRoleProfile;
}): Promise<{ invoiceNumber: string; created: boolean; shortage?: boolean }> {
  const { order, settings, customers, productCosts, actor } = params;
  if (actor.role !== 'owner' && actor.role !== 'staff') {
    throw new Error('ইনভয়েস তৈরির অনুমতি শুধুমাত্র অ্যাডমিন বা স্টাফের রয়েছে।');
  }
  if (order.invoiceId) {
    return { invoiceNumber: order.invoiceNumber, created: false };
  }
  if (order.status === 'ADMIN_CANCELLED') {
    return { invoiceNumber: '', created: false };
  }

  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);
  const prodRef = doc(db, 'products', order.productId);
  const counterRef = doc(db, 'counters', 'invoiceSeq');
  const invoiceId = `inv_${order.id}`; // Deterministic 1:1 ID — duplicate invoices mathematically impossible!
  const invoiceRef = doc(db, 'invoices', invoiceId);

  const costsById = new Map((productCosts ?? []).map((c) => [c.productId, c]));
  let shortageInfo: { needed: number; available: number } | null = null;

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const [freshOrderSnap, freshReqSnap, freshInvSnap, prodSnap, counterSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(reqRef),
        tx.get(invoiceRef),
        tx.get(prodRef),
        tx.get(counterRef),
      ]);

      if (!freshOrderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const freshOrder = freshOrderSnap.data() as CustomerOrder;

      // Strict idempotency: never create duplicate invoice or deduct stock twice
      if (freshOrder.invoiceId || freshInvSnap.exists()) {
        return {
          invoiceNumber:
            freshOrder.invoiceNumber ||
            (freshInvSnap.data() as Invoice | undefined)?.invoiceNumber ||
            '',
          created: false,
        };
      }

      if (freshOrder.status === 'ADMIN_CANCELLED') {
        return { invoiceNumber: '', created: false };
      }

      const nowIso = new Date().toISOString();

      if (!prodSnap.exists()) {
        shortageInfo = { needed: freshOrder.quantity, available: 0 };
        tx.update(orderRef, { stockShortage: true, updatedAt: nowIso });
        if (freshReqSnap.exists()) {
          tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
        }
        return { invoiceNumber: '', created: false, shortage: true };
      }

      const prod = prodSnap.data() as Product;
      const previousStock = Number(prod.stockQuantity ?? 0);
      if (previousStock < freshOrder.quantity) {
        shortageInfo = { needed: freshOrder.quantity, available: previousStock };
        tx.update(orderRef, { stockShortage: true, updatedAt: nowIso });
        if (freshReqSnap.exists()) {
          tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
        }
        return { invoiceNumber: '', created: false, shortage: true };
      }

      let seq = counterSnap.exists()
        ? Number((counterSnap.data() as { nextSeq?: number }).nextSeq ?? 1)
        : Math.max(1, settings.nextInvoiceSeq || 1);
      if (!Number.isFinite(seq) || seq < 1) seq = 1;
      const invoiceNumber = formatInvoiceNumber(settings.invoicePrefix, seq);

      const productTotal = mulMoney(freshOrder.quantity, freshOrder.adminFinalPrice);
      const deliveryCharge = roundMoney(Math.max(0, freshOrder.deliveryCharge));
      const subtotalWithDelivery = roundMoney(productTotal + deliveryCharge);
      const discount = roundMoney(Math.max(0, Math.min(freshOrder.discount, subtotalWithDelivery)));

      const financials = computeInvoiceFinancials({
        subtotal: subtotalWithDelivery,
        discount,
        payments: [],
        allowAdvance: false,
      });

      const variantSuffix = [
        freshOrder.selectedSize ? `সাইজ: ${freshOrder.selectedSize}` : '',
        freshOrder.selectedColor ? `রঙ: ${freshOrder.selectedColor}` : '',
      ]
        .filter(Boolean)
        .join(', ');

      const item: InvoiceItem = stripUndefined({
        id: `itm_${freshOrder.id}`,
        productId: prod.id,
        productCode: prod.code,
        mainCategory: inferMainCategory(prod),
        description: `${freshOrder.productName}${variantSuffix ? ` (${variantSuffix})` : ''}`.slice(0, 160),
        quantity: freshOrder.quantity,
        unitPrice: freshOrder.adminFinalPrice,
        lineTotal: productTotal,
      });

      const cleanPhone = normalizePhone(freshOrder.customerPhone).slice(0, 40);
      const matchedCustomer = customers.find((c) => c.phone === cleanPhone);
      const customerDoc: Customer = matchedCustomer
        ? {
            ...matchedCustomer,
            name: freshOrder.customerName,
            address: freshOrder.deliveryAddress.slice(0, 300),
            updatedAt: nowIso,
          }
        : {
            id: freshOrder.customerId,
            name: freshOrder.customerName,
            phone: cleanPhone,
            address: freshOrder.deliveryAddress.slice(0, 300),
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      const invoiceDate = getDhakaDateString();
      const invoiceTime = getDhakaTimeString();
      const invoiceDoc: Invoice = stripUndefined({
        id: invoiceId,
        invoiceNumber,
        invoiceType: 'itemized' as const,
        customerId: customerDoc.id,
        customerName: customerDoc.name,
        customerPhone: customerDoc.phone,
        invoiceDate,
        invoiceTime,
        items: [item],
        subtotal: financials.subtotal,
        discount: financials.discount,
        grandTotal: financials.grandTotal,
        payments: [],
        totalPaid: 0,
        dueAmount: financials.dueAmount,
        advanceAmount: 0,
        status: 'unpaid' as const,
        notes: (
          `অর্ডার নং: ${freshOrder.orderNumber}` +
          (freshOrder.adminNote ? ` · ${freshOrder.adminNote}` : '')
        ).slice(0, 500),
        auditHistory: [
          {
            id: generateId(),
            timestamp: nowIso,
            action: 'created' as const,
            actorUid: actor.uid,
            actorName: actor.displayName,
            summary: `কাস্টমার অর্ডার (${freshOrder.orderNumber}) থেকে স্বয়ংক্রিয় ইনভয়েস ${invoiceNumber} তৈরি · মোট ৳${financials.grandTotal} (পেমেন্ট অপরিশোধিত)`,
          },
        ],
        profitSynced: actor.role === 'owner',
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 120),
        createdByRole: actor.role,
        orderId: freshOrder.id,
        orderRequestId: freshOrder.requestId,
        deliveryCharge,
        deliveryOption: freshOrder.deliveryOption,
        deliveryAddress: freshOrder.deliveryAddress.slice(0, 400),
        orderStatus: freshOrder.status,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const newStock = Math.max(0, previousStock - freshOrder.quantity);
      const movId = `mov_${freshOrder.id}`;
      const movement: StockMovement = {
        id: movId,
        productId: prod.id,
        productCode: prod.code,
        productName: prod.name,
        mainCategory: inferMainCategory(prod),
        type: 'sale_deduction',
        quantityDelta: -freshOrder.quantity,
        previousStock,
        newStock,
        invoiceNumber,
        note: `অনলাইন অর্ডার ${freshOrder.orderNumber} (${freshOrder.customerName})`,
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 120),
        createdAt: nowIso,
      };

      tx.set(counterRef, { nextSeq: seq + 1, updatedAt: nowIso });
      tx.set(doc(db, 'customers', customerDoc.id), stripUndefined({ ...customerDoc }));
      tx.set(invoiceRef, invoiceDoc);
      tx.update(prodRef, { stockQuantity: newStock, updatedAt: nowIso });
      tx.set(doc(db, 'stockMovements', movId), movement);

      // Owner writes pure product profit ledger (EXCLUDING delivery charge!)
      if (actor.role === 'owner') {
        const costRecord = costsById.get(prod.id);
        const purchaseCostPerUnit = roundMoney(costRecord?.purchaseCost ?? 0);
        const unitProfit = roundMoney(freshOrder.adminFinalPrice - purchaseCostPerUnit);
        const ledgerEntry: SalesProfitLedgerEntry = {
          id: `ledger_${invoiceId}_0`,
          invoiceId,
          invoiceNumber,
          saleDate: invoiceDate,
          saleTime: invoiceTime,
          customerName: freshOrder.customerName,
          customerPhone: cleanPhone,
          productId: prod.id,
          productCode: prod.code,
          productName: item.description.slice(0, 160),
          mainCategory: inferMainCategory(prod),
          quantity: freshOrder.quantity,
          purchaseCostPerUnit,
          finalSellingPricePerUnit: freshOrder.adminFinalPrice,
          unitProfit,
          totalPurchaseCost: mulMoney(freshOrder.quantity, purchaseCostPerUnit),
          totalSellingAmount: productTotal,
          grossProfit: roundMoney(unitProfit * freshOrder.quantity),
          invoiceDiscount: discount,
          status: 'active',
          soldByUid: actor.uid,
          soldByName: actor.displayName.slice(0, 120),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        tx.set(doc(db, 'salesProfitLedger', ledgerEntry.id), ledgerEntry);
      }

      const orderUpdatePayload: Record<string, unknown> = {
        invoiceId,
        invoiceNumber,
        stockDeducted: true,
        stockShortage: false,
        updatedAt: nowIso,
      };
      if (actor.role === 'owner') {
        orderUpdatePayload.totalPaid = 0;
        orderUpdatePayload.dueAmount = financials.grandTotal;
        orderUpdatePayload.paymentHistory = freshOrder.paymentHistory ?? [];
      }

      tx.update(orderRef, orderUpdatePayload);

      if (freshReqSnap.exists()) {
        tx.update(reqRef, orderUpdatePayload);
      }

      const history = makeHistory({
        requestDocId: freshOrder.requestDocId,
        requestId: freshOrder.requestId,
        orderId: freshOrder.id,
        customerPhone: freshOrder.customerPhone,
        fromStatus: freshOrder.status,
        toStatus: freshOrder.status,
        actorType: actor.role === 'owner' ? 'admin' : 'staff',
        actorName: actor.displayName,
        note: `অফিসিয়াল ইনভয়েস ${invoiceNumber} তৈরি ও স্টক হালনাগাদ (${previousStock} → ${newStock})`,
        nowIso,
      });
      tx.set(doc(db, 'orderStatusHistory', history.id), history);

      return { invoiceNumber, created: true };
    });

    if (shortageInfo !== null) {
      const s = shortageInfo as { needed: number; available: number };
      const nowIso = new Date().toISOString();
      const ntf = makeNotification({
        recipientType: 'admin',
        eventType: 'STOCK_SHORTAGE',
        title: `স্টক সংকট — ইনভয়েস তৈরি হয়নি (${order.orderNumber})`,
        message: `${order.productName} (প্রয়োজন: ${s.needed}টি, বর্তমান স্টক: ${s.available}টি)। স্টক বাড়িয়ে আবার চেষ্টা করুন।`,
        requestDocId: order.requestDocId,
        requestId: order.requestId,
        orderId: order.id,
        nowIso,
      });
      await setDoc(doc(db, 'notifications', ntf.id), ntf).catch(() => {});
    }

    return outcome;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${order.id}`);
  }
}

// ---------------------------------------------------------------------------
// Step 10: Admin Order Status Progression & Cancellation (with Stock Restore)
// ---------------------------------------------------------------------------

export async function updateAdminOrderStatus(params: {
  order: CustomerOrder;
  nextStatus: OrderStatus;
  reason?: string;
  invoices: Invoice[];
  products: Product[];
  salesProfitLedger: SalesProfitLedgerEntry[];
  actor: UserRoleProfile;
}): Promise<void> {
  const { order, nextStatus, invoices, products, salesProfitLedger, actor } = params;
  if (actor.role !== 'owner' && actor.role !== 'staff') {
    throw new Error('অর্ডার স্ট্যাটাস পরিবর্তনের অনুমতি নেই।');
  }
  if (order.status === 'ADMIN_CANCELLED') {
    throw new Error('বাতিলকৃত অর্ডার পরিবর্তন করা যাবে না।');
  }
  if (order.status === nextStatus) return;

  const nowIso = new Date().toISOString();

  if (nextStatus === 'ADMIN_CANCELLED') {
    if (actor.role !== 'owner') {
      throw new Error('কনফার্ম হওয়া অর্ডার বাতিল করার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
    }
    const cleanReason = (params.reason?.trim() || 'দোকান থেকে অর্ডার বাতিল করা হয়েছে').slice(0, 300);

    // If an official invoice already exists, use the existing atomic invoice VOID + stock restore workflow!
    if (order.invoiceId) {
      const targetInvoice = invoices.find((i) => i.id === order.invoiceId);
      if (targetInvoice && targetInvoice.status !== 'cancelled') {
        await cancelCloudInvoice({
          invoice: targetInvoice,
          reason: `অর্ডার ${order.orderNumber} বাতিল — ${cleanReason}`,
          products,
          ledgerEntries: salesProfitLedger,
          actor,
        });
      }
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: 'ADMIN_CANCELLED',
      paymentStatus: 'cancelled',
      cancelReason: cleanReason,
      updatedAt: nowIso,
    });
    batch.update(doc(db, 'orderRequests', order.requestDocId), {
      status: 'ADMIN_CANCELLED',
      paymentStatus: 'cancelled',
      cancelReason: cleanReason,
      updatedAt: nowIso,
    });
    if (order.invoiceId) {
      batch.update(doc(db, 'invoices', order.invoiceId), {
        orderStatus: 'ADMIN_CANCELLED',
        updatedAt: nowIso,
      });
    }

    const history = makeHistory({
      requestDocId: order.requestDocId,
      requestId: order.requestId,
      orderId: order.id,
      customerPhone: order.customerPhone,
      fromStatus: order.status,
      toStatus: 'ADMIN_CANCELLED',
      actorType: 'admin',
      actorName: actor.displayName,
      note: `দোকান থেকে বাতিল: ${cleanReason}`,
      nowIso,
    });

    const custNtf = makeNotification({
      recipientType: 'customer',
      customerPhone: order.customerPhone,
      eventType: 'ORDER_CANCELLED',
      title: `অর্ডার বাতিল হয়েছে (${order.orderNumber})`,
      message: `${order.productName} অর্ডারটি দোকান থেকে বাতিল করা হয়েছে। কারণ: ${cleanReason}`,
      requestDocId: order.requestDocId,
      requestId: order.requestId,
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      nowIso,
    });

    batch.set(doc(db, 'orderStatusHistory', history.id), history);
    batch.set(doc(db, 'notifications', custNtf.id), custNtf);
    await batch.commit();
    return;
  }

  const eventMap: Record<Exclude<OrderStatus, 'ADMIN_CANCELLED' | 'CONFIRMED'>, { event: NotificationEventType; title: string; msg: string }> = {
    PROCESSING: {
      event: 'ORDER_PROCESSING',
      title: `অর্ডার প্রস্তুত হচ্ছে (${order.orderNumber})`,
      msg: `আপনার "${order.productName}" অর্ডারটি এখন প্রস্তুত করা হচ্ছে।`,
    },
    READY_FOR_DELIVERY: {
      event: 'ORDER_READY_FOR_DELIVERY',
      title: `ডেলিভারির জন্য প্রস্তুত (${order.orderNumber})`,
      msg: `আপনার "${order.productName}" অর্ডারটি ডেলিভারির জন্য প্যাক করা হয়েছে।`,
    },
    SHIPPED: {
      event: 'ORDER_SHIPPED',
      title: `অর্ডার পাঠানো হয়েছে (${order.orderNumber})`,
      msg: `আপনার "${order.productName}" অর্ডারটি ডেলিভারিতে/কুরিয়ারে পাঠানো হয়েছে।`,
    },
    DELIVERED: {
      event: 'ORDER_DELIVERED',
      title: `ডেলিভারি সম্পন্ন হয়েছে (${order.orderNumber})`,
      msg: `ধন্যবাদ! আপনার "${order.productName}" অর্ডারটি সফলভাবে ডেলিভারি হয়েছে।`,
    },
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: nextStatus,
    updatedAt: nowIso,
  });
  batch.update(doc(db, 'orderRequests', order.requestDocId), {
    status: nextStatus,
    updatedAt: nowIso,
  });
  if (order.invoiceId) {
    batch.update(doc(db, 'invoices', order.invoiceId), {
      orderStatus: nextStatus,
      updatedAt: nowIso,
    });
  }

  const meta =
    nextStatus === 'CONFIRMED'
      ? {
          event: 'ORDER_CONFIRMED' as NotificationEventType,
          title: `অর্ডার কনফার্ম হয়েছে (${order.orderNumber})`,
          msg: `আপনার "${order.productName}" অর্ডারটি কনফার্ম রয়েছে।`,
        }
      : eventMap[nextStatus];

  const history = makeHistory({
    requestDocId: order.requestDocId,
    requestId: order.requestId,
    orderId: order.id,
    customerPhone: order.customerPhone,
    fromStatus: order.status,
    toStatus: nextStatus,
    actorType: actor.role === 'owner' ? 'admin' : 'staff',
    actorName: actor.displayName,
    note: params.reason?.trim() || meta.title,
    nowIso,
  });

  const custNtf = makeNotification({
    recipientType: 'customer',
    customerPhone: order.customerPhone,
    eventType: meta.event,
    title: meta.title,
    message: meta.msg,
    requestDocId: order.requestDocId,
    requestId: order.requestId,
    orderId: order.id,
    invoiceNumber: order.invoiceNumber,
    nowIso,
  });

  batch.set(doc(db, 'orderStatusHistory', history.id), history);
  batch.set(doc(db, 'notifications', custNtf.id), custNtf);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export function getShopFallbackName(settings: BusinessSettings): string {
  return settings.shopName || DEFAULT_SHOP_NAME;
}
