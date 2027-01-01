import type {
  ManualPaymentBrandKey,
  ManualPaymentMethodConfig,
  ManualPaymentSettings,
  ManualPaymentStatus,
  OrderPaymentMethodKey,
} from '../types/business';

export const DEFAULT_MANUAL_PAYMENT_METHODS: ManualPaymentMethodConfig[] = [
  {
    id: 'bkash',
    label: 'bKash',
    labelBn: 'বিকাশ',
    accountNumber: '',
    paymentType: 'Send Money',
    brandKey: 'bkash',
    accentColor: '#E2136E',
    enabled: true,
    isCustom: false,
  },
  {
    id: 'nagad',
    label: 'Nagad',
    labelBn: 'নগদ',
    accountNumber: '',
    paymentType: 'Send Money',
    brandKey: 'nagad',
    accentColor: '#F15A24',
    enabled: true,
    isCustom: false,
  },
  {
    id: 'rocket',
    label: 'Rocket',
    labelBn: 'রকেট',
    accountNumber: '',
    paymentType: 'Send Money',
    brandKey: 'rocket',
    accentColor: '#8C3494',
    enabled: true,
    isCustom: false,
  },
  {
    id: 'upay',
    label: 'Upay',
    labelBn: 'উপায়',
    accountNumber: '',
    paymentType: 'Send Money',
    brandKey: 'upay',
    accentColor: '#0056A3',
    enabled: true,
    isCustom: false,
  },
  {
    id: 'tap',
    label: 'Tap',
    labelBn: 'ট্যাপ',
    accountNumber: '',
    paymentType: 'Send Money',
    brandKey: 'tap',
    accentColor: '#DC2626',
    enabled: true,
    isCustom: false,
  },
];

export function getDefaultManualPaymentSettings(): ManualPaymentSettings {
  return {
    codEnabled: true,
    methods: DEFAULT_MANUAL_PAYMENT_METHODS.map((m) => ({ ...m })),
    updatedAt: '',
    updatedByUid: '',
  };
}

export function normalizeManualPaymentSettings(
  raw?: Partial<ManualPaymentSettings> | null
): ManualPaymentSettings {
  const defaults = getDefaultManualPaymentSettings();
  if (!raw || !Array.isArray(raw.methods)) {
    return defaults;
  }

  const byId = new Map<string, ManualPaymentMethodConfig>();
  for (const m of raw.methods) {
    if (!m || typeof m.id !== 'string' || !m.id.trim()) continue;
    const id = m.id.trim().slice(0, 48);
    const brandKey: ManualPaymentBrandKey =
      m.brandKey === 'bkash' ||
      m.brandKey === 'nagad' ||
      m.brandKey === 'rocket' ||
      m.brandKey === 'upay' ||
      m.brandKey === 'tap'
        ? m.brandKey
        : 'custom';
    byId.set(id, {
      id,
      label: typeof m.label === 'string' && m.label.trim() ? m.label.trim().slice(0, 40) : id,
      labelBn:
        typeof m.labelBn === 'string' && m.labelBn.trim()
          ? m.labelBn.trim().slice(0, 40)
          : typeof m.label === 'string' && m.label.trim()
            ? m.label.trim().slice(0, 40)
            : id,
      accountNumber:
        typeof m.accountNumber === 'string' ? m.accountNumber.trim().slice(0, 30) : '',
      paymentType:
        typeof m.paymentType === 'string' && m.paymentType.trim()
          ? m.paymentType.trim().slice(0, 40)
          : 'Send Money',
      brandKey,
      accentColor:
        typeof m.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(m.accentColor.trim())
          ? m.accentColor.trim()
          : '#202020',
      enabled: m.enabled !== false,
      isCustom: Boolean(m.isCustom),
    });
  }

  // Always preserve core bKash / Nagad / Rocket / Upay / Tap in order, followed by custom methods
  const ordered: ManualPaymentMethodConfig[] = [];
  for (const base of DEFAULT_MANUAL_PAYMENT_METHODS) {
    const saved = byId.get(base.id);
    if (saved) {
      ordered.push({
        ...base,
        ...saved,
        id: base.id,
        brandKey: base.brandKey,
        isCustom: false,
      });
      byId.delete(base.id);
    } else {
      ordered.push({ ...base });
    }
  }
  for (const custom of byId.values()) {
    ordered.push({ ...custom, isCustom: true });
  }

  return {
    codEnabled: raw.codEnabled !== false,
    methods: ordered.slice(0, 12),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : '',
  };
}

