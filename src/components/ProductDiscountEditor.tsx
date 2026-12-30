import React, { useMemo, useState } from 'react';
import { Calendar, Percent, Tag } from 'lucide-react';
import type { ProductDiscount, ProductDiscountType } from '../types/business';
import { formatBDT } from '../utils/money';
import {
  calculateProductPrice,
  datetimeLocalToIso,
  isoToDatetimeLocal,
} from '../utils/productPricing';
import type { EditableColorVariant } from './ProductColorVariantManager';

interface ProductDiscountEditorProps {
  sellingPrice: number;
  colorVariants: EditableColorVariant[];
  discount: ProductDiscount;
  onChange: (next: ProductDiscount) => void;
}

export const ProductDiscountEditor: React.FC<ProductDiscountEditorProps> = ({
  sellingPrice,
  colorVariants,
  discount,
  onChange,
}) => {
  const [previewColorId, setPreviewColorId] = useState<string>('');

  const selectedColor = useMemo(() => {
    if (!previewColorId) return colorVariants[0] ?? null;
    return colorVariants.find((c) => c.id === previewColorId) ?? colorVariants[0] ?? null;
  }, [colorVariants, previewColorId]);

  const calc = useMemo(
    () =>
      calculateProductPrice({
        sellingPrice,
        colorExtraPrice: selectedColor?.extraPrice ?? 0,
        discount,
      }),
    [sellingPrice, selectedColor, discount]
  );

  const scheduleMeta =
    calc.scheduleStatus === 'active'
      ? { label: 'ডিসকাউন্ট সক্রিয়', cls: 'text-[#15803D]' }
      : calc.scheduleStatus === 'scheduled'
        ? { label: 'নির্ধারিত সময়ে চালু হবে', cls: 'text-amber-700' }
        : calc.scheduleStatus === 'expired'
          ? { label: 'মেয়াদ শেষ — আসল মূল্য চালু', cls: 'text-rose-700' }
          : { label: 'বন্ধ রয়েছে', cls: 'text-[#52665C]' };

  const handleTypeChange = (type: ProductDiscountType) => {
    const nextVal =
      type === 'percentage' ? Math.min(100, Math.max(0, discount.value)) : Math.max(0, discount.value);
    onChange({ ...discount, type, value: nextVal });
  };

  const hasDates = Boolean(discount.startAt || discount.endAt);

  return (
    <div className="rounded-2xl border border-[#DCE5DF] bg-[#F7F9F8] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
            <Tag className="w-4 h-4 text-[#0D3B26]" />
            <span>প্রোডাক্ট ডিসকাউন্ট / অফার</span>
          </h4>
          <p className={`text-[11px] font-semibold mt-0.5 ${scheduleMeta.cls}`}>
            {scheduleMeta.label}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={discount.enabled}
          onClick={() => onChange({ ...discount, enabled: !discount.enabled })}
          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold border transition ${
            discount.enabled
              ? 'bg-[#0D3B26] border-[#0D3B26] text-white'
              : 'bg-white border-[#CBD5E1] text-[#52665C]'
          }`}
        >
          {discount.enabled ? 'চালু' : 'বন্ধ'}
        </button>
      </div>

      {discount.enabled && (
        <div className="rounded-xl bg-white border border-[#E2E8E4] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#52665C]">ডিসকাউন্টের ধরন</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F0F4F1]">
                <button
                  type="button"
                  onClick={() => handleTypeChange('percentage')}
                  className={`min-h-[34px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition ${
                    discount.type === 'percentage'
                      ? 'bg-[#0D3B26] text-white'
                      : 'text-[#52665C] hover:text-[#0F1F17]'
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>শতাংশ (%)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('fixed')}
                  className={`min-h-[34px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1 transition ${
                    discount.type === 'fixed'
                      ? 'bg-[#0D3B26] text-white'
                      : 'text-[#52665C] hover:text-[#0F1F17]'
                  }`}
                >
                  <span>৳ নির্দিষ্ট টাকা</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-[#52665C]">
                {discount.type === 'percentage' ? 'ডিসকাউন্ট (%)' : 'ডিসকাউন্ট পরিমাণ (৳)'}
              </label>
              <input
                type="number"
                min="0"
                max={discount.type === 'percentage' ? 100 : undefined}
                step="any"
                value={discount.value || ''}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const safe = Number.isFinite(raw)
                    ? discount.type === 'percentage'
                      ? Math.min(100, Math.max(0, raw))
                      : Math.max(0, raw)
                    : 0;
                  onChange({ ...discount, value: safe });
                }}
                placeholder={discount.type === 'percentage' ? 'যেমন: 10, 15, 20' : 'যেমন: 50, 100, 200'}
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-[#F1F5F3]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#52665C]">
                <Calendar className="w-3.5 h-3.5" />
                <span>তারিখ ও সময় নির্ধারণ (ঐচ্ছিক — ফাঁকা রাখলে ম্যানুয়ালি চালু থাকবে)</span>
              </span>
              {hasDates && (
                <button
                  type="button"
                  onClick={() => onChange({ ...discount, startAt: '', endAt: '' })}
                  className="text-[11px] font-bold text-rose-600 hover:underline whitespace-nowrap"
                >
                  তারিখ মুছুন
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[11px]">
                <span className="font-semibold text-[#52665C]">শুরুর সময় (Start)</span>
                <input
                  type="datetime-local"
                  value={isoToDatetimeLocal(discount.startAt)}
                  onChange={(e) =>
                    onChange({ ...discount, startAt: datetimeLocalToIso(e.target.value) })
                  }
                  className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] px-2.5 text-xs"
                />
              </label>
              <label className="space-y-1 text-[11px]">
                <span className="font-semibold text-[#52665C]">শেষের সময় (End)</span>
                <input
                  type="datetime-local"
                  value={isoToDatetimeLocal(discount.endAt)}
                  onChange={(e) =>
                    onChange({ ...discount, endAt: datetimeLocalToIso(e.target.value) })
                  }
                  className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] px-2.5 text-xs"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Live Price Calculation Preview */}
      {sellingPrice > 0 && (
        <div className="rounded-xl bg-white border border-[#DCE5DF] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#0F1F17]">
              লাইভ মূল্য হিসাব প্রিভিউ
            </span>
            {colorVariants.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {colorVariants.map((c) => {
                  const active = selectedColor?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPreviewColorId(c.id)}
                      className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#0D3B26] bg-[#ECFDF5] text-[#0D3B26]'
                          : 'border-[#DCE5DF] bg-white text-[#52665C]'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/15"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
            <div className="rounded-lg bg-[#F7F9F8] px-2.5 py-2">
              <div className="text-[10.5px] text-[#52665C]">বিক্রয়মূল্য</div>
              <div className="font-bold text-[#0F1F17]">{formatBDT(calc.sellingPrice)}</div>
            </div>
            <div className="rounded-lg bg-[#F7F9F8] px-2.5 py-2">
              <div className="text-[10.5px] text-[#52665C]">
                কালার Extra{selectedColor ? ` (${selectedColor.name})` : ''}
              </div>
              <div className="font-bold text-[#0F1F17]">+{formatBDT(calc.colorExtraPrice)}</div>
            </div>
            <div className="rounded-lg bg-[#F7F9F8] px-2.5 py-2">
              <div className="text-[10.5px] text-[#52665C]">ডিসকাউন্ট</div>
              <div className={`font-bold ${calc.discountAmount > 0 ? 'text-rose-700' : 'text-[#52665C]'}`}>
                −{formatBDT(calc.discountAmount)}
              </div>
            </div>
            <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-2">
              <div className="text-[10.5px] text-[#065F46] font-semibold">চূড়ান্ত মূল্য</div>
              <div className="font-bold text-[#0D3B26] text-sm">{formatBDT(calc.finalPrice)}</div>
            </div>
          </div>
          <p className="text-[10.5px] text-[#52665C]">
            ফর্মুলা: Selling Price + Color Extra Price − Discount (Percentage হলে Extra যোগের পর হিসাব হয়; চূড়ান্ত মূল্য কখনো ৳0-এর নিচে যাবে না)।
          </p>
        </div>
      )}
    </div>
  );
};
