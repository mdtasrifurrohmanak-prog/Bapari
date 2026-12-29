import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  DeliveryChargeSettings,
  DeliveryDestination,
  UserRoleProfile,
} from '../types/business';
import {
  getDefaultDeliveryChargeSettings,
  MAX_DELIVERY_CHARGE_AMOUNT,
  MAX_DESTINATION_DESC_LEN,
  MAX_DESTINATION_NAME_LEN,
  normalizeDeliveryChargeSettings,
  normalizeDestinationText,
  sortDeliveryDestinations,
} from '../utils/deliveryCharges';
import { roundMoney } from '../utils/money';
import { generateId } from '../utils/security';
import { db, handleFirestoreError, OperationType } from './config';

const DELIVERY_CHARGES_DOC = doc(db, 'businessSettings', 'deliveryCharges');
const DELIVERY_DESTINATIONS_COL = collection(db, 'deliveryDestinations');

export function subscribeDeliveryChargeSettings(
  onData: (settings: DeliveryChargeSettings) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    DELIVERY_CHARGES_DOC,
    (snap) => {
      if (snap.exists()) {
        onData(normalizeDeliveryChargeSettings(snap.data() as Partial<DeliveryChargeSettings>));
      } else {
        onData(getDefaultDeliveryChargeSettings());
      }
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeDeliveryChargeSettings error:', err);
    }
  );
}

export function subscribeDeliveryDestinations(
  onData: (destinations: DeliveryDestination[]) => void,
  onError?: (err: unknown) => void,
  includeInactive = false
): Unsubscribe {
  const target = includeInactive
    ? DELIVERY_DESTINATIONS_COL
    : query(DELIVERY_DESTINATIONS_COL, where('active', '==', true));
  return onSnapshot(
    target,
    (snap) => {
      const items: DeliveryDestination[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<DeliveryDestination>;
        const name = normalizeDestinationText(String(data.name ?? ''), MAX_DESTINATION_NAME_LEN);
        if (!name) return;
        items.push({
          id: docSnap.id,
          name,
          charge: Number.isFinite(Number(data.charge)) && Number(data.charge) >= 0
            ? roundMoney(Math.min(Number(data.charge), MAX_DELIVERY_CHARGE_AMOUNT))
            : 0,
          description: normalizeDestinationText(
            String(data.description ?? ''),
            MAX_DESTINATION_DESC_LEN
          ),
          active: typeof data.active === 'boolean' ? data.active : true,
          sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 0,
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
          updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
        });
      });
      onData(sortDeliveryDestinations(items));
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeDeliveryDestinations error:', err);
    }
  );
}

export type SaveDeliveryChargeSettingsInput = Pick<
  DeliveryChargeSettings,
  | 'othersEnabled'
  | 'othersName'
  | 'othersCharge'
  | 'othersDescription'
  | 'pickupEnabled'
  | 'freeDeliveryEnabled'
  | 'freeDeliveryMinAmount'
>;

export async function saveDeliveryChargeSettings(
  input: SaveDeliveryChargeSettingsInput,
  actor: UserRoleProfile
): Promise<DeliveryChargeSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ডেলিভারি চার্জ সেটিংস পরিবর্তন করতে পারবেন।');
  }

  const othersName = normalizeDestinationText(input.othersName, MAX_DESTINATION_NAME_LEN);
  if (input.othersEnabled && !othersName) {
    throw new Error('Others অপশনের নাম লিখুন।');
  }

  const othersCharge = Number(input.othersCharge);
  if (
    !Number.isFinite(othersCharge) ||
    othersCharge < 0 ||
    othersCharge > MAX_DELIVERY_CHARGE_AMOUNT
  ) {
    throw new Error(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে হতে হবে।`);
  }

  const normalized = normalizeDeliveryChargeSettings({
    othersEnabled: input.othersEnabled,
    othersName: othersName || 'অন্যান্য এলাকা',
    othersCharge,
    othersDescription: input.othersDescription,
    pickupEnabled: input.pickupEnabled,
    freeDeliveryEnabled: input.freeDeliveryEnabled,
    freeDeliveryMinAmount: input.freeDeliveryMinAmount,
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  });

  const payload: DeliveryChargeSettings = {
    othersEnabled: normalized.othersEnabled,
    othersName: normalized.othersName,
    othersCharge: normalized.othersCharge,
    othersDescription: normalized.othersDescription,
    pickupEnabled: normalized.pickupEnabled,
    freeDeliveryEnabled: normalized.freeDeliveryEnabled,
    freeDeliveryMinAmount: normalized.freeDeliveryMinAmount,
    updatedAt: normalized.updatedAt,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(DELIVERY_CHARGES_DOC, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/deliveryCharges');
  }
}

export interface DeliveryDestinationInput {
  name: string;
  charge: number;
  description?: string;
  active?: boolean;
  sortOrder?: number;
}

export async function createDeliveryDestination(
  input: DeliveryDestinationInput,
  actor: UserRoleProfile
): Promise<DeliveryDestination> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) নতুন ডেলিভারি এলাকা যোগ করতে পারবেন।');
  }

  const name = normalizeDestinationText(input.name, MAX_DESTINATION_NAME_LEN);
  if (!name) throw new Error('এলাকা বা জেলার নাম লিখুন।');

  const chargeNum = Number(input.charge);
  if (!Number.isFinite(chargeNum) || chargeNum < 0 || chargeNum > MAX_DELIVERY_CHARGE_AMOUNT) {
    throw new Error(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
  }

  const nowIso = new Date().toISOString();
  const id = `dest_${generateId()}`;
  const docData: DeliveryDestination = {
    id,
    name,
    charge: roundMoney(chargeNum),
    description: normalizeDestinationText(input.description ?? '', MAX_DESTINATION_DESC_LEN),
    active: input.active !== false,
    sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.max(0, Number(input.sortOrder)) : 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(doc(db, 'deliveryDestinations', id), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deliveryDestinations/${id}`);
  }
}

export async function updateDeliveryDestination(
  id: string,
  input: DeliveryDestinationInput,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ডেলিভারি এলাকা পরিবর্তন করতে পারবেন।');
  }

  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ডেলিভারি এলাকা ID।');

  const name = normalizeDestinationText(input.name, MAX_DESTINATION_NAME_LEN);
  if (!name) throw new Error('এলাকা বা জেলার নাম লিখুন।');

  const chargeNum = Number(input.charge);
  if (!Number.isFinite(chargeNum) || chargeNum < 0 || chargeNum > MAX_DELIVERY_CHARGE_AMOUNT) {
    throw new Error(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
  }

  try {
    await updateDoc(doc(db, 'deliveryDestinations', cleanId), {
      name,
      charge: roundMoney(chargeNum),
      description: normalizeDestinationText(input.description ?? '', MAX_DESTINATION_DESC_LEN),
      active: input.active !== false,
      sortOrder: Number.isFinite(Number(input.sortOrder)) ? Math.max(0, Number(input.sortOrder)) : 0,
      updatedAt: new Date().toISOString(),
      updatedByUid: actor.uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deliveryDestinations/${cleanId}`);
  }
}

export async function deleteDeliveryDestination(
  id: string,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) ডেলিভারি এলাকা মুছে ফেলতে পারবেন।');
  }

  const cleanId = id.trim();
  if (!cleanId) throw new Error('অবৈধ ডেলিভারি এলাকা ID।');

  try {
    await deleteDoc(doc(db, 'deliveryDestinations', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `deliveryDestinations/${cleanId}`);
  }
}
