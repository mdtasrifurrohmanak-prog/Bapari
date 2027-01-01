import React, { useEffect, useState } from 'react';
import { ShoppingCart, X } from 'lucide-react';
import type { CustomerProduct } from '../types/business';
import { formatBDT, parsePositivePrice } from '../utils/money';
import {
  getColorsForSize,
  getOrderedSizes,
  getTotalStockForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
} from '../utils/variants';
import { VariantSelector } from './VariantSelector';

interface AddToCartVariantModalProps {
  product: CustomerProduct | null;
  onClose: () => void;
  onConfirmAdd: (params: {
    product: CustomerProduct;
    selectedSize: string;
    selectedColor: string;
    quantity: number;
  }) => Promise<void> | void;
}

export const AddToCartVariantModal: React.FC<AddToCartVariantModalProps> = ({
  product,
  onClose,
  onConfirmAdd,
}) => {
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!product) return;
    setError('');
    setQuantity(1);
    const structured = hasStructuredVariants(product);
    if (structured) {
      const sizes = hasStructuredSizes(product) ? getOrderedSizes(product) : [];
      const firstSize =
        sizes.find((s) => getTotalStockForSize(product, s) > 0) ?? sizes[0] ?? '';
      setSelectedSize(firstSize);
      if (hasStructuredColors(product)) {
        const colors = getColorsForSize(product, firstSize);
        const firstColor = colors.find((c) => c.stock > 0)?.color ?? '';
        setSelectedColor(firstColor);
      } else {
        setSelectedColor('');
      }
    } else {
      setSelectedSize(product.size || '');
      setSelectedColor(product.color || '');
    }
  }, [product]);

  if (!product) return null;

  const fixedPrice = parsePositivePrice(product.sellingPrice);
  const structured = hasStructuredVariants(product);
  const trackSizes = structured && hasStructuredSizes(product);
  const trackColors = structured && hasStructuredColors(product);
  const variantStock = structured
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;
  const outOfStock = structured && variantStock !== null && variantStock <= 0;

  const handleSubmit = async () => {
    setError('');
    if (trackSizes && !selectedSize) {
      setError('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
      return;
    }
    if (trackColors && !selectedColor) {
      setError('অনুগ্রহ করে একটি রঙ নির্বাচন করুন।');
      return;
    }
    if (outOfStock) {
      setError('নির্বাচিত ভ্যারিয়েন্টটি স্টকে নেই।');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirmAdd({
        product,
        selectedSize,
        selectedColor,
        quantity,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কার্টে যুক্ত করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--theme-btn-primary)]/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[var(--theme-popup-bg)] rounded-t-3xl sm:rounded-3xl border border-[var(--theme-border)] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-[var(--theme-bg-disabled)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] shrink-0">
              {product.imageDataUrl ? (
                <img
                  src={product.imageDataUrl}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[var(--theme-text-secondary)]">
                  <ShoppingCart className="w-5 h-5" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--theme-heading)] truncate">
                {product.name}
              </h3>
              <p className="text-xs font-extrabold text-[var(--theme-heading)] tabular-nums">
                {fixedPrice !== undefined ? formatBDT(fixedPrice) : 'দাম আলোচনা সাপেক্ষে'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full border border-[var(--theme-border)] hover:bg-[var(--theme-bg-soft)] flex items-center justify-center text-[var(--theme-text-secondary)] shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <VariantSelector
            product={product}
            selectedSize={selectedSize}
            selectedColor={selectedColor}
            quantity={quantity}
            onSelectSize={setSelectedSize}
            onSelectColor={setSelectedColor}
            onQuantityChange={setQuantity}
            enforceVariantStock={structured}
          />

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}
        </div>

        <div className="p-4 border-t border-[var(--theme-bg-disabled)] bg-[var(--theme-bg)]">
          <button
            type="button"
            disabled={submitting || outOfStock}
            onClick={handleSubmit}
            className="w-full min-h-[46px] rounded-2xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-footer-bg)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{submitting ? 'যুক্ত হচ্ছে...' : 'কার্টে যুক্ত করুন'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
