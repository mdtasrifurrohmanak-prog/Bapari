import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { LogIn, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import { saveCustomerAccountProfile } from '../firebase/commerceStore';
import { auth, browserPopupRedirectResolver, createGoogleAuthProvider } from '../firebase/config';
import type { CustomerAccountProfile, CustomerSavedAddress } from '../types/business';
import { BD_DIVISIONS } from '../utils/commerce';
import { generateId, parseCustomerMobileNumber } from '../utils/security';

interface CustomerAuthModalProps {
  onClose: () => void;
  onAuthenticated: (profile: CustomerAccountProfile) => void;
  onContinueGuest?: () => void;
}

function formatCustomerAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password লগইন চালু করতে Firebase Console → Authentication → Sign-in method থেকে Email/Password চালু করুন। এখনই Google দিয়ে লগইন অথবা Guest Checkout ব্যবহার করতে পারবেন।';
  }
  if (code === 'auth/email-already-in-use') {
    return 'এই ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট আছে। অনুগ্রহ করে লগইন করুন।';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।';
  }
  if (code === 'auth/weak-password') {
    return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google লগইন বাতিল করা হয়েছে।';
  }
  return err instanceof Error ? err.message : 'লগইন সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।';
}

export function CustomerAuthModal({
  onClose,
  onAuthenticated,
  onContinueGuest,
}: CustomerAuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [division, setDivision] = useState<string>('ঢাকা');
  const [district, setDistrict] = useState('');
  const [upazila, setUpazila] = useState('');
  const [villageArea, setVillageArea] = useState('');
  const [addressDetails, setAddressDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, createGoogleAuthProvider(), browserPopupRedirectResolver);
      const user = cred.user;
      const nowIso = new Date().toISOString();
      const profile: CustomerAccountProfile = {
        uid: user.uid,
        fullName: user.displayName || user.email?.split('@')[0] || 'Customer',
        mobileNumber: user.phoneNumber || '',
        email: user.email || '',
        division: 'ঢাকা',
        district: '',
        upazila: '',
        villageArea: '',
        addressDetails: '',
        fullAddress: '',
        addresses: [],
        defaultAddressId: '',
        authProvider: 'google',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(formatCustomerAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('ইমেইল এবং পাসওয়ার্ড দিন।');
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const user = cred.user;
      const nowIso = new Date().toISOString();
      onAuthenticated({
        uid: user.uid,
        fullName: user.displayName || user.email?.split('@')[0] || 'Customer',
        mobileNumber: '',
        email: user.email || email.trim(),
        division: 'ঢাকা',
        district: '',
        upazila: '',
        villageArea: '',
        addressDetails: '',
        fullAddress: '',
        addresses: [],
        defaultAddressId: '',
        authProvider: 'email',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      onClose();
    } catch (err) {
      setError(formatCustomerAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('আপনার পূর্ণ নাম লিখুন।');
      return;
    }
    const parsedPhone = parseCustomerMobileNumber(mobileNumber);
    if (!parsedPhone.valid) {
      setError(parsedPhone.error || 'সঠিক মোবাইল নম্বর লিখুন।');
      return;
    }
    if (password.length < 6) {
      setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (password !== confirmPassword) {
      setError('পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মেলেনি।');
      return;
    }
    const authEmail =
      email.trim() || `${parsedPhone.normalized.replace(/[^0-9]/g, '')}@customer.baparishop.local`;

    setBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
      await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => {});
      const nowIso = new Date().toISOString();
      const combinedAddr = [addressDetails, villageArea, upazila, district, division]
        .filter((s) => s.trim().length > 0)
        .join(', ');
      const defaultAddr: CustomerSavedAddress | null =
        district.trim() || upazila.trim() || villageArea.trim()
          ? {
              id: `adr_${generateId()}`,
              label: 'Home',
              recipientName: fullName.trim(),
              contactPhone: parsedPhone.normalized,
              division,
              district: district.trim(),
              upazila: upazila.trim(),
              villageArea: villageArea.trim(),
              addressDetails: addressDetails.trim(),
              fullAddress: combinedAddr,
              isDefault: true,
            }
          : null;

      const profile: CustomerAccountProfile = {
        uid: cred.user.uid,
        fullName: fullName.trim(),
        mobileNumber: parsedPhone.normalized,
        email: email.trim(),
        division,
        district: district.trim(),
        upazila: upazila.trim(),
        villageArea: villageArea.trim(),
        addressDetails: addressDetails.trim(),
        fullAddress: combinedAddr,
        addresses: defaultAddr ? [defaultAddr] : [],
        defaultAddressId: defaultAddr?.id || '',
        authProvider: 'email',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveCustomerAccountProfile(profile);
      onAuthenticated(profile);
      onClose();
    } catch (err) {
      setError(formatCustomerAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 my-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-[#0F2F24]">
              {mode === 'login' ? 'কাস্টমার লগইন' : 'নতুন অ্যাকাউন্ট তৈরি করুন'}
            </h3>
            <p className="text-xs text-slate-500">
              কোনো SMS OTP লাগে না — ইমেইল/পাসওয়ার্ড অথবা Google দিয়ে সহজেই যুক্ত হোন।
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              mode === 'login' ? 'bg-[#0F2F24] text-white' : 'text-slate-700'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" /> লগইন
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              mode === 'register' ? 'bg-[#0F2F24] text-white' : 'text-slate-700'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" /> রেজিস্ট্রেশন
          </button>
        </div>

        {/* Google Login */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
        >
          Google অ্যাকাউন্ট দিয়ে দ্রুত লগইন করুন
        </button>

        <div className="relative flex items-center justify-center">
          <span className="h-px w-full bg-slate-200" />
          <span className="absolute bg-white px-2 text-[11px] text-slate-400">অথবা</span>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleEmailLogin} className="space-y-3">
            <input
              type="email"
              required
              placeholder="ইমেইল ঠিকানা"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
            />
            <input
              type="password"
              required
              placeholder="পাসওয়ার্ড"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
            />
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0F2F24] py-2.5 text-xs font-bold text-white hover:bg-[#174636] disabled:opacity-60"
            >
              {busy ? 'লগইন হচ্ছে...' : 'লগইন করুন'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
            <input
              required
              placeholder="পূর্ণ নাম *"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="মোবাইল নম্বর (01XXXXXXXXX) *"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              placeholder="ইমেইল (ঐচ্ছিক)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                required
                placeholder="পাসওয়ার্ড (৬+ অক্ষর) *"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="password"
                required
                placeholder="পাসওয়ার্ড নিশ্চিত করুন *"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                {BD_DIVISIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <input
                placeholder="জেলা"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                placeholder="উপজেলা / থানা"
                value={upazila}
                onChange={(e) => setUpazila(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                placeholder="গ্রাম / এলাকা"
                value={villageArea}
                onChange={(e) => setVillageArea(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              placeholder="অতিরিক্ত ঠিকানার বিবরণ (বাসা, রোড, ল্যান্ডমার্ক)"
              value={addressDetails}
              onChange={(e) => setAddressDetails(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0F2F24] py-2.5 text-xs font-bold text-white hover:bg-[#174636] disabled:opacity-60"
            >
              {busy ? 'অ্যাকাউন্ট তৈরি হচ্ছে...' : 'রেজিস্ট্রেশন সম্পন্ন করুন'}
            </button>
          </form>
        )}

        {onContinueGuest && (
          <button
            type="button"
            onClick={() => {
              onContinueGuest();
              onClose();
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Guest হিসেবে অর্ডার চালিয়ে যান
          </button>
        )}
      </div>
    </div>
  );
}
