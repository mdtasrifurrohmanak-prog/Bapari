import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppNotification,
  ComboCategorySlot,
  ComboOffer,
  ComboOrderItem,
  CustomerOrder,
  DeliveryChargeSettings,
  DeliveryDestination,
  OrderRequest,
  OrderStatusHistoryEntry,
  Product,
  ProductVariant,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import {
  MAX_COMBO_COVER_IMAGE_LEN,
  groupComboItemsByProductId,
  sortComboCategories,
  sortComboOffers,
} from '../utils/combos';
import {
  getDefaultDeliveryChargeSettings,
  normalizeDeliveryChargeSettings,
  OTHERS_DESTINATION_ID,
  PICKUP_DESTINATION_ID,
  resolveSelectedDestinationCharge,
} from '../utils/deliveryCharges';
import { roundMoney } from '../utils/money';
import { buildCustomerIdFromPhone, generateShortCode } from '../utils/orders';
import { generateId, parseCustomerMobileNumber } from '../utils/security';
import { deductProductStock, restoreProductStock } from '../utils/variants';
import { auth, db, OperationType } from './config';

const COMBO_OFFERS_COL = collection(db, 'comboOffers');

export interface ComboOfferInput {
  name: string;
  description: string;
  coverImageDataUrl: string;
  fixedPrice: number;
  startDate: string;
  endDate: string;
  active: boolean;
  sortOrder?: number;
  categories: ComboCategorySlot[];
}

function getErrCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

