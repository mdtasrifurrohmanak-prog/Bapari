import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import type { CustomerProfile } from '../types/business';
import {
  deriveCustomerProfileId,
  generateRandomHexSalt,
  hashProfilePasscode,
  hashProfilePhoneIndex,
  saveCustomerProfileSessionLocal,
  validateCustomerProfileInput,
  verifyProfilePasscode,
} from '../utils/customerProfile';
import { parseCustomerMobileNumber } from '../utils/security';
import { db } from './config';

export async function signUpCustomerProfile(input: {
  name: string;
  phone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  passcode: string;
}): Promise<CustomerProfile> {
  const check = validateCustomerProfileInput({
    name: input.name,
    phone: input.phone,
    fullAddress: input.fullAddress,
    passcode: input.passcode,
    requirePasscode: true,
  });
  if (!check.valid) {
    throw new Error(check.error || 'সঠিক তথ্য দিন।');
  }

  const normalizedPhone = check.normalizedPhone;
  const salt = generateRandomHexSalt(16);
  const [phoneHash, profileId, passcodeHash] = await Promise.all([
    hashProfilePhoneIndex(normalizedPhone),
    deriveCustomerProfileId(normalizedPhone, input.passcode),
    hashProfilePasscode(salt, input.passcode),
  ]);

  const nowIso = new Date().toISOString();
  const profileRef = doc(db, 'customerProfiles', profileId);
  const indexRef = doc(db, 'customerProfileIndex', phoneHash);

  const profileData: CustomerProfile = {
    id: profileId,
    phoneHash,
    passcodeSalt: salt,
    passcodeHash,
    name: input.name.trim().slice(0, 120),
    phone: normalizedPhone,
    district: input.district.trim().slice(0, 80),
    upazila: input.upazila.trim().slice(0, 80),
    villageArea: input.villageArea.trim().slice(0, 160),
    fullAddress: input.fullAddress.trim().slice(0, 400),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await runTransaction(db, async (tx) => {
    const idxSnap = await tx.get(indexRef);
    if (idxSnap.exists()) {
      throw new Error(
        'এই মোবাইল নম্বর দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে Login ট্যাব থেকে প্রবেশ করুন।'
      );
    }
    tx.set(indexRef, {
      exists: true,
      createdAt: nowIso,
    });
    tx.set(profileRef, {
      ...profileData,
      updatedAtServer: serverTimestamp(),
    });
  });

  saveCustomerProfileSessionLocal(profileData);
  return profileData;
}

export async function loginCustomerProfile(input: {
  phone: string;
  passcode: string;
}): Promise<CustomerProfile> {
  const parsedPhone = parseCustomerMobileNumber(input.phone);
  if (!parsedPhone.valid) {
    throw new Error(parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন।');
  }
  const cleanPass = input.passcode.trim();
  if (cleanPass.length < 4) {
    throw new Error('আপনার পাসওয়ার্ড বা PIN লিখুন (কমপক্ষে ৪ অক্ষর)।');
  }

  const profileId = await deriveCustomerProfileId(parsedPhone.normalized, cleanPass);
  const profileRef = doc(db, 'customerProfiles', profileId);
  const snap = await getDoc(profileRef);
  if (!snap.exists()) {
    throw new Error('মোবাইল নম্বর বা পাসওয়ার্ড/PIN সঠিক নয়। নতুন হলে Sign Up করুন।');
  }

  const data = snap.data() as CustomerProfile;
  const ok = await verifyProfilePasscode(data.passcodeSalt, cleanPass, data.passcodeHash);
  if (!ok) {
    throw new Error('মোবাইল নম্বর বা পাসওয়ার্ড/PIN সঠিক নয়।');
  }

  const profile: CustomerProfile = {
    id: data.id,
    phoneHash: data.phoneHash,
    passcodeSalt: data.passcodeSalt,
    passcodeHash: data.passcodeHash,
    name: data.name,
    phone: data.phone,
    district: data.district,
    upazila: data.upazila,
    villageArea: data.villageArea,
    fullAddress: data.fullAddress,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };

  saveCustomerProfileSessionLocal(profile);
  return profile;
}

export async function updateCustomerProfileDetails(
  existingProfile: CustomerProfile,
  updates: {
    name: string;
    phone: string;
    district: string;
    upazila: string;
    villageArea: string;
    fullAddress: string;
  }
): Promise<CustomerProfile> {
  const check = validateCustomerProfileInput({
    name: updates.name,
    phone: updates.phone,
    fullAddress: updates.fullAddress,
    requirePasscode: false,
  });
  if (!check.valid) {
    throw new Error(check.error || 'সঠিক তথ্য দিন।');
  }

  const normalizedPhone = check.normalizedPhone;
  const newPhoneHash = await hashProfilePhoneIndex(normalizedPhone);
  const nowIso = new Date().toISOString();

  const ref = doc(db, 'customerProfiles', existingProfile.id);
  await updateDoc(ref, {
    name: updates.name.trim().slice(0, 120),
    phone: normalizedPhone,
    phoneHash: newPhoneHash,
    district: updates.district.trim().slice(0, 80),
    upazila: updates.upazila.trim().slice(0, 80),
    villageArea: updates.villageArea.trim().slice(0, 160),
    fullAddress: updates.fullAddress.trim().slice(0, 400),
    updatedAt: nowIso,
    updatedAtServer: serverTimestamp(),
  });

  const updated: CustomerProfile = {
    ...existingProfile,
    name: updates.name.trim().slice(0, 120),
    phone: normalizedPhone,
    phoneHash: newPhoneHash,
    district: updates.district.trim().slice(0, 80),
    upazila: updates.upazila.trim().slice(0, 80),
    villageArea: updates.villageArea.trim().slice(0, 160),
    fullAddress: updates.fullAddress.trim().slice(0, 400),
    updatedAt: nowIso,
  };

  saveCustomerProfileSessionLocal(updated);
  return updated;
}

export async function refreshCustomerProfileFromCloud(
  profileId: string
): Promise<CustomerProfile | null> {
  if (!profileId || profileId.length !== 64) return null;
  try {
    const snap = await getDoc(doc(db, 'customerProfiles', profileId));
    if (!snap.exists()) return null;
    const data = snap.data() as CustomerProfile;
    const profile: CustomerProfile = {
      id: data.id,
      phoneHash: data.phoneHash,
      passcodeSalt: data.passcodeSalt,
      passcodeHash: data.passcodeHash,
      name: data.name,
      phone: data.phone,
      district: data.district,
      upazila: data.upazila,
      villageArea: data.villageArea,
      fullAddress: data.fullAddress,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
    saveCustomerProfileSessionLocal(profile);
    return profile;
  } catch {
    return null;
  }
}
