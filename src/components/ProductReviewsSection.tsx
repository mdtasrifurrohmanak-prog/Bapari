import { Camera, ShieldCheck, Star, X } from 'lucide-react';
import { useState } from 'react';
import { submitOrUpdateProductReview } from '../firebase/commerceStore';
import type { CustomerOrder, ProductReview } from '../types/business';

export function computeProductRatingSummary(reviews: ProductReview[], productId: string): {
  average: number;
  count: number;
  productReviews: ProductReview[];
} {
  const productReviews = reviews.filter((r) => r.productId === productId && !r.hidden);
  if (productReviews.length === 0) {
    return { average: 0, count: 0, productReviews: [] };
  }
  const sum = productReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
  return {
    average: Math.round((sum / productReviews.length) * 10) / 10,
    count: productReviews.length,
    productReviews,
  };
}

export function ProductRatingBadge({
  reviews,
  productId,
}: {
  reviews: ProductReview[];
  productId: string;
}) {
  const { average, count } = computeProductRatingSummary(reviews, productId);
  if (count === 0) return null;
  return (
    <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
      <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
      <span>{average.toFixed(1)}</span>
      <span className="text-slate-500">({count})</span>
    </div>
  );
}

export function ProductReviewsSection({
  productId,
  reviews,
}: {
  productId: string;
  reviews: ProductReview[];
}) {
  const { average, count, productReviews } = computeProductRatingSummary(reviews, productId);

  return (
    <div className="mt-4 border-t border-slate-200 pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[#0F2F24]">কাস্টমার রিভিউ ও রেটিং</h4>
        {count > 0 ? (
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
            <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
            <span>{average.toFixed(1)} / 5.0</span>
            <span className="font-normal text-slate-500">({count}টি রিভিউ)</span>
          </div>
        ) : (
          <span className="text-xs text-slate-500">এখনো কোনো রিভিউ নেই</span>
        )}
      </div>

      {productReviews.length > 0 && (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {productReviews.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-slate-900">{r.customerName}</span>
                  {r.verifiedPurchase && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      <ShieldCheck className="h-3 w-3" /> Verified Purchase
                    </span>
                  )}
                </div>
                <span className="text-amber-500 font-bold">
                  {'★'.repeat(r.rating)}{'☆'.repeat(Math.max(0, 5 - r.rating))}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">{r.comment}</p>
              {r.photoDataUrl && (
                <img
                  src={r.photoDataUrl}
                  alt="Customer review"
                  className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
                />
              )}
              <p className="text-[10px] text-slate-400">
                {new Date(r.updatedAt || r.createdAt).toLocaleDateString('bn-BD')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function compressReviewImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('সঠিক ছবি নির্বাচন করুন।'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ছবি প্রসেস করা যায়নি।'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        if (dataUrl.length > 350000) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ReviewOrderModal({
  order,
  existingReview,
  customerPhone,
  customerUid,
  onClose,
  onSaved,
}: {
  order: CustomerOrder;
  existingReview?: ProductReview;
  customerPhone: string;
  customerUid?: string;
  onClose: () => void;
  onSaved: (review: ProductReview) => void;
}) {
  const [rating, setRating] = useState(existingReview?.rating ?? 5);
  const [comment, setComment] = useState(existingReview?.comment ?? '');
  const [photoDataUrl, setPhotoDataUrl] = useState(existingReview?.photoDataUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressReviewImage(file);
      if (compressed.length > 370000) {
        setError('ছবিটি অনেক বড়। ছোট একটি ছবি নির্বাচন করুন।');
        return;
      }
      setPhotoDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const saved = await submitOrUpdateProductReview({
        order,
        customerPhone,
        customerUid,
        rating,
        comment,
        photoDataUrl: photoDataUrl || undefined,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রিভিউ জমা দেওয়া যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0F2F24]">
              {existingReview ? 'আপনার রিভিউ সম্পাদনা করুন' : 'পণ্যটির রিভিউ ও রেটিং দিন'}
            </h3>
            <p className="text-xs text-slate-600">{order.productName} ({order.orderNumber})</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-700">স্টার রেটিং</label>
            <div className="mt-1.5 flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRating(s)}
                  className="p-1 transition hover:scale-110"
                >
                  <Star
                    className={`h-7 w-7 ${
                      s <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-bold text-amber-700">{rating}/5</span>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">আপনার মতামত</label>
            <textarea
              required
              rows={3}
              maxLength={800}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="পণ্যের মান, সাইজ, ডেলিভারি অভিজ্ঞতা সম্পর্কে লিখুন..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0F2F24] focus:outline-none"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
              <Camera className="h-4 w-4" />
              <span>{photoDataUrl ? 'অন্য ছবি যুক্ত করুন' : 'পণ্যের ছবি যুক্ত করুন (ঐচ্ছিক)'}</span>
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </label>
            {photoDataUrl && (
              <div className="mt-2 relative inline-block">
                <img
                  src={photoDataUrl}
                  alt="Preview"
                  className="h-20 w-20 rounded-lg object-cover border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl('')}
                  className="absolute -right-2 -top-2 rounded-full bg-rose-600 p-0.5 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#0F2F24] px-4 py-2 text-xs font-bold text-white hover:bg-[#174636] disabled:opacity-60"
            >
              {busy ? 'জমা হচ্ছে...' : existingReview ? 'আপডেট করুন' : 'রিভিউ জমা দিন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
