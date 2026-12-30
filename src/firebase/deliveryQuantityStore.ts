import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
  UserRoleProfile,
} from '../types/business';
import {
  DEMO_QUANTITY_DELIVERY_PRESET,
  getDefaultQuantityDeliveryConfig,
  normalizeQuantityDeliveryConfig,
  sortQuantityDeliveryRules,
  validateQuantityRuleInput,
} from '../utils/deliveryQuantityRules';
import { roundMoney } from '../utils/money';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

const CONFIG_DOC_PATH = 'businessSettings/quantityDeliveryConfig';
const RULES_COLLECTION = 'deliveryQuantityRules';

export function subscribeQuantityDeliveryConfig(
  onData: (config: QuantityDeliveryConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'businessSettings', 'quantityDeliveryConfig'),
    (snap) => {
      if (!snap.exists()) {
        onData(getDefaultQuantityDeliveryConfig());
        return;
      }
      onData(normalizeQuantityDeliveryConfig(snap.data() as Partial<QuantityDeliveryConfig>));
    },
    () => {
      onData(getDefaultQuantityDeliveryConfig());
    }
  );
}

export function subscribeQuantityDeliveryRules(
  options: { activeOnly: boolean },
  onData: (rules: QuantityDeliveryRule[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = options.activeOnly
    ? query(collection(db, RULES_COLLECTION), where('active', '==', true), limit(100))
    : query(collection(db, RULES_COLLECTION), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => {
          const data = d.data() as Partial<QuantityDeliveryRule>;
          return {
            id: typeof data.id === 'string' ? data.id : d.id,
            minQuantity: Math.max(1, Math.floor(Number(data.minQuantity) || 1)),
            maxQuantity:
              data.maxQuantity === null || data.maxQuantity === undefined
                ? null
                : Math.max(1, Math.floor(Number(data.maxQuantity) || 1)),
            charge: roundMoney(Math.max(0, Number(data.charge) || 0)),
            label: typeof data.label === 'string' ? data.label : '',
            active: data.active !== false,
            sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 0,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
            updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
          } satisfies QuantityDeliveryRule;
        });
      onData(sortQuantityDeliveryRules(rows));
    },
    (err) => {
      if (onError) onError(err);
      else onData([]);
    }
  );
}

export async function saveQuantityDeliveryConfig(params: {
  enabled: boolean;
  defaultCharge: number;
  profile: UserRoleProfile;
}): Promise<QuantityDeliveryConfig> {
  if (params.profile.role !== 'owner') {
    throw new Error('শুধুমাত্র মূল অ্যাডমিন (Owner) ডেলিভারি চার্জ সেটিংস পরিবর্তন করতে পারবেন।');
  }
  const charge = roundMoney(Math.max(0, Number(params.defaultCharge) || 0));
  if (!Number.isFinite(charge) || charge < 0 || charge > 100000) {
    throw new Error('ডিফল্ট ডেলিভারি চার্জ ০ থেকে ১,০০,০০০ টাকার মধ্যে হতে হবে।');
  }
  const payload: QuantityDeliveryConfig = {
    enabled: Boolean(params.enabled),
    defaultCharge: charge,
    updatedAt: new Date().toISOString(),
    updatedByUid: params.profile.uid,
  };
  try {
    await setDoc(doc(db, 'businessSettings', 'quantityDeliveryConfig'), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, CONFIG_DOC_PATH);
    throw err;
  }
}

