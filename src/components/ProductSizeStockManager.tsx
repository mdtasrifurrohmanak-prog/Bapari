import React, { useState } from 'react';
import { Minus, Plus, Ruler, Trash2 } from 'lucide-react';
import type { ProductSizeStock } from '../types/business';
import { PRODUCT_SIZE_PRESETS } from '../utils/productPricing';
import { normalizeVariantLabel } from '../utils/variants';

interface ProductSizeStockManagerProps {
  sizeStocks: ProductSizeStock[];
  sizePlaceholder?: string;
  onChange: (next: ProductSizeStock[]) => void;
}

export const ProductSizeStockManager: React.FC<ProductSizeStockManagerProps> = ({
  sizeStocks,
  sizePlaceholder = 'যেমন: 40, M, L, XL',
  onChange,
}) => {
  const [sizeInput, setSizeInput] = useState('');
  const [stockInput, setStockInput] = useState('0');
  const [warn, setWarn] = useState('');

  const addSize = () => {
    const clean = sizeInput.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!clean) return;
    if (sizeStocks.some((s) => normalizeVariantLabel(s.size) === normalizeVariantLabel(clean))) {
      setWarn(`"${clean}" সাইজটি ইতিমধ্যেই যুক্ত আছে।`);
      return;
    }
    if (sizeStocks.length >= 40) {
      setWarn('সর্বোচ্চ ৪০টি সাইজ যুক্ত করা যাবে।');
      return;
    }
    setWarn('');
    onChange([
      ...sizeStocks,
      { size: clean, stockQuantity: Math.max(0, parseInt(stockInput, 10) || 0) },
    ]);
    setSizeInput('');
    setStockInput('0');
  };

  const applyPreset = (presetSizes: string[]) => {
    setWarn('');
    const existing = new Set(sizeStocks.map((s) => normalizeVariantLabel(s.size)));
    const added = presetSizes
      .filter((s) => !existing.has(normalizeVariantLabel(s)))
      .map((size) => ({ size, stockQuantity: 0 }));
    if (added.length === 0) return;
    onChange([...sizeStocks, ...added].slice(0, 40));
  };

  const updateStock = (targetSize: string, nextRaw: number) => {
    const stockQuantity = Math.max(0, Math.floor(Number.isFinite(nextRaw) ? nextRaw : 0));
    onChange(
      sizeStocks.map((s) => (s.size === targetSize ? { ...s, stockQuantity } : s))
    );
  };

  const removeSize = (targetSize: string) => {
    setWarn('');
    onChange(sizeStocks.filter((s) => s.size !== targetSize));
  };

  const totalSizeStock = sizeStocks.reduce(
    (sum, s) => sum + Math.max(0, Math.floor(Number(s.stockQuantity) || 0)),
    0
  );

  return (
    <div className="rounded-2xl border border-[#DCE5DF] bg-[#F7F9F8] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
            <Ruler className="w-4 h-4 text-[#0D3B26]" />
            <span>সাইজ ও স্টক ব্যবস্থাপনা ({sizeStocks.length})</span>
          </h4>
          <p className="text-[11px] text-[#52665C] mt-0.5">
            প্রয়োজনীয় সাইজ ও প্রতিটির আলাদা Stock Quantity যোগ বা বাদ দিন।
          </p>
        </div>
        {sizeStocks.length > 0 && (
          <span className="text-xs font-bold text-[#0D3B26] tabular-nums">
            মোট সাইজ স্টক: {totalSizeStock}টি
          </span>
        )}
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {PRODUCT_SIZE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => applyPreset(preset.sizes)}
            className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[#CBD5E1] text-[11px] font-semibold text-[#0F1F17] hover:border-[#0D3B26] hover:bg-[#ECFDF5]/60 transition"
          >
            + {preset.label}
          </button>
        ))}
      </div>

      {/* Add Custom Size Row */}
      <div className="flex flex-wrap sm:flex-nowrap gap-2">
        <input
          type="text"
          placeholder={sizePlaceholder}
          value={sizeInput}
          onChange={(e) => {
            setSizeInput(e.target.value);
            if (warn) setWarn('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addSize();
            }
          }}
          className="flex-1 min-w-[140px] min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-medium"
        />
        <input
          type="number"
          min="0"
          step="1"
          placeholder="স্টক"
          value={stockInput}
          onChange={(e) => setStockInput(e.target.value)}
          className="w-24 min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-xs font-bold tabular-nums"
          aria-label="সাইজের প্রাথমিক স্টক"
        />
        <button
          type="button"
          onClick={addSize}
          className="min-h-[40px] px-3.5 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[#145335] shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>যুক্ত করুন</span>
        </button>
      </div>

      {warn && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
          {warn}
        </div>
      )}

      {sizeStocks.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {sizeStocks.map((item) => {
            const isOut = item.stockQuantity <= 0;
            return (
              <div
                key={item.size}
                className="rounded-xl bg-white border border-[#E2E8E4] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0F1F17] truncate">{item.size}</div>
                  {isOut && <div className="text-[10px] font-bold text-rose-700">স্টক শেষ</div>}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateStock(item.size, item.stockQuantity - 1)}
                    disabled={item.stockQuantity <= 0}
                    className="w-7 h-7 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F7F9F8] disabled:opacity-40"
                    aria-label={`${item.size} স্টক কমান`}
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    value={item.stockQuantity}
                    onChange={(e) =>
                      updateStock(item.size, parseInt(e.target.value, 10) || 0)
                    }
                    className={`w-12 h-7 rounded-lg border text-center text-xs font-bold tabular-nums ${
                      isOut
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-[#CBD5E1] bg-white text-[#0D3B26]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => updateStock(item.size, item.stockQuantity + 1)}
                    className="w-7 h-7 rounded-lg border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F7F9F8]"
                    aria-label={`${item.size} স্টক বাড়ান`}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSize(item.size)}
                    className="w-7 h-7 rounded-lg text-rose-600 hover:bg-rose-50 flex items-center justify-center"
                    aria-label={`${item.size} বাদ দিন`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
