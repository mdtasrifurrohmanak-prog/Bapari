import type { CustomerProfile, CustomerProfileDraft } from '../types/business';
import { parseCustomerMobileNumber } from './security';

export const CUSTOMER_PROFILE_STORAGE_KEY = 'bapari_customer_profile_session_v1';

export function generateRandomHexSalt(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('নিরাপদ যাচাইয়ের জন্য আধুনিক ব্রাউজার (HTTPS) ব্যবহার করুন।');
  }
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashProfilePhoneIndex(normalizedPhone: string): Promise<string> {
  return sha256Hex(`bapari_prof_phone_idx_v1:${normalizedPhone.trim()}`);
}

export async function deriveCustomerProfileId(
  normalizedPhone: string,
  passcode: string
): Promise<string> {
  return sha256Hex(`bapari_prof_cap_v1:${normalizedPhone.trim()}:${passcode.trim()}`);
}

export async function hashProfilePasscode(salt: string, passcode: string): Promise<string> {
  return sha256Hex(`bapari_prof_pw_v1:${salt}:${passcode.trim()}`);
}

export async function verifyProfilePasscode(
  salt: string,
  passcode: string,
  expectedHash: string
): Promise<boolean> {
  if (!salt || !expectedHash) return false;
  const computed = await hashProfilePasscode(salt, passcode);
  return computed === expectedHash;
}

export function buildOrderFormInitialValues(
  profile: CustomerProfile | null | undefined,
  sessionPhone: string,
  defaultDistrict = ''
): CustomerProfileDraft {
  if (!profile) {
    return {
      name: '',
      phone: sessionPhone || '',
      district: defaultDistrict,
      upazila: '',
      villageArea: '',
      fullAddress: '',
    };
  }
  return {
    name: String(profile.name || ''),
    phone: String(profile.phone || sessionPhone || ''),
    district: String(profile.district || defaultDistrict),
    upazila: String(profile.upazila || ''),
    villageArea: String(profile.villageArea || ''),
    fullAddress: String(profile.fullAddress || ''),
  };
}

export function validateCustomerProfileInput(input: {
  name: string;
  phone: string;
  fullAddress: string;
  passcode?: string;
  requirePasscode: boolean;
}): {
  valid: boolean;
  normalizedPhone: string;
  error?: string;
} {
  const cleanName = input.name.trim();
  if (!cleanName || cleanName.length < 2) {
    return { valid: false, normalizedPhone: '', error: 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।' };
  }
  if (cleanName.length > 120) {
    return { valid: false, normalizedPhone: '', error: 'নাম ১২০ অক্ষরের মধ্যে হতে হবে।' };
  }
  const parsedPhone = parseCustomerMobileNumber(input.phone);
  if (!parsedPhone.valid) {
    return {
      valid: false,
      normalizedPhone: '',
      error: parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।',
    };
  }
  const cleanAddr = input.fullAddress.trim();
  if (!cleanAddr) {
    return { valid: false, normalizedPhone: '', error: 'অনুগ্রহ করে আপনার সম্পূর্ণ ঠিকানা লিখুন।' };
  }
  if (cleanAddr.length > 400) {
    return { valid: false, normalizedPhone: '', error: 'ঠিকানা ৪০০ অক্ষরের মধ্যে হতে হবে।' };
  }
  if (input.requirePasscode) {
    const cleanPass = (input.passcode ?? '').trim();
    if (cleanPass.length < 4) {
      return {
        valid: false,
        normalizedPhone: '',
        error: 'অ্যাকাউন্টের নিরাপত্তার জন্য কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড বা PIN দিন।',
      };
    }
    if (cleanPass.length > 64) {
      return {
        valid: false,
        normalizedPhone: '',
        error: 'পাসওয়ার্ড/PIN ৬৪ অক্ষরের মধ্যে হতে হবে।',
      };
    }
  }
  return { valid: true, normalizedPhone: parsedPhone.normalized };
}

export function saveCustomerProfileSessionLocal(profile: CustomerProfile): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const { updatedAtServer: _ignored, ...serializable } = profile;
    window.localStorage.setItem(CUSTOMER_PROFILE_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadCustomerProfileSessionLocal(): CustomerProfile | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CUSTOMER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CustomerProfile>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.phone !== 'string') {
      return null;
    }
    return parsed as CustomerProfile;
  } catch {
    return null;
  }
}

export function clearCustomerProfileSessionLocal(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage failure
  }
}
