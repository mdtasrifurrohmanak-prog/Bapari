import { signOut } from 'firebase/auth';
import { Gift, LogOut, MapPin, Plus, Save, Star, Trash2, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  removeSavedAddress,
  saveCustomerAccountProfile,
  upsertSavedAddress,
} from '../firebase/commerceStore';
import { auth } from '../firebase/config';
import type {
  CustomerAccountProfile,
  CustomerOrder,
  CustomerSavedAddress,
  PromoVoucher,
  VoucherRedemption,
  VoucherRule,
} from '../types/business';
import { BD_DIVISIONS, computeVoucherEligibilityForCustomer } from '../utils/commerce';
import { getDhakaDateString } from '../utils/dhakaTime';
import { generateId } from '../utils/security';

interface CustomerAccountSectionProps {
  account: CustomerAccountProfile | null;
  customerPhone: string;
  orders: CustomerOrder[];
  vouchers: PromoVoucher[];
  voucherRules: VoucherRule[];
  redemptions: VoucherRedemption[];
  onOpenAuthModal: () => void;
  onAccountUpdated: (profile: CustomerAccountProfile) => void;
  onLoggedOut: () => void;
}

export function CustomerAccountSection({
  account,
  customerPhone,
  orders,
  vouchers,
  voucherRules,
  redemptions,
  onOpenAuthModal,
  onAccountUpdated,
  onLoggedOut,
}: CustomerAccountSectionProps) {
  const [subTab, setSubTab] = useState<'profile' | 'addresses' | 'vouchers'>('profile');
  const [fullName, setFullName] = useState(account?.fullName ?? '');
  const [mobileNumber, setMobileNumber] = useState(account?.mobileNumber ?? customerPhone);
  const [email, setEmail] = useState(account?.email ?? '');
  const [division, setDivision] = useState(account?.division || 'ঢাকা');
  const [district, setDistrict] = useState(account?.district ?? '');
  const [upazila, setUpazila] = useState(account?.upazila ?? '');
  const [villageArea, setVillageArea] = useState(account?.villageArea ?? '');
  const [addressDetails, setAddressDetails] = useState(account?.addressDetails ?? '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // New Address state
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState<'Home' | 'Office' | 'Other'>('Home');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrDivision, setAddrDivision] = useState('ঢাকা');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrUpazila, setAddrUpazila] = useState('');
  const [addrVillage, setAddrVillage] = useState('');
  const [addrDetails, setAddrDetails] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);

  useEffect(() => {
    if (account) {
      setFullName(account.fullName);
      setMobileNumber(account.mobileNumber);
      setEmail(account.email);
      setDivision(account.division || 'ঢাকা');
      setDistrict(account.district);
      setUpazila(account.upazila);
      setVillageArea(account.villageArea);
      setAddressDetails(account.addressDetails);
    }
  }, [account]);

  const todayStr = getDhakaDateString();
  const effectivePhone = account?.mobileNumber || customerPhone;

  const { availableVouchers, usedVouchers, expiredVouchers } = useMemo(() => {
    const usedIds = new Set(redemptions.map((r) => r.voucherId));
    const available: PromoVoucher[] = [];
    const used: PromoVoucher[] = [];
    const expired: PromoVoucher[] = [];
    for (const v of vouchers) {
      if (v.assignedToPhone && v.assignedToPhone !== effectivePhone) continue;
      if (v.assignedToUid && account && v.assignedToUid !== account.uid) continue;
      if (usedIds.has(v.id)) used.push(v);
      else if ((v.expiryDate && todayStr > v.expiryDate) || !v.active) expired.push(v);
      else available.push(v);
    }
    return { availableVouchers: available, usedVouchers: used, expiredVouchers: expired };
  }, [vouchers, redemptions, effectivePhone, account, todayStr]);

  const rewardStatuses = useMemo(
    () =>
      computeVoucherEligibilityForCustomer({
        rules: voucherRules,
        orders,
        existingVouchers: vouchers,
        customerPhone: effectivePhone,
        customerUid: account?.uid,
      }),
    [voucherRules, orders, vouchers, effectivePhone, account]
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    setSaving(true);
    setNotice('');
    try {
      const fullAddress = [addressDetails, villageArea, upazila, district, division]
        .filter((s) => s.trim().length > 0)
        .join(', ');
      const updated: CustomerAccountProfile = {
        ...account,
        fullName: fullName.trim(),
        mobileNumber: mobileNumber.trim(),
        email: email.trim(),
        division,
        district: district.trim(),
        upazila: upazila.trim(),
        villageArea: villageArea.trim(),
        addressDetails: addressDetails.trim(),
        fullAddress,
        updatedAt: new Date().toISOString(),
      };
      await saveCustomerAccountProfile(updated);
      onAccountUpdated(updated);
      setNotice('প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে।');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    setSaving(true);
    try {
      const fullAddress = [addrDetails, addrVillage, addrUpazila, addrDistrict, addrDivision]
        .filter((s) => s.trim().length > 0)
        .join(', ');
      const newAddr: CustomerSavedAddress = {
        id: `adr_${generateId()}`,
        label: addrLabel,
        recipientName: addrRecipient.trim() || account.fullName,
        contactPhone: addrPhone.trim() || account.mobileNumber,
        division: addrDivision,
        district: addrDistrict.trim(),
        upazila: addrUpazila.trim(),
        villageArea: addrVillage.trim(),
        addressDetails: addrDetails.trim(),
        fullAddress,
        isDefault: addrDefault,
      };
      const updated = await upsertSavedAddress(account, newAddr);
      onAccountUpdated(updated);
      setShowAddrForm(false);
      setAddrRecipient('');
      setAddrPhone('');
      setAddrDistrict('');
      setAddrUpazila('');
      setAddrVillage('');
      setAddrDetails('');
      setNotice('নতুন ডেলিভারি ঠিকানা সংরক্ষিত হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {!account ? (
        <div className="rounded-2xl border border-[#DCE5DF] bg-white p-6 text-center space-y-3">
          <User className="mx-auto h-10 w-10 text-[#0D3B26]" />
          <h3 className="text-base font-bold text-[#0F2F24]">আমার অ্যাকাউন্ট</h3>
          <p className="text-xs text-slate-600 max-w-sm mx-auto">
            একাধিক ডেলিভারি ঠিকানা সংরক্ষণ করতে, দ্রুত চেকআউট করতে এবং আপনার ভাউচারসমূহ দেখতে লগইন অথবা রেজিস্ট্রেশন করুন।
          </p>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="rounded-xl bg-[#0F2F24] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#174636]"
          >
            লগইন / রেজিস্ট্রেশন
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DCE5DF] bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F2F24]">{account.fullName}</h3>
            <p className="text-xs text-slate-500">
              {account.mobileNumber || 'মোবাইল নম্বর যোগ করুন'} · {account.email || account.authProvider}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOut(auth).catch(() => {});
              onLoggedOut();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
          >
            <LogOut className="h-3.5 w-3.5" /> লগআউট
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {account && (
          <>
            <button
              type="button"
              onClick={() => setSubTab('profile')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                subTab === 'profile' ? 'bg-[#0F2F24] text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <User className="h-3.5 w-3.5" /> প্রোফাইল
            </button>
            <button
              type="button"
              onClick={() => setSubTab('addresses')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                subTab === 'addresses' ? 'bg-[#0F2F24] text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" /> সংরক্ষিত ঠিকানা ({account.addresses.length})
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setSubTab('vouchers')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
            subTab === 'vouchers' || !account ? 'bg-[#0F2F24] text-white' : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          <Gift className="h-3.5 w-3.5" /> আমার ভাউচার ({availableVouchers.length})
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {account && subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[#DCE5DF] bg-white p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-600">পূর্ণ নাম</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">অ্যাকাউন্ট মোবাইল নম্বর</label>
              <input
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">ইমেইল</label>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">বিভাগ</label>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                {BD_DIVISIONS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">জেলা</label>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600">উপজেলা / থানা</label>
              <input
                value={upazila}
                onChange={(e) => setUpazila(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-600">গ্রাম / এলাকা</label>
              <input
                value={villageArea}
                onChange={(e) => setVillageArea(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-slate-600">বিস্তারিত ঠিকানা</label>
              <textarea
                rows={2}
                value={addressDetails}
                onChange={(e) => setAddressDetails(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2F24] px-4 py-2 text-xs font-bold text-white"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'সংরক্ষণ হচ্ছে...' : 'প্রোফাইল সংরক্ষণ করুন'}
          </button>
        </form>
      )}

      {account && subTab === 'addresses' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setShowAddrForm((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2F24] px-3.5 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> নতুন ঠিকানা যোগ করুন
          </button>

          {showAddrForm && (
            <form onSubmit={handleAddAddress} className="rounded-2xl border border-[#DCE5DF] bg-white p-4 space-y-2.5 text-xs">
              <div className="flex gap-2">
                {(['Home', 'Office', 'Other'] as const).map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setAddrLabel(lbl)}
                    className={`rounded-lg px-3 py-1.5 font-semibold border ${
                      addrLabel === lbl ? 'bg-[#0F2F24] text-white border-[#0F2F24]' : 'border-slate-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  placeholder="প্রাপকের নাম"
                  value={addrRecipient}
                  onChange={(e) => setAddrRecipient(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  placeholder="ডেলিভারি মোবাইল নম্বর"
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <select
                  value={addrDivision}
                  onChange={(e) => setAddrDivision(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                >
                  {BD_DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input
                  required
                  placeholder="জেলা *"
                  value={addrDistrict}
                  onChange={(e) => setAddrDistrict(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  placeholder="উপজেলা / থানা *"
                  value={addrUpazila}
                  onChange={(e) => setAddrUpazila(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
                <input
                  required
                  placeholder="গ্রাম / এলাকা *"
                  value={addrVillage}
                  onChange={(e) => setAddrVillage(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <textarea
                rows={2}
                placeholder="বাসা/ফ্লোর/ল্যান্ডমার্ক"
                value={addrDetails}
                onChange={(e) => setAddrDetails(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={addrDefault}
                  onChange={(e) => setAddrDefault(e.target.checked)}
                />
                ডিফল্ট ঠিকানা হিসেবে সেট করুন
              </label>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#0F2F24] px-4 py-2 font-bold text-white"
              >
                ঠিকানা সংরক্ষণ করুন
              </button>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {account.addresses.map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0F2F24]">
                    {a.label} {a.isDefault && <span className="ml-1 text-emerald-700">(Default)</span>}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!a.isDefault && (
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await upsertSavedAddress(account, { ...a, isDefault: true });
                          onAccountUpdated(updated);
                        }}
                        className="inline-flex items-center gap-0.5 rounded border border-emerald-300 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                      >
                        <Star className="h-3 w-3" /> Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await removeSavedAddress(account, a.id);
                        onAccountUpdated(updated);
                      }}
                      className="rounded border border-rose-200 p-1 text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <p className="font-semibold text-slate-800">{a.recipientName} · {a.contactPhone}</p>
                <p className="text-slate-600">{a.fullAddress}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(subTab === 'vouchers' || !account) && (
        <div className="space-y-4">
          {/* Available Vouchers */}
          <div className="rounded-2xl border border-[#DCE5DF] bg-white p-4 space-y-2.5">
            <h4 className="text-sm font-bold text-[#0F2F24]">উপলব্ধ ভাউচার ({availableVouchers.length})</h4>
            {availableVouchers.length === 0 ? (
              <p className="text-xs text-slate-500">বর্তমানে কোনো উপলব্ধ প্রোমো কোড নেই।</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {availableVouchers.map((v) => (
                  <div key={v.id} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs space-y-1">
                    <p className="font-mono font-bold text-sm text-[#0F2F24]">{v.code}</p>
                    <p className="font-semibold text-slate-800">{v.name}</p>
                    <p className="text-emerald-800 font-bold">
                      ছাড়: {v.discountType === 'percent' ? `${v.discountValue}%` : `৳${v.discountValue}`}
                      {v.minPurchaseAmount > 0 ? ` (ন্যূনতম ৳${v.minPurchaseAmount})` : ''}
                    </p>
                    {v.expiryDate && <p className="text-[11px] text-slate-500">মেয়াদ: {v.expiryDate}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Loyalty Reward Progress */}
          {rewardStatuses.length > 0 && (
            <div className="rounded-2xl border border-[#DCE5DF] bg-white p-4 space-y-2">
              <h4 className="text-sm font-bold text-[#0F2F24]">অটো-রিওয়ার্ড অফার</h4>
              {rewardStatuses.map(({ rule, earned, reason }) => (
                <div key={rule.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{rule.name}</p>
                    <p className="text-[11px] text-slate-600">{reason}</p>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      earned ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {earned ? 'Eligible' : 'In Progress'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Used & Expired */}
          {(usedVouchers.length > 0 || expiredVouchers.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {usedVouchers.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 text-xs">
                  <h5 className="font-bold text-slate-700">ব্যবহৃত ({usedVouchers.length})</h5>
                  {usedVouchers.map((v) => (
                    <div key={v.id} className="text-slate-500 line-through">{v.code} — {v.name}</div>
                  ))}
                </div>
              )}
              {expiredVouchers.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 text-xs">
                  <h5 className="font-bold text-slate-700">মেয়াদোত্তীর্ণ ({expiredVouchers.length})</h5>
                  {expiredVouchers.map((v) => (
                    <div key={v.id} className="text-slate-400">{v.code} — {v.name}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