export function resolveOrderPaymentMethodKey(methodId: string): OrderPaymentMethodKey {
  if (methodId === 'cod') return 'cod';
  if (methodId === 'bkash') return 'bkash';
  if (methodId === 'nagad') return 'nagad';
  if (methodId === 'rocket') return 'rocket';
  if (methodId === 'negotiated') return 'negotiated';
  return 'manual';
}

export function resolveManualPaymentBrandKey(
  paymentMethod?: string,
  manualPaymentMethodId?: string,
  manualPaymentMethodName?: string
): ManualPaymentBrandKey {
  const pm = (paymentMethod || '').trim().toLowerCase();
  if (pm === 'bkash' || pm === 'nagad' || pm === 'rocket' || pm === 'upay' || pm === 'tap') {
    return pm;
  }
  const id = (manualPaymentMethodId || '').trim().toLowerCase();
  if (id === 'bkash' || id === 'nagad' || id === 'rocket' || id === 'upay' || id === 'tap') {
    return id;
  }
  const name = (manualPaymentMethodName || '').trim().toLowerCase();
  if (name === 'bkash' || name.includes('বিকাশ')) return 'bkash';
  if (name === 'nagad' || name.includes('নগদ')) return 'nagad';
  if (name === 'rocket' || name.includes('রকেট')) return 'rocket';
  if (name === 'upay' || name.includes('উপায়') || name.includes('উপায়')) return 'upay';
  if (name === 'tap' || name.includes('ট্যাপ')) return 'tap';
  return 'custom';
}

export const MANUAL_PAYMENT_STATUS_META: Record<
  ManualPaymentStatus,
  { labelBn: string; labelEn: string; badgeClass: string; dotColor: string }
> = {
  none: {
    labelBn: 'প্রযোজ্য নয়',
    labelEn: 'None',
    badgeClass: 'bg-slate-50 text-slate-700 border-slate-200',
    dotColor: 'bg-slate-400',
  },
  pending_verification: {
    labelBn: 'Pending Verification (যাচাই চলছে)',
    labelEn: 'Pending Verification',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    dotColor: 'bg-amber-500',
  },
  paid: {
    labelBn: 'Paid (যাচাই সম্পন্ন)',
    labelEn: 'Paid',
    badgeClass: 'bg-[var(--theme-success-bg)] text-[var(--theme-success)] border-[#6EE7B7]',
    dotColor: 'bg-[#059669]',
  },
  rejected: {
    labelBn: 'Rejected (প্রত্যাখ্যাত)',
    labelEn: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    dotColor: 'bg-rose-600',
  },
};

export function getBrandPalette(brandKey: ManualPaymentBrandKey, customAccent?: string): {
  primary: string;
  softBg: string;
  softBorder: string;
  text: string;
} {
  switch (brandKey) {
    case 'bkash':
      return {
        primary: '#E2136E',
        softBg: '#FDF2F8',
        softBorder: '#F9A8D4',
        text: '#9D174D',
      };
    case 'nagad':
      return {
        primary: '#F15A24',
        softBg: '#FFF7ED',
        softBorder: '#FDBA74',
        text: '#9A3412',
      };
    case 'rocket':
      return {
        primary: '#8C3494',
        softBg: '#FAF5FF',
        softBorder: '#D8B4FE',
        text: '#6B21A8',
      };
    case 'upay':
      return {
        primary: '#0056A3',
        softBg: '#F1EFEA',
        softBorder: '#93C5FD',
        text: '#1E3A8A',
      };
    case 'tap':
      return {
        primary: '#DC2626',
        softBg: '#FFF1F2',
        softBorder: '#FECDD3',
        text: '#9F1239',
      };
    case 'custom':
    default: {
      const hex =
        customAccent && /^#[0-9a-fA-F]{6}$/.test(customAccent) ? customAccent : '#202020';
      return {
        primary: hex,
        softBg: '#F1EFEA',
        softBorder: '#D8D2C9',
        text: '#202020',
      };
    }
  }
}

export function isManualMfsOrder(order: {
  manualPaymentStatus?: ManualPaymentStatus;
  paymentMethod?: string;
}): boolean {
  return (
    Boolean(order.manualPaymentStatus && order.manualPaymentStatus !== 'none') ||
    order.paymentMethod === 'bkash' ||
    order.paymentMethod === 'nagad' ||
    order.paymentMethod === 'rocket' ||
    order.paymentMethod === 'manual'
  );
}
