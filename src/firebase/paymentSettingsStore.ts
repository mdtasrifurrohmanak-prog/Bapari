import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import type { ManualPaymentSettings, UserRoleProfile } from '../types/business';
import {
  getDefaultManualPaymentSettings,
  normalizeManualPaymentSettings,
} from '../utils/paymentSettings';
import { db, handleFirestoreError, OperationType } from './config';

const PAYMENT_SETTINGS_DOC = doc(db, 'businessSettings', 'payments');

export function subscribeManualPaymentSettings(
  onData: (settings: ManualPaymentSettings) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    PAYMENT_SETTINGS_DOC,
    (snap) => {
      if (snap.exists()) {
        onData(normalizeManualPaymentSettings(snap.data() as Partial<ManualPaymentSettings>));
      } else {
        onData(getDefaultManualPaymentSettings());
      }
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      console.error('subscribeManualPaymentSettings error:', err);
    }
  );
}

export async function saveManualPaymentSettings(
  input: Pick<ManualPaymentSettings, 'codEnabled' | 'methods'>,
  actor: UserRoleProfile
): Promise<ManualPaymentSettings> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) পেমেন্ট সেটিংস পরিবর্তন করতে পারবেন।');
  }

  const normalized = normalizeManualPaymentSettings({
    codEnabled: input.codEnabled,
    methods: input.methods.map((m) => ({
      id: m.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `pm_${Date.now()}`,
      label: m.label.trim().slice(0, 40),
      labelBn: (m.labelBn || m.label).trim().slice(0, 40),
      accountNumber: m.accountNumber.trim().slice(0, 30),
      paymentType: (m.paymentType || 'Send Money').trim().slice(0, 40),
      brandKey: m.brandKey,
      accentColor: /^#[0-9a-fA-F]{6}$/.test(m.accentColor) ? m.accentColor : '#202020',
      enabled: Boolean(m.enabled),
      isCustom: Boolean(m.isCustom),
    })),
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  });

  if (normalized.methods.length === 0) {
    throw new Error('অন্তত একটি পেমেন্ট মেথড থাকতে হবে।');
  }

  const payload = {
    codEnabled: normalized.codEnabled,
    methods: normalized.methods.map((m) => ({
      id: m.id,
      label: m.label,
      labelBn: m.labelBn,
      accountNumber: m.accountNumber,
      paymentType: m.paymentType,
      brandKey: m.brandKey,
      accentColor: m.accentColor,
      enabled: m.enabled,
      isCustom: Boolean(m.isCustom),
    })),
    updatedAt: normalized.updatedAt,
    updatedByUid: actor.uid,
  };

  try {
    await setDoc(PAYMENT_SETTINGS_DOC, payload);
    return normalized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings/payments');
  }
}
