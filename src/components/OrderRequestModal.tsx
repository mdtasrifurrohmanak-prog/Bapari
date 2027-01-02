import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Footprints,
  MessageCircle,
  Minus,
  Plus,
  Send,
  XCircle,
} from 'lucide-react';
import {
  formatOrderSubmissionError,
  submitCustomerOrderRequest,
} from '../firebase/orderStore';
import type { CustomerProduct, CustomerProfile, OrderRequest } from '../types/business';
import { buildOrderFormInitialValues } from '../utils/customerProfile';
import { BD_DISTRICTS } from '../utils/orders';
import { parseCustomerMobileNumber } from '../utils/security';
import {
  getColorsForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  resolveColorSwatchHex,
} from '../utils/variants';
import { CompactVariantRow } from './CompactVariantRow';

interface OrderRequestModalProps {
  product: CustomerProduct;
  sessionPhone: string;
  customerProfile?: CustomerProfile | null;
  whatsAppUrl: string | null;
  initialSize?: string;
  initialColor?: string;
  initialQuantity?: number;
  onClose: () => void;
  onSubmitted: (request: OrderRequest) => void;
}

export const OrderRequestModal: React.FC<OrderRequestModalProps> = ({
  product,
  sessionPhone,
  customerProfile,
  whatsAppUrl,
  initialSize,
  initialColor,
  initialQuantity,
  onClose,
  onSubmitted,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const initialDraft = buildOrderFormInitialValues(customerProfile, sessionPhone, 'ঢাকা');
  const [step, setStep] = useState<'form' | 'review' | 'success'>('form');
  const [imageFailed, setImageFailed] = useState(false);

  const [customerName, setCustomerName] = useState(initialDraft.name);
  const [phone, setPhone] = useState(initialDraft.phone);
  const [district, setDistrict] = useState(initialDraft.district || 'ঢাকা');
  const [upazila, setUpazila] = useState(initialDraft.upazila);
  const [villageArea, setVillageArea] = useState(initialDraft.villageArea);
  const [fullAddress, setFullAddress] = useState(initialDraft.fullAddress);
  const structuredVariants = hasStructuredVariants(product);
  const [selectedSize, setSelectedSize] = useState(
    initialSize !== undefined ? initialSize : structuredVariants ? '' : product.size || ''
  );
  const [selectedColor, setSelectedColor] = useState(
    initialColor !== undefined ? initialColor : structuredVariants ? '' : product.color || ''
  );
  const [quantity, setQuantity] = useState(
    initialQuantity && initialQuantity >= 1 ? Math.min(100, Math.floor(initialQuantity)) : 1
  );
  const [customerNote, setCustomerNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdRequest, setCreatedRequest] = useState<OrderRequest | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        if (step === 'review') {
          setStep('form');
          setError('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, step, submitting]);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [step]);

  const builtAddress =
    fullAddress.trim() ||
    [villageArea.trim(), upazila.trim(), district.trim()].filter(Boolean).join(', ');

  const selectedVariantStock = structuredVariants
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;
  const isStockAvailable =
    product.inStock && (!structuredVariants || selectedVariantStock === null || selectedVariantStock > 0);
  const maxQty =
    structuredVariants && selectedVariantStock !== null
      ? Math.max(0, Math.min(100, selectedVariantStock))
      : 100;

  const selectedColorHex = useMemo(() => {
    if (!selectedColor) return '';
    if (structuredVariants) {
      const match = getColorsForSize(product, selectedSize).find((c) => c.color === selectedColor);
      return resolveColorSwatchHex(selectedColor, match?.colorHex);
    }
    return resolveColorSwatchHex(selectedColor);
  }, [product, selectedColor, selectedSize, structuredVariants]);

  const handleContinueReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (structuredVariants) {
      if (hasStructuredSizes(product) && !selectedSize) {
        setError('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
        return;
      }
      if (hasStructuredColors(product) && !selectedColor) {
        setError('অনুগ্রহ করে একটি রঙ নির্বাচন করুন।');
        return;
      }
      if (selectedVariantStock !== null && selectedVariantStock <= 0) {
        setError('দুঃখিত, নির্বাচিত সাইজ ও রঙটি বর্তমানে স্টক শেষ।');
        return;
      }
      if (selectedVariantStock !== null && quantity > selectedVariantStock) {
        setError(`দুঃখিত, এই ভ্যারিয়েন্টে মাত্র ${selectedVariantStock}টি স্টকে রয়েছে।`);
        return;
      }
    }
    if (!phone.trim()) {
      setError('মোবাইল নম্বর লিখুন।');
      return;
    }
    const parsedPhone = parseCustomerMobileNumber(phone);
    if (!parsedPhone.valid) {
      setError(parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।');
      return;
    }
    if (!customerName.trim()) {
      setError('আপনার পূর্ণ নাম লিখুন।');
      return;
    }
    if (!district.trim()) {
      setError('জেলা নির্বাচন করুন।');
      return;
    }
    if (!upazila.trim()) {
      setError('উপজেলা / থানা লিখুন।');
      return;
    }
    if (!villageArea.trim()) {
      setError('গ্রাম / এলাকা লিখুন।');
      return;
    }
    if (quantity < 1 || quantity > 100) {
      setError('পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।');
      return;
    }
    setStep('review');
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const req = await submitCustomerOrderRequest({
        product,
        customerName,
        customerPhone: phone,
        sessionPhone,
        district,
        upazila,
        villageArea,
        fullAddress: builtAddress,
        selectedSize,
        selectedColor,
        quantity,
        customerNote,
      });
      setCreatedRequest(req);
      setStep('success');
      onSubmitted(req);
    } catch (err) {
      console.error('Order request submission failed:', err);
      setError(
        formatOrderSubmissionError(err, 'অর্ডার রিকোয়েস্ট জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--theme-bg)] text-[var(--theme-text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label="অর্ডার রিকোয়েস্ট"
    >
      {/* Slim Full-Screen Header */}
      <header className="sticky top-0 z-20 h-14 shrink-0 bg-[var(--theme-card)] border-b border-[var(--theme-border)]">
        <div className="h-full max-w-xl mx-auto px-3 sm:px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              if (step === 'review') {
                setStep('form');
                setError('');
              } else {
                onClose();
              }
            }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg)] transition cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="পিছনে যান"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 text-center flex-1">
            <h1 className="text-sm font-bold text-[var(--theme-heading)] truncate leading-tight">
              {step === 'success'
                ? 'রিকোয়েস্ট সম্পন্ন'
                : step === 'form'
                  ? 'অর্ডার তথ্য'
                  : 'অর্ডার সামারি'}
            </h1>
            {step !== 'success' && (
              <div className="text-[11px] font-medium text-[var(--theme-text-secondary)] truncate leading-tight">
                চূড়ান্ত দাম দোকান থেকে জানানো হবে
              </div>
            )}
          </div>

          {step !== 'success' ? (
            <span className="font-mono-num text-xs font-bold text-[var(--theme-text-secondary)] tabular-nums shrink-0 w-9 text-right">
              {step === 'form' ? '1/2' : '2/2'}
            </span>
          ) : (
            <span className="w-9 shrink-0" aria-hidden="true" />
          )}
        </div>
        {step !== 'success' && (
          <div className="h-[2px] w-full bg-[var(--theme-border)] overflow-hidden">
            <div
              className="h-full bg-[var(--theme-btn-primary)] transition-transform duration-300 ease-out origin-left"
              style={{ transform: `scaleX(${step === 'form' ? 0.5 : 1})` }}
            />
          </div>
        )}
      </header>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto overscroll-contain">
        {step === 'success' && createdRequest ? (
          <div className="max-w-xl mx-auto px-4 py-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-full bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-mono-num font-bold text-[var(--theme-heading)]">
                রিকোয়েস্ট আইডি: {createdRequest.requestId}
              </div>
              <h2 className="text-lg font-bold text-[var(--theme-heading)]">
                আপনার অর্ডার রিকোয়েস্ট গ্রহণ করা হয়েছে।
              </h2>
              <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
                দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করে পাঠানো হবে।
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 text-xs space-y-1.5 text-left">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পণ্য</span>
                <span className="font-semibold text-[var(--theme-heading)] text-right">
                  {createdRequest.productName} ({createdRequest.productCode})
                </span>
              </div>
              {(createdRequest.selectedSize || createdRequest.selectedColor) && (
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">সাইজ / রঙ</span>
                  <span className="font-semibold text-[var(--theme-heading)] text-right">
                    {[createdRequest.selectedSize, createdRequest.selectedColor]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পরিমাণ</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)] tabular-nums">
                  {createdRequest.quantity}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">ঠিকানা</span>
                <span className="text-[var(--theme-heading)] text-right">
                  {createdRequest.deliveryAddress}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[48px] rounded-full bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-sm font-bold transition cursor-pointer"
            >
              ঠিক আছে
            </button>
          </div>
        ) : step === 'review' ? (
          <div className="max-w-xl mx-auto px-3.5 sm:px-4 py-3.5 sm:py-5 space-y-3.5 pb-8 animate-settings-in">
            {/* Compact Order Summary Card */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5 pb-2.5 border-b border-[var(--theme-border)]">
                <div className="w-12 h-12 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                  {product.imageDataUrl && !imageFailed ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-5 h-5 text-[var(--theme-text-muted)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold text-[var(--theme-heading)] leading-snug line-clamp-1">
                    {product.name}
                  </div>
                  <div className="text-[11px] text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono-num">Code: {product.code}</span>
                    {selectedSize && (
                      <span>
                        <span aria-hidden="true">· </span>Size: <strong className="text-[var(--theme-heading)]">{selectedSize}</strong>
                      </span>
                    )}
                    {selectedColor && (
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true">· </span>
                        <span
                          className="inline-block w-3 h-3 rounded-full ring-1 ring-inset ring-black/20 dark:ring-white/25"
                          style={{ backgroundColor: selectedColorHex }}
                          title={selectedColor}
                          aria-hidden="true"
                        />
                        <strong className="text-[var(--theme-heading)]">{selectedColor}</strong>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--theme-text-secondary)] tabular-nums">
                    Qty: <strong className="font-mono-num text-[var(--theme-heading)]">{quantity}</strong>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-[var(--theme-text-primary)]">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">নাম</span>
                  <span className="font-semibold text-right">{customerName.trim()}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">মোবাইল</span>
                  <span className="font-mono-num font-semibold">{phone.trim()}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">ঠিকানা</span>
                  <span className="text-right">{builtAddress}</span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[var(--theme-border)]">
                  <span className="text-[var(--theme-text-secondary)]">মূল্য</span>
                  <span className="font-bold text-[var(--theme-heading)]">আলোচনা সাপেক্ষে</span>
                </div>
              </div>
            </section>

            {/* Optional Note */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--theme-text-secondary)]">
                  কাস্টমার নোট (ঐচ্ছিক)
                </span>
                <textarea
                  rows={2}
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="ডেলিভারি বা দাম সংক্রান্ত কোনো নির্দেশনা"
                  className="w-full rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] p-2.5 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                />
              </label>

              {whatsAppUrl && (
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>আগে WhatsApp-এ দাম আলোচনা করে নিন</span>
                </a>
              )}
            </section>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2.5 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠানোর পর আপনার কনফার্মেশন ছাড়া চূড়ান্ত অর্ডার বা ইনভয়েস হবে না।
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-[var(--theme-btn-secondary)] to-[var(--theme-btn-secondary-hover)] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] shadow-[0_10px_22px_-8px_var(--theme-glow-accent)] disabled:opacity-55 disabled:shadow-none cursor-pointer"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'জমা হচ্ছে...' : 'রিকোয়েস্ট জমা দিন'}</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleContinueReview}
            noValidate
            className="max-w-xl mx-auto px-3.5 sm:px-4 py-3.5 sm:py-5 space-y-3.5 pb-8 animate-settings-in"
          >
            {/* Unified Product + Qty + Size/Color Card */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                  {product.imageDataUrl && !imageFailed ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Footprints className="w-6 h-6 text-[var(--theme-text-muted)]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm sm:text-[15px] font-bold text-[var(--theme-heading)] leading-snug line-clamp-2">
                      {product.name}
                    </h2>
                    {isStockAvailable ? (
                      <CheckCircle2
                        className="w-[18px] h-[18px] text-[#16A34A] dark:text-[#4ADE80] shrink-0 mt-0.5"
                        aria-label="In stock"
                      />
                    ) : (
                      <XCircle
                        className="w-[18px] h-[18px] text-[#DC2626] dark:text-[#F87171] shrink-0 mt-0.5"
                        aria-label="Out of stock"
                      />
                    )}
                  </div>

                  <div className="text-[11px] text-[var(--theme-text-secondary)] font-mono-num">
                    {product.code}
                  </div>

                  <div className="pt-0.5 flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--theme-text-secondary)] truncate">
                      আলোচনা সাপেক্ষে
                    </div>

                    <div className="inline-flex items-center rounded-full border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] h-8 shrink-0">
                      <button
                        type="button"
                        disabled={quantity <= 1}
                        onClick={() => {
                          setQuantity((prev) => Math.max(1, prev - 1));
                          if (error) setError('');
                        }}
                        className="w-8 h-full rounded-l-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-border)]/50 disabled:opacity-35 transition cursor-pointer disabled:cursor-not-allowed"
                        aria-label="কমান"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono-num text-xs font-bold text-[var(--theme-heading)] tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={maxQty > 0 ? quantity >= maxQty : true}
                        onClick={() => {
                          setQuantity((prev) => Math.min(Math.max(1, maxQty), prev + 1));
                          if (error) setError('');
                        }}
                        className="w-8 h-full rounded-r-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-border)]/50 disabled:opacity-35 transition cursor-pointer disabled:cursor-not-allowed"
                        aria-label="বাড়ান"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <CompactVariantRow
                product={product}
                selectedSize={selectedSize}
                selectedColor={selectedColor}
                quantity={quantity}
                onSelectSize={(size) => {
                  setSelectedSize(size);
                  if (error) setError('');
                }}
                onSelectColor={(color) => {
                  setSelectedColor(color);
                  if (error) setError('');
                }}
                onQuantityChange={setQuantity}
                enforceVariantStock={true}
              />
            </section>

            {/* Compact Customer Information */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5">
              <h2 className="text-xs font-bold text-[var(--theme-heading)]">
                কাস্টমার তথ্য
              </h2>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--theme-text-secondary)]">
                  মোবাইল নম্বর *
                </span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="01XXXXXXXXX"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] font-mono-num text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--theme-text-secondary)]">
                  পূর্ণ নাম *
                </span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="আপনার পূর্ণ নাম লিখুন"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </label>

              <div className="space-y-2 pt-0.5">
                <span className="block text-xs font-medium text-[var(--theme-text-secondary)]">
                  সম্পূর্ণ ডেলিভারি ঠিকানা *
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    required
                    value={district}
                    onChange={(e) => {
                      setDistrict(e.target.value);
                      if (error) setError('');
                    }}
                    aria-label="জেলা"
                    className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-[13px] text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    required
                    value={upazila}
                    onChange={(e) => {
                      setUpazila(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="উপজেলা / থানা *"
                    aria-label="উপজেলা / থানা"
                    className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                  />
                </div>

                <input
                  type="text"
                  required
                  value={villageArea}
                  onChange={(e) => {
                    setVillageArea(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="গ্রাম / এলাকা / বাজার *"
                  aria-label="গ্রাম / এলাকা / বাজার"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />

                <input
                  type="text"
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাসা / হোল্ডিং / রোড নং, ল্যান্ডমার্ক (ঐচ্ছিক)"
                  aria-label="বাসা / হোল্ডিং / রোড নং"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </div>
            </section>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[var(--theme-btn-secondary)] to-[var(--theme-btn-secondary-hover)] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] shadow-[0_10px_22px_-8px_var(--theme-glow-accent)] cursor-pointer"
            >
              <span>NEXT</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