function logAndThrowComboError(
  err: unknown,
  op: OperationType,
  path: string,
  fallbackBn: string
): never {
  const code = getErrCode(err);
  console.error('Combo Firestore Error:', {
    code: code || null,
    error: err instanceof Error ? err.message : String(err),
    operationType: op,
    path,
    uid: auth.currentUser?.uid ?? null,
  });
  if (code === 'permission-denied') {
    throw new Error('অনুমতি নেই (permission-denied)। অনুগ্রহ করে ভেরিফাইড মালিক (Owner) অ্যাকাউন্টে লগইন করে আবার চেষ্টা করুন।');
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    throw new Error('Firestore সার্ভারের সাথে সংযোগ পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
  }
  if (code === 'resource-exhausted') {
    throw new Error('ডাটাবেস কোটা বা ডকুমেন্ট সাইজ সীমা অতিক্রম করেছে। ছোট কভার ছবি দিয়ে চেষ্টা করুন।');
  }
  if (err instanceof Error && err.message && !err.message.trim().startsWith('{')) {
    throw err;
  }
  throw new Error(code ? `${fallbackBn} (${code})` : fallbackBn);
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

function parseComboSnapshot(snap: QuerySnapshot<DocumentData>): ComboOffer[] {
  const list: ComboOffer[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<ComboOffer>;
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const fixedPrice = Number(data.fixedPrice ?? 0);
    if (!name || !Number.isFinite(fixedPrice) || fixedPrice <= 0) return;

    const rawCats = Array.isArray(data.categories) ? data.categories : [];
    const categories: ComboCategorySlot[] = rawCats
      .filter((c): c is ComboCategorySlot => Boolean(c && typeof c === 'object'))
      .map((c, idx) => ({
        id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `slot_${idx}`,
        name: typeof c.name === 'string' ? c.name.trim() : 'Category',
        productIds: Array.isArray(c.productIds)
          ? c.productIds.filter((pid): pid is string => typeof pid === 'string' && pid.trim().length > 0)
          : [],
        selectCount: Math.max(1, Math.min(10, Math.floor(Number(c.selectCount) || 1))),
        required: c.required !== false,
        sortOrder: Number.isFinite(Number(c.sortOrder)) ? Math.max(0, Number(c.sortOrder)) : idx,
      }))
      .filter((c) => c.productIds.length > 0);

    list.push({
      id: docSnap.id,
      name,
      description: typeof data.description === 'string' ? data.description : '',
      coverImageDataUrl: typeof data.coverImageDataUrl === 'string' ? data.coverImageDataUrl : '',
      fixedPrice: roundMoney(fixedPrice),
      startDate: typeof data.startDate === 'string' ? data.startDate : '',
      endDate: typeof data.endDate === 'string' ? data.endDate : '',
      active: typeof data.active === 'boolean' ? data.active : true,
      sortOrder: Number.isFinite(Number(data.sortOrder)) ? Math.max(0, Number(data.sortOrder)) : 0,
      categories: sortComboCategories(categories),
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    });
  });
  return sortComboOffers(list);
}

export function subscribeComboOffers(
  onData: (offers: ComboOffer[], meta?: { fromFallback: boolean }) => void,
  onError?: (err: unknown) => void,
  includeInactive = false
): Unsubscribe {
  let disposed = false;
  let activeUnsub: Unsubscribe | null = null;
  let fallbackStarted = false;

  const attachPublic = () => {
    if (disposed || fallbackStarted) return;
    fallbackStarted = true;
    activeUnsub = onSnapshot(
      query(COMBO_OFFERS_COL, where('active', '==', true)),
      (snap) => {
        if (disposed) return;
        onData(parseComboSnapshot(snap), { fromFallback: true });
      },
      (err) => {
        if (disposed) return;
        console.error('subscribeComboOffers fallback error:', err);
        onError?.(err);
      }
    );
  };

  const target = includeInactive
    ? COMBO_OFFERS_COL
    : query(COMBO_OFFERS_COL, where('active', '==', true));

  activeUnsub = onSnapshot(
    target,
    (snap) => {
      if (disposed) return;
      onData(parseComboSnapshot(snap), { fromFallback: false });
    },
    (err) => {
      if (disposed) return;
      console.error('subscribeComboOffers error:', err);
      onError?.(err);
      if (includeInactive) {
        attachPublic();
      }
    }
  );

  return () => {
    disposed = true;
    activeUnsub?.();
  };
}

function validateAndSanitizeComboInput(input: ComboOfferInput): {
  name: string;
  description: string;
  coverImageDataUrl: string;
  fixedPrice: number;
  startDate: string;
  endDate: string;
  active: boolean;
  categories: ComboCategorySlot[];
} {
  const name = sliceUtf8Bytes(input.name.trim(), 120);
  if (!name) throw new Error('কম্বো অফারের নাম লিখুন।');

  const description = sliceUtf8Bytes((input.description || '').trim(), 1000);
  const fixedPrice = roundMoney(Number(input.fixedPrice));
  if (!Number.isFinite(fixedPrice) || fixedPrice <= 0 || fixedPrice > 10_000_000) {
    throw new Error('কম্বোর নির্ধারিত মূল্য (Fixed Price) সঠিক সংখ্যায় লিখুন।');
  }

  const coverImageDataUrl = (input.coverImageDataUrl || '').trim();
  if (coverImageDataUrl) {
    if (coverImageDataUrl.length > MAX_COMBO_COVER_IMAGE_LEN) {
      throw new Error('কভার ছবির সাইজ সীমার বাইরে। অনুগ্রহ করে ছোট ছবি নির্বাচন করুন।');
    }
    const okFormat =
      coverImageDataUrl.startsWith('data:image/') ||
      coverImageDataUrl.startsWith('https://') ||
      (coverImageDataUrl.startsWith('/') && !coverImageDataUrl.startsWith('//'));
    if (!okFormat) throw new Error('অবৈধ কভার ছবির ফরম্যাট।');
  }

  const startDate = (input.startDate || '').trim().slice(0, 32);
  const endDate = (input.endDate || '').trim().slice(0, 32);
  if (startDate && endDate && endDate < startDate) {
    throw new Error('শেষের তারিখ শুরুর তারিখের আগে হতে পারবে না।');
  }

  if (!Array.isArray(input.categories) || input.categories.length === 0) {
    throw new Error('অন্তত একটি প্রোডাক্ট ক্যাটাগরি (যেমন: Panjabi, Shoes) যুক্ত করুন।');
  }
  if (input.categories.length > 20) {
    throw new Error('একটি কম্বোতে সর্বোচ্চ ২০টি ক্যাটাগরি যুক্ত করা যাবে।');
  }

  const categories: ComboCategorySlot[] = input.categories.map((cat, idx) => {
    const catName = sliceUtf8Bytes((cat.name || '').trim(), 80);
    if (!catName) {
      throw new Error(`${idx + 1} নং ক্যাটাগরির নাম লিখুন।`);
    }
    const uniqueProductIds = Array.from(
      new Set((cat.productIds || []).map((pid) => pid.trim()).filter(Boolean))
    ).slice(0, 50);
    if (uniqueProductIds.length === 0) {
      throw new Error(`"${catName}" ক্যাটাগরিতে অন্তত ১টি প্রোডাক্ট নির্বাচন করুন।`);
    }
    const selectCount = Math.max(
      1,
      Math.min(10, Math.min(uniqueProductIds.length, Math.floor(Number(cat.selectCount) || 1)))
    );
    return {
      id: cat.id && cat.id.trim() ? cat.id.trim() : `slot_${generateId()}`,
      name: catName,
      productIds: uniqueProductIds,
      selectCount,
      required: cat.required !== false,
      sortOrder: idx,
    };
  });

  return {
    name,
    description,
    coverImageDataUrl,
    fixedPrice,
    startDate,
    endDate,
    active: input.active !== false,
    categories,
  };
}

function requireOwnerUid(actor: UserRoleProfile, actionLabel: string): string {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error(`শুধুমাত্র মালিক (Owner) ${actionLabel} পারবেন।`);
  }
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('আপনার লগইন সেশন পাওয়া যায়নি। অনুগ্রহ করে পুনরায় লগইন করুন।');
  }
  return uid;
}

