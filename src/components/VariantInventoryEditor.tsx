import React, { useMemo, useState } from 'react';
import { Layers, Minus, Palette, Plus, Ruler, Trash2 } from 'lucide-react';
import type { ProductVariant } from '../types/business';
import {
  computeTotalVariantStock,
  dedupeOrderedStrings,
  isLightSwatchHex,
  normalizeColorHex,
  normalizeVariantLabel,
  resolveColorSwatchHex,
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
  sizePlaceholder = 'যেমন: M, L, XL, XXL',
  onChange,
}) => {
  const [sizeInput, setSizeInput] = useState('');
  const [colorInput, setColorInput] = useState('');
  const [colorHexInput, setColorHexInput] = useState('#15332F');
  const [sizeWarn, setSizeWarn] = useState('');
  const [colorWarn, setColorWarn] = useState('');

  // Build live lookup map of each color name -> resolved HEX
  const colorHexMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const v of variants) {
      const norm = normalizeVariantLabel(v.color);
      const valid = normalizeColorHex(v.colorHex);
      if (norm && valid && !map[norm]) {
        map[norm] = valid;
      }
    }
    return map;
  }, [variants]);

  const getSwatchHex = (colorName: string): string => {
    const norm = normalizeVariantLabel(colorName);
    return resolveColorSwatchHex(colorName, colorHexMap[norm]);
  };

  const addSize = () => {
    const clean = sizeInput.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!clean) return;
    if (sizes.some((s) => normalizeVariantLabel(s) === normalizeVariantLabel(clean))) {
      setSizeWarn(`"${clean}" সাইজটি ইতিমধ্যেই যুক্ত আছে।`);
      return;
    }
    setSizeWarn('');
    const nextSizes = dedupeOrderedStrings([...sizes, clean]);
    const nextVariants = syncVariantsWithSizesAndColors(nextSizes, colors, variants, colorHexMap);
    setSizeInput('');
    onChange({ sizes: nextSizes, colors, variants: nextVariants });
  };

  const removeSize = (target: string) => {
    setSizeWarn('');
    const nextSizes = sizes.filter((s) => s !== target);
    const nextVariants = syncVariantsWithSizesAndColors(nextSizes, colors, variants, colorHexMap);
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
    const resolvedHex = normalizeColorHex(colorHexInput) || resolveColorSwatchHex(clean);
    const nextHexMap = { ...colorHexMap, [normalizeVariantLabel(clean)]: resolvedHex };
    const nextColors = dedupeOrderedStrings([...colors, clean]);
    const nextVariants = syncVariantsWithSizesAndColors(sizes, nextColors, variants, nextHexMap);
    setColorInput('');
    onChange({ sizes, colors: nextColors, variants: nextVariants });
  };

  const updateExistingColorHex = (targetColor: string, nextRawHex: string) => {
    const validHex = normalizeColorHex(nextRawHex);
    if (!validHex) return;
    const normTarget = normalizeVariantLabel(targetColor);
    const nextVariants = variants.map((v) =>
      normalizeVariantLabel(v.color) === normTarget ? { ...v, colorHex: validHex } : v
    );
    onChange({ sizes, colors, variants: nextVariants });
  };

  const removeColor = (target: string) => {
    setColorWarn('');
    const nextColors = colors.filter((c) => c !== target);
    const nextVariants = syncVariantsWithSizesAndColors(sizes, nextColors, variants, colorHexMap);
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
  const effectivePickerHex = normalizeColorHex(colorHexInput) || '#15332F';

  return (
    <div className="rounded-2xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] p-3.5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shrink-0">
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-[var(--theme-heading)]">
              একাধিক সাইজ, রঙ ও ভ্যারিয়েন্ট স্টক ব্যবস্থাপনা
            </h4>
            <p className="text-[11px] text-[var(--theme-text-secondary)]">
              Color Picker বা HEX কোড দিয়ে রঙ নির্ধারণ করুন এবং প্রতিটি সাইজ × রঙের আলাদা স্টক সেট করুন।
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

      {/* Dynamic Sizes & Colors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Sizes */}
        <div className="rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3 space-y-2.5">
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
              className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-xs font-medium text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
            />
            <button
              type="button"
              onClick={addSize}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-btn-primary-hover)] shrink-0 cursor-pointer"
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
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {sizes.map((size, idx) => (
                <div
                  key={size}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] px-2.5 py-1.5 text-xs"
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
                    className="p-1 rounded-md text-rose-600 hover:bg-rose-100 shrink-0 cursor-pointer"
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

        {/* Colors with Visual Color Picker & HEX Input */}
        <div className="rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3 space-y-2.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-[var(--theme-heading)]">
            <Palette className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
            <span>রঙের তালিকা ({colors.length})</span>
          </label>
          <div className="space-y-1.5">
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="যেমন: কালো, সাদা, মেরুন"
                value={colorInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setColorInput(val);
                  if (colorWarn) setColorWarn('');
                  // Gently auto-suggest matching swatch hex when typing common color names
                  const guessed = resolveColorSwatchHex(val);
                  if (guessed !== '#8C9490' && guessed !== '#9CA3AF') {
                    setColorHexInput(guessed);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addColor();
                  }
                }}
                className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-xs font-medium text-[var(--theme-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-btn-secondary)]/20"
              />
              <button
                type="button"
                onClick={addColor}
                className="min-h-[40px] px-3 rounded-lg bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-[var(--theme-btn-primary-hover)] shrink-0 cursor-pointer"
                aria-label="নতুন রঙ যুক্ত করুন"
              >
                <Plus className="w-4 h-4" />
                <span>যুক্ত</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label
                title="রঙ বেছে নিন"
                className="relative w-9 h-9 rounded-full border border-[var(--theme-border-strong)] overflow-hidden shrink-0 cursor-pointer shadow-2xs"
                style={{ backgroundColor: effectivePickerHex }}
              >
                <input
                  type="color"
                  value={effectivePickerHex}
                  onChange={(e) => setColorHexInput(e.target.value.toUpperCase())}
                  aria-label="রঙ পিকার"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </label>
              <input
                type="text"
                maxLength={7}
                value={colorHexInput}
                onChange={(e) => setColorHexInput(e.target.value)}
                onBlur={() => {
                  const normalized = normalizeColorHex(colorHexInput);
                  if (normalized) setColorHexInput(normalized);
                }}
                placeholder="#15332F"
                aria-label="HEX কালার কোড"
                className="flex-1 min-w-0 h-9 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-xs font-mono-num uppercase text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </div>
          </div>
          {colorWarn && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
              {colorWarn}
            </p>
          )}
          {colors.length > 0 ? (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {colors.map((color) => {
                const swatch = getSwatchHex(color);
                const lightSwatch = isLightSwatchHex(swatch);
                return (
                  <div
                    key={color}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        title="রঙ পরিবর্তন করুন"
                        className={`relative w-5 h-5 rounded-full shrink-0 cursor-pointer ${
                          lightSwatch
                            ? 'border border-[var(--theme-border-strong)]'
                            : 'border border-black/15'
                        }`}
                        style={{ backgroundColor: swatch }}
                      >
                        <input
                          type="color"
                          value={swatch}
                          onChange={(e) => updateExistingColorHex(color, e.target.value)}
                          aria-label={`${color} HEX পরিবর্তন করুন`}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </label>
                      <span className="font-bold text-[var(--theme-heading)] truncate">{color}</span>
                      <span className="text-[10px] font-mono-num text-[var(--theme-text-secondary)] shrink-0">
                        {swatch}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeColor(color)}
                      className="p-1 rounded-md text-rose-600 hover:bg-rose-100 shrink-0 cursor-pointer"
                      aria-label={`${color} মুছে ফেলুন`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-[var(--theme-text-secondary)]">এখনো কোনো রঙ যুক্ত করা হয়নি।</p>
          )}
        </div>
      </div>

      {/* Size × Color Stock Matrix */}
      {variants.length > 0 && (
        <div className="rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3 space-y-2.5">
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
              const swatch = v.color ? getSwatchHex(v.color) : '';
              return (
                <div
                  key={`${v.size}::${v.color}`}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {v.size && (
                      <span className="rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-xs font-bold text-[var(--theme-heading)]">
                        {v.size}
                      </span>
                    )}
                    {v.color && (
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-xs font-bold text-[var(--theme-heading)]">
                        <span
                          aria-hidden="true"
                          className={`w-3 h-3 rounded-full shrink-0 ${
                            isLightSwatchHex(swatch)
                              ? 'border border-[var(--theme-border-strong)]'
                              : 'border border-black/15'
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                        <span>{v.color}</span>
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
                      className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg-hover)] disabled:opacity-40 cursor-pointer"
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
                          : 'border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] text-[var(--theme-heading)]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => updateVariantStock(v.size, v.color, v.stock + 1)}
                      className="w-8 h-8 rounded-lg border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg-hover)] cursor-pointer"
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
