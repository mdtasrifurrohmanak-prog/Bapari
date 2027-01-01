import React, { useEffect } from 'react';
import { Minus, Palette, Plus, Ruler } from 'lucide-react';
import type { CustomerProduct } from '../types/business';
import {
  getColorsForSize,
  getOrderedSizes,
  getTotalStockForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
} from '../utils/variants';

interface VariantSelectorProps {
  product: CustomerProduct;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  onSelectSize: (size: string) => void;
  onSelectColor: (color: string) => void;
  onQuantityChange: (nextQty: number) => void;
  enforceVariantStock?: boolean;
}

export const VariantSelector: React.FC<VariantSelectorProps> = ({
  product,
  selectedSize,
  selectedColor,
  quantity,
  onSelectSize,
  onSelectColor,
  onQuantityChange,
  enforceVariantStock = true,
}) => {
  const structured = hasStructuredVariants(product);
  const trackSizes = hasStructuredSizes(product);
  const trackColors = hasStructuredColors(product);

  const orderedSizes = structured ? getOrderedSizes(product) : [];
  const availableColors = structured ? getColorsForSize(product, selectedSize) : [];
  const selectedVariantStock = structured
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;

  // Auto-select the first available size & color in owner's insertion order
  useEffect(() => {
    if (!structured) return;
    if (trackSizes && orderedSizes.length > 0 && !orderedSizes.includes(selectedSize)) {
      const firstInStock = orderedSizes.find((s) => getTotalStockForSize(product, s) > 0);
      onSelectSize(firstInStock ?? orderedSizes[0]);
      return;
    }
    if (trackColors) {
      const colorsForCurr = getColorsForSize(product, selectedSize);
      const validCurrent = colorsForCurr.find((c) => c.color === selectedColor && c.stock > 0);
      if (!validCurrent) {
        const firstColor = colorsForCurr.find((c) => c.stock > 0);
        if (firstColor) {
          onSelectColor(firstColor.color);
        } else if (colorsForCurr.length > 0 && !colorsForCurr.some((c) => c.color === selectedColor)) {
          onSelectColor('');
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structured, trackSizes, trackColors, selectedSize, product.id]);

  // Clamp quantity to live variant stock when stock enforcement is active
  const maxQty =
    structured && enforceVariantStock && selectedVariantStock !== null
      ? Math.max(0, Math.min(100, selectedVariantStock))
      : 100;

  useEffect(() => {
    if (enforceVariantStock && maxQty > 0 && quantity > maxQty) {
      onQuantityChange(maxQty);
    }
  }, [enforceVariantStock, maxQty, quantity, onQuantityChange]);

  // Legacy product fallback: free-text size/color inputs
  if (!structured) {
    return (
      <div className="grid grid-cols-3 gap-2.5">
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[var(--theme-text-secondary)]">সাইজ</span>
          <input
            type="text"
            value={selectedSize}
            onChange={(e) => onSelectSize(e.target.value)}
            placeholder="যেমন: 42 / L"
            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-2.5 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-[var(--theme-text-secondary)]">রঙ</span>
          <input
            type="text"
            value={selectedColor}
            onChange={(e) => onSelectColor(e.target.value)}
            placeholder="যেমন: কালো"
            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-2.5 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
          />
        </label>
        <div className="space-y-1 text-xs">
          <span className="font-semibold text-[var(--theme-text-secondary)] block">পরিমাণ *</span>
          <div className="flex items-center border border-[var(--theme-border-strong)] rounded-xl overflow-hidden h-[40px] bg-[var(--theme-input-bg)]">
            <button
              type="button"
              onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
              className="w-9 h-full flex items-center justify-center hover:bg-[var(--theme-bg-soft)]"
              aria-label="কমান"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="flex-1 text-center font-bold tabular-nums text-sm">{quantity}</span>
            <button
              type="button"
              onClick={() => onQuantityChange(Math.min(100, quantity + 1))}
              className="w-9 h-full flex items-center justify-center hover:bg-[var(--theme-bg-soft)]"
              aria-label="বাড়ান"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 space-y-3">
      {/* Step 1: Size Selection (exact owner insertion order) */}
      {trackSizes && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--theme-heading)]">
              <Ruler className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
              <span>১. সাইজ নির্বাচন করুন *</span>
            </span>
            {selectedSize && (
              <span className="font-bold text-[var(--theme-heading)]">নির্বাচিত: {selectedSize}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {orderedSizes.map((size) => {
              const sizeStock = getTotalStockForSize(product, size);
              const isOut = sizeStock <= 0;
              const active = selectedSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  disabled={isOut}
                  onClick={() => {
                    onSelectSize(size);
                    if (trackColors) {
                      const nextColors = getColorsForSize(product, size);
                      const firstAvailable = nextColors.find((c) => c.stock > 0);
                      onSelectColor(firstAvailable ? firstAvailable.color : '');
                    }
                  }}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 ${
                    isOut
                      ? 'border-rose-200 bg-rose-50/70 text-rose-400 line-through cursor-not-allowed'
                      : active
                        ? 'border-[var(--theme-btn-secondary)] bg-[var(--theme-btn-primary)] text-white shadow-sm'
                        : 'border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)]'
                  }`}
                >
                  <span>{size}</span>
                  {isOut && <span className="text-[9.5px] font-semibold no-underline">শেষ</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 2: Color Selection filtered ONLY for selected Size (exact owner order) */}
      {trackColors && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--theme-heading)]">
              <Palette className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
              <span>{trackSizes ? '২. রঙ নির্বাচন করুন *' : 'রঙ নির্বাচন করুন *'}</span>
            </span>
            {selectedColor && (
              <span className="font-bold text-[var(--theme-heading)]">নির্বাচিত: {selectedColor}</span>
            )}
          </div>
          {trackSizes && !selectedSize ? (
            <p className="text-[11px] text-[var(--theme-text-secondary)]">
              প্রথমে একটি সাইজ নির্বাচন করুন, তারপর এই সাইজের উপলব্ধ রঙ দেখাবে।
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {availableColors.map(({ color, stock }) => {
                const isOut = stock <= 0;
                const active = selectedColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    disabled={isOut}
                    onClick={() => onSelectColor(color)}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 ${
                      isOut
                        ? 'border-rose-200 bg-rose-50/70 text-rose-400 line-through cursor-not-allowed'
                        : active
                          ? 'border-[var(--theme-btn-secondary)] bg-[var(--theme-btn-primary)] text-white shadow-sm'
                          : 'border-[var(--theme-border-strong)] bg-white text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)]'
                    }`}
                  >
                    <span>{color}</span>
                    {isOut ? (
                      <span className="text-[9.5px] font-semibold">স্টক শেষ</span>
                    ) : (
                      <span
                        className={`text-[10px] font-semibold tabular-nums ${
                          active ? 'text-[var(--theme-on-dark-accent)]' : 'text-[var(--theme-success)]'
                        }`}
                      >
                        ({stock})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Live Stock Indicator + Quantity Stepper */}
      <div className="pt-2 border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-xs">
          {selectedVariantStock !== null && (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                selectedVariantStock > 0
                  ? 'bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)]'
                  : 'bg-rose-50 border border-rose-200 text-rose-700'
              }`}
            >
              {selectedVariantStock > 0
                ? `স্টকে উপলব্ধ: ${selectedVariantStock}টি`
                : 'নির্বাচিত ভ্যারিয়েন্ট স্টক শেষ'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--theme-text-secondary)]">পরিমাণ *</span>
          <div className="flex items-center border border-[var(--theme-border-strong)] rounded-xl overflow-hidden h-[38px] bg-white w-28">
            <button
              type="button"
              disabled={quantity <= 1}
              onClick={() => onQuantityChange(Math.max(1, quantity - 1))}
              className="w-9 h-full flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40"
              aria-label="কমান"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="flex-1 text-center font-bold tabular-nums text-sm">{quantity}</span>
            <button
              type="button"
              disabled={maxQty > 0 ? quantity >= maxQty : true}
              onClick={() => onQuantityChange(Math.min(Math.max(1, maxQty), quantity + 1))}
              className="w-9 h-full flex items-center justify-center hover:bg-[var(--theme-bg-soft)] disabled:opacity-40"
              aria-label="বাড়ান"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