export async function createComboOffer(
  input: ComboOfferInput,
  actor: UserRoleProfile,
  existingCount = 0
): Promise<ComboOffer> {
  const uid = requireOwnerUid(actor, 'নতুন কম্বো অফার তৈরি করতে');
  const clean = validateAndSanitizeComboInput(input);
  const id = `combo_${generateId()}`;
  const nowIso = new Date().toISOString();

  const payload: ComboOffer = {
    id,
    ...clean,
    sortOrder: Number.isFinite(Number(input.sortOrder))
      ? Math.max(0, Number(input.sortOrder))
      : existingCount,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: uid,
  };

  try {
    await setDoc(doc(db, 'comboOffers', id), payload);
    return payload;
  } catch (err) {
    logAndThrowComboError(err, OperationType.CREATE, `comboOffers/${id}`, 'কম্বো অফার তৈরি করা যায়নি।');
  }
}

export async function updateComboOffer(
  id: string,
  input: ComboOfferInput,
  actor: UserRoleProfile
): Promise<void> {
  const uid = requireOwnerUid(actor, 'কম্বো অফার পরিবর্তন করতে');
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ কম্বো ID।');
  const clean = validateAndSanitizeComboInput(input);

  try {
    await updateDoc(doc(db, 'comboOffers', cleanId), {
      ...clean,
      ...(Number.isFinite(Number(input.sortOrder))
        ? { sortOrder: Math.max(0, Number(input.sortOrder)) }
        : {}),
      updatedAt: new Date().toISOString(),
      updatedByUid: uid,
    });
  } catch (err) {
    logAndThrowComboError(err, OperationType.UPDATE, `comboOffers/${cleanId}`, 'কম্বো অফার আপডেট করা যায়নি।');
  }
}

