import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppNotification,
  CustomerOrder,
  CustomerVoucher,
  DiscountValueType,
  PaymentPricingSettings,
  UserRoleProfile,
  VoucherDefinition,
  VoucherKind,
  VoucherTriggerType,
  VoucherUsageLog,
} from '../types/business';
import { generateId, parseCustomerMobileNumber } from '../utils/security';
import {
  buildRewardPeriodKeys,
  computeDeliveredStatsForCustomer,
  createVoucherExpiryIso,
  formatDiscountLabel,
  getDefaultPaymentPricingSettings,
  isIsoExpired,
  normalizePaymentPricingSettings,
  normalizePromoCode,
  sanitizeDocIdSegment,
} from '../utils/vouchers';
import { db, handleFirestoreError, OperationType } from './config';

function makeVoucherNotification(params: {
  customerPhone: string;
  title: string;
  message: string;
  nowIso: string;
}): AppNotification {
  return {
    id: `ntf_${generateId()}`,
    recipientType: 'customer',
    customerPhone: params.customerPhone.slice(0, 40),
    eventType: 'VOUCHER_RECEIVED',
    title: params.title.slice(0, 160),
    message: params.message.slice(0, 500),
    requestDocId: '',
    requestId: '',
    orderId: '',
    invoiceNumber: '',
    read: false,
    createdAt: params.nowIso,
  };
}

// ---------------------------------------------------------------------------
// Payment Pricing Settings (COD extra charge & advance payment discounts)
// ---------------------------------------------------------------------------

export function subscribePaymentPricingSettings(
  onData: (settings: PaymentPricingSettings) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'businessSettings', 'pricingRules'),
    (snap) => {
      if (snap.exists()) {
        onData(normalizePaymentPricingSettings(snap.data() as Partial<PaymentPricingSettings>));
      } else {
        onData(getDefaultPaymentPricingSettings());
      }
    },
    () => {
      onData(getDefaultPaymentPricingSettings());
    }
  );
}

export async function savePaymentPricingSettings(
  settings: Omit<PaymentPricingSettings, 'updatedAt' | 'updatedByUid'>,
  actor: UserRoleProfile
): Promise<PaymentPricingSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('পেমেন্ট ডিসকাউন্ট ও COD চার্জ শুধুমাত্র মালিক (Owner) পরিবর্তন করতে পারবেন।');
  }
  const nowIso = new Date().toISOString();
  const normalized = normalizePaymentPricingSettings({
    ...settings,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  });
  try {
    await setDoc(doc(db, 'businessSettings', 'pricingRules'), normalized);
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/pricingRules');
  }
}

// ---------------------------------------------------------------------------
// Voucher Definitions (Promo codes, Claimable vouchers, Automatic Reward Rules)
// ---------------------------------------------------------------------------

