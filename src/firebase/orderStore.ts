import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppNotification,
  BusinessSettings,
  CartOrderItem,
  Customer,
  CustomerOrder,
  CustomerProduct,
  CustomerVoucher,
  DeliveryChargeSettings,
  DeliveryDestination,
  Invoice,
  InvoiceItem,
  ManualPaymentBrandKey,
  NotificationEventType,
  OrderPaymentPlan,
  OrderRequest,
  OrderStatus,
  OrderStatusHistoryEntry,
  PaymentMethod,
  PaymentPricingSettings,
  Product,
  ProductCost,
  ProductVariant,
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
  SalesProfitLedgerEntry,
  StockMovement,
  UserRoleProfile,
  VoucherDefinition,
  VoucherUsageLog,
} from '../types/business';
import { calculateQuantityDeliveryCharge } from '../utils/deliveryQuantityRules';
import { DEFAULT_SHOP_NAME, inferMainCategory } from '../utils/categories';
import {
  getDefaultDeliveryChargeSettings,
  normalizeDeliveryChargeSettings,
  normalizeDestinationText,
  OTHERS_DESTINATION_ID,
  PICKUP_DESTINATION_ID,
  resolveSelectedDestinationCharge,
} from '../utils/deliveryCharges';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import { computeInvoiceFinancials, mulMoney, parsePositivePrice, roundMoney } from '../utils/money';
import {
  buildCustomerIdFromPhone,
  calculateOrderTotal,
  calculateRefundableProductAmount,
  canCustomerCancelStatus,
  generateShortCode,
  getReturnWindowRemainingMs,
  isOfferExpired,
} from '../utils/orders';
import { generateId, normalizePhone, parseCustomerMobileNumber } from '../utils/security';
import { resolveOrderPaymentMethodKey } from '../utils/paymentSettings';
import { deductProductStock, restoreProductStock } from '../utils/variants';
import {
  computeCheckoutPricing,
  getDefaultPaymentPricingSettings,
  isIsoExpired,
  normalizePaymentPricingSettings,
  validateCustomerVoucherForSubtotal,
  validatePromoForSubtotal,
} from '../utils/vouchers';
import { cancelCloudInvoice } from './cloudStore';
import { db, handleFirestoreError, OperationType } from './config';
import { evaluateAndIssueAutomaticRewards } from './voucherStore';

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