export async function toggleComboOfferActive(
  id: string,
  nextActive: boolean,
  actor: UserRoleProfile
): Promise<void> {
  const uid = requireOwnerUid(actor, 'কম্বোর স্ট্যাটাস পরিবর্তন করতে');
  const cleanId = id.trim();
  try {
    await updateDoc(doc(db, 'comboOffers', cleanId), {
      active: Boolean(nextActive),
      updatedAt: new Date().toISOString(),
      updatedByUid: uid,
    });
  } catch (err) {
    logAndThrowComboError(err, OperationType.UPDATE, `comboOffers/${cleanId}`, 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
  }
}

export async function deleteComboOffer(id: string, actor: UserRoleProfile): Promise<void> {
  requireOwnerUid(actor, 'কম্বো অফার মুছে ফেলতে');
  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ কম্বো ID।');
  try {
    await deleteDoc(doc(db, 'comboOffers', cleanId));
  } catch (err) {
    logAndThrowComboError(err, OperationType.DELETE, `comboOffers/${cleanId}`, 'কম্বো অফার মুছে ফেলা যায়নি।');
  }
}

// ---------------------------------------------------------------------------
// Customer Combo Order Submission (Fixed Price Verified Against Live Combo Doc)
// ---------------------------------------------------------------------------

export interface SubmitComboOrderInput {
  combo: ComboOffer;
  selectedItems: ComboOrderItem[];
  customerName: string;
  customerPhone: string;
  sessionPhone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  deliveryDestinationId: string;
  customerNote?: string;
}

export async function submitComboOrderRequest(
  input: SubmitComboOrderInput
): Promise<OrderRequest> {
  const customerName = sliceUtf8Bytes(input.customerName.trim(), 160);
  if (!customerName) throw new Error('আপনার পূর্ণ নাম লিখুন।');

  const parsedPhone = parseCustomerMobileNumber(input.customerPhone || input.sessionPhone);
  if (!parsedPhone.valid) throw new Error(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
  const sessionParsed = parseCustomerMobileNumber(input.sessionPhone);
  const ownerPhone = sessionParsed.valid ? sessionParsed.normalized : parsedPhone.normalized;

  const district = sliceUtf8Bytes(input.district.trim(), 80);
  const upazila = sliceUtf8Bytes(input.upazila.trim(), 80);
  const villageArea = sliceUtf8Bytes(input.villageArea.trim(), 160);
  if (!district) throw new Error('জেলা নির্বাচন করুন বা লিখুন।');
  if (!upazila) throw new Error('উপজেলা / থানা লিখুন।');
  if (!villageArea) throw new Error('গ্রাম / এলাকা লিখুন।');

  const rawFull = input.fullAddress.trim();
  const areaLine = [villageArea, upazila, district].filter(Boolean).join(', ');
  const combinedAddr = rawFull.length >= 3 ? rawFull : rawFull ? `${rawFull}, ${areaLine}` : areaLine;
  const deliveryAddress = sliceUtf8Bytes(combinedAddr.trim(), 400);

  if (!Array.isArray(input.selectedItems) || input.selectedItems.length === 0) {
    throw new Error('অনুগ্রহ করে কম্বোর সব বাধ্যতামূলক পণ্য নির্বাচন করুন।');
  }

  // Verify live combo offer & fixed price from Firestore server
  const comboSnap = await getDoc(doc(db, 'comboOffers', input.combo.id));
  if (!comboSnap.exists()) {
    throw new Error('দুঃখিত, এই কম্বো অফারটি আর পাওয়া যাচ্ছে না।');
  }
  const liveCombo = comboSnap.data() as ComboOffer;
  if (!liveCombo.active) {
    throw new Error('দুঃখিত, এই কম্বো অফারটি বর্তমানে বন্ধ রয়েছে।');
  }
  const liveFixedPrice = roundMoney(Number(liveCombo.fixedPrice));
  if (!Number.isFinite(liveFixedPrice) || liveFixedPrice <= 0) {
    throw new Error('কম্বোর মূল্য সঠিকভাবে নির্ধারিত নয়।');
  }

  // Validate delivery charge against live settings & selected destination
  const destId = (input.deliveryDestinationId || '').trim().slice(0, 128);
  if (!destId) throw new Error('একটি ডেলিভারি এলাকা নির্বাচন করুন।');

  const deliverySnap = await getDoc(doc(db, 'businessSettings', 'deliveryCharges'));
  const deliverySettings: DeliveryChargeSettings = deliverySnap.exists()
    ? normalizeDeliveryChargeSettings(deliverySnap.data() as Partial<DeliveryChargeSettings>)
    : getDefaultDeliveryChargeSettings();

  const isCustomDest = destId !== OTHERS_DESTINATION_ID && destId !== PICKUP_DESTINATION_ID;
  const destSnap = isCustomDest ? await getDoc(doc(db, 'deliveryDestinations', destId)) : null;
  const liveDestinations: DeliveryDestination[] =
    destSnap && destSnap.exists() ? [destSnap.data() as DeliveryDestination] : [];

  const resolvedDelivery = resolveSelectedDestinationCharge({
    destinationId: destId,
    destinations: liveDestinations,
    settings: deliverySettings,
    productSubtotal: liveFixedPrice,
  });
  if (!resolvedDelivery) {
    throw new Error('নির্বাচিত ডেলিভারি এলাকাটি পাওয়া যাচ্ছে না। অনুগ্রহ করে অন্য এলাকা নির্বাচন করুন।');
  }

  // Sanitize comboItems & verify every referenced product exists & is active
  const cleanComboItems: ComboOrderItem[] = input.selectedItems.slice(0, 40).map((it) => ({
    categoryId: sliceUtf8Bytes((it.categoryId || '').trim(), 64) || 'cat',
    categoryName: sliceUtf8Bytes((it.categoryName || '').trim(), 80) || 'Category',
    productId: it.productId.trim(),
    productCode: sliceUtf8Bytes((it.productCode || 'ITEM').trim(), 64) || 'ITEM',
    productName: sliceUtf8Bytes((it.productName || 'Product').trim(), 160) || 'Product',
    selectedSize: sliceUtf8Bytes((it.selectedSize || '').trim(), 64),
    selectedColor: sliceUtf8Bytes((it.selectedColor || '').trim(), 64),
    quantity: Math.max(1, Math.min(10, Math.floor(Number(it.quantity) || 1))),
  }));

  const grouped = groupComboItemsByProductId(cleanComboItems);
  for (const [productId, itemsForProd] of grouped.entries()) {
    const pSnap = await getDoc(doc(db, 'products', productId));
    if (!pSnap.exists()) {
      throw new Error(`"${itemsForProd[0].productName}" পণ্যটি আর ইনভেন্টরিতে পাওয়া যাচ্ছে না।`);
    }
    const pData = pSnap.data() as Product;
    if (!pData.active) {
      throw new Error(`"${pData.name}" পণ্যটি বর্তমানে বন্ধ রয়েছে। অনুগ্রহ করে অন্য পণ্য বেছে নিন।`);
    }
    // Simulate sequential deduction across duplicate selections of the same product
    let simProd: Product = { ...pData, variants: pData.variants ? pData.variants.map((v) => ({ ...v })) : undefined };
    for (const sel of itemsForProd) {
      const check = deductProductStock(simProd, sel.selectedSize, sel.selectedColor, sel.quantity);
      if (!check.ok) {
        const variantStr = [sel.selectedColor, sel.selectedSize].filter(Boolean).join(' / ');
        throw new Error(
          `"${pData.name}"${variantStr ? ` (${variantStr})` : ''}-এর পর্যাপ্ত স্টক নেই। অনুগ্রহ করে অন্য রঙ, সাইজ বা পণ্য নির্বাচন করুন।`
        );
      }
      simProd = {
        ...simProd,
        stockQuantity: check.newStock,
        ...(check.nextVariants ? { variants: check.nextVariants } : {}),
      };
    }
  }

  const firstItem = cleanComboItems[0];
  const deliveryCharge = roundMoney(resolvedDelivery.charge);
  const finalTotal = roundMoney(liveFixedPrice + deliveryCharge);
  const totalItemQuantity = cleanComboItems.reduce((acc, it) => acc + it.quantity, 0);
  const nowIso = new Date().toISOString();
  const requestDocId = `req_${generateId()}`;
  const requestId = generateShortCode('REQ').replace(/^REQ-/, 'CMB-');
  const customerId = buildCustomerIdFromPhone(ownerPhone);

  const safeCoverImage =
    liveCombo.coverImageDataUrl && liveCombo.coverImageDataUrl.length <= 440_000
      ? liveCombo.coverImageDataUrl
      : '';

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
    productCode: sliceUtf8Bytes(`COMBO-${liveCombo.id.slice(-6).toUpperCase()}`, 64),
    productName: sliceUtf8Bytes(`${liveCombo.name} (${cleanComboItems.length}টি পণ্য)`, 160),
    productImageDataUrl: safeCoverImage,
    selectedSize: '',
    selectedColor: '',
    quantity: Math.max(1, Math.min(100, totalItemQuantity)),
    customerNote: contactNote,
    requestedAt: nowIso,
    status: 'PENDING_ADMIN_REVIEW',
    adminFinalPrice: liveFixedPrice,
    deliveryCharge,
    deliveryDestinationId: resolvedDelivery.destinationId,
    deliveryOption: sliceUtf8Bytes(resolvedDelivery.destinationName, 120),
    discount: 0,
    finalTotal,
    adminNote: `কাস্টমাইজড কম্বো অফার: ${liveCombo.name} · নির্ধারিত মূল্য: ৳${liveFixedPrice}।`.slice(0, 500),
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
    stockDeducted: false,
    stockShortage: false,
    isComboOrder: true,
    comboId: liveCombo.id,
    comboName: sliceUtf8Bytes(liveCombo.name, 160),
    comboFixedPrice: liveFixedPrice,
    comboItems: cleanComboItems,
    totalItemQuantity,
    subtotal: liveFixedPrice,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'orderRequests', requestDocId), requestDoc);
  } catch (err) {
    logAndThrowComboError(
      err,
      OperationType.CREATE,
      `orderRequests/${requestDocId}`,
      'কম্বো অর্ডারটি জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
    );
  }

  // Secondary history & notifications (non-blocking)
  try {
    const batch = writeBatch(db);
    const history: OrderStatusHistoryEntry = {
      id: `hist_${generateId()}`,
      requestDocId,
      requestId,
      orderId: '',
      customerPhone: ownerPhone,
      fromStatus: 'NONE',
      toStatus: 'PENDING_ADMIN_REVIEW',
      actorType: 'customer',
      actorName: customerName,
      note: `কম্বো অর্ডার জমা: ${liveCombo.name} (${cleanComboItems.length}টি পণ্য · নির্ধারিত মূল্য ৳${liveFixedPrice}, ডেলিভারি ৳${deliveryCharge})`,
      createdAt: nowIso,
    };
    const adminNtf: AppNotification = {
      id: `ntf_${generateId()}`,
      recipientType: 'admin',
      customerPhone: '',
      eventType: 'NEW_ORDER_REQUEST',
      title: `নতুন কম্বো অর্ডার এসেছে (${requestId})`,
      message: `${customerName} (${ownerPhone}) · কম্বো: ${liveCombo.name} (${cleanComboItems.length}টি পণ্য) · মোট: ৳${finalTotal}`,
      requestDocId,
      requestId,
      orderId: '',
      invoiceNumber: '',
      read: false,
      createdAt: nowIso,
    };
    const custNtf: AppNotification = {
      id: `ntf_${generateId()}`,
      recipientType: 'customer',
      customerPhone: ownerPhone,
      eventType: 'ORDER_REQUEST_SUBMITTED',
      title: `কম্বো অর্ডার গৃহীত হয়েছে (${requestId})`,
      message: `আপনার "${liveCombo.name}" কম্বো অর্ডারটি গ্রহণ করা হয়েছে। নির্ধারিত মূল্য: ৳${liveFixedPrice}, ডেলিভারি: ৳${deliveryCharge}, সর্বমোট: ৳${finalTotal}।`,
      requestDocId,
      requestId,
      orderId: '',
      invoiceNumber: '',
      read: false,
      createdAt: nowIso,
    };
    batch.set(doc(db, 'orderStatusHistory', history.id), history);
    batch.set(doc(db, 'notifications', adminNtf.id), adminNtf);
    batch.set(doc(db, 'notifications', custNtf.id), custNtf);
    await batch.commit();
  } catch (secErr) {
    console.error('Non-blocking combo order notification error:', secErr);
  }

  return requestDoc;
}