export function subscribeVouchers(
  onData: (vouchers: VoucherDefinition[]) => void
): Unsubscribe {
  const q = query(collection(db, 'vouchers'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as VoucherDefinition);
      list.sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

export interface SaveVoucherDefinitionInput {
  id?: string;
  code: string;
  title: string;
  description?: string;
  voucherKind: VoucherKind;
  triggerType: VoucherTriggerType;
  triggerThreshold?: number;
  discountType: DiscountValueType;
  discountValue: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  usageLimit?: number;
  perCustomerLimit?: number;
  validityDays?: number;
  expiresAt?: string;
  active: boolean;
  existingUsedCount?: number;
  existingCreatedAt?: string;
}

export async function saveVoucherDefinition(
  input: SaveVoucherDefinitionInput,
  actor: UserRoleProfile
): Promise<VoucherDefinition> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('ভাউচার পরিচালনা শুধুমাত্র মালিক (Owner) করতে পারবেন।');
  }
  const code = normalizePromoCode(input.code);
  if (code.length < 2) {
    throw new Error('সঠিক কোড লিখুন (কমপক্ষে ২টি ইংরেজি অক্ষর বা সংখ্যা)।');
  }
  const title = input.title.trim().slice(0, 160);
  if (!title) {
    throw new Error('ভাউচারের নাম/শিরোনাম লিখুন।');
  }
  const discountValue = Number(input.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error('ডিসকাউন্টের পরিমাণ ০ এর বেশি হতে হবে।');
  }
  if (input.discountType === 'percent' && discountValue > 100) {
    throw new Error('শতকরা ডিসকাউন্ট ১০০% এর বেশি হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const id = input.id ? sanitizeDocIdSegment(input.id, 80) : `v_${generateId()}`;
  const triggerType: VoucherTriggerType =
    input.voucherKind === 'reward_rule' ? input.triggerType : 'none';
  const triggerThreshold =
    input.voucherKind === 'reward_rule'
      ? Math.max(0, Number(input.triggerThreshold) || (triggerType === 'first_order' ? 1 : 0))
      : 0;

  const docData: VoucherDefinition = {
    id,
    code,
    title,
    description: (input.description || '').trim().slice(0, 400),
    voucherKind: input.voucherKind,
    triggerType,
    triggerThreshold,
    discountType: input.discountType,
    discountValue: Math.round(discountValue * 100) / 100,
    minOrderAmount: Math.max(0, Math.round((Number(input.minOrderAmount) || 0) * 100) / 100),
    maxDiscountAmount: Math.max(0, Math.round((Number(input.maxDiscountAmount) || 0) * 100) / 100),
    usageLimit: Math.max(0, Math.floor(Number(input.usageLimit) || 0)),
    usedCount: Math.max(0, Math.floor(Number(input.existingUsedCount) || 0)),
    perCustomerLimit: Math.max(0, Math.floor(Number(input.perCustomerLimit) || 0)),
    validityDays: Math.min(3650, Math.max(0, Math.floor(Number(input.validityDays) || 0))),
    expiresAt: (input.expiresAt || '').trim().slice(0, 64),
    active: Boolean(input.active),
    createdByUid: actor.uid,
    createdAt: input.existingCreatedAt || nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'vouchers', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vouchers/${id}`);
  }
}

export async function toggleVoucherActive(
  voucher: VoucherDefinition,
  active: boolean,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ভাউচার চালু বা বন্ধ করতে পারবেন।');
  }
  try {
    await updateDoc(doc(db, 'vouchers', voucher.id), {
      active,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vouchers/${voucher.id}`);
  }
}

export async function deleteVoucherDefinition(
  voucherId: string,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ভাউচার ডিলিট করতে পারবেন।');
  }
  try {
    await deleteDoc(doc(db, 'vouchers', voucherId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vouchers/${voucherId}`);
  }
}

export async function lookupPromoByCode(rawCode: string): Promise<VoucherDefinition | null> {
  const code = normalizePromoCode(rawCode);
  if (!code) return null;
  const q = query(
    collection(db, 'vouchers'),
    where('code', '==', code),
    where('voucherKind', '==', 'promo'),
    limit(5)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const match = snap.docs
    .map((d) => d.data() as VoucherDefinition)
    .find((v) => v.active) ?? (snap.docs[0].data() as VoucherDefinition);
  return match;
}

// ---------------------------------------------------------------------------
// Customer Vouchers (Wallet, Claiming, Admin Gift, Automatic Reward Rules)
// ---------------------------------------------------------------------------

export function subscribeCustomerVouchersByPhone(
  customerPhone: string,
  onData: (list: CustomerVoucher[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'customerVouchers'),
    where('customerPhone', '==', customerPhone),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CustomerVoucher);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

export function subscribeAllCustomerVouchers(
  onData: (list: CustomerVoucher[]) => void
): Unsubscribe {
  const q = query(collection(db, 'customerVouchers'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CustomerVoucher);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

export function subscribeVoucherUsageLogs(
  onData: (logs: VoucherUsageLog[]) => void
): Unsubscribe {
  const q = query(collection(db, 'voucherUsageLogs'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as VoucherUsageLog);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    () => {
      onData([]);
    }
  );
}

export async function claimPublicVoucher(params: {
  voucher: VoucherDefinition;
  customerPhone: string;
}): Promise<CustomerVoucher> {
  const parsed = parseCustomerMobileNumber(params.customerPhone);
  if (!parsed.valid) {
    throw new Error('ভাউচার সংগ্রহ করতে সঠিক মোবাইল নম্বর দিয়ে লগইন করুন।');
  }
  const phone = parsed.normalized;
  const v = params.voucher;
  if (!v.active || v.voucherKind !== 'claimable') {
    throw new Error('এই ভাউচারটি বর্তমানে সংগ্রহযোগ্য নয়।');
  }
  if (isIsoExpired(v.expiresAt)) {
    throw new Error('এই ভাউচারটির মেয়াদ শেষ হয়ে গেছে।');
  }

  const cvId = `cv_c_${sanitizeDocIdSegment(v.id, 40)}_${sanitizeDocIdSegment(phone, 20)}`;
  const cvRef = doc(db, 'customerVouchers', cvId);
  const existing = await getDoc(cvRef);
  if (existing.exists()) {
    throw new Error('আপনি ইতিমধ্যেই এই ভাউচারটি সংগ্রহ করেছেন।');
  }

  const nowIso = new Date().toISOString();
  const expiresAt = v.expiresAt || createVoucherExpiryIso(v.validityDays);
  const docData: CustomerVoucher = {
    id: cvId,
    voucherId: v.id,
    code: v.code,
    title: v.title,
    description: v.description || '',
    customerPhone: phone,
    source: 'claimed',
    periodKey: 'ONCE',
    discountType: v.discountType,
    discountValue: v.discountValue,
    minOrderAmount: v.minOrderAmount,
    maxDiscountAmount: v.maxDiscountAmount,
    status: 'active',
    expiresAt,
    usedOrderId: '',
    usedOrderNumber: '',
    usedAt: '',
    grantedByUid: 'customer_claim',
    grantedByName: 'Voucher Center',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await setDoc(cvRef, docData);
  return docData;
}

export async function giftVoucherByAdmin(params: {
  customerPhone: string;
  code: string;
  title: string;
  description?: string;
  discountType: DiscountValueType;
  discountValue: number;
  minOrderAmount?: number;
  maxDiscountAmount?: number;
  expiresAt?: string;
  validityDays?: number;
  actor: UserRoleProfile;
}): Promise<CustomerVoucher> {
  if (params.actor.role !== 'owner' || !params.actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) কাস্টমারকে গিফট ভাউচার দিতে পারবেন।');
  }
  const parsed = parseCustomerMobileNumber(params.customerPhone);
  if (!parsed.valid) {
    throw new Error(parsed.error || 'সঠিক মোবাইল নম্বর লিখুন (যেমন 01XXXXXXXXX)।');
  }
  const code = normalizePromoCode(params.code);
  if (code.length < 2) {
    throw new Error('সঠিক ভাউচার কোড লিখুন (কমপক্ষে ২টি অক্ষর/সংখ্যা)।');
  }
  const title = params.title.trim().slice(0, 160);
  if (!title) {
    throw new Error('ভাউচারের নাম/শিরোনাম লিখুন।');
  }
  const discountValue = Number(params.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error('ডিসকাউন্টের পরিমাণ ০ এর বেশি হতে হবে।');
  }
  if (params.discountType === 'percent' && discountValue > 100) {
    throw new Error('শতকরা ডিসকাউন্ট ১০০% এর বেশি হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const cvId = `cv_g_${generateId()}`;
  const expiresAt =
    (params.expiresAt || '').trim() || createVoucherExpiryIso(params.validityDays ?? 30);

  const cvDoc: CustomerVoucher = {
    id: cvId,
    voucherId: 'admin_gift',
    code,
    title,
    description: (params.description || '').trim().slice(0, 400),
    customerPhone: parsed.normalized,
    source: 'admin_gift',
    periodKey: nowIso.slice(0, 10),
    discountType: params.discountType,
    discountValue: Math.round(discountValue * 100) / 100,
    minOrderAmount: Math.max(0, Math.round((Number(params.minOrderAmount) || 0) * 100) / 100),
    maxDiscountAmount: Math.max(0, Math.round((Number(params.maxDiscountAmount) || 0) * 100) / 100),
    status: 'active',
    expiresAt,
    usedOrderId: '',
    usedOrderNumber: '',
    usedAt: '',
    grantedByUid: params.actor.uid,
    grantedByName: (params.actor.displayName || 'Admin').slice(0, 120),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'customerVouchers', cvId), cvDoc);
    const label = formatDiscountLabel(cvDoc.discountType, cvDoc.discountValue, cvDoc.maxDiscountAmount);
    const ntf = makeVoucherNotification({
      customerPhone: parsed.normalized,
      title: `নতুন গিফট ভাউচার পেয়েছেন: ${cvDoc.code}`,
      message: `অভিনন্দন! BAPARI SHOP থেকে আপনাকে "${cvDoc.title}" (${label}) ভাউচার উপহার দেওয়া হয়েছে। পরবর্তী অর্ডারে এটি ব্যবহার করুন।`,
      nowIso,
    });
    await setDoc(doc(db, 'notifications', ntf.id), ntf).catch(() => {});
    return cvDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customerVouchers/${cvId}`);
  }
}

export async function deleteCustomerVoucher(
  cvId: string,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) কাস্টমার ভাউচার ডিলিট করতে পারবেন।');
  }
  await deleteDoc(doc(db, 'customerVouchers', cvId));
}