export async function createQuantityDeliveryRule(params: {
  minQuantity: number;
  maxQuantity: number | null;
  charge: number;
  label: string;
  active: boolean;
  sortOrder?: number;
  profile: UserRoleProfile;
}): Promise<QuantityDeliveryRule> {
  if (params.profile.role !== 'owner') {
    throw new Error('শুধুমাত্র মূল অ্যাডমিন (Owner) ডেলিভারি রুল তৈরি করতে পারবেন।');
  }
  const validationError = validateQuantityRuleInput(params);
  if (validationError) throw new Error(validationError);

  const nowIso = new Date().toISOString();
  const id = `qdr_${generateId()}`;
  const minQty = Math.floor(Number(params.minQuantity));
  const maxQty = params.maxQuantity === null ? null : Math.floor(Number(params.maxQuantity));
  const payload: QuantityDeliveryRule = {
    id,
    minQuantity: minQty,
    maxQuantity: maxQty,
    charge: roundMoney(Number(params.charge)),
    label: params.label.trim().slice(0, 80),
    active: Boolean(params.active),
    sortOrder: Number.isFinite(Number(params.sortOrder)) ? Math.max(0, Number(params.sortOrder)) : minQty,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: params.profile.uid,
  };
  try {
    await setDoc(doc(db, RULES_COLLECTION, id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${RULES_COLLECTION}/${id}`);
    throw err;
  }
}

export async function updateQuantityDeliveryRule(params: {
  rule: QuantityDeliveryRule;
  updates: Partial<Pick<QuantityDeliveryRule, 'minQuantity' | 'maxQuantity' | 'charge' | 'label' | 'active' | 'sortOrder'>>;
  profile: UserRoleProfile;
}): Promise<QuantityDeliveryRule> {
  if (params.profile.role !== 'owner') {
    throw new Error('শুধুমাত্র মূল অ্যাডমিন (Owner) ডেলিভারি রুল সম্পাদনা করতে পারবেন।');
  }
  const nextMin =
    params.updates.minQuantity !== undefined
      ? Math.floor(Number(params.updates.minQuantity))
      : params.rule.minQuantity;
  const nextMax =
    params.updates.maxQuantity !== undefined
      ? params.updates.maxQuantity === null
        ? null
        : Math.floor(Number(params.updates.maxQuantity))
      : params.rule.maxQuantity;
  const nextCharge =
    params.updates.charge !== undefined ? roundMoney(Number(params.updates.charge)) : params.rule.charge;
  const nextLabel =
    params.updates.label !== undefined ? params.updates.label.trim().slice(0, 80) : params.rule.label;
  const nextActive =
    params.updates.active !== undefined ? Boolean(params.updates.active) : params.rule.active;
  const nextSort =
    params.updates.sortOrder !== undefined ? Math.max(0, Number(params.updates.sortOrder)) : params.rule.sortOrder;

  const validationError = validateQuantityRuleInput({
    minQuantity: nextMin,
    maxQuantity: nextMax,
    charge: nextCharge,
    label: nextLabel,
  });
  if (validationError) throw new Error(validationError);

  const payload: QuantityDeliveryRule = {
    id: params.rule.id,
    minQuantity: nextMin,
    maxQuantity: nextMax,
    charge: nextCharge,
    label: nextLabel,
    active: nextActive,
    sortOrder: nextSort,
    createdAt: params.rule.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    updatedByUid: params.profile.uid,
  };
  try {
    await setDoc(doc(db, RULES_COLLECTION, payload.id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${RULES_COLLECTION}/${payload.id}`);
    throw err;
  }
}

export async function deleteQuantityDeliveryRule(params: {
  ruleId: string;
  profile: UserRoleProfile;
}): Promise<void> {
  if (params.profile.role !== 'owner') {
    throw new Error('শুধুমাত্র মূল অ্যাডমিন (Owner) ডেলিভারি রুল মুছে ফেলতে পারবেন।');
  }
  try {
    await deleteDoc(doc(db, RULES_COLLECTION, params.ruleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${RULES_COLLECTION}/${params.ruleId}`);
    throw err;
  }
}

/**
 * Optional one-click preset loader triggered explicitly by the Admin (never auto-seeded).
 */
export async function applyDemoQuantityDeliveryPreset(
  profile: UserRoleProfile
): Promise<QuantityDeliveryRule[]> {
  if (profile.role !== 'owner') {
    throw new Error('শুধুমাত্র মূল অ্যাডমিন (Owner) ডেমো রুল যোগ করতে পারবেন।');
  }
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  const created: QuantityDeliveryRule[] = [];
  DEMO_QUANTITY_DELIVERY_PRESET.forEach((item, index) => {
    const id = `qdr_${generateId()}`;
    const docData: QuantityDeliveryRule = {
      id,
      minQuantity: item.minQuantity,
      maxQuantity: item.maxQuantity,
      charge: item.charge,
      label: item.label,
      active: true,
      sortOrder: index + 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedByUid: profile.uid,
    };
    batch.set(doc(db, RULES_COLLECTION, id), docData);
    created.push(docData);
  });
  batch.set(doc(db, 'businessSettings', 'quantityDeliveryConfig'), {
    enabled: true,
    defaultCharge: 100,
    updatedAt: nowIso,
    updatedByUid: profile.uid,
  } satisfies QuantityDeliveryConfig);
  await batch.commit();
  return created;
}