function sliceUtf8Bytes(value: string, maxBytes: number): string {
  const input = value ?? '';
  if (maxBytes <= 0 || !input) return '';
  const encoder = new TextEncoder();
  if (encoder.encode(input).length <= maxBytes) return input;
  let out = '';
  let bytes = 0;
  for (const ch of input) {
    const chBytes = encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out.trim();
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
  const safe = sliceUtf8Bytes(combined.trim(), 400);
  return safe.length >= 3 ? safe : sliceUtf8Bytes(`${safe} - ঠিকানা`, 400);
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
  const customerName = sliceUtf8Bytes(input.customerName.trim(), 160);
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

  const district = sliceUtf8Bytes(input.district.trim(), 80);
  const upazila = sliceUtf8Bytes(input.upazila.trim(), 80);
  const villageArea = sliceUtf8Bytes(input.villageArea.trim(), 160);
  const fullAddress = input.fullAddress.trim();

  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const deliveryAddress = buildSafeDeliveryAddress(fullAddress, villageArea, upazila, district);

  const quantity = Math.floor(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
    throw new Error('পণ্যের পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
  }

  // Pre-check that the product still exists & is active so stale tabs show a clear Bengali message
  const prodRef = doc(db, 'products', input.product.id);
  try {
    const preSnap = await getDoc(prodRef);
    if (!preSnap.exists()) {
      throw new Error('পণ্যটি আর পাওয়া যাচ্ছে না। অনুগ্রহ করে পেজটি রিফ্রেশ করুন।');
    }
    const preProd = preSnap.data() as Product;
    if (!preProd.active) {
      throw new Error('দুঃখিত, এই পণ্যটি বর্তমানে বন্ধ রয়েছে।');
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
      throw new Error('দুঃখিত, এই পণ্যটি বর্তমানে বন্ধ বা অনুপলব্ধ রয়েছে। অনুগ্রহ করে পেজটি রিফ্রেশ করুন।');
    }
  }

  const nowIso = new Date().toISOString();
  const requestDocId = `req_${generateId()}`;
  const requestId = generateShortCode('REQ');
  const customerId = buildCustomerIdFromPhone(ownerPhone);
  const customerNote = sliceUtf8Bytes((input.customerNote ?? '').trim(), 500);

  const contactNote =
    parsedPhone.normalized !== ownerPhone
      ? sliceUtf8Bytes(
          `বিকল্প যোগাযোগ: ${parsedPhone.normalized}${customerNote ? ` · ${customerNote}` : ''}`,
          500
        )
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
    productCode: sliceUtf8Bytes((input.product.code || 'ITEM').trim(), 64) || 'ITEM',
    productName: sliceUtf8Bytes((input.product.name || 'Product').trim(), 160) || 'Product',
    productImageDataUrl: safeImage,
    selectedSize: sliceUtf8Bytes((input.selectedSize ?? '').trim(), 64),
    selectedColor: sliceUtf8Bytes((input.selectedColor ?? '').trim(), 64),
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

export interface SubmitDirectManualPaymentInput {
  methodId: string;
  methodName: string;
  brandKey: ManualPaymentBrandKey;
  accountNumber: string;
  trxId: string;
  paymentType?: string;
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
  deliveryDestinationId?: string;
  deliveryOptionId: string;
  customerNote?: string;
  manualPayment?: SubmitDirectManualPaymentInput;
  paymentPlan?: OrderPaymentPlan;
  appliedVoucherId?: string;
  appliedPromoId?: string;
}

export async function submitDirectCodOrder(
  input: SubmitDirectCodOrderInput
): Promise<{ order: CustomerOrder; request: OrderRequest }> {
  const customerName = sliceUtf8Bytes(input.customerName.trim(), 160);
  if (!customerName) throw new Error('আপনার পূর্ণ নাম লিখুন।');

  const parsedPhone = parseCustomerMobileNumber(input.customerPhone || input.sessionPhone);
  if (!parsedPhone.valid) {
    throw new Error(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
  }
  const sessionParsed = parseCustomerMobileNumber(input.sessionPhone);
  const ownerPhone = sessionParsed.valid ? sessionParsed.normalized : parsedPhone.normalized;

  const district = sliceUtf8Bytes(normalizeDestinationText(input.district, 80), 80);
  const upazila = sliceUtf8Bytes(input.upazila.trim(), 80);
  const villageArea = sliceUtf8Bytes(input.villageArea.trim(), 160);
  const fullAddress = input.fullAddress.trim();
  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const deliveryAddress = buildSafeDeliveryAddress(fullAddress, villageArea, upazila, district);

  const quantity = Math.floor(Number(input.quantity));
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
    throw new Error('পণ্যের পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
  }

  const requestedDestinationId = (input.deliveryDestinationId || input.deliveryOptionId || '')
    .trim()
    .slice(0, 128);
  if (!requestedDestinationId) {
    throw new Error('অনুগ্রহ করে একটি ডেলিভারি এলাকা (Delivery Destination) নির্বাচন করুন।');
  }

  const manualPayment = input.manualPayment;
  const paymentPlan: OrderPaymentPlan = manualPayment
    ? input.paymentPlan === 'delivery_advance'
      ? 'delivery_advance'
      : 'full_advance'
    : 'cod';

  if (input.appliedVoucherId && input.appliedPromoId) {
    throw new Error('একটি অর্ডারে ভাউচার এবং প্রোমো কোড একসঙ্গে ব্যবহার করা যাবে না। যেকোনো একটি নির্বাচন করুন।');
  }

  if (manualPayment) {
    const cleanNum = manualPayment.accountNumber.trim();
    const cleanName = manualPayment.methodName.trim();
    const cleanTrx = (manualPayment.trxId || '').trim().replace(/\s+/g, '');
    if (!cleanNum || cleanNum.length < 6 || cleanNum.length > 30) {
      throw new Error('অ্যাডমিন এখনো এই পেমেন্ট নম্বর সেট করেননি। অনুগ্রহ করে Cash on Delivery বেছে নিন।');
    }
    if (!cleanName) {
      throw new Error('সঠিক পেমেন্ট মেথড নির্বাচন করুন।');
    }
    if (!cleanTrx || cleanTrx.length < 4 || cleanTrx.length > 64) {
      throw new Error('সঠিক Transaction ID (TrxID) লিখুন (কমপক্ষে ৪ অক্ষর)।');
    }
  }

  const requestDocId = `req_${generateId()}`;
  const orderId = `ord_${requestDocId}`;
  const requestId = generateShortCode('REQ');
  const orderNumber = generateShortCode('ORD');
  const customerId = buildCustomerIdFromPhone(ownerPhone);
  const customerNote = sliceUtf8Bytes((input.customerNote ?? '').trim(), 500);
  const contactNote =
    parsedPhone.normalized !== ownerPhone
      ? sliceUtf8Bytes(
          `বিকল্প যোগাযোগ: ${parsedPhone.normalized}${customerNote ? ` · ${customerNote}` : ''}`,
          500
        )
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

  const pricingRulesRef = doc(db, 'businessSettings', 'pricingRules');
  const deliveryChargesRef = doc(db, 'businessSettings', 'deliveryCharges');
  const isCustomDest =
    requestedDestinationId !== OTHERS_DESTINATION_ID &&
    requestedDestinationId !== PICKUP_DESTINATION_ID;
  const destRef = isCustomDest ? doc(db, 'deliveryDestinations', requestedDestinationId) : null;
  const cvRef = input.appliedVoucherId ? doc(db, 'customerVouchers', input.appliedVoucherId) : null;
  const promoRef = input.appliedPromoId ? doc(db, 'vouchers', input.appliedPromoId) : null;

  try {
    return await runTransaction(db, async (tx) => {
      // Firestore requires all reads before any writes
      const [prodSnap, pricingSnap, deliverySnap, destSnap, cvSnap, promoSnap] = await Promise.all([
        tx.get(prodRef),
        tx.get(pricingRulesRef),
        tx.get(deliveryChargesRef),
        destRef ? tx.get(destRef) : Promise.resolve(null),
        cvRef ? tx.get(cvRef) : Promise.resolve(null),
        promoRef ? tx.get(promoRef) : Promise.resolve(null),
      ]);

      if (!prodSnap.exists()) {
        throw new Error('পণ্যটি আর পাওয়া যাচ্ছে না। অনুগ্রহ করে তালিকা রিফ্রেশ করুন।');
      }
      const prod = prodSnap.data() as Product;
      if (!prod.active) {
        throw new Error('এই পণ্যটি বর্তমানে বন্ধ রয়েছে।');
      }
      if (
        typeof prod.sellingPrice !== 'number' ||
        !Number.isFinite(prod.sellingPrice) ||
        prod.sellingPrice <= 0
      ) {
        throw new Error('এই পণ্যের নির্ধারিত মূল্য এখন পরিবর্তন হয়েছে। অনুগ্রহ করে "অর্ডার রিকোয়েস্ট করুন" ব্যবহার করুন।');
      }
      const liveSellingPrice = parsePositivePrice(prod.sellingPrice) ?? 0;
      if (liveSellingPrice <= 0) {
        throw new Error('এই পণ্যের নির্ধারিত মূল্য এখন পরিবর্তন হয়েছে। অনুগ্রহ করে "অর্ডার রিকোয়েস্ট করুন" ব্যবহার করুন।');
      }
      if (
        typeof prod.stockQuantity !== 'number' ||
        !Number.isFinite(prod.stockQuantity) ||
        prod.stockQuantity < quantity
      ) {
        const avail = typeof prod.stockQuantity === 'number' && Number.isFinite(prod.stockQuantity)
          ? Math.max(0, Math.floor(prod.stockQuantity))
          : 0;
        throw new Error(
          avail <= 0
            ? 'দুঃখিত, এই পণ্যটি বর্তমানে স্টক আউট রয়েছে।'
            : `দুঃখিত, এই পণ্যে বর্তমানে মাত্র ${avail}টি স্টকে রয়েছে।`
        );
      }
      const selectedSize = sliceUtf8Bytes((input.selectedSize ?? '').trim(), 64);
      const selectedColor = sliceUtf8Bytes((input.selectedColor ?? '').trim(), 64);
      const stockResult = deductProductStock(prod, selectedSize, selectedColor, quantity);
      if (!stockResult.ok) {
        if (stockResult.reason === 'not_found_variant') {
          throw new Error('দুঃখিত, নির্বাচিত সাইজ ও রঙের কম্বিনেশনটি বর্তমানে পাওয়া যাচ্ছে না। অনুগ্রহ করে অন্য সাইজ বা রঙ বেছে নিন।');
        }
        throw new Error(
          stockResult.available <= 0
            ? 'দুঃখিত, নির্বাচিত সাইজ ও রঙটি বর্তমানে স্টক আউট রয়েছে।'
            : `দুঃখিত, এই ভ্যারিয়েন্টে বর্তমানে মাত্র ${stockResult.available}টি স্টকে রয়েছে।`
        );
      }
      const targetNewStock = prod.stockQuantity - quantity;

      const unitPrice = roundMoney(liveSellingPrice);
      const subtotal = mulMoney(unitPrice, quantity);
      const deliverySettings: DeliveryChargeSettings = deliverySnap.exists()
        ? normalizeDeliveryChargeSettings(deliverySnap.data() as Partial<DeliveryChargeSettings>)
        : getDefaultDeliveryChargeSettings();
      const liveDestinations: DeliveryDestination[] =
        destSnap && destSnap.exists() ? [destSnap.data() as DeliveryDestination] : [];
      const resolvedDelivery = resolveSelectedDestinationCharge({
        destinationId: requestedDestinationId,
        destinations: liveDestinations,
        settings: deliverySettings,
        productSubtotal: subtotal,
      });
      if (!resolvedDelivery) {
        throw new Error(
          'নির্বাচিত ডেলিভারি এলাকাটি বর্তমানে পাওয়া যাচ্ছে না বা বন্ধ রয়েছে। অনুগ্রহ করে অন্য এলাকা নির্বাচন করুন।'
        );
      }
      const deliveryCharge = resolvedDelivery.charge;
      const pricingSettings: PaymentPricingSettings = pricingSnap.exists()
        ? normalizePaymentPricingSettings(pricingSnap.data() as Partial<PaymentPricingSettings>)
        : getDefaultPaymentPricingSettings();

      let appliedBenefitType: 'none' | 'voucher' | 'promo' = 'none';
      let appliedVoucherId = '';
      let appliedPromoId = '';
      let appliedCode = '';
      let benefitSpec: {
        discountType: 'fixed' | 'percent';
        discountValue: number;
        minOrderAmount: number;
        maxDiscountAmount: number;
      } | null = null;
      let livePromoDoc: VoucherDefinition | null = null;
      let liveCustomerVoucher: CustomerVoucher | null = null;

      if (input.appliedVoucherId) {
        if (!cvSnap || !cvSnap.exists()) {
          throw new Error('নির্বাচিত ভাউচারটি পাওয়া যায়নি। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।');
        }
        const cv = cvSnap.data() as CustomerVoucher;
        const vCheck = validateCustomerVoucherForSubtotal(cv, ownerPhone, subtotal);
        if (!vCheck.valid) {
          throw new Error(vCheck.reason || 'এই ভাউচারটি বর্তমানে ব্যবহার করা যাচ্ছে না।');
        }
        appliedBenefitType = 'voucher';
        appliedVoucherId = cv.id;
        appliedCode = cv.code;
        liveCustomerVoucher = cv;
        benefitSpec = {
          discountType: cv.discountType,
          discountValue: cv.discountValue,
          minOrderAmount: cv.minOrderAmount,
          maxDiscountAmount: cv.maxDiscountAmount,
        };
      } else if (input.appliedPromoId) {
        if (!promoSnap || !promoSnap.exists()) {
          throw new Error('নির্বাচিত প্রোমো কোডটি পাওয়া যায়নি।');
        }
        const pr = promoSnap.data() as VoucherDefinition;
        if (isIsoExpired(pr.expiresAt)) {
          throw new Error('এই প্রোমো কোডটির মেয়াদ শেষ হয়ে গেছে।');
        }
        const pCheck = validatePromoForSubtotal(pr, subtotal, 0);
        if (!pCheck.valid) {
          throw new Error(pCheck.reason || 'এই প্রোমো কোডটি বর্তমানে ব্যবহার করা যাচ্ছে না।');
        }
        appliedBenefitType = 'promo';
        appliedPromoId = pr.id;
        appliedCode = pr.code;
        livePromoDoc = pr;
        benefitSpec = {
          discountType: pr.discountType,
          discountValue: pr.discountValue,
          minOrderAmount: pr.minOrderAmount,
          maxDiscountAmount: pr.maxDiscountAmount,
        };
      }

      const calc = computeCheckoutPricing({
        unitPrice,
        quantity,
        deliveryCharge,
        paymentPlan,
        pricingSettings,
        benefit: benefitSpec,
      });

      const finalTotal = calc.finalTotal;
      const payNowAmount = calc.payNowAmount;
      const nowIso = new Date().toISOString();

      const safeImage =
        (prod.imageDataUrl && prod.imageDataUrl.length <= 440000
          ? prod.imageDataUrl
          : input.product.imageDataUrl && input.product.imageDataUrl.length <= 440000
            ? input.product.imageDataUrl
            : '');

      const isManualMfs = Boolean(manualPayment);
      const resolvedMethodKey = isManualMfs && manualPayment
        ? resolveOrderPaymentMethodKey(manualPayment.methodId)
        : 'cod';
      const safeMethodId = isManualMfs && manualPayment
        ? manualPayment.methodId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
        : undefined;
      const safeMethodName = isManualMfs && manualPayment
        ? sliceUtf8Bytes(manualPayment.methodName.trim(), 64)
        : undefined;
      const safeAccountNumber = isManualMfs && manualPayment
        ? manualPayment.accountNumber.trim().slice(0, 30)
        : undefined;
      const safeTrxId = isManualMfs && manualPayment
        ? manualPayment.trxId.trim().replace(/\s+/g, '').toUpperCase().slice(0, 64)
        : undefined;
      const manualTypeLabel = manualPayment?.paymentType?.trim() || 'Send Money';
      const planText =
        paymentPlan === 'delivery_advance'
          ? 'ডেলিভারি চার্জ অগ্রিম'
          : paymentPlan === 'full_advance'
            ? 'সম্পূর্ণ অগ্রিম'
            : 'Cash on Delivery (COD)';
      const benefitNote =
        appliedBenefitType !== 'none' && appliedCode
          ? ` · ${appliedBenefitType === 'voucher' ? 'ভাউচার' : 'প্রোমো'}: ${appliedCode} (-৳${calc.benefitDiscount})`
          : '';
      const orderAdminNote = isManualMfs && safeMethodName && safeAccountNumber && safeTrxId
        ? `ম্যানুয়াল পেমেন্ট [${planText}] (${safeMethodName} · ${manualTypeLabel}: ${safeAccountNumber} · ৳${payNowAmount} · TrxID: ${safeTrxId})${benefitNote} — অ্যাডমিন যাচাইয়ের অপেক্ষায়।`.slice(0, 500)
        : `নির্ধারিত বিক্রয়মূল্যে সরাসরি ক্যাশ অন ডেলিভারি (COD) অর্ডার${calc.codExtraCharge > 0 ? ` · COD চার্জ ৳${calc.codExtraCharge}` : ''}${benefitNote}।`.slice(0, 500);

      const manualFields = isManualMfs && safeMethodId && safeMethodName && safeAccountNumber && safeTrxId
        ? {
            manualPaymentMethodId: safeMethodId,
            manualPaymentMethodName: safeMethodName,
            manualPaymentAccountNumber: safeAccountNumber,
            manualPaymentTrxId: safeTrxId,
            manualPaymentAmount: payNowAmount,
            manualPaymentStatus: 'pending_verification' as const,
            manualPaymentSubmittedAt: nowIso,
          }
        : {
            manualPaymentStatus: 'none' as const,
          };

      const benefitAndPlanFields = {
        appliedBenefitType,
        appliedVoucherId,
        appliedPromoId,
        appliedCode,
        appliedDiscountAmount: calc.benefitDiscount,
        paymentPlan,
        advancePayAmount: payNowAmount,
        paymentDiscountAmount: calc.paymentDiscount,
        codExtraCharge: calc.codExtraCharge,
      };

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
        productCode: sliceUtf8Bytes((prod.code || input.product.code || 'ITEM').trim(), 64) || 'ITEM',
        productName: sliceUtf8Bytes((prod.name || input.product.name || 'Product').trim(), 160) || 'Product',
        productImageDataUrl: safeImage,
        selectedSize,
        selectedColor,
        quantity,
        customerNote: contactNote,
        requestedAt: nowIso,
        status: 'CONFIRMED',
        adminFinalPrice: unitPrice,
        deliveryCharge,
        deliveryDestinationId: resolvedDelivery.destinationId,
        deliveryOption: sliceUtf8Bytes(resolvedDelivery.destinationName, 120),
        otherCharges: 0,
        discount: calc.totalDiscount,
        finalTotal,
        adminNote: orderAdminNote,
        offerVersion: 1,
        offerSentAt: nowIso,
        offerExpiry: '',
        offerSentByUid: 'system',
        offerSentByName: isManualMfs ? 'Manual Payment Checkout' : 'Direct Checkout',
        confirmedOfferVersion: 1,
        customerResponseAt: nowIso,
        cancelReason: '',
        finalOrderId: orderId,
        orderNumber,
        invoiceId: '',
        invoiceNumber: '',
        paymentStatus: 'unpaid',
        orderType: 'direct',
        paymentMethod: resolvedMethodKey,
        ...manualFields,
        ...benefitAndPlanFields,
        totalPaid: 0,
        dueAmount: finalTotal,
        paymentHistory: [],
        stockDeducted: true,
        stockShortage: false,
        stockRestored: false,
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
        productCode: sliceUtf8Bytes((prod.code || input.product.code || 'ITEM').trim(), 64) || 'ITEM',
        productName: sliceUtf8Bytes((prod.name || input.product.name || 'Product').trim(), 160) || 'Product',
        productImageDataUrl: safeImage,
        selectedSize,
        selectedColor,
        quantity,
        customerNote: contactNote,
        adminNote: orderAdminNote,
        adminFinalPrice: unitPrice,
        deliveryCharge,
        deliveryDestinationId: resolvedDelivery.destinationId,
        deliveryOption: sliceUtf8Bytes(resolvedDelivery.destinationName, 120),
        otherCharges: 0,
        discount: calc.totalDiscount,
        finalTotal,
        offerVersion: 1,
        status: 'CONFIRMED',
        paymentStatus: 'unpaid',
        orderType: 'direct',
        paymentMethod: resolvedMethodKey,
        ...manualFields,
        ...benefitAndPlanFields,
        totalPaid: 0,
        dueAmount: finalTotal,
        paymentHistory: [],
        invoiceId: '',
        invoiceNumber: '',
        stockDeducted: true,
        stockShortage: false,
        stockRestored: false,
        confirmedAt: nowIso,
        cancelReason: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const variantLabel = [
        selectedSize ? `সাইজ: ${selectedSize}` : '',
        selectedColor ? `রঙ: ${selectedColor}` : '',
      ]
        .filter(Boolean)
        .join(', ');

      const history = makeHistory({
        requestDocId,
        requestId,
        orderId,
        customerPhone: ownerPhone,
        fromStatus: 'NONE',
        toStatus: 'CONFIRMED',
        actorType: 'customer',
        actorName: customerName,
        note: isManualMfs && safeMethodName && safeAccountNumber && safeTrxId
          ? `ম্যানুয়াল পেমেন্ট অর্ডার [${planText}] (${orderNumber}) — ${safeMethodName} (${safeAccountNumber}) · ৳${payNowAmount} · TrxID: ${safeTrxId} [Pending Verification]`
          : `ডাইরেক্ট COD অর্ডার কনফার্ম (${orderNumber}) — ${prod.name}${variantLabel ? ` (${variantLabel})` : ''} × ${quantity} · মোট ৳${finalTotal}`,
        nowIso,
      });

      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: isManualMfs ? 'MANUAL_PAYMENT_SUBMITTED' : 'ORDER_CONFIRMED',
        title: isManualMfs && safeMethodName
          ? `পেমেন্ট যাচাই প্রয়োজন: ${safeMethodName} (${orderNumber})`
          : `নতুন ডাইরেক্ট COD অর্ডার (${orderNumber})`,
        message: isManualMfs && safeMethodName && safeAccountNumber && safeTrxId
          ? `${customerName} (${ownerPhone}) · [${planText}] ${safeMethodName} (${safeAccountNumber})-এ ৳${payNowAmount} · TrxID: ${safeTrxId}${benefitNote}।`
          : `${customerName} (${ownerPhone}) · ${prod.name}${variantLabel ? ` (${variantLabel})` : ''} × ${quantity} · মোট ৳${finalTotal} (COD)${benefitNote} · ${deliveryAddress}`,
        requestDocId,
        requestId,
        orderId,
        nowIso,
      });

      const custNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: ownerPhone,
        eventType: 'ORDER_CONFIRMED',
        title: isManualMfs && safeMethodName
          ? `অর্ডার গৃহীত · পেমেন্ট যাচাই চলছে (${orderNumber})`
          : `অর্ডার কনফার্ম হয়েছে (${orderNumber})`,
        message: isManualMfs && safeMethodName && safeTrxId
          ? `আপনার "${prod.name}"${variantLabel ? ` (${variantLabel})` : ''} (×${quantity}) অর্ডারটি গৃহীত হয়েছে। [${planText}] ${safeMethodName} (৳${payNowAmount}, TrxID: ${safeTrxId}) বর্তমানে Pending Verification অবস্থায় আছে।`
          : `আপনার "${prod.name}"${variantLabel ? ` (${variantLabel})` : ''} (×${quantity}) অর্ডারটি কনফার্ম হয়েছে। মোট প্রদেয় (Cash on Delivery): ৳${finalTotal}।`,
        requestDocId,
        requestId,
        orderId,
        nowIso,
      });

      const prodUpdate: Record<string, unknown> = {
        stockQuantity: targetNewStock,
        lastStockOrderId: orderId,
        updatedAt: nowIso,
      };
      if (stockResult.nextVariants) {
        prodUpdate.variants = stockResult.nextVariants;
      }

      // Atomic Voucher/Promo usage tracking (never both!)
      if (appliedBenefitType === 'voucher' && cvRef && liveCustomerVoucher) {
        tx.update(cvRef, {
          status: 'used',
          usedOrderId: orderId,
          usedOrderNumber: orderNumber,
          usedAt: nowIso,
          updatedAt: nowIso,
        });
      } else if (appliedBenefitType === 'promo' && promoRef && livePromoDoc) {
        tx.update(promoRef, {
          usedCount: (livePromoDoc.usedCount || 0) + 1,
          updatedAt: nowIso,
        });
      }

      if (appliedBenefitType !== 'none' && appliedCode) {
        const usageId = `vul_${orderId}`;
        const usageDoc: VoucherUsageLog = {
          id: usageId,
          orderId,
          orderNumber,
          customerPhone: ownerPhone,
          customerName,
          benefitType: appliedBenefitType,
          voucherId: appliedBenefitType === 'voucher' ? appliedVoucherId : appliedPromoId,
          code: appliedCode,
          discountAmount: calc.benefitDiscount,
          paymentPlan,
          paymentDiscountAmount: calc.paymentDiscount,
          orderTotal: finalTotal,
          createdAt: nowIso,
        };
        tx.set(doc(db, 'voucherUsageLogs', usageId), usageDoc);
      }

      tx.update(prodRef, prodUpdate);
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
      if (prod.active === false) {
        shortageDetected = { available: 0, needed: freshReq.quantity, req: freshReq };
        tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
        return { orderId: '', orderNumber: '', alreadyConfirmed: false };
      }

      const stockResult = deductProductStock(
        prod,
        freshReq.selectedSize,
        freshReq.selectedColor,
        freshReq.quantity
      );
      if (!stockResult.ok) {
        shortageDetected = { available: stockResult.available, needed: freshReq.quantity, req: freshReq };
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
        stockDeducted: true,
        stockShortage: false,
        stockRestored: false,
        confirmedAt: nowIso,
        cancelReason: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const variantSuffix = [
        freshReq.selectedSize ? `সাইজ: ${freshReq.selectedSize}` : '',
        freshReq.selectedColor ? `রঙ: ${freshReq.selectedColor}` : '',
      ]
        .filter(Boolean)
        .join(', ');

      const history = makeHistory({
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        orderId,
        customerPhone: freshReq.customerPhone,
        fromStatus: 'AWAITING_CUSTOMER_CONFIRMATION',
        toStatus: 'CONFIRMED',
        actorType: 'customer',
        actorName: freshReq.customerName,
        note: `কাস্টমার চূড়ান্ত অর্ডার কনফার্ম করেছেন (${orderNumber})${variantSuffix ? ` · ${variantSuffix}` : ''} · মোট ৳${freshReq.finalTotal}`,
        nowIso,
      });

      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: 'ORDER_CONFIRMED',
        title: `অর্ডার কনফার্ম হয়েছে (${orderNumber})`,
        message: `${freshReq.customerName} (${freshReq.customerPhone}) · ${freshReq.productName}${variantSuffix ? ` (${variantSuffix})` : ''} × ${freshReq.quantity} · সর্বমোট ৳${freshReq.finalTotal}`,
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
        message: `${freshReq.productName}${variantSuffix ? ` (${variantSuffix})` : ''} × ${freshReq.quantity} · সর্বমোট ৳${freshReq.finalTotal}। আপনার অর্ডারটি এখন প্রক্রিয়াধীন এবং শীঘ্রই অফিসিয়াল ইনভয়েস প্রস্তুত হবে।`,
        requestDocId: freshReq.id,
        requestId: freshReq.requestId,
        orderId,
        nowIso,
      });

      const prodUpdate: Record<string, unknown> = {
        stockQuantity: stockResult.newStock,
        lastStockOrderId: orderId,
        updatedAt: nowIso,
      };
      if (stockResult.nextVariants) {
        prodUpdate.variants = stockResult.nextVariants;
      }

      tx.update(prodRef, prodUpdate);
      tx.set(orderRef, orderDoc);
      tx.update(reqRef, {
        status: 'CONFIRMED',
        confirmedOfferVersion: freshReq.offerVersion,
        customerResponseAt: nowIso,
        finalOrderId: orderId,
        orderNumber,
        stockDeducted: true,
        stockRestored: false,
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
        cancelledByRole: 'customer',
        cancelledByName: fresh.customerName.slice(0, 120),
        cancelledAt: nowIso,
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
// Customer Cancel CONFIRMED / PROCESSING / READY_FOR_DELIVERY Order
// (Blocked automatically once status becomes SHIPPED or DELIVERED!)
// ---------------------------------------------------------------------------

export async function cancelConfirmedOrderByCustomer(params: {
  order: CustomerOrder;
  customerPhone: string;
  reason: string;
}): Promise<{ stockRestoredNow: boolean }> {
  const { order, customerPhone } = params;
  const sessionParsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = sessionParsed.valid ? sessionParsed.normalized : customerPhone.trim();

  if (order.customerPhone !== callerPhone) {
    throw new Error('আপনি শুধুমাত্র নিজের অর্ডার বাতিল করতে পারবেন।');
  }

  const cleanReason = (params.reason?.trim() || 'কাস্টমার নিজে বাতিল করেছেন').slice(0, 300);
  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);
  const prodRef = doc(db, 'products', order.productId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const [orderSnap, reqSnap, prodSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(reqRef),
        tx.get(prodRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const freshOrder = orderSnap.data() as CustomerOrder;
      if (freshOrder.customerPhone !== callerPhone) {
        throw new Error('এই অর্ডার বাতিল করার অনুমতি আপনার নেই।');
      }
      if (freshOrder.status === 'CUSTOMER_CANCELLED') {
        return { stockRestoredNow: false, alreadyCancelled: true, freshOrder };
      }
      if (!canCustomerCancelStatus(freshOrder.status)) {
        throw new Error('অর্ডারটি কুরিয়ারে পাঠানো হয়ে যাওয়ায় এখন সাধারণভাবে বাতিল করা যাবে না। অনুগ্রহ করে দোকানে যোগাযোগ করুন।');
      }

      const nowIso = new Date().toISOString();
      let stockRestoredNow = false;

      if (freshOrder.stockDeducted && !freshOrder.stockRestored && prodSnap.exists()) {
        const prod = prodSnap.data() as Product;
        const restored = restoreProductStock(
          prod,
          freshOrder.selectedSize,
          freshOrder.selectedColor,
          freshOrder.quantity
        );
        const prodUpdate: Record<string, unknown> = {
          stockQuantity: restored.newStock,
          lastStockOrderId: freshOrder.id,
          updatedAt: nowIso,
        };
        if (restored.nextVariants) {
          prodUpdate.variants = restored.nextVariants;
        }
        tx.update(prodRef, prodUpdate);
        stockRestoredNow = true;
      }

      const orderPatch: Record<string, unknown> = {
        status: 'CUSTOMER_CANCELLED',
        cancelReason: cleanReason,
        cancelledByRole: 'customer',
        cancelledByName: freshOrder.customerName.slice(0, 120),
        cancelledAt: nowIso,
        updatedAt: nowIso,
      };
      if (stockRestoredNow) {
        orderPatch.stockRestored = true;
      }

      tx.update(orderRef, orderPatch);
      if (reqSnap.exists()) {
        tx.update(reqRef, {
          status: 'CUSTOMER_CANCELLED',
          customerResponseAt: nowIso,
          cancelReason: cleanReason,
          cancelledByRole: 'customer',
          cancelledByName: freshOrder.customerName.slice(0, 120),
          cancelledAt: nowIso,
          ...(stockRestoredNow ? { stockRestored: true } : {}),
          updatedAt: nowIso,
        });
      }

      return { stockRestoredNow, alreadyCancelled: false, freshOrder };
    });

    if (!result.alreadyCancelled) {
      const nowIso = new Date().toISOString();
      const fresh = result.freshOrder;
      const history = makeHistory({
        requestDocId: fresh.requestDocId,
        requestId: fresh.requestId,
        orderId: fresh.id,
        customerPhone: fresh.customerPhone,
        fromStatus: fresh.status,
        toStatus: 'CUSTOMER_CANCELLED',
        actorType: 'customer',
        actorName: fresh.customerName,
        note: `কাস্টমার অর্ডার বাতিল করেছেন: ${cleanReason}${result.stockRestoredNow ? ' (স্টক স্বয়ংক্রিয়ভাবে ফেরত)' : ''}`,
        nowIso,
      });
      const adminNtf = makeNotification({
        recipientType: 'admin',
        eventType: 'CUSTOMER_CANCELLED',
        title: `কাস্টমার অর্ডার বাতিল করেছেন (${fresh.orderNumber})`,
        message: `${fresh.customerName} (${fresh.customerPhone}) · ${fresh.productName} · কারণ: ${cleanReason}${fresh.invoiceId ? ' (ইনভয়েস VOID পর্যালোচনা করুন)' : ''}`,
        requestDocId: fresh.requestDocId,
        requestId: fresh.requestId,
        orderId: fresh.id,
        invoiceNumber: fresh.invoiceNumber,
        nowIso,
      });
      const custNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: fresh.customerPhone,
        eventType: 'ORDER_CANCELLED',
        title: `অর্ডার বাতিল হয়েছে (${fresh.orderNumber})`,
        message: `${fresh.productName} অর্ডারটি বাতিল করা হয়েছে। কারণ: ${cleanReason}`,
        requestDocId: fresh.requestDocId,
        requestId: fresh.requestId,
        orderId: fresh.id,
        nowIso,
      });
      const secBatch = writeBatch(db);
      secBatch.set(doc(db, 'orderStatusHistory', history.id), history);
      secBatch.set(doc(db, 'notifications', adminNtf.id), adminNtf);
      secBatch.set(doc(db, 'notifications', custNtf.id), custNtf);
      await secBatch.commit().catch((e) => console.error('Non-blocking cancel notification failed:', e));
    }

    return { stockRestoredNow: result.stockRestoredNow };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('কুরিয়ারে পাঠানো') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('খুঁজে পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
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
      let newStock = previousStock;
      let nextVariants: ProductVariant[] | undefined = prod.variants;
      const shouldDeductNow = !freshOrder.stockDeducted;

      if (shouldDeductNow) {
        const deductRes = deductProductStock(
          prod,
          freshOrder.selectedSize,
          freshOrder.selectedColor,
          freshOrder.quantity
        );
        if (!deductRes.ok) {
          shortageInfo = { needed: freshOrder.quantity, available: deductRes.available };
          tx.update(orderRef, { stockShortage: true, updatedAt: nowIso });
          if (freshReqSnap.exists()) {
            tx.update(reqRef, { stockShortage: true, updatedAt: nowIso });
          }
          return { invoiceNumber: '', created: false, shortage: true };
        }
        newStock = deductRes.newStock;
        nextVariants = deductRes.nextVariants;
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
        selectedSize: freshOrder.selectedSize || undefined,
        selectedColor: freshOrder.selectedColor || undefined,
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

      tx.set(counterRef, { nextSeq: seq + 1, updatedAt: nowIso });
      tx.set(doc(db, 'customers', customerDoc.id), stripUndefined({ ...customerDoc }));
      tx.set(invoiceRef, invoiceDoc);
      if (shouldDeductNow) {
        const prodUpdate: Record<string, unknown> = {
          stockQuantity: newStock,
          updatedAt: nowIso,
        };
        if (nextVariants && nextVariants.length > 0) {
          prodUpdate.variants = nextVariants;
        }
        tx.update(prodRef, prodUpdate);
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
          note: `অনলাইন অর্ডার ${freshOrder.orderNumber}${variantSuffix ? ` (${variantSuffix})` : ''} (${freshOrder.customerName})`,
          createdByUid: actor.uid,
          createdByName: actor.displayName.slice(0, 120),
          createdAt: nowIso,
        };
        tx.set(doc(db, 'stockMovements', movId), movement);
      }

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
        note: shouldDeductNow
          ? `অফিসিয়াল ইনভয়েস ${invoiceNumber} তৈরি ও স্টক হালনাগাদ (${previousStock} → ${newStock})`
          : `অফিসিয়াল ইনভয়েস ${invoiceNumber} তৈরি (স্টক পূর্বেই সমন্বয়কৃত: ${previousStock})`,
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
    const cleanReason = (params.reason ?? '').trim().slice(0, 300);
    if (!cleanReason) {
      throw new Error('অর্ডার বাতিল করার সময় অবশ্যই কারণ উল্লেখ করতে হবে।');
    }

    // Restore variant stock atomically with duplicate-restore guard
    let stockRestoredNow = false;
    const orderRef = doc(db, 'orders', order.id);
    const reqRef = doc(db, 'orderRequests', order.requestDocId);
    const prodRef = doc(db, 'products', order.productId);

    let txOutcome: { restoredNow: boolean; alreadyRestored: boolean };
    try {
      txOutcome = await runTransaction(db, async (tx) => {
        const [orderSnap, reqSnap, prodSnap] = await Promise.all([
          tx.get(orderRef),
          tx.get(reqRef),
          tx.get(prodRef),
        ]);
        if (!orderSnap.exists()) {
          throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
        }
        const freshOrder = orderSnap.data() as CustomerOrder;
        if (freshOrder.status === 'ADMIN_CANCELLED') {
          return { restoredNow: false, alreadyRestored: Boolean(freshOrder.stockRestored) };
        }
        let restoredNow = false;

        if (freshOrder.stockDeducted && !freshOrder.stockRestored && prodSnap.exists()) {
          const prod = prodSnap.data() as Product;
          const restored = restoreProductStock(
            prod,
            freshOrder.selectedSize,
            freshOrder.selectedColor,
            freshOrder.quantity
          );
          const prodUpdate: Record<string, unknown> = {
            stockQuantity: restored.newStock,
            lastStockOrderId: freshOrder.id,
            updatedAt: nowIso,
          };
          if (restored.nextVariants) {
            prodUpdate.variants = restored.nextVariants;
          }
          tx.update(prodRef, prodUpdate);
          const movId = generateId();
          tx.set(
            doc(db, 'stockMovements', movId),
            stripUndefined({
              id: movId,
              productId: prod.id,
              productCode: prod.code,
              productName: prod.name,
              mainCategory: inferMainCategory(prod),
              type: 'cancel_restore',
              quantityDelta: freshOrder.quantity,
              previousStock: restored.previousStock,
              newStock: restored.newStock,
              invoiceNumber: freshOrder.invoiceNumber || undefined,
              note: `অর্ডার ${freshOrder.orderNumber} বাতিল (${actor.displayName}) — স্টক ফেরত (${cleanReason.slice(0, 120)})`.slice(0, 300),
              createdByUid: actor.uid,
              createdByName: actor.displayName.slice(0, 120),
              createdAt: nowIso,
            })
          );
          restoredNow = true;
        }

        const orderPatch: Record<string, unknown> = {
          status: 'ADMIN_CANCELLED',
          cancelReason: cleanReason,
          cancelledByRole: actor.role,
          cancelledByName: actor.displayName.slice(0, 120),
          cancelledAt: nowIso,
          updatedAt: nowIso,
        };
        if (actor.role === 'owner') {
          orderPatch.paymentStatus = 'cancelled';
        }
        if (restoredNow) {
          orderPatch.stockRestored = true;
        }
        tx.update(orderRef, orderPatch);

        if (reqSnap.exists()) {
          const reqPatch: Record<string, unknown> = {
            status: 'ADMIN_CANCELLED',
            cancelReason: cleanReason,
            cancelledByRole: actor.role,
            cancelledByName: actor.displayName.slice(0, 120),
            cancelledAt: nowIso,
            updatedAt: nowIso,
          };
          if (actor.role === 'owner') {
            reqPatch.paymentStatus = 'cancelled';
          }
          if (restoredNow) {
            reqPatch.stockRestored = true;
          }
          tx.update(reqRef, reqPatch);
        }

        return { restoredNow, alreadyRestored: Boolean(freshOrder.stockRestored) };
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('অর্ডারটি খুঁজে পাওয়া যায়নি')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }

    stockRestoredNow = txOutcome.restoredNow;

    // Owner voids linked invoice & sales profit ledger (skipping stock restore since we handled it atomically above)
    if (order.invoiceId) {
      if (actor.role === 'owner') {
        const targetInvoice = invoices.find((i) => i.id === order.invoiceId);
        if (targetInvoice && targetInvoice.status !== 'cancelled') {
          await cancelCloudInvoice({
            invoice: targetInvoice,
            reason: `অর্ডার ${order.orderNumber} বাতিল — ${cleanReason}`,
            products,
            ledgerEntries: salesProfitLedger,
            actor,
            skipStockRestore: stockRestoredNow || txOutcome.alreadyRestored || !order.stockDeducted,
          }).catch((e) => console.error('Linked invoice void warning:', e));
        }
      }
      await updateDoc(doc(db, 'invoices', order.invoiceId), {
        orderStatus: 'ADMIN_CANCELLED',
        updatedAt: nowIso,
      }).catch((e) => console.error('Invoice orderStatus update warning:', e));
    }

    const batch = writeBatch(db);
    const history = makeHistory({
      requestDocId: order.requestDocId,
      requestId: order.requestId,
      orderId: order.id,
      customerPhone: order.customerPhone,
      fromStatus: order.status,
      toStatus: 'ADMIN_CANCELLED',
      actorType: actor.role === 'owner' ? 'admin' : 'staff',
      actorName: actor.displayName,
      note: `${actor.role === 'owner' ? 'মালিক' : 'স্টাফ'} কর্তৃক বাতিল: ${cleanReason}${stockRestoredNow ? ' (স্টক ফেরত হয়েছে)' : ''}`,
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
      msg: `ধন্যবাদ! আপনার "${order.productName}" অর্ডারটি সফলভাবে ডেলিভারি হয়েছে। পণ্য হাতে পাওয়ার ২৪ ঘণ্টার মধ্যে কোনো সমস্যা থাকলে রিটার্ন রিকোয়েস্ট করতে পারবেন।`,
    },
  };

  const orderUpdate: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: nowIso,
  };
  const reqUpdate: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: nowIso,
  };
  if (nextStatus === 'DELIVERED') {
    orderUpdate.deliveredAt = nowIso;
    orderUpdate.deliveredAtServer = serverTimestamp(); // tamper-proof 24h return clock!
    reqUpdate.deliveredAt = nowIso;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), orderUpdate);
  batch.update(doc(db, 'orderRequests', order.requestDocId), reqUpdate);
  if (order.invoiceId) {
    const linkedInv = invoices.find((i) => i.id === order.invoiceId);
    if (linkedInv && linkedInv.status !== 'cancelled') {
      batch.update(doc(db, 'invoices', order.invoiceId), {
        orderStatus: nextStatus,
        updatedAt: nowIso,
      });
    }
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

  // Trigger automatic Spark-free reward evaluation (First Order / Weekly / Monthly) non-blockingly
  if (nextStatus === 'DELIVERED') {
    void evaluateAndIssueAutomaticRewards({ customerPhone: order.customerPhone }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// 24-Hour Product Return Request (Customer, Server-Time Enforced!)
// ---------------------------------------------------------------------------

export async function submitCustomerReturnRequest(params: {
  order: CustomerOrder;
  customerPhone: string;
  reason: string;
  note?: string;
}): Promise<void> {
  const { order, customerPhone } = params;
  const sessionParsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = sessionParsed.valid ? sessionParsed.normalized : customerPhone.trim();

  if (order.customerPhone !== callerPhone) {
    throw new Error('আপনি শুধুমাত্র নিজের অর্ডারের জন্য রিটার্ন রিকোয়েস্ট করতে পারবেন।');
  }

  const cleanReason = params.reason.trim().slice(0, 160);
  if (!cleanReason) {
    throw new Error('রিটার্নের কারণ নির্বাচন করুন।');
  }
  const cleanNote = (params.note ?? '').trim().slice(0, 500);

  const orderRef = doc(db, 'orders', order.id);

  try {
    const fresh = await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const data = snap.data() as CustomerOrder;
      if (data.customerPhone !== callerPhone) {
        throw new Error('এই অর্ডারে রিটার্ন রিকোয়েস্ট করার অনুমতি নেই।');
      }
      if (data.status !== 'DELIVERED') {
        throw new Error('শুধুমাত্র ডেলিভারি সম্পন্ন হওয়া অর্ডারে রিটার্ন রিকোয়েস্ট করা যাবে।');
      }
      if (data.returnStatus && data.returnStatus !== 'NONE') {
        throw new Error('এই অর্ডারে ইতিমধ্যেই একটি রিটার্ন রিকোয়েস্ট জমা আছে।');
      }
      const remaining = getReturnWindowRemainingMs(data.deliveredAtServer, data.deliveredAt);
      if (remaining <= 0) {
        throw new Error('দুঃখিত, ডেলিভারির ২৪ ঘণ্টা সময়সীমা শেষ হয়ে গেছে। বিশেষ প্রয়োজনে দোকানে সরাসরি যোগাযোগ করুন।');
      }
      const nowIso = new Date().toISOString();
      tx.update(orderRef, {
        returnStatus: 'REQUESTED',
        returnReason: cleanReason,
        returnNote: cleanNote,
        returnRequestedAt: nowIso,
        returnRequestedAtServer: serverTimestamp(),
        updatedAt: nowIso,
      });
      return { data, nowIso };
    });

    // Non-blocking secondary mirror + notifications + history
    const { data, nowIso } = fresh;
    const refundable = calculateRefundableProductAmount({
      adminFinalPrice: data.adminFinalPrice,
      quantity: data.quantity,
      discount: data.discount,
    });
    const secBatch = writeBatch(db);
    const retHistory = makeHistory({
      requestDocId: data.requestDocId,
      requestId: data.requestId,
      orderId: data.id,
      customerPhone: data.customerPhone,
      fromStatus: 'DELIVERED',
      toStatus: 'RETURN_REQUESTED',
      actorType: 'customer',
      actorName: data.customerName,
      note: `রিটার্ন রিকোয়েস্ট জমা: ${cleanReason}${cleanNote ? ` (${cleanNote})` : ''} · ফেরতযোগ্য পণ্যের মূল্য ৳${refundable} (ডেলিভারি চার্জ অফেরতযোগ্য)`,
      nowIso,
    });
    secBatch.set(doc(db, 'orderStatusHistory', retHistory.id), retHistory);
    const adminNtf = makeNotification({
      recipientType: 'admin',
      eventType: 'RETURN_REQUESTED',
      title: `নতুন রিটার্ন রিকোয়েস্ট (${data.orderNumber})`,
      message: `${data.customerName} (${data.customerPhone}) · ${data.productName} · কারণ: ${cleanReason}`,
      requestDocId: data.requestDocId,
      requestId: data.requestId,
      orderId: data.id,
      invoiceNumber: data.invoiceNumber,
      nowIso,
    });
    secBatch.set(doc(db, 'notifications', adminNtf.id), adminNtf);
    await secBatch.commit().catch((e) => console.error('Non-blocking return notification failed:', e));
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('২৪ ঘণ্টা') ||
        err.message.includes('ইতিমধ্যেই') ||
        err.message.includes('ডেলিভারি সম্পন্ন') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('খুঁজে পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// ---------------------------------------------------------------------------
// Owner Return Review (Approve / Reject / Special 24h Override / Receive & Stock Restore)
// ---------------------------------------------------------------------------

export async function reviewReturnRequestByOwner(params: {
  order: CustomerOrder;
  decision: 'approve' | 'reject' | 'receive';
  specialOverride24h?: boolean;
  instructions?: string;
  courierNote?: string;
  rejectReason?: string;
  restoreStock?: boolean;
  actor: UserRoleProfile;
}): Promise<{ stockRestoredNow: boolean }> {
  const { order, decision, actor } = params;
  if (actor.role !== 'owner') {
    throw new Error('রিটার্ন অনুমোদন, বাতিল বা স্পেশাল ওভাররাইড শুধুমাত্র মালিক করতে পারবেন।');
  }

  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);
  const prodRef = doc(db, 'products', order.productId);
  const nowIso = new Date().toISOString();

  if (decision === 'reject' && !params.rejectReason?.trim()) {
    throw new Error('রিটার্ন প্রত্যাখ্যানের কারণ লিখুন।');
  }

  const result = await runTransaction(db, async (tx) => {
    const [orderSnap, reqSnap, prodSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(reqRef),
      tx.get(prodRef),
    ]);
    if (!orderSnap.exists()) throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
    const freshOrder = orderSnap.data() as CustomerOrder;
    const refundable = calculateRefundableProductAmount({
      adminFinalPrice: freshOrder.adminFinalPrice,
      quantity: freshOrder.quantity,
      discount: freshOrder.discount,
    });

    let stockRestoredNow = false;
    const orderPatch: Record<string, unknown> = {
      returnReviewedAt: nowIso,
      returnReviewedByName: actor.displayName.slice(0, 120),
      updatedAt: nowIso,
    };

    if (decision === 'approve') {
      const instructions = (
        params.instructions?.trim() ||
        'আমাদের কুরিয়ার প্রতিনিধি আপনার ঠিকানা থেকে পণ্য সংগ্রহ করবেন। রিটার্ন কুরিয়ার চার্জ Bapari Shop বহন করবে (আপনার কোনো খরচ নেই)।'
      ).slice(0, 400);
      const courierNote = (
        params.courierNote?.trim() || 'রিটার্ন কুরিয়ার চার্জ: Bapari Shop বহন করবে (৳০)'
      ).slice(0, 240);

      orderPatch.returnStatus = 'APPROVED';
      orderPatch.returnInstructions = instructions;
      orderPatch.returnCourierNote = courierNote;
      orderPatch.returnOverride24h = Boolean(params.specialOverride24h || freshOrder.returnOverride24h);
      if (!freshOrder.refundStatus || freshOrder.refundStatus === 'none') {
        orderPatch.refundStatus = 'pending';
        orderPatch.refundAmount = refundable;
      }
    } else if (decision === 'reject') {
      const rejectReason = (params.rejectReason ?? '').trim().slice(0, 300);
      orderPatch.returnStatus = 'REJECTED';
      orderPatch.returnRejectReason = rejectReason;
      if (freshOrder.refundStatus !== 'refunded') {
        orderPatch.refundStatus = 'none';
      }
    } else {
      // receive: product arrived back at shop
      orderPatch.returnStatus = 'RECEIVED';
      if (params.courierNote?.trim()) {
        orderPatch.returnCourierNote = params.courierNote.trim().slice(0, 240);
      }
      if (!freshOrder.refundStatus || freshOrder.refundStatus === 'none') {
        orderPatch.refundStatus = 'pending';
        orderPatch.refundAmount = refundable;
      }
      if (params.restoreStock && !freshOrder.returnStockRestored && prodSnap.exists()) {
        const prod = prodSnap.data() as Product;
        const restored = restoreProductStock(
          prod,
          freshOrder.selectedSize,
          freshOrder.selectedColor,
          freshOrder.quantity
        );
        const prodUpdate: Record<string, unknown> = {
          stockQuantity: restored.newStock,
          updatedAt: nowIso,
        };
        if (restored.nextVariants) {
          prodUpdate.variants = restored.nextVariants;
        }
        tx.update(prodRef, prodUpdate);
        const movId = generateId();
        tx.set(
          doc(db, 'stockMovements', movId),
          stripUndefined({
            id: movId,
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            mainCategory: inferMainCategory(prod),
            type: 'return_restore',
            quantityDelta: freshOrder.quantity,
            previousStock: restored.previousStock,
            newStock: restored.newStock,
            invoiceNumber: freshOrder.invoiceNumber || undefined,
            note: `রিটার্ন পণ্য গ্রহণ (${freshOrder.orderNumber}) — স্টক পুনরায় যুক্ত`,
            createdByUid: actor.uid,
            createdByName: actor.displayName.slice(0, 120),
            createdAt: nowIso,
          })
        );
        orderPatch.returnStockRestored = true;
        stockRestoredNow = true;
      }
    }

    tx.update(orderRef, orderPatch);
    if (reqSnap.exists()) {
      tx.update(reqRef, {
        returnStatus: orderPatch.returnStatus,
        ...(orderPatch.refundStatus ? { refundStatus: orderPatch.refundStatus } : {}),
        updatedAt: nowIso,
      });
    }

    return { stockRestoredNow, freshOrder, refundable };
  });

  const { freshOrder, refundable } = result;
  const eventType: NotificationEventType =
    decision === 'approve'
      ? 'RETURN_APPROVED'
      : decision === 'reject'
        ? 'RETURN_REJECTED'
        : 'RETURN_RECEIVED';

  const title =
    decision === 'approve'
      ? `রিটার্ন অনুমোদিত হয়েছে (${freshOrder.orderNumber})`
      : decision === 'reject'
        ? `রিটার্ন রিকোয়েস্ট প্রত্যাখ্যাত (${freshOrder.orderNumber})`
        : `রিটার্ন পণ্য গ্রহণ করা হয়েছে (${freshOrder.orderNumber})`;

  const message =
    decision === 'approve'
      ? `আপনার "${freshOrder.productName}" রিটার্ন রিকোয়েস্ট অনুমোদিত হয়েছে। রিটার্ন কুরিয়ার চার্জ Bapari Shop বহন করবে। ফেরতযোগ্য পণ্যের মূল্য: ৳${refundable} (মূল ডেলিভারি চার্জ অফেরতযোগ্য)।`
      : decision === 'reject'
        ? `আপনার রিটার্ন রিকোয়েস্টটি গ্রহণ করা সম্ভব হয়নি। কারণ: ${(params.rejectReason ?? '').trim()}`
        : `আপনার ফেরত পাঠানো "${freshOrder.productName}" আমরা হাতে পেয়েছি। রিফান্ড প্রক্রিয়াধীন রয়েছে (ফেরতযোগ্য: ৳${refundable})।`;

  const secBatch = writeBatch(db);
  const history = makeHistory({
    requestDocId: freshOrder.requestDocId,
    requestId: freshOrder.requestId,
    orderId: freshOrder.id,
    customerPhone: freshOrder.customerPhone,
    fromStatus: freshOrder.returnStatus || 'REQUESTED',
    toStatus: decision === 'approve' ? 'RETURN_APPROVED' : decision === 'reject' ? 'RETURN_REJECTED' : 'RETURN_RECEIVED',
    actorType: 'admin',
    actorName: actor.displayName,
    note: `${title}${params.specialOverride24h ? ' (২৪ ঘণ্টা পর স্পেশাল ওভাররাইড)' : ''}${result.stockRestoredNow ? ' · স্টক ফেরত যুক্ত' : ''}`,
    nowIso,
  });
  const custNtf = makeNotification({
    recipientType: 'customer',
    customerPhone: freshOrder.customerPhone,
    eventType,
    title,
    message,
    requestDocId: freshOrder.requestDocId,
    requestId: freshOrder.requestId,
    orderId: freshOrder.id,
    invoiceNumber: freshOrder.invoiceNumber,
    nowIso,
  });
  secBatch.set(doc(db, 'orderStatusHistory', history.id), history);
  secBatch.set(doc(db, 'notifications', custNtf.id), custNtf);
  await secBatch.commit().catch((e) => console.error('Non-blocking return review notification failed:', e));

  return { stockRestoredNow: result.stockRestoredNow };
}

// ---------------------------------------------------------------------------
// Owner Refund Status Update (Product Price Only — Delivery Charge Non-Refundable, Duplicate-Safe!)
// ---------------------------------------------------------------------------

export async function updateOrderRefundByOwner(params: {
  order: CustomerOrder;
  refundStatus: 'pending' | 'refunded';
  refundAmount: number;
  refundMethod: PaymentMethod | '';
  refundReference?: string;
  refundNote?: string;
  actor: UserRoleProfile;
}): Promise<void> {
  const { order, refundStatus, refundMethod, actor } = params;
  if (actor.role !== 'owner') {
    throw new Error('রিফান্ড আপডেট করার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }

  const maxRefundable = calculateRefundableProductAmount({
    adminFinalPrice: order.adminFinalPrice,
    quantity: order.quantity,
    discount: order.discount,
  });
  const safeAmount = roundMoney(Math.max(0, Number(params.refundAmount) || 0));
  if (refundStatus === 'refunded' && safeAmount <= 0) {
    throw new Error('সঠিক রিফান্ড টাকার পরিমাণ লিখুন।');
  }
  if (safeAmount > maxRefundable + 0.01) {
    throw new Error(`রিফান্ডের পরিমাণ পণ্যের মূল্য (৳${maxRefundable})-এর বেশি হতে পারবে না (মূল ডেলিভারি চার্জ অফেরতযোগ্য)।`);
  }

  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const [orderSnap, reqSnap] = await Promise.all([tx.get(orderRef), tx.get(reqRef)]);
    if (!orderSnap.exists()) throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
    const freshOrder = orderSnap.data() as CustomerOrder;
    if (freshOrder.refundStatus === 'refunded') {
      throw new Error('এই অর্ডারের রিফান্ড ইতিমধ্যেই সম্পন্ন হয়েছে। ডুপ্লিকেট রিফান্ড করা যাবে না।');
    }

    const patch: Record<string, unknown> = {
      refundStatus,
      refundAmount: safeAmount,
      refundMethod: refundMethod || '',
      refundReference: (params.refundReference ?? '').trim().slice(0, 100),
      refundNote: (params.refundNote ?? '').trim().slice(0, 300),
      ...(refundStatus === 'refunded' ? { refundedAt: nowIso } : {}),
      updatedAt: nowIso,
    };
    tx.update(orderRef, patch);
    if (reqSnap.exists()) {
      tx.update(reqRef, { refundStatus, updatedAt: nowIso });
    }
  });

  const secBatch = writeBatch(db);
  const statusLabel = refundStatus === 'refunded' ? 'রিফান্ড সম্পন্ন' : 'রিফান্ড প্রক্রিয়াধীন';
  const history = makeHistory({
    requestDocId: order.requestDocId,
    requestId: order.requestId,
    orderId: order.id,
    customerPhone: order.customerPhone,
    fromStatus: order.refundStatus || 'none',
    toStatus: `REFUND_${refundStatus.toUpperCase()}`,
    actorType: 'admin',
    actorName: actor.displayName,
    note: `${statusLabel}: ৳${safeAmount}${refundMethod ? ` (${refundMethod})` : ''}${params.refundReference ? ` · Ref: ${params.refundReference}` : ''}`,
    nowIso,
  });
  const custNtf = makeNotification({
    recipientType: 'customer',
    customerPhone: order.customerPhone,
    eventType: 'REFUND_UPDATED',
    title: `${statusLabel} (${order.orderNumber})`,
    message:
      refundStatus === 'refunded'
        ? `আপনার রিফান্ড ৳${safeAmount} সম্পন্ন হয়েছে${refundMethod ? ` (${refundMethod})` : ''}${params.refundReference ? ` · রেফারেন্স: ${params.refundReference}` : ''}। মূল ডেলিভারি চার্জ অফেরতযোগ্য ও রিটার্ন কুরিয়ার চার্জ Bapari Shop বহন করেছে।`
        : `আপনার রিটার্ন অর্ডারের রিফান্ড (৳${safeAmount}) এখন প্রক্রিয়াধীন রয়েছে।`,
    requestDocId: order.requestDocId,
    requestId: order.requestId,
    orderId: order.id,
    invoiceNumber: order.invoiceNumber,
    nowIso,
  });
  secBatch.set(doc(db, 'orderStatusHistory', history.id), history);
  secBatch.set(doc(db, 'notifications', custNtf.id), custNtf);
  await secBatch.commit().catch((e) => console.error('Non-blocking refund notification failed:', e));
}

// ---------------------------------------------------------------------------
// Owner-Only Manual MFS Payment Verification (Paid / Rejected)
// ---------------------------------------------------------------------------

export async function verifyManualOrderPayment(params: {
  order: CustomerOrder;
  action: 'paid' | 'rejected';
  reason?: string;
  actor: UserRoleProfile;
}): Promise<void> {
  const { order, action, actor } = params;
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('ম্যানুয়াল পেমেন্ট যাচাই করার অনুমতি শুধুমাত্র মালিকের (Owner) রয়েছে।');
  }

  const nowIso = new Date().toISOString();
  const cleanReason =
    action === 'rejected'
      ? sliceUtf8Bytes((params.reason ?? '').trim(), 300)
      : '';
  const verifierName = sliceUtf8Bytes((actor.displayName || actor.email || 'Owner').trim(), 120);
  const methodName = order.manualPaymentMethodName || order.paymentMethod || 'Mobile Banking';

  const orderRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);

  try {
    const freshOrder = await runTransaction(db, async (tx) => {
      const [orderSnap, reqSnap] = await Promise.all([tx.get(orderRef), tx.get(reqRef)]);
      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const existingOrder = orderSnap.data() as CustomerOrder;
      const finalTotal = roundMoney(Math.max(0, existingOrder.finalTotal || 0));
      const verifiedAdvanceAmount =
        existingOrder.paymentPlan === 'delivery_advance'
          ? roundMoney(Math.min(finalTotal, Math.max(0, existingOrder.advancePayAmount || existingOrder.manualPaymentAmount || finalTotal)))
          : finalTotal;
      const remainingDue = roundMoney(Math.max(0, finalTotal - verifiedAdvanceAmount));
      const nextPaymentStatus = remainingDue > 0 ? 'partial' : 'paid';

      const orderPatch: Record<string, unknown> =
        action === 'paid'
          ? {
              manualPaymentStatus: 'paid',
              paymentStatus: nextPaymentStatus,
              totalPaid: verifiedAdvanceAmount,
              dueAmount: remainingDue,
              manualPaymentVerifiedAt: nowIso,
              manualPaymentVerifiedByName: verifierName,
              manualPaymentRejectReason: '',
              updatedAt: nowIso,
            }
          : {
              manualPaymentStatus: 'rejected',
              paymentStatus: 'unpaid',
              totalPaid: 0,
              dueAmount: finalTotal,
              manualPaymentVerifiedAt: nowIso,
              manualPaymentVerifiedByName: verifierName,
              manualPaymentRejectReason: cleanReason,
              updatedAt: nowIso,
            };

      tx.update(orderRef, orderPatch);
      if (reqSnap.exists()) {
        tx.update(reqRef, orderPatch);
      }
      return existingOrder;
    });

    try {
      const secBatch = writeBatch(db);
      const history = makeHistory({
        requestDocId: freshOrder.requestDocId,
        requestId: freshOrder.requestId,
        orderId: freshOrder.id,
        customerPhone: freshOrder.customerPhone,
        fromStatus: freshOrder.manualPaymentStatus || 'pending_verification',
        toStatus: action === 'paid' ? 'PAYMENT_VERIFIED_PAID' : 'PAYMENT_REJECTED',
        actorType: 'admin',
        actorName: verifierName,
        note:
          action === 'paid'
            ? `${methodName} পেমেন্ট যাচাই সম্পন্ন — ${freshOrder.paymentPlan === 'delivery_advance' ? `ডেলিভারি অগ্রিম ৳${freshOrder.advancePayAmount || freshOrder.manualPaymentAmount || freshOrder.finalTotal} Paid` : `Paid (৳${freshOrder.finalTotal})`}${freshOrder.manualPaymentTrxId ? ` · TrxID: ${freshOrder.manualPaymentTrxId}` : ''}`
            : `${methodName} পেমেন্ট প্রত্যাখ্যাত${freshOrder.manualPaymentTrxId ? ` (TrxID: ${freshOrder.manualPaymentTrxId})` : ''}${cleanReason ? `: ${cleanReason}` : ''}`,
        nowIso,
      });
      const paidAmtLabel =
        freshOrder.paymentPlan === 'delivery_advance'
          ? freshOrder.advancePayAmount || freshOrder.manualPaymentAmount || freshOrder.finalTotal
          : freshOrder.finalTotal;
      const custNtf = makeNotification({
        recipientType: 'customer',
        customerPhone: freshOrder.customerPhone,
        eventType: action === 'paid' ? 'MANUAL_PAYMENT_VERIFIED' : 'MANUAL_PAYMENT_REJECTED',
        title:
          action === 'paid'
            ? `পেমেন্ট নিশ্চিত হয়েছে (${freshOrder.orderNumber})`
            : `পেমেন্ট যাচাইয়ে পাওয়া যায়নি (${freshOrder.orderNumber})`,
        message:
          action === 'paid'
            ? `আপনার ${methodName} পেমেন্ট (৳${paidAmtLabel}${freshOrder.manualPaymentTrxId ? `, TrxID: ${freshOrder.manualPaymentTrxId}` : ''}) সফলভাবে যাচাই হয়েছে। স্ট্যাটাস: ${freshOrder.paymentPlan === 'delivery_advance' ? 'অগ্রিম পরিশোধিত (বাকি ডেলিভারিতে)' : 'Paid'}।`
            : `আপনার ${methodName} পেমেন্ট (৳${paidAmtLabel}${freshOrder.manualPaymentTrxId ? `, TrxID: ${freshOrder.manualPaymentTrxId}` : ''}) যাচাই করে পাওয়া যায়নি।${cleanReason ? ` কারণ: ${cleanReason}` : ' অনুগ্রহ করে আমাদের সাথে যোগাযোগ করুন।'}`.slice(
                0,
                500
              ),
        requestDocId: freshOrder.requestDocId,
        requestId: freshOrder.requestId,
        orderId: freshOrder.id,
        invoiceNumber: freshOrder.invoiceNumber,
        nowIso,
      });
      secBatch.set(doc(db, 'orderStatusHistory', history.id), stripUndefined({ ...history }));
      secBatch.set(doc(db, 'notifications', custNtf.id), stripUndefined({ ...custNtf }));
      await secBatch.commit();
    } catch (secErr) {
      console.error('Non-blocking manual payment verification notification failed:', secErr);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('অনুমতি শুধুমাত্র মালিকের') ||
        err.message.includes('খুঁজে পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

// ---------------------------------------------------------------------------
// Shopping Cart Multi-Product Order Request Submission
// ---------------------------------------------------------------------------

export interface SubmitCartOrderRequestInput {
  items: Array<{
    product: CustomerProduct;
    selectedSize: string;
    selectedColor: string;
    quantity: number;
  }>;
  customerName: string;
  customerPhone: string;
  sessionPhone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  customerNote?: string;
  quantityRules: QuantityDeliveryRule[];
  quantityConfig: QuantityDeliveryConfig;
}

export async function submitCartOrderRequest(
  input: SubmitCartOrderRequestInput
): Promise<OrderRequest> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('অর্ডার করতে কমপক্ষে একটি পণ্য নির্বাচন করুন।');
  }
  if (input.items.length > 50) {
    throw new Error('একবারে সর্বোচ্চ ৫০টি আলাদা আইটেম অর্ডার করা যাবে।');
  }

  const customerName = sliceUtf8Bytes(input.customerName.trim(), 160);
  if (!customerName) throw new Error('আপনার পূর্ণ নাম লিখুন।');

  const parsedPhone = parseCustomerMobileNumber(input.customerPhone || input.sessionPhone);
  if (!parsedPhone.valid) {
    throw new Error(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
  }
  const sessionParsed = parseCustomerMobileNumber(input.sessionPhone);
  const ownerPhone = sessionParsed.valid ? sessionParsed.normalized : parsedPhone.normalized;

  const district = sliceUtf8Bytes(input.district.trim(), 80);
  const upazila = sliceUtf8Bytes(input.upazila.trim(), 80);
  const villageArea = sliceUtf8Bytes(input.villageArea.trim(), 160);
  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const deliveryAddress = buildSafeDeliveryAddress(
    input.fullAddress.trim(),
    villageArea,
    upazila,
    district
  );

  // Fetch live product docs for authoritative active check & sellingPrice
  const uniqueProductIds = Array.from(new Set(input.items.map((it) => it.product.id)));
  const liveProducts = new Map<string, Product>();
  await Promise.all(
    uniqueProductIds.map(async (pid) => {
      const snap = await getDoc(doc(db, 'products', pid));
      if (!snap.exists()) {
        throw new Error('একটি নির্বাচিত পণ্য আর পাওয়া যাচ্ছে না। কার্ট রিফ্রেশ করে আবার চেষ্টা করুন।');
      }
      const p = snap.data() as Product;
      if (!p.active) {
        throw new Error(`"${p.name}" পণ্যটি বর্তমানে বন্ধ রয়েছে। অনুগ্রহ করে এটি আনসিলেক্ট করে চেষ্টা করুন।`);
      }
      liveProducts.set(pid, p);
    })
  );

  // Build compact itemized cartItems (avoid duplicating huge base64 images inside array)
  const cartItems: CartOrderItem[] = [];
  let totalItemQuantity = 0;
  let subtotal = 0;
  let hasNegotiable = false;

  for (const entry of input.items) {
    const live = liveProducts.get(entry.product.id)!;
    const qty = Math.floor(Number(entry.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 100) {
      throw new Error(`"${live.name}"-এর পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।`);
    }
    const fixedPrice = parsePositivePrice(live.sellingPrice);
    const unitPrice = fixedPrice !== undefined ? roundMoney(fixedPrice) : 0;
    if (fixedPrice === undefined) hasNegotiable = true;
    const lineTotal = mulMoney(qty, unitPrice);
    totalItemQuantity += qty;
    subtotal = roundMoney(subtotal + lineTotal);

    const safeThumb =
      live.imageDataUrl && /^https?:\/\//i.test(live.imageDataUrl) && live.imageDataUrl.length <= 400
        ? live.imageDataUrl
        : '';

    cartItems.push({
      productId: live.id,
      productCode: sliceUtf8Bytes((live.code || 'ITEM').trim(), 64) || 'ITEM',
      productName: sliceUtf8Bytes((live.name || 'Product').trim(), 160) || 'Product',
      productImageDataUrl: safeThumb,
      selectedSize: sliceUtf8Bytes((entry.selectedSize ?? '').trim(), 64),
      selectedColor: sliceUtf8Bytes((entry.selectedColor ?? '').trim(), 64),
      quantity: qty,
      unitPrice,
      lineTotal,
    });
  }

  if (totalItemQuantity < 1 || totalItemQuantity > 500) {
    throw new Error('মোট পণ্যের পরিমাণ ১ থেকে ৫০০ এর মধ্যে হতে হবে।');
  }

  // Re-fetch authoritative delivery config & rules from Firestore (fallback to provided state)
  let effectiveConfig = input.quantityConfig;
  try {
    const cfgSnap = await getDoc(doc(db, 'businessSettings', 'quantityDeliveryConfig'));
    if (cfgSnap.exists()) {
      const raw = cfgSnap.data() as Partial<QuantityDeliveryConfig>;
      effectiveConfig = {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
        defaultCharge: Math.max(0, roundMoney(Number(raw.defaultCharge) || 0)),
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
        updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
      };
    }
  } catch {
    // Use already-subscribed config fallback
  }

  const deliveryCalc = calculateQuantityDeliveryCharge({
    selectedQuantity: totalItemQuantity,
    rules: input.quantityRules,
    config: effectiveConfig,
  });

  const deliveryCharge = roundMoney(Math.max(0, deliveryCalc.charge));
  const finalTotal = roundMoney(subtotal + deliveryCharge);
  const firstItem = cartItems[0];
  const firstLive = liveProducts.get(firstItem.productId);
  const safeFirstImage =
    firstLive?.imageDataUrl && firstLive.imageDataUrl.length <= 440000
      ? firstLive.imageDataUrl
      : '';

  const summaryName =
    cartItems.length === 1
      ? firstItem.productName
      : sliceUtf8Bytes(`${firstItem.productName} (+${cartItems.length - 1}টি পণ্য)`, 160);

  const nowIso = new Date().toISOString();
  const requestDocId = `req_${generateId()}`;
  const requestId = generateShortCode('REQ');
  const customerId = buildCustomerIdFromPhone(ownerPhone);
  const customerNote = sliceUtf8Bytes((input.customerNote ?? '').trim(), 500);
  const contactNote =
    parsedPhone.normalized !== ownerPhone
      ? sliceUtf8Bytes(
          `বিকল্প যোগাযোগ: ${parsedPhone.normalized}${customerNote ? ` · ${customerNote}` : ''}`,
          500
        )
      : customerNote;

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
    productId: firstItem.productId,
    productCode: firstItem.productCode,
    productName: summaryName,
    productImageDataUrl: safeFirstImage,
    selectedSize: firstItem.selectedSize,
    selectedColor: firstItem.selectedColor,
    quantity: Math.min(100, firstItem.quantity),
    customerNote: contactNote,
    requestedAt: nowIso,
    status: 'PENDING_ADMIN_REVIEW',
    adminFinalPrice: hasNegotiable ? 0 : subtotal,
    deliveryCharge,
    discount: 0,
    finalTotal,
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
    orderType: 'request',
    deliveryOption: sliceUtf8Bytes(`পরিমাণ-ভিত্তিক (${totalItemQuantity}টি)`, 120),
    deliveryRuleLabel: sliceUtf8Bytes(deliveryCalc.labelBn, 120),
    isCartOrder: true,
    cartItems,
    totalItemQuantity,
    subtotal,
    stockDeducted: false,
    stockShortage: false,
    updatedAt: nowIso,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'orderRequests', requestDocId), stripUndefined({ ...requestDoc }));

  const historyEntry = makeHistory({
    requestDocId,
    requestId,
    customerPhone: ownerPhone,
    fromStatus: '',
    toStatus: 'PENDING_ADMIN_REVIEW',
    actorType: 'customer',
    actorName: customerName,
    note: `কার্ট থেকে ${cartItems.length}টি আইটেম (মোট ${totalItemQuantity}টি পণ্য) অর্ডার রিকোয়েস্ট জমা হয়েছে। ডেলিভারি চার্জ: ৳${deliveryCharge}।`,
    nowIso,
  });
  batch.set(doc(db, 'orderStatusHistory', historyEntry.id), stripUndefined({ ...historyEntry }));

  const adminNtf = makeNotification({
    recipientType: 'admin',
    customerPhone: ownerPhone,
    eventType: 'NEW_ORDER_REQUEST',
    title: `নতুন কার্ট অর্ডার রিকোয়েস্ট (${requestId})`,
    message: `${customerName} (${ownerPhone}) কার্ট থেকে ${cartItems.length}টি আইটেম (${totalItemQuantity}টি পণ্য) অর্ডার করেছেন। মোট: ৳${finalTotal} (ডেলিভারি: ৳${deliveryCharge})।`,
    requestDocId,
    requestId,
    nowIso,
  });
  batch.set(doc(db, 'notifications', adminNtf.id), stripUndefined({ ...adminNtf }));

  const custNtf = makeNotification({
    recipientType: 'customer',
    customerPhone: ownerPhone,
    eventType: 'ORDER_REQUEST_SUBMITTED',
    title: `অর্ডার রিকোয়েস্ট জমা হয়েছে (${requestId})`,
    message: `আপনার নির্বাচিত ${cartItems.length}টি আইটেম (${totalItemQuantity}টি পণ্য)-এর অর্ডার রিকোয়েস্ট সফলভাবে জমা হয়েছে। ডেলিভারি চার্জ: ৳${deliveryCharge}, সর্বমোট: ৳${finalTotal}।`,
    requestDocId,
    requestId,
    nowIso,
  });
  batch.set(doc(db, 'notifications', custNtf.id), stripUndefined({ ...custNtf }));

  try {
    await batch.commit();
    return requestDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orderRequests/${requestDocId}`);
    throw err;
  }
}

export function getShopFallbackName(settings: BusinessSettings): string {
  return settings.shopName || DEFAULT_SHOP_NAME;
}

