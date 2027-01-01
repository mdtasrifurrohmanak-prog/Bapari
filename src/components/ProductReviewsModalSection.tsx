import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Star } from 'lucide-react';
import { fetchReviewsByProductId } from '../firebase/reviewStore';
import type { ProductReview } from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';

interface ProductReviewsModalSectionProps {
  productId: string;
}

export const ProductReviewsModalSection: React.FC<ProductReviewsModalSectionProps> = ({
  productId,
}) => {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchReviewsByProductId(productId)
      .then((list) => {
        if (active) {
          setReviews(list);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setError('রিভিউ লোড করা যায়নি।');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [productId]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  return (
    <section className="pt-3 border-t border-[var(--theme-border)] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-[var(--theme-heading)]">কাস্টমার রিভিউ</div>
        {!loading && reviews.length > 0 && (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--theme-heading)] tabular-nums">
            <Star className="w-3.5 h-3.5 fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]" />
            <span>{avgRating.toFixed(1)}</span>
            <span className="text-[var(--theme-text-secondary)] font-normal">({reviews.length}টি রিভিউ)</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="text-xs text-[var(--theme-text-secondary)] py-2">রিভিউ লোড হচ্ছে...</div>
      ) : error ? (
        <div className="text-xs text-rose-700 py-1">{error}</div>
      ) : reviews.length === 0 ? (
        <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-3.5 py-3 text-xs text-[var(--theme-text-secondary)]">
          এখনও কোনো রিভিউ দেওয়া হয়নি।
        </div>
      ) : (
        <div className="space-y-2.5 max-h-60 overflow-y-auto pr-0.5">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-[var(--theme-heading)] truncate">
                    {rev.customerName}
                  </span>
                  {rev.verifiedPurchase && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[var(--theme-heading)]">
                      <CheckCircle2 className="w-3 h-3 text-[var(--theme-success)]" />
                      <span>Verified</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0" aria-label={`${rev.rating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-3.5 h-3.5 ${
                        star <= rev.rating
                          ? 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'
                          : 'text-[var(--theme-border-strong)]'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <p className="text-xs text-[var(--theme-text-primary)] leading-relaxed whitespace-pre-wrap break-words">
                {rev.comment}
              </p>
              {rev.createdAt && (
                <div className="text-[10.5px] text-[var(--theme-text-secondary)] tabular-nums">
                  {formatBanglaTimestamp(rev.createdAt)}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