// ---------------------------------------------------------------------------
// Admin Confirm Combo Order (Atomic Variant Stock Deduction Across All Items)
// ---------------------------------------------------------------------------

export async function confirmComboOrderByAdmin(params: {
  request: OrderRequest;
  actor: UserRoleProfile;
}): Promise<{ orderNumber: string; orderId: string }> {
  const { request, actor } = params;
  if (actor.role !== 'owner' && actor.role !== 'staff') {
    throw new Error('শুধুমাত্র অ্যাডমিন বা স্টাফ কম্বো অর্ডার কনফার্ম করতে পারবেন।');
  }
  if (!request.isComboOrder || !Array.isArray(request.comboItems) || request.comboItems.length === 0) {
    throw new Error('এটি একটি বৈধ কম্বো অর্ডার নয়।');
  }
  if (request.status === 'CONFIRMED' && request.finalOrderId) {
    return { orderNumber: request.orderNumber, orderId: request.finalOrderId };
  }

  const reqRef = doc(db, 'orderRequests', request.id);
  const orderId = `ord_${request.id}`;
  const orderRef = doc(db, 'orders', orderId);
  const orderNumber = generateShortCode('ORD');
  const grouped = groupComboItemsByProductId(request.comboItems);
  const productIds = Array.from(grouped.keys());

  try {
    return await runTransaction(db, async (tx) => {
      const [freshReqSnap, freshOrdSnap, ...prodSnaps] = await Promise.all([
        tx.get(reqRef),
        tx.get(orderRef),
        ...productIds.map((pid) => tx.get(doc(db, 'products', pid))),
      ]);

      if (!freshReqSnap.exists()) {
        throw new Error('অর্ডার রিকোয়েস্টটি খুঁজে পাওয়া যায়নি।');
      }
      const freshReq = freshReqSnap.data() as OrderRequest;
      if (freshReq.status !== 'PENDING_ADMIN_REVIEW' && freshReq.status !== 'AWAITING_CUSTOMER_CONFIRMATION') {
        if (freshOrdSnap.exists()) {
          return { orderNumber: freshReq.orderNumber || orderNumber, orderId };
        }
        throw new Error('এই অর্ডারটি কনফার্ম করার অবস্থায় নেই।');
      }

      const nowIso = new Date().toISOString();
      const pendingProductWrites: Array<{
        ref: ReturnType<typeof doc>;
        stockQuantity: number;
        variants?: ProductVariant[];
        previousStock: number;
        delta: number;
        productCode: string;
        productName: string;
        mainCategory?: Product['mainCategory'];
        noteDetails: string;
      }> = [];

      // Validate & deduct every selected variant sequentially per product doc
      for (let i = 0; i < productIds.length; i += 1) {
        const pid = productIds[i];
        const snap = prodSnaps[i];
        const itemsForProd = grouped.get(pid) ?? [];
        if (!snap.exists()) {
          throw new Error(`"${itemsForProd[0].productName}" পণ্যটি ইনভেন্টরিতে পাওয়া যায়নি।`);
        }
        const origProd = snap.data() as Product;
        let simProd: Product = {
          ...origProd,
          variants: origProd.variants ? origProd.variants.map((v) => ({ ...v })) : undefined,
        };
        const initialStock = Number(origProd.stockQuantity ?? 0);
        const variantSummaries: string[] = [];

        for (const item of itemsForProd) {
          const res = deductProductStock(simProd, item.selectedSize, item.selectedColor, item.quantity);
          if (!res.ok) {
            const label = [item.selectedColor, item.selectedSize].filter(Boolean).join(' / ');
            throw new Error(
              `"${origProd.name}"${label ? ` (${label})` : ''}-এর স্টক অপর্যাপ্ত (প্রয়োজন: ${item.quantity}, আছে: ${res.available})।`
            );
          }
          simProd = {
            ...simProd,
            stockQuantity: res.newStock,
            ...(res.nextVariants ? { variants: res.nextVariants } : {}),
          };
          variantSummaries.push(
            `${item.categoryName}${labelOrEmpty(item.selectedColor, item.selectedSize)} ×${item.quantity}`
          );
        }

        const totalDelta = simProd.stockQuantity - initialStock;
        pendingProductWrites.push({
          ref: doc(db, 'products', pid),
          stockQuantity: simProd.stockQuantity,
          variants: simProd.variants,
          previousStock: initialStock,
          delta: totalDelta,
          productCode: origProd.code || 'ITEM',
          productName: origProd.name || 'Product',
          mainCategory: origProd.mainCategory,
          noteDetails: variantSummaries.join(', '),
        });
      }

      // Apply all product stock updates & movement logs atomically
      for (const w of pendingProductWrites) {
        const updatePayload: Record<string, unknown> = {
          stockQuantity: w.stockQuantity,
          lastStockOrderId: orderId,
          updatedAt: nowIso,
        };
        if (w.variants) {
          updatePayload.variants = w.variants;
        }
        tx.update(w.ref, updatePayload);

        const movement: StockMovement = {
          id: `mov_${generateId()}`,
          productId: w.ref.id,
          productCode: w.productCode,
          productName: w.productName,
          ...(w.mainCategory ? { mainCategory: w.mainCategory } : {}),
          type: 'sale_deduction',
          quantityDelta: w.delta,
          previousStock: w.previousStock,
          newStock: w.stockQuantity,
          note: `কম্বো অর্ডার ${orderNumber} (${freshReq.comboName || 'Combo'}): ${w.noteDetails}`.slice(0, 300),
          createdByUid: actor.uid,
          createdByName: actor.displayName || 'Admin',
          createdAt: nowIso,
        };
        tx.set(doc(db, 'stockMovements', movement.id), movement);
      }

      const fixedPrice = roundMoney(Number(freshReq.comboFixedPrice ?? freshReq.adminFinalPrice));
      const deliveryCharge = roundMoney(Math.max(0, Number(freshReq.deliveryCharge ?? 0)));
      const finalTotal = roundMoney(fixedPrice + deliveryCharge);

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
        selectedSize: '',
        selectedColor: '',
        quantity: freshReq.quantity,
        customerNote: freshReq.customerNote,
        adminNote: freshReq.adminNote,
        adminFinalPrice: fixedPrice,
        deliveryCharge,
        ...(freshReq.deliveryDestinationId ? { deliveryDestinationId: freshReq.deliveryDestinationId } : {}),
        ...(freshReq.deliveryOption ? { deliveryOption: freshReq.deliveryOption } : {}),
        discount: 0,
        finalTotal,
        offerVersion: 1,
        status: 'CONFIRMED',
        paymentStatus: 'unpaid',
        orderType: 'request',
        paymentMethod: 'cod',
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
        isComboOrder: true,
        comboId: freshReq.comboId,
        comboName: freshReq.comboName,
        comboFixedPrice: fixedPrice,
        comboItems: freshReq.comboItems,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(orderRef, orderDoc);
      tx.update(reqRef, {
        status: 'CONFIRMED',
        offerVersion: 1,
        confirmedOfferVersion: 1,
        offerSentAt: nowIso,
        offerSentByUid: actor.uid,
        offerSentByName: actor.displayName || 'Admin',
        customerResponseAt: nowIso,
        finalOrderId: orderId,
        orderNumber,
        stockDeducted: true,
        stockShortage: false,
        stockRestored: false,
        updatedAt: nowIso,
      });

      return { orderNumber, orderId };
    });
  } catch (err) {
    logAndThrowComboError(
      err,
      OperationType.WRITE,
      `orderRequests/${request.id}`,
      'কম্বো অর্ডারটি কনফার্ম করা যায়নি।'
    );
  }
}

