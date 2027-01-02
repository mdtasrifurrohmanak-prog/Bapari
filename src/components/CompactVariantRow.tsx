import React, { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import type { CustomerProduct } from '../types/business';
import {
  getColorsForSize,
  getTotalStockForSize,
  getVariantStock,
  getOrderedSizes,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  isLightSwatchHex,
  resolveColorSwatchHex,
} from '../utils/variants';

interface CompactVariantRowProps {
  product: CustomerProduct;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  onSelectSize: (size: string) => void;
  onSelectColor: (color: string) => void;
  onQuantityChange: (nextQty: number) => void;
  enforceVariantStock?: boolean;
}

/**
 * Compact horizontal single-row Size (left) & circular Color Swatch (right) selector.
 * Enforces dynamic Size x Color stock availability with zero verbose labels.
 */
export const CompactVariantRow: React.FC<CompactVariantRowProps> = ({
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
  const trackSizes = structured ? hasStructuredSizes(product) : false;
  const trackColors = structured ? hasStructuredColors(product) : false;

  const orderedSizes = structured ? getOrderedSizes(product) : [];
  const availableColors = structured ? getColorsForSize(product, selectedSize) : [];
  const selectedVariantStock = structured
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;

  // Keep selected size/color synced to valid in-stock options without overriding a valid preset.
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
        } else if (
          colorsForCurr.length > 0 &&
          !colorsForCurr.some((c) => c.color === selectedColor)
        ) {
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

  // Legacy products without structured variants: compact single-row inputs
  if (!structured) {
    return (
      <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[var(--theme-border)]">
        <input
          type="text"
          value={selectedSize}
          onChange={(e) => onSelectSize(e.target.value)}
          placeholder="সাইজ (যেমন: 40 / M)"
          aria-label="সাইজ"
          className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
        />
        <input
          type="text"
          value={selectedColor}
          onChange={(e) => onSelectColor(e.target.value)}
          placeholder="রঙ (যেমন: কালো)"
          aria-label="রঙ"
          className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-xs text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
        />
      </div>
    );
  }

  if (!trackSizes && !trackColors) return null;

  return (
    <div className="pt-3 border-t border-[var(--theme-border)] flex items-center gap-3 overflow-x-auto no-scrollbar">
      {/* LEFT: Compact Rounded Size Buttons */}
      {trackSizes && (
        <div
          className="flex items-center gap-1.5 shrink-0"
          role="radiogroup"
          aria-label="সাইজ"
        >
          {orderedSizes.map((size) => {
            const sizeStock = getTotalStockForSize(product, size);
            const isOut = sizeStock <= 0;
            const active = selectedSize === size;
            return (
              <button
                key={size}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={isOut}
                onClick={() => {
                  onSelectSize(size);
                  if (trackColors) {
                    const nextColors = getColorsForSize(product, size);
                    const firstAvailable = nextColors.find((c) => c.stock > 0);
                    onSelectColor(firstAvailable ? firstAvailable.color : '');
                  }
                }}
                className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-all duration-150 ${
                  isOut
                    ? 'border-[var(--theme-border)] bg-[var(--theme-bg)] text-[var(--theme-text-muted)] opacity-50 line-through cursor-not-allowed'
                    : active
                      ? 'border-[var(--theme-btn-primary)] bg-[var(--theme-btn-primary)] text-white shadow-xs ring-2 ring-[var(--theme-btn-primary)]/20 cursor-pointer'
                      : 'border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] text-[var(--theme-heading)] hover:border-[var(--theme-btn-primary)]/60 cursor-pointer'
                }`}
              >
                <span>{size}</span>
                {active && !isOut && <Check className="w-3 h-3 stroke-[3] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Subtle Vertical Divider */}
      {trackSizes && trackColors && (
        <span
          aria-hidden="true"
          className="w-px h-6 bg-[var(--theme-border-strong)] shrink-0"
        />
      )}

      {/* RIGHT: Compact Circular Color Swatches Only */}
      {trackColors && (
        <div
          className="flex items-center gap-2 shrink-0"
          role="radiogroup"
          aria-label="রঙ"
        >
          {availableColors.map(({ color, colorHex, stock }) => {
            const isOut = stock <= 0;
            const active = selectedColor === color && !isOut;
            const hex = resolveColorSwatchHex(color, colorHex);
            const isLight = isLightSwatchHex(hex);
            return (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={color}
                title={color}
                disabled={isOut}
                onClick={() => onSelectColor(color)}
                className={`relative w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all duration-150 ${
                  isOut
                    ? 'opacity-45 cursor-not-allowed ring-1 ring-inset ring-black/15 dark:ring-white/20'
                    : active
                      ? 'ring-2 ring-offset-2 ring-[var(--theme-btn-primary)] ring-offset-[var(--theme-card)] scale-105 cursor-pointer'
                      : 'ring-1 ring-inset ring-black/20 dark:ring-white/25 hover:scale-105 cursor-pointer'
                }`}
                style={{ backgroundColor: hex }}
              >
                {active && (
                  <Check
                    className={`w-3.5 h-3.5 stroke-[3] ${
                      isLight ? 'text-[#1D2927]' : 'text-white'
                    }`}
                  />
                )}
                {isOut && (
                  <X
                    className={`w-3.5 h-3.5 stroke-[2.75] ${
                      isLight ? 'text-[#1D2927]' : 'text-white'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
