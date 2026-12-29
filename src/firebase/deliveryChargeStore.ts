import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { DeliveryChargeSettings, UserRoleProfile } from '../types/business';
import {
  buildAreaChargeMap,
  getDefaultDeliveryChargeSettings,
  MAX_AREA_OVERRIDES,
  normalizeAreaNameKey,
  normalizeDeliveryChargeSettings,
} from '../utils/deliveryCharges';
import { db, handleFirestoreError, OperationType } from './config';

const DELIVERY_CHARGES_DOC = doc(db, 'businessSettings', 'deliveryCharges');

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

export type SaveDeliveryChargeSettingsInput = Pick<
  DeliveryChargeSettings,
  | 'insideDhakaCharge'
  | 'outsideDhakaCharge'
  | 'pickupEnabled'
  | 'areaOverrides'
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

  if (input.areaOverrides.length > MAX_AREA_OVERRIDES) {
    throw new Error(`সর্বোচ্চ ${MAX_AREA_OVERRIDES}টি এলাকার আলাদা ডেলিভারি চার্জ যোগ করা যাবে।`);
  }

  const sanitizedOverrides = input.areaOverrides.map((row, idx) => ({
    id:
      row.id
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 48) || `area_${idx + 1}_${Date.now().toString(36).slice(-4)}`,
    areaName: normalizeAreaNameKey(row.areaName),
    charge: Number(row.charge),
  }));

  const normalized = normalizeDeliveryChargeSettings({
    insideDhakaCharge: input.insideDhakaCharge,
    outsideDhakaCharge: input.outsideDhakaCharge,
    pickupEnabled: input.pickupEnabled,
    areaOverrides: sanitizedOverrides,
    freeDeliveryEnabled: input.freeDeliveryEnabled,
    freeDeliveryMinAmount: input.freeDeliveryMinAmount,
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  });

  const payload: DeliveryChargeSettings = {
    insideDhakaCharge: normalized.insideDhakaCharge,
    outsideDhakaCharge: normalized.outsideDhakaCharge,
    pickupEnabled: normalized.pickupEnabled,
    areaOverrides: normalized.areaOverrides,
    areaChargeMap: buildAreaChargeMap(normalized.areaOverrides),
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
