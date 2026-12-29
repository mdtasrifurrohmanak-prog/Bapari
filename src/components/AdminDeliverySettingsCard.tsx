import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Plus,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import type { DeliveryAreaCharge, DeliveryChargeSettings } from '../types/business';
import type { SaveDeliveryChargeSettingsInput } from '../firebase/deliveryChargeStore';
import {
  MAX_AREA_OVERRIDES,
  MAX_DELIVERY_CHARGE_AMOUNT,
  MAX_FREE_DELIVERY_MIN_AMOUNT,
  normalizeAreaNameKey,
} from '../utils/deliveryCharges';
import { BD_DISTRICTS } from '../utils/orders';
import { formatBDT } from '../utils/money';

interface AdminDeliverySettingsCardProps {
  deliverySettings: DeliveryChargeSettings;
  onSaveDeliverySettings: (next: SaveDeliveryChargeSettingsInput) => Promise<void>;
}

export const AdminDeliverySettingsCard: React.FC<AdminDeliverySettingsCardProps> = ({
  deliverySettings,
  onSaveDeliverySettings,
}) => {
  const [insideDhakaCharge, setInsideDhakaCharge] = useState<string>(
    String(deliverySettings.insideDhakaCharge)
  );
  const [outsideDhakaCharge, setOutsideDhakaCharge] = useState<string>(
    String(deliverySettings.outsideDhakaCharge)
  );
  const [pickupEnabled, setPickupEnabled] = useState<boolean>(deliverySettings.pickupEnabled);
  const [freeDeliveryEnabled, setFreeDeliveryEnabled] = useState<boolean>(
    deliverySettings.freeDeliveryEnabled
  );
  const [freeDeliveryMinAmount, setFreeDeliveryMinAmount] = useState<string>(
    String(deliverySettings.freeDeliveryMinAmount)
  );
  const [areaOverrides, setAreaOverrides] = useState<DeliveryAreaCharge[]>(
    deliverySettings.areaOverrides.map((row) => ({ ...row }))
  );

  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaCharge, setNewAreaCharge] = useState('');
  const [addingArea, setAddingArea] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setInsideDhakaCharge(String(deliverySettings.insideDhakaCharge));
    setOutsideDhakaCharge(String(deliverySettings.outsideDhakaCharge));
    setPickupEnabled(deliverySettings.pickupEnabled);
    setFreeDeliveryEnabled(deliverySettings.freeDeliveryEnabled);
    setFreeDeliveryMinAmount(String(deliverySettings.freeDeliveryMinAmount));
    setAreaOverrides(deliverySettings.areaOverrides.map((row) => ({ ...row })));
  }, [deliverySettings]);

  const clearFeedback = () => {
    setError('');
    setSuccess('');
  };

  const handleAddAreaOverride = () => {
    clearFeedback();
    const cleanedArea = normalizeAreaNameKey(newAreaName);
    if (!cleanedArea) {
      setError('এলাকা বা জেলার নাম নির্বাচন করুন বা লিখুন।');
      return;
    }
    const parsedCharge = Number(newAreaCharge);
    if (!Number.isFinite(parsedCharge) || parsedCharge < 0 || parsedCharge > MAX_DELIVERY_CHARGE_AMOUNT) {
      setError(`ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে হতে হবে।`);
      return;
    }
    if (areaOverrides.length >= MAX_AREA_OVERRIDES) {
      setError(`সর্বোচ্চ ${MAX_AREA_OVERRIDES}টি এলাকার আলাদা ডেলিভারি চার্জ যোগ করা যাবে।`);
      return;
    }
    const duplicate = areaOverrides.some(
      (row) => normalizeAreaNameKey(row.areaName) === cleanedArea
    );
    if (duplicate) {
      setError(`"${cleanedArea}" ইতিমধ্যে তালিকায় আছে। নিচের তালিকা থেকে চার্জ পরিবর্তন করুন।`);
      return;
    }
    const slug = cleanedArea
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 16);
    setAreaOverrides((prev) => [
      ...prev,
      {
        id: `area_${slug || 'zone'}_${Date.now().toString(36).slice(-5)}`,
        areaName: cleanedArea,
        charge: Math.round(parsedCharge * 100) / 100,
      },
    ]);
    setNewAreaName('');
    setNewAreaCharge('');
    setAddingArea(false);
  };

  const handleUpdateAreaCharge = (id: string, value: string) => {
    clearFeedback();
    const num = Number(value);
    setAreaOverrides((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              charge:
                value.trim() === '' || !Number.isFinite(num)
                  ? 0
                  : Math.max(0, Math.min(num, MAX_DELIVERY_CHARGE_AMOUNT)),
            }
          : row
      )
    );
  };

  const handleDeleteArea = (id: string) => {
    clearFeedback();
    setAreaOverrides((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSave = async () => {
    clearFeedback();
    const insideNum = Number(insideDhakaCharge);
    const outsideNum = Number(outsideDhakaCharge);
    const freeMinNum = Number(freeDeliveryMinAmount || 0);

    if (!Number.isFinite(insideNum) || insideNum < 0 || insideNum > MAX_DELIVERY_CHARGE_AMOUNT) {
      setError(`ঢাকার ভিতরের ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
      return;
    }
    if (!Number.isFinite(outsideNum) || outsideNum < 0 || outsideNum > MAX_DELIVERY_CHARGE_AMOUNT) {
      setError(`ঢাকার বাইরের ডেলিভারি চার্জ ০ থেকে ${MAX_DELIVERY_CHARGE_AMOUNT} টাকার মধ্যে লিখুন।`);
      return;
    }
    if (
      freeDeliveryEnabled &&
      (!Number.isFinite(freeMinNum) || freeMinNum < 0 || freeMinNum > MAX_FREE_DELIVERY_MIN_AMOUNT)
    ) {
      setError('ফ্রি ডেলিভারির ন্যূনতম টাকার পরিমাণ সঠিকভাবে লিখুন।');
      return;
    }

    setSaving(true);
    try {
      await onSaveDeliverySettings({
        insideDhakaCharge: insideNum,
        outsideDhakaCharge: outsideNum,
        pickupEnabled,
        areaOverrides,
        freeDeliveryEnabled,
        freeDeliveryMinAmount: freeDeliveryEnabled ? freeMinNum : Math.max(0, freeMinNum || 0),
      });
      setSuccess('ডেলিভারি চার্জ সেটিংস সফলভাবে সংরক্ষিত হয়েছে। নতুন অর্ডারে এটি সাথে সাথে কার্যকর হবে।');
      setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ডেলিভারি চার্জ সেটিংস সংরক্ষণ করা যায়নি।'
      );
    } finally {
      setSaving(false);
    }
  };

  const insidePreview = Math.max(0, Number(insideDhakaCharge) || 0);
  const outsidePreview = Math.max(0, Number(outsideDhakaCharge) || 0);
  const freeMinPreview = Math.max(0, Number(freeDeliveryMinAmount) || 0);

  return (
    <div className="bg-white rounded-2xl border border-[#E2E8E4] p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#071A12] text-[#42C995] flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F1F17]">
              ডেলিভারি চার্জ ম্যানেজমেন্ট
            </h2>
            <p className="text-xs text-[#52665C] mt-0.5 leading-relaxed">
              ঢাকার ভিতরে, বাইরে, নির্দিষ্ট এলাকা এবং ফ্রি ডেলিভারির শর্ত নিজের মতো সেট করুন। আগের কনফার্ম করা অর্ডারের চার্জ অপরিবর্তিত থাকবে।
            </p>
          </div>
        </div>
      </div>

      {/* Main Delivery Zones */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <label className="rounded-2xl border border-[#CBE0D3] bg-[#F4F8F5] p-4 space-y-2 block">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#071A12]">
              ঢাকার ভিতরের ডেলিভারি চার্জ
            </span>
            <span className="text-[11px] font-mono-num font-bold text-[#0D3B26]">
              {formatBDT(insidePreview)}
            </span>
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#52665C]">
              ৳
            </span>
            <input
              type="number"
              min={0}
              max={MAX_DELIVERY_CHARGE_AMOUNT}
              step="1"
              value={insideDhakaCharge}
              onChange={(e) => {
                clearFeedback();
                setInsideDhakaCharge(e.target.value);
              }}
              placeholder="70"
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white pl-8 pr-3 text-base font-mono-num font-bold text-[#0F1F17]"
            />
          </div>
          <p className="text-[11px] text-[#52665C]">
            জেলা &ldquo;ঢাকা&rdquo; নির্বাচন করলে এই চার্জ স্বয়ংক্রিয়ভাবে যুক্ত হবে।
          </p>
        </label>

        <label className="rounded-2xl border border-[#E2E8E4] bg-[#F8FAFC] p-4 space-y-2 block">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0F1F17]">
              ঢাকার বাইরের ডেলিভারি চার্জ
            </span>
            <span className="text-[11px] font-mono-num font-bold text-[#0F1F17]">
              {formatBDT(outsidePreview)}
            </span>
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#52665C]">
              ৳
            </span>
            <input
              type="number"
              min={0}
              max={MAX_DELIVERY_CHARGE_AMOUNT}
              step="1"
              value={outsideDhakaCharge}
              onChange={(e) => {
                clearFeedback();
                setOutsideDhakaCharge(e.target.value);
              }}
              placeholder="130"
              className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white pl-8 pr-3 text-base font-mono-num font-bold text-[#0F1F17]"
            />
          </div>
          <p className="text-[11px] text-[#52665C]">
            ঢাকার বাইরের যেকোনো জেলার জন্য ডিফল্ট কুরিয়ার চার্জ।
          </p>
        </label>
      </div>

      {/* Store Pickup Toggle */}
      <div className="rounded-2xl border border-[#E2E8E4] bg-white p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F4F8F5] border border-[#CBE0D3] text-[#0D3B26] flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[#0F1F17]">
              দোকান থেকে সংগ্রহ (Pickup) — ৳0
            </div>
            <p className="text-[11px] text-[#52665C]">
              চালু থাকলে কাস্টমার সরাসরি দোকান থেকে পণ্য নেওয়ার ফ্রি অপশন দেখতে পাবেন।
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={pickupEnabled}
          onClick={() => {
            clearFeedback();
            setPickupEnabled((v) => !v);
          }}
          className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition shrink-0 ${
            pickupEnabled
              ? 'bg-[#0D3B26] border-[#0D3B26] text-white'
              : 'bg-white border-[#CBD5E1] text-[#64748B]'
          }`}
        >
          {pickupEnabled ? 'চালু' : 'বন্ধ'}
        </button>
      </div>

      {/* Free Delivery Option */}
      <div className="rounded-2xl border border-[#CBE0D3] bg-[#F4F8F5] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[#071A12]">
              ফ্রি ডেলিভারি অফার (Free Delivery)
            </div>
            <p className="text-[11px] text-[#52665C] mt-0.5">
              চালু করে নির্দিষ্ট পরিমাণ টাকার শর্ত দিলে পণ্যের দাম সেই অঙ্কে পৌঁছালেই ডেলিভারি চার্জ ৳0 হবে।
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={freeDeliveryEnabled}
            onClick={() => {
              clearFeedback();
              setFreeDeliveryEnabled((v) => !v);
            }}
            className={`min-h-[34px] px-3.5 rounded-xl text-xs font-bold border transition shrink-0 ${
              freeDeliveryEnabled
                ? 'bg-[#0D3B26] border-[#0D3B26] text-white'
                : 'bg-white border-[#CBD5E1] text-[#64748B]'
            }`}
          >
            {freeDeliveryEnabled ? 'চালু' : 'বন্ধ'}
          </button>
        </div>

        {freeDeliveryEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#D7E8DD]">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-[#0F1F17]">
                ন্যূনতম কেনাকাটার পরিমাণ (৳)
              </span>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[#52665C]">
                  ৳
                </span>
                <input
                  type="number"
                  min={0}
                  max={MAX_FREE_DELIVERY_MIN_AMOUNT}
                  step="1"
                  value={freeDeliveryMinAmount}
                  onChange={(e) => {
                    clearFeedback();
                    setFreeDeliveryMinAmount(e.target.value);
                  }}
                  placeholder="2000"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white pl-8 pr-3 text-sm font-mono-num font-bold text-[#0F1F17]"
                />
              </div>
            </label>
            <div className="flex items-end">
              <p className="text-[11px] text-[#0D3B26] leading-relaxed bg-white rounded-xl border border-[#D7E8DD] px-3 py-2.5 w-full">
                {freeMinPreview > 0
                  ? `${formatBDT(freeMinPreview)} বা তার বেশি মূল্যের অর্ডারে ডেলিভারি চার্জ সম্পূর্ণ ফ্রি হবে।`
                  : '০ দেওয়া থাকায় বর্তমানে সব অর্ডারেই ডেলিভারি চার্জ ফ্রি থাকবে।'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Custom Area/District Overrides */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0D3B26]" />
            <h3 className="text-xs sm:text-sm font-bold text-[#0F1F17]">
              নির্দিষ্ট এলাকার আলাদা ডেলিভারি চার্জ ({areaOverrides.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              clearFeedback();
              setAddingArea((v) => !v);
            }}
            className="min-h-[36px] px-3 rounded-xl border border-[#0D3B26] text-[#0D3B26] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#0D3B26]/5"
          >
            <Plus className="w-4 h-4" />
            <span>এলাকা যুক্ত করুন</span>
          </button>
        </div>

        {addingArea && (
          <div className="rounded-2xl bg-[#F4F8F5] border border-[#CBE0D3] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[#52665C]">জেলা / এলাকা নির্বাচন করুন *</span>
                <input
                  list="bapari-bd-districts"
                  value={newAreaName}
                  onChange={(e) => setNewAreaName(e.target.value)}
                  placeholder="যেমন: গাজীপুর বা নারায়ণগঞ্জ"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm"
                />
                <datalist id="bapari-bd-districts">
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[#52665C]">ডেলিভারি চার্জ (৳) *</span>
                <input
                  type="number"
                  min={0}
                  max={MAX_DELIVERY_CHARGE_AMOUNT}
                  step="1"
                  value={newAreaCharge}
                  onChange={(e) => setNewAreaCharge(e.target.value)}
                  placeholder="100"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-mono-num font-bold"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingArea(false)}
                className="min-h-[36px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#52665C]"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleAddAreaOverride}
                className="min-h-[36px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335]"
              >
                তালিকায় যোগ করুন
              </button>
            </div>
          </div>
        )}

        {areaOverrides.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
            কোনো নির্দিষ্ট এলাকার আলাদা চার্জ সেট করা নেই। সব অর্ডারে ঢাকার ভিতরে/বাইরের চার্জ প্রযোজ্য হবে।
          </div>
        ) : (
          <div className="space-y-2">
            {areaOverrides.map((row) => (
              <div
                key={row.id}
                className="rounded-xl border border-[#E2E8E4] bg-white px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#0F1F17] truncate">
                    {row.areaName}
                  </div>
                  <div className="text-[11px] text-[#52665C]">
                    নির্দিষ্ট এলাকার কাস্টম চার্জ
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative w-28">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#52665C]">
                      ৳
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={MAX_DELIVERY_CHARGE_AMOUNT}
                      step="1"
                      value={row.charge}
                      onChange={(e) => handleUpdateAreaCharge(row.id, e.target.value)}
                      className="w-full min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white pl-6 pr-2 text-sm font-mono-num font-bold text-[#0F1F17]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteArea(row.id)}
                    aria-label={`${row.areaName} মুছুন`}
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Feedback */}
      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Save Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 border-t border-[#EDF2EE]">
        <p className="text-[11px] text-[#64748B]">
          শুধুমাত্র অ্যাডমিন (Owner) পরিবর্তন করতে পারবেন। সংরক্ষণের সাথে সাথেই নতুন অর্ডারে নতুন চার্জ দেখাবে।
        </p>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="min-h-[44px] px-6 rounded-xl bg-[#071A12] text-[#42C995] text-sm font-bold hover:bg-[#0D3B26] hover:text-white transition disabled:opacity-60 shrink-0"
        >
          {saving ? 'সংরক্ষণ হচ্ছে...' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
};
