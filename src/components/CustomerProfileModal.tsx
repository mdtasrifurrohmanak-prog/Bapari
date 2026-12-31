import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogIn,
  LogOut,
  MapPin,
  Phone,
  Save,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  loginCustomerProfile,
  signUpCustomerProfile,
  updateCustomerProfileDetails,
} from '../firebase/customerProfileStore';
import type { CustomerProfile } from '../types/business';
import { BD_DISTRICTS } from '../utils/orders';
import { LanguageToggleCompact } from './LanguageToggleCompact';

interface CustomerProfileModalProps {
  profile: CustomerProfile | null;
  sessionPhone: string;
  onClose: () => void;
  onProfileAuthenticated: (profile: CustomerProfile) => void;
  onProfileUpdated: (profile: CustomerProfile) => void;
  onProfileLogout: () => void;
}

export const CustomerProfileModal: React.FC<CustomerProfileModalProps> = ({
  profile,
  sessionPhone,
  onClose,
  onProfileAuthenticated,
  onProfileUpdated,
  onProfileLogout,
}) => {
  const [authTab, setAuthTab] = useState<'signup' | 'login'>('signup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Sign Up / Edit fields
  const [name, setName] = useState(profile?.name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? sessionPhone ?? '');
  const [district, setDistrict] = useState(profile?.district ?? 'ঢাকা');
  const [upazila, setUpazila] = useState(profile?.upazila ?? '');
  const [villageArea, setVillageArea] = useState(profile?.villageArea ?? '');
  const [fullAddress, setFullAddress] = useState(profile?.fullAddress ?? '');
  const [passcode, setPasscode] = useState('');

  // Login fields
  const [loginPhone, setLoginPhone] = useState(sessionPhone ?? '');
  const [loginPasscode, setLoginPasscode] = useState('');

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const created = await signUpCustomerProfile({
        name,
        phone,
        district,
        upazila,
        villageArea,
        fullAddress,
        passcode,
      });
      setSuccess('আপনার প্রোফাইল সফলভাবে তৈরি হয়েছে! এখন অর্ডার ফর্মে তথ্য স্বয়ংক্রিয়ভাবে পূরণ হবে।');
      onProfileAuthenticated(created);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'Sign Up সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const loggedIn = await loginCustomerProfile({
        phone: loginPhone,
        passcode: loginPasscode,
      });
      setSuccess('সফলভাবে Login সম্পন্ন হয়েছে!');
      onProfileAuthenticated(loggedIn);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'Login করা যায়নি। মোবাইল নম্বর ও পাসওয়ার্ড/PIN যাচাই করুন।'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || busy) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const updated = await updateCustomerProfileDetails(profile, {
        name,
        phone,
        district,
        upazila,
        villageArea,
        fullAddress,
      });
      setSuccess(
        'প্রোফাইল সফলভাবে আপডেট হয়েছে! পরবর্তী সব অর্ডারে নতুন তথ্য স্বয়ংক্রিয়ভাবে পূরণ হবে (আগের অর্ডারগুলো অপরিবর্তিত থাকবে)।'
      );
      onProfileUpdated(updated);
    } catch (err) {
      setError(
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'প্রোফাইল আপডেট করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full sm:max-w-md max-h-[92dvh] rounded-t-3xl sm:rounded-2xl bg-[#1C1C1C] shadow-2xl border border-[#332A1D] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#111111] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#221D15] border border-[#D6B36A]/40 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-[#E8CC8A]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                {profile ? 'আমার প্রোফাইল (Me)' : 'কাস্টমার অ্যাকাউন্ট (Me)'}
              </h3>
              <p className="text-[11px] text-[#B9B3A7] truncate">
                {profile
                  ? 'তথ্য আপডেট করলে ভবিষ্যতের অর্ডারে স্বয়ংক্রিয়ভাবে যুক্ত হবে'
                  : 'দ্রুত অর্ডার ও অটো-ফিল সুবিধার জন্য Sign Up বা Login করুন'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <LanguageToggleCompact />
          {error && (
            <div className="rounded-xl bg-[#D64545]/15 border border-[#D64545]/45 px-3.5 py-2.5 text-[#FCA5A5] font-semibold">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl bg-[#278A57]/15 border border-[#278A57]/45 px-3.5 py-2.5 text-[#68D391] font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {profile ? (
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="rounded-xl bg-[#F3F8F5] border border-[#4A3A24] p-3 text-[#D6B36A] text-[11px] leading-relaxed">
                অর্ডার করার সময় নাম/নম্বর/ঠিকানা পরিবর্তন করলে তা <strong>শুধুমাত্র ওই একটি অর্ডারে</strong> প্রযোজ্য হবে। মূল প্রোফাইল বদলাতে নিচ থেকে সেভ করুন।
              </div>

              <label className="block space-y-1">
                <span className="font-bold text-[#F5F0E6] flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#D6B36A]" />
                  <span>কাস্টমারের নাম *</span>
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-[#F5F0E6] flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#D6B36A]" />
                  <span>মোবাইল নম্বর *</span>
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm font-mono-num text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="font-bold text-[#F5F0E6]">জেলা</span>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm text-[#F5F0E6]"
                  >
                    <option value="">নির্বাচন করুন</option>
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-bold text-[#F5F0E6]">উপজেলা / থানা</span>
                  <input
                    type="text"
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    placeholder="উপজেলা"
                    className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-bold text-[#F5F0E6]">গ্রাম / এলাকা</span>
                <input
                  type="text"
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                  placeholder="গ্রাম / রোড / এলাকা"
                  className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-bold text-[#F5F0E6] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#D6B36A]" />
                  <span>সম্পূর্ণ ঠিকানা *</span>
                </span>
                <textarea
                  rows={2}
                  required
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাসা/হোল্ডিং, এলাকা, থানা, জেলা"
                  className="w-full rounded-xl border border-[#4A3A24] bg-[#181818] p-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
              >
                <Save className="w-4 h-4" />
                <span>{busy ? 'আপডেট হচ্ছে...' : 'পরিবর্তন সেভ করুন'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onProfileLogout}
                className="w-full min-h-[40px] rounded-xl border border-[#D64545]/45 bg-[#1C1C1C] hover:bg-[#D64545]/20 text-[#F87171] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>প্রোফাইল থেকে লগআউট</span>
              </button>
            </form>
          ) : (
            <>
              {/* Sign Up / Login Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#181818] border border-[#332A1D]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setError('');
                    setSuccess('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                    authTab === 'signup'
                      ? 'bg-[#1C1812] text-white shadow-xs'
                      : 'text-[#B9B3A7] hover:text-[#F5F0E6]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Sign Up</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError('');
                    setSuccess('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                    authTab === 'login'
                      ? 'bg-[#1C1812] text-white shadow-xs'
                      : 'text-[#B9B3A7] hover:text-[#F5F0E6]'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login</span>
                </button>
              </div>

              {authTab === 'signup' ? (
                <form onSubmit={handleSignUp} className="space-y-3">
                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">কাস্টমারের নাম *</span>
                    <input
                      type="text"
                      required
                      placeholder="আপনার পূর্ণ নাম"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">মোবাইল নম্বর *</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      placeholder="017XXXXXXXX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm font-mono-num text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="font-bold text-[#F5F0E6]">জেলা</span>
                      <select
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#1C1C1C] px-2.5 text-sm text-[#F5F0E6]"
                      >
                        <option value="">নির্বাচন করুন</option>
                        {BD_DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="font-bold text-[#F5F0E6]">উপজেলা / থানা</span>
                      <input
                        type="text"
                        placeholder="উপজেলা"
                        value={upazila}
                        onChange={(e) => setUpazila(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">গ্রাম / এলাকা</span>
                    <input
                      type="text"
                      placeholder="গ্রাম / রোড / এলাকা"
                      value={villageArea}
                      onChange={(e) => setVillageArea(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">সম্পূর্ণ ঠিকানা *</span>
                    <textarea
                      rows={2}
                      required
                      placeholder="বাসা/হোল্ডিং, এলাকা, থানা, জেলা"
                      value={fullAddress}
                      onChange={(e) => setFullAddress(e.target.value)}
                      className="w-full rounded-xl border border-[#4A3A24] bg-[#181818] p-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6] flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#D6B36A]" />
                      <span>পাসওয়ার্ড / PIN * (কমপক্ষে ৪ অক্ষর)</span>
                    </span>
                    <input
                      type="password"
                      required
                      minLength={4}
                      placeholder="নিজের নিরাপদ PIN / পাসওয়ার্ড দিন"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                    <span className="text-[10.5px] text-[#B9B3A7] block">
                      কোনো OTP লাগবে না। আপনার তথ্য সুরক্ষিত রাখতে এটি এনক্রিপ্টেড অবস্থায় সংরক্ষিত থাকে।
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
                  >
                    <UserPlus className="w-4 h-4 text-[#D6B36A]" />
                    <span>{busy ? 'সংরক্ষণ হচ্ছে...' : 'সেভ ও কনফার্ম করুন'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-3">
                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">মোবাইল নম্বর *</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      placeholder="017XXXXXXXX"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm font-mono-num text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-[#F5F0E6]">পাসওয়ার্ড / PIN *</span>
                    <input
                      type="password"
                      required
                      placeholder="Sign Up-এ দেওয়া PIN / পাসওয়ার্ড"
                      value={loginPasscode}
                      onChange={(e) => setLoginPasscode(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-[#4A3A24] bg-[#181818] px-3 text-sm text-[#F5F0E6] focus:bg-[#1C1C1C] focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] rounded-xl bg-[#1C1812] hover:bg-[#241E14] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
                  >
                    <LogIn className="w-4 h-4 text-[#D6B36A]" />
                    <span>{busy ? 'যাচাই হচ্ছে...' : 'Login করুন'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
