import type { DeliveryAreaCharge, DeliveryChargeSettings } from '../types/business';
import { roundMoney } from './money';

export const MAX_DELIVERY_CHARGE_AMOUNT = 10000;
export const MAX_FREE_DELIVERY_MIN_AMOUNT = 1000000;
export const MAX_AREA_OVERRIDES = 64;

export type DeliveryChargeSource =
  | 'pickup'
  | 'free_delivery'
  | 'area_override'
  | 'inside_dhaka'
  | 'outside_dhaka';

export interface ResolvedDeliveryCharge {
  charge: number;
  baseCharge: number;
  source: DeliveryChargeSource;
  labelBn: string;
  subtitleBn: string;
  isFreeDeliveryApplied: boolean;
  matchedAreaName?: string;
}

function clampAmount(value: unknown, fallback: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return roundMoney(Math.min(num, max));
}

export function normalizeAreaNameKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 80);
}

export function buildAreaChargeMap(overrides: DeliveryAreaCharge[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const row of overrides) {
    const key = normalizeAreaNameKey(row.areaName);
    if (!key) continue;
    map[key] = clampAmount(row.charge, 0, MAX_DELIVERY_CHARGE_AMOUNT);
  }
  return map;
}

export function getDefaultDeliveryChargeSettings(): DeliveryChargeSettings {
  return {
    insideDhakaCharge: 70,
    outsideDhakaCharge: 130,
    pickupEnabled: true,
    areaOverrides: [],
    areaChargeMap: {},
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

  const insideDhakaCharge = clampAmount(
    raw.insideDhakaCharge,
    defaults.insideDhakaCharge,
    MAX_DELIVERY_CHARGE_AMOUNT
  );
  const outsideDhakaCharge = clampAmount(
    raw.outsideDhakaCharge,
    defaults.outsideDhakaCharge,
    MAX_DELIVERY_CHARGE_AMOUNT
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

  const seenAreas = new Set<string>();
  const areaOverrides: DeliveryAreaCharge[] = [];
  if (Array.isArray(raw.areaOverrides)) {
    for (const item of raw.areaOverrides) {
      if (!item || typeof item !== 'object') continue;
      if (areaOverrides.length >= MAX_AREA_OVERRIDES) break;
      const areaName = normalizeAreaNameKey(String(item.areaName ?? ''));
      if (!areaName || seenAreas.has(areaName)) continue;
      seenAreas.add(areaName);
      const rawId = String(item.id ?? '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 48);
      areaOverrides.push({
        id: rawId || `area_${areaOverrides.length + 1}`,
        areaName,
        charge: clampAmount(item.charge, outsideDhakaCharge, MAX_DELIVERY_CHARGE_AMOUNT),
      });
    }
  }

  return {
    insideDhakaCharge,
    outsideDhakaCharge,
    pickupEnabled,
    areaOverrides,
    areaChargeMap: buildAreaChargeMap(areaOverrides),
    freeDeliveryEnabled,
    freeDeliveryMinAmount,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

/**
 * Resolves the authoritative delivery charge for a customer order.
 * Precedence:
 * 1. Store Pickup (when requested and enabled by admin) -> 0
 * 2. Specific area/district override (areaChargeMap) -> baseCharge
 * 3. Inside Dhaka (district === 'ঢাকা') -> insideDhakaCharge
 * 4. Outside Dhaka -> outsideDhakaCharge
 * If Free Delivery is enabled and productSubtotal >= freeDeliveryMinAmount, final charge becomes 0.
 */
export function resolveDeliveryChargeForOrder(params: {
  settings: DeliveryChargeSettings;
  district: string;
  productSubtotal: number;
  isPickup?: boolean;
}): ResolvedDeliveryCharge {
  const settings = normalizeDeliveryChargeSettings(params.settings);
  const districtKey = normalizeAreaNameKey(params.district || '');
  const subtotal = Math.max(0, Number(params.productSubtotal) || 0);

  if (params.isPickup && settings.pickupEnabled) {
    return {
      charge: 0,
      baseCharge: 0,
      source: 'pickup',
      labelBn: 'দোকান থেকে সংগ্রহ (Pickup)',
      subtitleBn: 'কোনো ডেলিভারি চার্জ নেই',
      isFreeDeliveryApplied: false,
    };
  }

  const isInsideDhaka = districtKey === 'ঢাকা';
  const hasAreaOverride =
    districtKey !== '' && Object.prototype.hasOwnProperty.call(settings.areaChargeMap, districtKey);

  let baseCharge = isInsideDhaka ? settings.insideDhakaCharge : settings.outsideDhakaCharge;
  let baseSource: DeliveryChargeSource = isInsideDhaka ? 'inside_dhaka' : 'outside_dhaka';
  let baseLabel = isInsideDhaka ? 'ঢাকার ভেতরে হোম ডেলিভারি' : 'ঢাকার বাইরে হোম ডেলিভারি';
  let baseSubtitle = isInsideDhaka ? '১–২ কার্যদিবস' : '২–৪ কার্যদিবস (কুরিয়ার)';

  if (hasAreaOverride) {
    baseCharge = settings.areaChargeMap[districtKey];
    baseSource = 'area_override';
    baseLabel = `${districtKey} — নির্দিষ্ট এলাকার ডেলিভারি`;
    baseSubtitle = 'অ্যাডমিন নির্ধারিত এলাকার চার্জ';
  }

  const qualifiesFreeDelivery =
    settings.freeDeliveryEnabled &&
    (settings.freeDeliveryMinAmount <= 0 || subtotal >= settings.freeDeliveryMinAmount);

  if (qualifiesFreeDelivery) {
    return {
      charge: 0,
      baseCharge,
      source: 'free_delivery',
      labelBn:
        settings.freeDeliveryMinAmount > 0
          ? `ফ্রি ডেলিভারি (৳${settings.freeDeliveryMinAmount}+ অর্ডারে)`
          : 'ফ্রি ডেলিভারি অফার',
      subtitleBn: `${baseLabel} · ডেলিভারি চার্জ মওকুফ`,
      isFreeDeliveryApplied: true,
      matchedAreaName: hasAreaOverride ? districtKey : undefined,
    };
  }

  return {
    charge: baseCharge,
    baseCharge,
    source: baseSource,
    labelBn: baseLabel,
    subtitleBn: baseSubtitle,
    isFreeDeliveryApplied: false,
    matchedAreaName: hasAreaOverride ? districtKey : undefined,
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