// ---------------------------------------------------------------------------
// Spark-Free-Plan Automatic Reward Evaluator (Deterministic IDs = Zero Duplicates)
// Called non-blockingly when Admin marks order DELIVERED & when customer opens Voucher Center.
// ---------------------------------------------------------------------------

export async function evaluateAndIssueAutomaticRewards(params: {
  customerPhone: string;
  deliveredOrders?: CustomerOrder[];
  voucherRules?: VoucherDefinition[];
  rewardRulesEnabled?: boolean;
}): Promise<CustomerVoucher[]> {
  const parsed = parseCustomerMobileNumber(params.customerPhone);
  if (!parsed.valid) return [];
  const phone = parsed.normalized;

  try {
    // Respect global toggle if not explicitly passed
    let enabled = params.rewardRulesEnabled;
    if (enabled === undefined) {
      const pSnap = await getDoc(doc(db, 'businessSettings', 'pricingRules'));
      enabled = pSnap.exists() ? (pSnap.data() as PaymentPricingSettings).rewardRulesEnabled !== false : true;
    }
    if (!enabled) return [];

    // Load active reward rules if not supplied
    let rules = params.voucherRules;
    if (!rules) {
      const rSnap = await getDocs(
        query(collection(db, 'vouchers'), where('voucherKind', '==', 'reward_rule'), limit(50))
      );
      rules = rSnap.docs.map((d) => d.data() as VoucherDefinition);
    }
    const activeRules = rules.filter(
      (r) => r.voucherKind === 'reward_rule' && r.active && !isIsoExpired(r.expiresAt)
    );
    if (activeRules.length === 0) return [];

    // Load customer's delivered orders if not supplied
    let orders = params.deliveredOrders;
    if (!orders) {
      const oSnap = await getDocs(
        query(
          collection(db, 'orders'),
          where('customerPhone', '==', phone),
          where('status', '==', 'DELIVERED'),
          limit(200)
        )
      );
      orders = oSnap.docs.map((d) => d.data() as CustomerOrder);
    }
    const delivered = orders.filter((o) => o.customerPhone === phone && o.status === 'DELIVERED');
    if (delivered.length === 0) return [];

    const stats = computeDeliveredStatsForCustomer(delivered);
    const { weekKey, monthKey } = buildRewardPeriodKeys();
    const nowIso = new Date().toISOString();
    const newlyIssued: CustomerVoucher[] = [];

    for (const rule of activeRules) {
      let qualifies = false;
      let source: CustomerVoucher['source'] | null = null;
      let periodKey = 'ONCE';

      if (rule.triggerType === 'first_order') {
        qualifies = stats.totalDeliveredCount >= 1;
        source = 'first_order';
        periodKey = 'FIRST';
      } else if (rule.triggerType === 'weekly_orders') {
        const needed = Math.max(1, Math.floor(rule.triggerThreshold || 1));
        qualifies = stats.last7DaysCount >= needed;
        source = 'weekly_reward';
        periodKey = weekKey;
      } else if (rule.triggerType === 'monthly_orders') {
        const needed = Math.max(1, Math.floor(rule.triggerThreshold || 1));
        qualifies = stats.last30DaysCount >= needed;
        source = 'monthly_reward';
        periodKey = monthKey;
      } else if (rule.triggerType === 'monthly_spend') {
        const needed = Math.max(1, Number(rule.triggerThreshold || 1));
        qualifies = stats.last30DaysSpend >= needed;
        source = 'monthly_reward';
        periodKey = monthKey;
      }

      if (!qualifies || !source) continue;

      const cvId = `cv_r_${sanitizeDocIdSegment(rule.id, 30)}_${sanitizeDocIdSegment(phone, 18)}_${sanitizeDocIdSegment(periodKey, 16)}`;
      const cvRef = doc(db, 'customerVouchers', cvId);
      const existsSnap = await getDoc(cvRef);
      if (existsSnap.exists()) continue;

      const cvDoc: CustomerVoucher = {
        id: cvId,
        voucherId: rule.id,
        code: rule.code,
        title: rule.title,
        description: rule.description || '',
        customerPhone: phone,
        source,
        periodKey,
        discountType: rule.discountType,
        discountValue: rule.discountValue,
        minOrderAmount: rule.minOrderAmount,
        maxDiscountAmount: rule.maxDiscountAmount,
        status: 'active',
        expiresAt: rule.expiresAt || createVoucherExpiryIso(rule.validityDays || 30),
        usedOrderId: '',
        usedOrderNumber: '',
        usedAt: '',
        grantedByUid: 'auto_reward',
        grantedByName: 'BAPARI Reward',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await setDoc(cvRef, cvDoc);
        newlyIssued.push(cvDoc);
        const label = formatDiscountLabel(cvDoc.discountType, cvDoc.discountValue, cvDoc.maxDiscountAmount);
        const ntf = makeVoucherNotification({
          customerPhone: phone,
          title: `অভিনন্দন! রিওয়ার্ড ভাউচার পেয়েছেন (${cvDoc.code})`,
          message: `আপনার "${cvDoc.title}" (${label}) ভাউচারটি আপনার অ্যাকাউন্টে যুক্ত হয়েছে। পরবর্তী অর্ডারে এটি ব্যবহার করুন।`,
          nowIso,
        });
        await setDoc(doc(db, 'notifications', ntf.id), ntf).catch(() => {});
      } catch {
        // Ignore single-rule race or rule mismatch so reward checks never break UX
      }
    }

    return newlyIssued;
  } catch {
    return [];
  }
}
