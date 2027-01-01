import React, { useState } from 'react';
import { Layers, Minus, Palette, Plus, Ruler, Trash2 } from 'lucide-react';
import type { ProductVariant } from '../types/business';
import {
  computeTotalVariantStock,
  dedupeOrderedStrings,
  normalizeVariantLabel,
  syncVariantsWithSizesAndColors,
} from '../utils/variants';

interface VariantInventoryEditorProps {
  sizes: string[];
  colors: string[];
  variants: ProductVariant[];
  sizePlaceholder?: string;
  onChange: (next: {
    sizes: string[];
    colors: string[];
    variants: ProductVariant[];
  }) => void;
}

export const VariantInventoryEditor: React.FC<VariantInventoryEditorProps> = ({
  sizes,
  colors,
  variants,
  sizePlaceholder = 'যেমন: 40, M, L, XL',
  onChange,
}) => {
  const [sizeInput, setSizeInput] = useState('');
  const [colorInput, setColorInput] = useState('');
  const [sizeWarn, setSizeWarn] = useState('');
  const [colorWarn, setColorWarn] = useState('');

  const addSize = () => {
    const clean = sizeInput.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!clean) return;
    if (sizes.some((s) => normalizeVariantLabel(s) === normalizeVariantLabel(clean))) {
      setSizeWarn(`"${clean}" সাইজটি ইতিমধ্যেই যুক্ত আছে।`);
      return;
    }
    setSizeWarn('');
    const nextSizes = dedupeOrderedStrings([...sizes, clean]);
    const nextVariants = syncVariantsWithSizesAndColors(nextSizes, colors, variants);
    setSizeInput('');
    onChange({ sizes: nextSizes, colors, variants: nextVariants });
  };

  const removeSize = (target: string) => {
    setSizeWarn('');
    const nextSizes = sizes.filter((s) => s !== target);
    const nextVariants = syncVariantsWithSizesAndColors(nextSizes, colors, variants);
    onChange({ sizes: nextSizes, colors, variants: nextVariants });
  };

  const addColor = () => {
    const clean = colorInput.trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!clean) return;
    if (colors.some((c) => normalizeVariantLabel(c) === normalizeVariantLabel(clean))) {
      setColorWarn(`"${clean}" রঙটি ইতিমধ্যেই যুক্ত আছে।`);
      return;
    }
    setColorWarn('');
    const nextColors = dedupeOrderedStrings([...colors, clean]);
    const nextVariants = syncVariantsWithSizesAndColors(sizes, nextColors, variants);
    setColorInput('');
    onChange({ sizes, colors: nextColors, variants: nextVariants });
  };

  const removeColor = (target: string) => {
    setColorWarn('');
    const nextColors = colors.filter((c) => c !== target);
    const nextVariants = syncVariantsWithSizesAndColors(sizes, nextColors, variants);
    onChange({ sizes, colors: nextColors, variants: nextVariants });
  };

  const updateVariantStock = (size: string, color: string, nextStockRaw: number) => {
    const stock = Math.max(0, Math.floor(Number.isFinite(nextStockRaw) ? nextStockRaw : 0));
    const nextVariants = variants.map((v) =>
      normalizeVariantLabel(v.size) === normalizeVariantLabel(size) &&
      normalizeVariantLabel(v.color) === normalizeVariantLabel(color)
        ? { ...v, stock }
        : v
    );
    onChange({ sizes, colors, variants: nextVariants });
  };

  const totalStock = computeTotalVariantStock(variants);
  const outOfStockCount = variants.filter((v) => v.stock <= 0).length;

  return (
    <div className="rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] p-3.5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[var(--theme-btn-primary)] text-white flex items-center justify-center">
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-[var(--theme-heading)]">
              একাধিক সাইজ, রঙ ও ভ্যারিয়েন্ট স্টক ব্যবস্থাপনা
            </h4>
            <p className="text-[11px] text-[var(--theme-text-secondary)]">
              যে ক্রমে সাইজ ও রঙ যুক্ত করবেন, কাস্টমার ওয়েবসাইটে ঠিক সেই ক্রমেই দেখাবে।
            </p>
          </div>
        </div>
        {variants.length > 0 && (
          <div className="text-right tabular-nums">
            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--theme-heading)]">
              মোট স্টক: {totalStock}টি
            </span>
          </div>
        )}
      </div>

      {/* Dynamic Sizes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="rounded-xl bg-white border border-[var(--theme-border)] p-3 space-y-2.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-[var(--theme-heading)]">
            <Ruler className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
            <span>সাইজ তালিকা ({sizes.length})</span>
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder={sizePlaceholder}
              value={sizeInput}
              onChange={(e) => {
                setSizeInput(e.target.value);
                if (sizeWarn) setSizeWarn('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSize();
                }
              }}
              className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] px-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
            />
            <button
              type="button"
              onClick={addSize}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-btn-primary-hover)] shrink-0"
              aria-label="নতুন সাইজ যুক্ত করুন"
            >
              <Plus className="w-4 h-4" />
              <span>যুক্ত</span>
            </button>
          </div>
          {sizeWarn && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              {sizeWarn}
            </p>
          )}
          {sizes.length > 0 ? (
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
              {sizes.map((size, idx) => (
                <div
                  key={size}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-bold text-[var(--theme-text-secondary)] tabular-nums w-4">
                      {idx + 1}.
                    </span>
                    <span className="font-bold text-[var(--theme-heading)] truncate">{size}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSize(size)}
                    className="p-1 rounded-md text-rose-600 hover:bg-rose-100 shrink-0"
                    aria-label={`${size} মুছে ফেলুন`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--theme-text-secondary)]">এখনো কোনো সাইজ যুক্ত করা হয়নি।</p>
          )}
        </div>

        {/* Dynamic Colors */}
        <div className="rounded-xl bg-white border border-[var(--theme-border)] p-3 space-y-2.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-[var(--theme-heading)]">
            <Palette className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
            <span>রঙের তালিকা ({colors.length})</span>
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="যেমন: কালো, সাদা, মেরুন"
              value={colorInput}
              onChange={(e) => {
                setColorInput(e.target.value);
                if (colorWarn) setColorWarn('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addColor();
                }
              }}
              className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] px-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
            />
            <button
              type="button"
              onClick={addColor}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-btn-primary-hover)] shrink-0"
              aria-label="নতুন রঙ যুক্ত করুন"
            >
              <Plus className="w-4 h-4" />
              <span>যুক্ত</span>
            </button>
          </div>
          {colorWarn && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              {colorWarn}
            </p>
          )}
          {colors.length > 0 ? (
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
              {colors.map((color, idx) => (
                <div
                  key={color}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-bold text-[var(--theme-text-secondary)] tabular-nums w-4">
                      {idx + 1}.
                    </span>
                    <span className="font-bold text-[var(--theme-heading)] truncate">{color}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeColor(color)}
                    className="p-1 rounded-md text-rose-600 hover:bg-rose-100 shrink-0"
                    aria-label={`${color} মুছে ফেলুন`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--theme-text-secondary)]">এখনো কোনো রঙ যুক্ত করা হয়নি।</p>
          )}
        </div>
      </div>

      {/* Size × Color Stock Matrix */}
      {variants.length > 0 && (
        <div className="rounded-xl bg-white border border-[var(--theme-border)] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[var(--theme-heading)]">
              ভ্যারিয়েন্ট ভিত্তিক স্টক ({variants.length}টি কম্বিনেশন)
            </span>
            {outOfStockCount > 0 && (
              <span className="text-[10.5px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
                {outOfStockCount}টি স্টক শেষ (Out of Stock)
              </span>
            )}
          </div>

          <div className="divide-y divide-[var(--theme-bg-soft)] max-h-60 overflow-y-auto pr-0.5">
            {variants.map((v) => {
              const isOut = v.stock <= 0;
              return (
                <div
                  key={`${v.size}::${v.color}`}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {v.size && (
                      <span className="rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-xs font-bold text-[var(--theme-heading)]">
                        সাইজ: {v.size}
                      </span>
                    )}
                    {v.color && (
                      <span className="rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-xs font-bold text-[var(--theme-heading)]">
                        রঙ: {v.color}
                      </span>
                    )}
                    {isOut && (
                      <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        Out of Stock
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateVariantStock(v.size, v.color, v.stock - 1)}
                      disabled={v.stock <= 0}
                      className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-white flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg)] disabled:opacity-40"
                      aria-label="স্টক কমান"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={v.stock}
                      onChange={(e) =>
                        updateVariantStock(v.size, v.color, parseInt(e.target.value, 10) || 0)
                      }
                      className={`w-16 h-8 rounded-lg border px-2 text-center text-xs font-extrabold tabular-nums ${
                        isOut
                          ? 'border-rose-300 bg-rose-50 text-rose-700'
                          : 'border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => updateVariantStock(v.size, v.color, v.stock + 1)}
                      className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-white flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg)]"
                      aria-label="স্টক বাড়ান"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--theme-text-secondary)]">
            কোনো ভ্যারিয়েন্টের স্টক <strong>0</strong> হলে সেটি কাস্টমারের জন্য স্বয়ংক্রিয়ভাবে{' '}
            <strong>স্টক শেষ</strong> হিসেবে বন্ধ থাকবে। মোট স্টক ({totalStock}টি) স্বয়ংক্রিয়ভাবে হিসাব করা হচ্ছে।
          </p>
        </div>
      )}
    </div>
  );
};