function labelOrEmpty(color: string, size: string): string {
  const parts = [color, size].filter(Boolean);
  return parts.length > 0 ? ` (${parts.join(' / ')})` : '';
}

// ---------------------------------------------------------------------------
// Admin Cancel Confirmed Combo Order (Atomic Variant Stock Restore)
// ---------------------------------------------------------------------------

export async function cancelComboOrderByAdmin(params: {
  order: CustomerOrder;
  reason: string;
  actor: UserRoleProfile;
}): Promise<void> {
  const { order, reason, actor } = params;
  if (actor.role !== 'owner' && actor.role !== 'staff') {
    throw new Error('শুধুমাত্র অ্যাডমিন বা স্টাফ অর্ডার বাতিল করতে পারবেন।');
  }
  const items = order.comboItems ?? [];
  const grouped = groupComboItemsByProductId(items);
  const productIds = Array.from(grouped.keys());
  const ordRef = doc(db, 'orders', order.id);
  const reqRef = doc(db, 'orderRequests', order.requestDocId);

  try {
    await runTransaction(db, async (tx) => {
      const [freshOrdSnap, freshReqSnap, ...prodSnaps] = await Promise.all([
        tx.get(ordRef),
        tx.get(reqRef),
        ...productIds.map((pid) => tx.get(doc(db, 'products', pid))),
      ]);
      if (!freshOrdSnap.exists()) throw new Error('অর্ডারটি পাওয়া যায়নি।');
      const freshOrd = freshOrdSnap.data() as CustomerOrder;
      const shouldRestore = freshOrd.stockDeducted === true && freshOrd.stockRestored !== true;
      const nowIso = new Date().toISOString();

      if (shouldRestore) {
        for (let i = 0; i < productIds.length; i += 1) {
          const pid = productIds[i];
          const snap = prodSnaps[i];
          if (!snap.exists()) continue;
          const origProd = snap.data() as Product;
          let simProd: Product = {
            ...origProd,
            variants: origProd.variants ? origProd.variants.map((v) => ({ ...v })) : undefined,
          };
          const initialStock = Number(origProd.stockQuantity ?? 0);
          for (const item of grouped.get(pid) ?? []) {
            const res = restoreProductStock(simProd, item.selectedSize, item.selectedColor, item.quantity);
            simProd = {
              ...simProd,
              stockQuantity: res.newStock,
              ...(res.nextVariants ? { variants: res.nextVariants } : {}),
            };
          }
          const delta = simProd.stockQuantity - initialStock;
          const updatePayload: Record<string, unknown> = {
            stockQuantity: simProd.stockQuantity,
            lastStockOrderId: order.id,
            updatedAt: nowIso,
          };
          if (simProd.variants) updatePayload.variants = simProd.variants;
          tx.update(doc(db, 'products', pid), updatePayload);

          const movement: StockMovement = {
            id: `mov_${generateId()}`,
            productId: pid,
            productCode: origProd.code || 'ITEM',
            productName: origProd.name || 'Product',
            ...(origProd.mainCategory ? { mainCategory: origProd.mainCategory } : {}),
            type: 'cancel_restore',
            quantityDelta: delta,
            previousStock: initialStock,
            newStock: simProd.stockQuantity,
            note: `কম্বো অর্ডার বাতিল (${freshOrd.orderNumber}): স্টক ফেরত`.slice(0, 300),
            createdByUid: actor.uid,
            createdByName: actor.displayName || 'Admin',
            createdAt: nowIso,
          };
          tx.set(doc(db, 'stockMovements', movement.id), movement);
        }
      }

      const cleanReason = sliceUtf8Bytes((reason || 'অ্যাডমিন কর্তৃক বাতিল').trim(), 300);
      tx.update(ordRef, {
        status: 'ADMIN_CANCELLED',
        cancelReason: cleanReason,
        cancelledByRole: actor.role,
        cancelledByName: actor.displayName || 'Admin',
        cancelledAt: nowIso,
        ...(shouldRestore ? { stockRestored: true } : {}),
        updatedAt: nowIso,
      });
      if (freshReqSnap.exists()) {
        tx.update(reqRef, {
          status: 'ADMIN_CANCELLED',
          cancelReason: cleanReason,
          cancelledByRole: actor.role,
          cancelledByName: actor.displayName || 'Admin',
          cancelledAt: nowIso,
          ...(shouldRestore ? { stockRestored: true } : {}),
          updatedAt: nowIso,
        });
      }
    });
  } catch (err) {
    logAndThrowComboError(
      err,
      OperationType.WRITE,
      `orders/${order.id}`,
      'কম্বো অর্ডারটি বাতিল করা যায়নি।'
    );
  }
}
