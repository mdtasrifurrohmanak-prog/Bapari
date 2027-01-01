import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Footprints,
  ShieldCheck,
  Star,
} from 'lucide-react';
import {
  buildProductReviewId,
  confirmOrderReceivedByCustomer,
  submitProductReview,
} from '../firebase/reviewStore';
import type { CustomerOrder, ProductReview } from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';

export interface ReviewableOrderProduct {
  productId: string;
  productCode: string;
  productName: string;
  productImageDataUrl: string;
}

interface DeliveryConfirmationAndReviewProps {
  order: CustomerOrder;
  customerPhone: string;
  existingReviews: ProductReview[];
  onOrderConfirmed: (orderId: string, confirmedAt: string) => void;
  onReviewSubmitted: (review: ProductReview) => void;
  extraProducts?: ReviewableOrderProduct[];
}

export const DeliveryConfirmationAndReview: React.FC<DeliveryConfirmationAndReviewProps> = ({
  order,
  customerPhone,
  existingReviews,
  onOrderConfirmed,
  onReviewSubmitted,
  extraProducts,
}) => {
  const reviewSectionRef = useRef<HTMLDivElement | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [justConfirmed, setJustConfirmed] = useState(false);

  // Local optimistic confirmed state so UI responds instantly after successful tx
  const [localConfirmedAt, setLocalConfirmedAt] = useState<string | null>(null);
  const isConfirmed = Boolean(order.customerConfirmedReceived || localConfirmedAt);
  const confirmedAtValue = order.customerConfirmedReceivedAt || localConfirmedAt || '';

  // Support 1 or multiple products per order cleanly
  const orderProducts = useMemo<ReviewableOrderProduct[]>(() => {
    const base: ReviewableOrderProduct[] = [
      {
        productId: order.productId,
        productCode: order.productCode,
        productName: order.productName,
        productImageDataUrl: order.productImageDataUrl,
      },
    ];
    if (!extraProducts || extraProducts.length === 0) return base;
    const seen = new Set<string>([order.productId]);
    for (const ep of extraProducts) {
      if (ep.productId && !seen.has(ep.productId)) {
        seen.add(ep.productId);
        base.push(ep);
      }
    }
    return base;
  }, [order.productId, order.productCode, order.productName, order.productImageDataUrl, extraProducts]);

  // Per-product form state keyed by productId
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [hoverRatings, setHoverRatings] = useState<Record<string, number>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [submittingByProduct, setSubmittingByProduct] = useState<Record<string, boolean>>({});
  const [reviewErrorByProduct, setReviewErrorByProduct] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const reviewByProductId = useMemo(() => {
    const map = new Map<string, ProductReview>();
    for (const r of existingReviews) {
      if (r.orderId === order.id) {
        map.set(r.productId, r);
      }
    }
    return map;
  }, [existingReviews, order.id]);

  // Scroll smoothly to Product Review right after customer confirms delivery
  useEffect(() => {
    if (justConfirmed && reviewSectionRef.current) {
      reviewSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const timer = window.setTimeout(() => setJustConfirmed(false), 1200);
      return () => window.clearTimeout(timer);
    }
  }, [justConfirmed]);

  const handleConfirmReceived = async () => {
    if (confirming || isConfirmed) return;
    setConfirming(true);
    setConfirmError('');
    try {
      const res = await confirmOrderReceivedByCustomer({
        order,
        customerPhone,
      });
      setLocalConfirmedAt(res.confirmedAt);
      onOrderConfirmed(order.id, res.confirmedAt);
      setJustConfirmed(true);
    } catch (err) {
      setConfirmError(
        err instanceof Error && err.message
          ? err.message
          : 'পণ্য গ্রহণ নিশ্চিত করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
      );
    } finally {
      setConfirming(false);
    }
  };

  const handleSubmitReview = async (prod: ReviewableOrderProduct) => {
    const pid = prod.productId;
    if (submittingByProduct[pid] || reviewByProductId.has(pid)) return;

    const rating = ratings[pid] || 0;
    const comment = (comments[pid] || '').trim();

    if (rating < 1 || rating > 5) {
      setReviewErrorByProduct((prev) => ({
        ...prev,
        [pid]: 'অনুগ্রহ করে ১ থেকে ৫ স্টার রেটিং নির্বাচন করুন।',
      }));
      return;
    }
    if (!comment) {
      setReviewErrorByProduct((prev) => ({
        ...prev,
        [pid]: 'অনুগ্রহ করে আপনার মতামত লিখুন।',
      }));
      return;
    }

    setSubmittingByProduct((prev) => ({ ...prev, [pid]: true }));
    setReviewErrorByProduct((prev) => ({ ...prev, [pid]: '' }));

    try {
      const saved = await submitProductReview({
        order: localConfirmedAt && !order.customerConfirmedReceived
          ? {
              ...order,
              customerConfirmedReceived: true,
              customerConfirmedReceivedAt: localConfirmedAt,
            }
          : order,
        productId: prod.productId,
        productCode: prod.productCode,
        productName: prod.productName,
        rating,
        comment,
        customerPhone,
      });
      onReviewSubmitted(saved);
      setComments((prev) => ({ ...prev, [pid]: '' }));
    } catch (err) {
      setReviewErrorByProduct((prev) => ({
        ...prev,
        [pid]:
          err instanceof Error && err.message
            ? err.message
            : 'রিভিউ জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      }));
    } finally {
      setSubmittingByProduct((prev) => ({ ...prev, [pid]: false }));
    }
  };

  return (
    <div className="space-y-3 pt-1">
      {/* 1. Delivery Confirmation Block */}
      <section
        aria-label="Delivery Confirmation"
        className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
          isConfirmed
            ? 'bg-[var(--theme-footer-bg)] border-[var(--theme-btn-primary-hover)] text-white'
            : 'bg-white border-[var(--theme-btn-secondary)]/25 text-[var(--theme-heading)] shadow-xs'
        }`}
      >
        {!isConfirmed ? (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h4 className="font-sans text-sm sm:text-base font-bold text-[var(--theme-heading)] leading-snug">
                  আপনি কি আপনার অর্ডারটি বুঝে পেয়েছেন?
                </h4>
                <p className="text-xs sm:text-[13px] text-[var(--theme-text-primary)] leading-relaxed">
                  পণ্যটি ভালোভাবে পরীক্ষা করে তারপর কনফার্ম করুন।
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-3.5 py-2.5 text-xs text-[var(--theme-heading)] leading-relaxed flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--theme-heading)] shrink-0 mt-0.5" />
              <span>
                <strong>বিশেষ নির্দেশনা:</strong> পণ্যে কোনো ধরনের সমস্যা থাকলে পণ্য গ্রহণের ২৪ ঘণ্টার মধ্যে আমাদের বিদ্যমান রিটার্ন সিস্টেমের মাধ্যমে আবেদন করুন।
              </span>
            </div>

            {confirmError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {confirmError}
              </div>
            )}

            <button
              type="button"
              disabled={confirming}
              onClick={handleConfirmReceived}
              className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-footer-bg)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-[var(--theme-badge)] shrink-0" />
              <span>{confirming ? 'নিশ্চিত হচ্ছে...' : 'Confirm Received'}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--theme-btn-secondary)] border border-[var(--theme-btn-secondary)]/60 text-white flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs sm:text-sm font-bold text-white tracking-[0.01em]">
                  Received by Customer
                </div>
                <p className="text-[11.5px] text-[var(--theme-accent-soft)]">
                  আপনি পণ্যটি বুঝে পাওয়ার বিষয়টি নিশ্চিত করেছেন।
                </p>
              </div>
            </div>
            {confirmedAtValue && (
              <div className="text-[11px] text-[var(--theme-border-strong)] inline-flex items-center gap-1.5 tabular-nums pl-12 sm:pl-0 shrink-0">
                <Clock className="w-3.5 h-3.5 text-[var(--theme-badge)] shrink-0" />
                <span>{formatBanglaTimestamp(confirmedAtValue)}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Product Review Section (shown right after Customer confirms receipt; optional) */}
      {isConfirmed && (
        <section
          ref={reviewSectionRef}
          aria-label="Product Review"
          className="rounded-2xl bg-white border border-[var(--theme-border)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--theme-bg-soft)]">
            <div className="space-y-0.5">
              <h4 className="font-sans text-sm sm:text-base font-bold text-[var(--theme-heading)]">
                আপনার কেনা পণ্যের রিভিউ দিন।
              </h4>
              <p className="text-[11.5px] text-[var(--theme-text-secondary)]">
                অর্ডার আইডি: <span className="font-mono-num font-bold text-[var(--theme-heading)]">{order.orderNumber}</span>
                {' · '}
                <span>মতামত দেওয়া সম্পূর্ণ ঐচ্ছিক</span>
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {orderProducts.map((prod) => {
              const savedReview = reviewByProductId.get(prod.productId);
              const currentRating = hoverRatings[prod.productId] || ratings[prod.productId] || 0;
              const selectedRating = ratings[prod.productId] || 0;
              const commentText = comments[prod.productId] || '';
              const isBusy = Boolean(submittingByProduct[prod.productId]);
              const errMsg = reviewErrorByProduct[prod.productId];
              const reviewKey = buildProductReviewId(order.id, prod.productId);

              return (
                <div
                  key={reviewKey}
                  className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 sm:p-4 space-y-3"
                >
                  {/* Product Header */}
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                      {prod.productImageDataUrl && !failedImages[prod.productId] ? (
                        <img
                          src={prod.productImageDataUrl}
                          alt={prod.productName}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [prod.productId]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Footprints className="w-5 h-5 text-[var(--theme-text-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] truncate">
                        {prod.productName}
                      </div>
                      <div className="text-[11px] text-[var(--theme-text-secondary)] font-mono-num">
                        {order.orderNumber}
                        {prod.productCode ? ` · ${prod.productCode}` : ''}
                      </div>
                    </div>
                  </div>

                  {savedReview ? (
                    <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1" aria-label={`${savedReview.rating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-4 h-4 ${
                                star <= savedReview.rating
                                  ? 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'
                                  : 'text-[var(--theme-border-strong)]'
                              }`}
                            />
                          ))}
                          <span className="ml-1 text-xs font-bold text-[var(--theme-success)]">
                            রিভিউ জমা হয়েছে
                          </span>
                        </div>
                        {savedReview.createdAt && (
                          <span className="text-[10.5px] text-[#047857] tabular-nums">
                            {formatBanglaTimestamp(savedReview.createdAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--theme-heading)] leading-relaxed whitespace-pre-wrap break-words">
                        {savedReview.comment}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* 1-5 Star Rating */}
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-[var(--theme-heading)]">
                          রেটিং নির্বাচন করুন (১–৫ স্টার)
                        </div>
                        <div
                          className="flex items-center gap-1.5"
                          onMouseLeave={() =>
                            setHoverRatings((prev) => ({ ...prev, [prod.productId]: 0 }))
                          }
                        >
                          {[1, 2, 3, 4, 5].map((star) => {
                            const active = star <= currentRating;
                            return (
                              <button
                                key={star}
                                type="button"
                                aria-label={`${star} স্টার রেটিং দিন`}
                                aria-pressed={selectedRating === star}
                                onMouseEnter={() =>
                                  setHoverRatings((prev) => ({ ...prev, [prod.productId]: star }))
                                }
                                onClick={() => {
                                  setRatings((prev) => ({ ...prev, [prod.productId]: star }));
                                  setReviewErrorByProduct((prev) => ({
                                    ...prev,
                                    [prod.productId]: '',
                                  }));
                                }}
                                className="p-1.5 rounded-lg hover:bg-white transition focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                              >
                                <Star
                                  className={`w-6 h-6 transition-colors ${
                                    active
                                      ? 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'
                                      : 'text-[var(--theme-text-muted)]'
                                  }`}
                                />
                              </button>
                            );
                          })}
                          {selectedRating > 0 && (
                            <span className="ml-1 text-xs font-bold text-[var(--theme-heading)] font-mono-num">
                              {selectedRating}/5
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Review Text Box */}
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[var(--theme-heading)]">
                          আপনার মতামত লিখুন
                        </span>
                        <textarea
                          rows={3}
                          maxLength={1000}
                          value={commentText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setComments((prev) => ({ ...prev, [prod.productId]: val }));
                            if (errMsg) {
                              setReviewErrorByProduct((prev) => ({
                                ...prev,
                                [prod.productId]: '',
                              }));
                            }
                          }}
                          placeholder="আপনার মতামত লিখুন..."
                          className="w-full rounded-xl border border-[var(--theme-border-strong)] bg-white px-3.5 py-2.5 text-xs sm:text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                        />
                        <div className="text-right text-[10.5px] text-[var(--theme-text-secondary)] tabular-nums">
                          {commentText.length}/1000
                        </div>
                      </label>

                      {errMsg && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                          {errMsg}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSubmitReview(prod)}
                        className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[var(--theme-footer-bg)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <Star className="w-4 h-4 text-[var(--theme-badge)] shrink-0" />
                        <span>{isBusy ? 'জমা হচ্ছে...' : 'রিভিউ জমা দিন'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
