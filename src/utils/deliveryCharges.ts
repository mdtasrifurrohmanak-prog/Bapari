import type { DeliveryChargeSettings, DeliveryDestination } from '../types/business';
import { roundMoney } from './money';

export const MAX_DELIVERY_CHARGE_AMOUNT = 10000;
export const MAX_FREE_DELIVERY_MIN_AMOUNT = 1000000;
export const MAX_DESTINATION_NAME_LEN = 80;
export const MAX_DESTINATION_DESC_LEN = 240;

export const OTHERS_DESTINATION_ID = 'others';
export const PICKUP_DESTINATION_ID = 'pickup';

export const DEFAULT_OTHERS_NAME = 'অন্যান্য এলাকা';
export const DEFAULT_OTHERS_DESCRIPTION = 'তালিকার বাইরের অন্যান্য এলাকা';

export type DeliveryChoiceKind = 'destination' | 'others' | 'pickup';

export interface CustomerDestinationChoice {
  id: string;
  name: string;
  charge: number;
  description: string;
  kind: DeliveryChoiceKind;
}

export interface ResolvedDestinationCharge {
  destinationId: string;
  destinationName: string;
  description: string;
  kind: DeliveryChoiceKind;
  charge: number;
  baseCharge: number;
  isFreeDeliveryApplied: boolean;
}

function clampAmount(value: unknown, fallback: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return roundMoney(Math.min(num, max));
}

export function normalizeDestinationText(raw: string, maxLen: number): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function getDefaultDeliveryChargeSettings(): DeliveryChargeSettings {
  return {
    othersEnabled: true,
    othersName: DEFAULT_OTHERS_NAME,
    othersCharge: 0,
    othersDescription: DEFAULT_OTHERS_DESCRIPTION,
    pickupEnabled: true,
    freeDeliveryEnabled: false,
    freeDeliveryMinAmount: 0,
    updatedAt: '',
    updatedByUid: '',
  };
}

export function normalizeDeliveryChargeSettings(
  raw?: Partial<DeliveryChargeSettings> | null
): DeliveryChargeSettings {
  const defaults = getDefaultDeliveryChargeSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  const othersEnabled =
    typeof raw.othersEnabled === 'boolean' ? raw.othersEnabled : defaults.othersEnabled;
  const othersName =
    normalizeDestinationText(String(raw.othersName ?? ''), MAX_DESTINATION_NAME_LEN) ||
    defaults.othersName;
  const othersCharge = clampAmount(
    raw.othersCharge,
    defaults.othersCharge,
    MAX_DELIVERY_CHARGE_AMOUNT
  );
  const othersDescription = normalizeDestinationText(
    String(raw.othersDescription ?? ''),
    MAX_DESTINATION_DESC_LEN
  );
  const pickupEnabled =
    typeof raw.pickupEnabled === 'boolean' ? raw.pickupEnabled : defaults.pickupEnabled;
  const freeDeliveryEnabled =
    typeof raw.freeDeliveryEnabled === 'boolean'
      ? raw.freeDeliveryEnabled
      : defaults.freeDeliveryEnabled;
  const freeDeliveryMinAmount = clampAmount(
    raw.freeDeliveryMinAmount,
    defaults.freeDeliveryMinAmount,
    MAX_FREE_DELIVERY_MIN_AMOUNT
  );

  return {
    othersEnabled,
    othersName,
    othersCharge,
    othersDescription,
    pickupEnabled,
    freeDeliveryEnabled,
    freeDeliveryMinAmount,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export function sortDeliveryDestinations(list: DeliveryDestination[]): DeliveryDestination[] {
  return [...list].sort((a, b) => {
    const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name, 'bn');
  });
}

export function buildCustomerDestinationChoices(params: {
  destinations: DeliveryDestination[];
  settings: DeliveryChargeSettings;
}): CustomerDestinationChoice[] {
  const settings = normalizeDeliveryChargeSettings(params.settings);
  const activeDestinations = sortDeliveryDestinations(
    params.destinations.filter((d) => d.active)
  );

  const choices: CustomerDestinationChoice[] = activeDestinations.map((d) => ({
    id: d.id,
    name: d.name,
    charge: clampAmount(d.charge, 0, MAX_DELIVERY_CHARGE_AMOUNT),
    description: d.description || '',
    kind: 'destination',
  }));

  if (settings.othersEnabled) {
    choices.push({
      id: OTHERS_DESTINATION_ID,
      name: settings.othersName,
      charge: settings.othersCharge,
      description: settings.othersDescription || '',
      kind: 'others',
    });
  }

  if (settings.pickupEnabled) {
    choices.push({
      id: PICKUP_DESTINATION_ID,
      name: 'দোকান থেকে সংগ্রহ (Pickup)',
      charge: 0,
      description: 'কোনো ডেলিভারি চার্জ নেই',
      kind: 'pickup',
    });
  }

  return choices;
}

export function resolveSelectedDestinationCharge(params: {
  destinationId: string;
  destinations: DeliveryDestination[];
  settings: DeliveryChargeSettings;
  productSubtotal: number;
}): ResolvedDestinationCharge | null {
  const settings = normalizeDeliveryChargeSettings(params.settings);
  const subtotal = Math.max(0, Number(params.productSubtotal) || 0);
  const id = (params.destinationId || '').trim();

  if (id === PICKUP_DESTINATION_ID) {
    if (!settings.pickupEnabled) return null;
    return {
      destinationId: PICKUP_DESTINATION_ID,
      destinationName: 'দোকান থেকে সংগ্রহ (Pickup)',
      description: 'কোনো ডেলিভারি চার্জ নেই',
      kind: 'pickup',
      charge: 0,
      baseCharge: 0,
      isFreeDeliveryApplied: false,
    };
  }

  const qualifiesFreeDelivery =
    settings.freeDeliveryEnabled &&
    (settings.freeDeliveryMinAmount <= 0 || subtotal >= settings.freeDeliveryMinAmount);

  if (id === OTHERS_DESTINATION_ID) {
    if (!settings.othersEnabled) return null;
    const baseCharge = settings.othersCharge;
    return {
      destinationId: OTHERS_DESTINATION_ID,
      destinationName: settings.othersName,
      description: settings.othersDescription || '',
      kind: 'others',
      charge: qualifiesFreeDelivery ? 0 : baseCharge,
      baseCharge,
      isFreeDeliveryApplied: qualifiesFreeDelivery && baseCharge > 0,
    };
  }

  const matched = params.destinations.find((d) => d.id === id && d.active);
  if (!matched) return null;

  const baseCharge = clampAmount(matched.charge, 0, MAX_DELIVERY_CHARGE_AMOUNT);
  return {
    destinationId: matched.id,
    destinationName: matched.name,
    description: matched.description || '',
    kind: 'destination',
    charge: qualifiesFreeDelivery ? 0 : baseCharge,
    baseCharge,
    isFreeDeliveryApplied: qualifiesFreeDelivery && baseCharge > 0,
  };
}

export function getFreeDeliveryRemainingAmount(
  settings: DeliveryChargeSettings,
  productSubtotal: number
): number {
  if (!settings.freeDeliveryEnabled || settings.freeDeliveryMinAmount <= 0) return 0;
  const remaining = roundMoney(settings.freeDeliveryMinAmount - Math.max(0, productSubtotal));
  return remaining > 0 ? remaining : 0;
}
