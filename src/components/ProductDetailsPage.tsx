import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Heart,
  Maximize2,
  Phone,
  ShoppingBag,
  ShoppingCart,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fetchProductGalleryImages } from '../firebase/productGalleryStore';
import { fetchReviewsByProductId, submitProductReview } from '../firebase/reviewStore';
import type { CustomerOrder, CustomerProduct, ProductReview } from '../types/business';
import { inferMainCategory } from '../utils/categories';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import { resolveDisplayPricing } from '../utils/productPricing';
import {
  getColorsForSize,
  getOrderedColors,
  getOrderedSizes,
  getTotalStockForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  isLightSwatchHex,
  resolveColorSwatchHex,
} from '../utils/variants';

export interface ProductOrderSelection {
  selectedSize: string;
  selectedColor: string;
  quantity: number;
}

interface ProductDetailsPageProps {
  product: CustomerProduct;
  allProducts: CustomerProduct[];
  orders: CustomerOrder[];
  customerPhone: string;
  isGuestCustomer: boolean;
  wishlistIds: string[];
  failedImages: Record<string, boolean>;
  onImageError: (productId: string) => void;
  mainImageFailed?: boolean;
  shopPhone: string;
  shopTelHref: string;
  whatsAppUrl: string | null;
  onClose: () => void;
  onSelectProduct: (product: CustomerProduct) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (params: {
    product: CustomerProduct;
    selectedSize: string;
    selectedColor: string;
    quantity: number;
  }) => Promise<void> | void;
  onOrder: (product: CustomerProduct, selection: ProductOrderSelection) => void;
  onTrackInquiry?: (channel: 'call' | 'whatsapp') => void;
}

interface GallerySlide {
  key: string;
  src: string;
  label: string;
}

const WhatsAppGlyph: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2a9.9 9.9 0 0 0-8.49 15l-1.32 4.82 4.94-1.3A9.9 9.9 0 1 0 12.04 2Zm5.8 14.07c-.24.68-1.4 1.3-1.93 1.36-.5.05-1.12.07-1.81-.15-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.02-2.41.27-.29.59-.36.79-.36h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.29.49-.15.17-.31.38-.44.51-.15.15-.3.31-.13.6.17.29.76 1.25 1.63 2.02 1.12 1 2.07 1.31 2.36 1.46.29.15.46.12.63-.07.17-.2.73-.85.93-1.14.2-.29.39-.24.66-.15.27.1 1.71.81 2 .95.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
  </svg>
);

function formatCompactCount(count: number): string {
  if (count >= 1000) {
    const k = Math.floor(count / 100) / 10;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k+`;
  }
  return String(count);
}

/**
 * In-page Luxury Product Details Page for BAPARI SHOP.
 * Renders directly beneath the sticky storefront Header so all navigation, search,
 * cart, wishlist, and profile actions remain immediately accessible while scrolling.
 */
export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({
  product,
  allProducts,
  orders,
  customerPhone,
  isGuestCustomer,
  wishlistIds,
  failedImages,
  onImageError,
  mainImageFailed = false,
  shopPhone,
  shopTelHref,
  whatsAppUrl,
  onClose,
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
  onOrder,
  onTrackInquiry,
}) => {
  // --- Gallery State ---
  const [additionalImages, setAdditionalImages] = useState<Array<{ id: string; imageDataUrl: string }>>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  // --- Inline Reviews Section Ref & State ---
  const reviewsSectionRef = useRef<HTMLElement | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState('');

  // --- Verified Customer Review Form State ---
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSubmitError, setReviewSubmitError] = useState('');
  const [reviewSubmittedNotice, setReviewSubmittedNotice] = useState('');

  // --- Cart Button State ---
  const [addingToCart, setAddingToCart] = useState(false);

  // --- Variant Selection State ---
  const structured = hasStructuredVariants(product);
  const trackSizes = structured ? hasStructuredSizes(product) : false;
  const trackColors = structured ? hasStructuredColors(product) : false;

  const sizeOptions = useMemo<string[]>(() => {
    if (structured) return getOrderedSizes(product);
    if (!product.size) return [];
    return product.size
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
  }, [product, structured]);

  const allColorOptions = useMemo<string[]>(() => {
    if (structured) return getOrderedColors(product);
    if (!product.color) return [];
    return product.color
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 12);
  }, [product, structured]);

  const [selectedSize, setSelectedSize] = useState<string>(() => {
    if (structured && hasStructuredSizes(product)) {
      const ordered = getOrderedSizes(product);
      return ordered.find((s) => getTotalStockForSize(product, s) > 0) ?? ordered[0] ?? '';
    }
    return sizeOptions[0] ?? '';
  });

  const [selectedColor, setSelectedColor] = useState<string>(() => {
    if (structured && hasStructuredColors(product)) {
      const initSize = hasStructuredSizes(product)
        ? (() => {
            const ordered = getOrderedSizes(product);
            return ordered.find((s) => getTotalStockForSize(product, s) > 0) ?? ordered[0] ?? '';
          })()
        : '';
      const colorsForInit = getColorsForSize(product, initSize);
      return colorsForInit.find((c) => c.stock > 0)?.color ?? '';
    }
    return allColorOptions[0] ?? '';
  });

  const [variantWarning, setVariantWarning] = useState('');

  // Reset per-product state cleanly when switching products
  useEffect(() => {
    setActiveIndex(0);
    setLightboxOpen(false);
    setZoomed(false);
    setVariantWarning('');
    setAdditionalImages([]);
    setReviewRating(5);
    setReviewComment('');
    setReviewSubmitError('');
    setReviewSubmittedNotice('');

    if (structured) {
      const nextSize = trackSizes
        ? sizeOptions.find((s) => getTotalStockForSize(product, s) > 0) ?? sizeOptions[0] ?? ''
        : '';
      setSelectedSize(nextSize);
      if (trackColors) {
        const nextColors = getColorsForSize(product, nextSize);
        setSelectedColor(nextColors.find((c) => c.stock > 0)?.color ?? '');
      } else {
        setSelectedColor('');
      }
    } else {
      setSelectedSize(sizeOptions[0] ?? '');
      setSelectedColor(allColorOptions[0] ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Fetch additional gallery images lazily
  useEffect(() => {
    let cancelled = false;
    if (product.additionalImageCount === 0) return;
    void fetchProductGalleryImages(product.id)
      .then((imgs) => {
        if (!cancelled) {
          setAdditionalImages(imgs.map((it) => ({ id: it.id, imageDataUrl: it.imageDataUrl })));
        }
      })
      .catch(() => {
        // Non-fatal: keep main image visible
      });
    return () => {
      cancelled = true;
    };
  }, [product.id, product.additionalImageCount]);

  // Fetch real customer reviews from Firestore
  useEffect(() => {
    let cancelled = false;
    setLoadingReviews(true);
    setReviewsError('');
    void fetchReviewsByProductId(product.id)
      .then((list) => {
        if (!cancelled) {
          setReviews(list);
          setLoadingReviews(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReviewsError('রিভিউ লোড করা যায়নি।');
          setLoadingReviews(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [product.id]);

  const slides: GallerySlide[] = useMemo(() => {
    const list: GallerySlide[] = [];
    if (product.imageDataUrl && !mainImageFailed && !failedSrcs[product.imageDataUrl]) {
      list.push({
        key: 'main',
        src: product.imageDataUrl,
        label: product.name,
      });
    }
    additionalImages.forEach((img, idx) => {
      if (img.imageDataUrl && !failedSrcs[img.imageDataUrl]) {
        list.push({
          key: img.id,
          src: img.imageDataUrl,
          label: `${product.name} — ${idx + 2}`,
        });
      }
    });
    return list;
  }, [product.imageDataUrl, product.name, mainImageFailed, additionalImages, failedSrcs]);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;
  const activeSlide = slides[safeIndex];

  const goPrev = useCallback(() => {
    if (slides.length <= 1) return;
    setZoomed(false);
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const goNext = useCallback(() => {
    if (slides.length <= 1) return;
    setZoomed(false);
    setActiveIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  // Keyboard navigation when lightbox is open or user presses Left/Right
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lightboxOpen) {
        setLightboxOpen(false);
        setZoomed(false);
      } else if (lightboxOpen && e.key === 'ArrowLeft') {
        goPrev();
      } else if (lightboxOpen && e.key === 'ArrowRight') {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, goPrev, goNext]);

  // Live color swatches derived from currently selected size
  const colorSwatches = useMemo<
    Array<{ color: string; colorHex: string; stock: number; available: boolean }>
  >(() => {
    if (structured) {
      const list = getColorsForSize(product, selectedSize);
      return list.map((item) => ({
        color: item.color,
        colorHex: item.colorHex,
        stock: item.stock,
        available: item.stock > 0,
      }));
    }
    return allColorOptions.map((color) => ({
      color,
      colorHex: resolveColorSwatchHex(color),
      stock: product.inStock ? 99 : 0,
      available: product.inStock,
    }));
  }, [structured, product, selectedSize, allColorOptions]);

  const handleSelectSize = (size: string) => {
    setVariantWarning('');
    if (structured && getTotalStockForSize(product, size) <= 0) return;
    setSelectedSize(size);
    if (structured && trackColors) {
      const nextColors = getColorsForSize(product, size);
      const stillValid = nextColors.find((c) => c.color === selectedColor && c.stock > 0);
      if (!stillValid) {
        const firstAvailable = nextColors.find((c) => c.stock > 0);
        setSelectedColor(firstAvailable ? firstAvailable.color : '');
      }
    }
  };

  const handleSelectColor = (color: string, available: boolean) => {
    if (!available) return;
    setVariantWarning('');
    setSelectedColor(color);
  };

  const selectedVariantStock = structured
    ? getVariantStock(product, selectedSize, selectedColor)
    : product.inStock
      ? 99
      : 0;

  const isSelectedAvailable = structured
    ? (!trackSizes || Boolean(selectedSize)) &&
      (!trackColors || Boolean(selectedColor)) &&
      selectedVariantStock !== null &&
      selectedVariantStock > 0
    : product.inStock;

  const showVariantRow = sizeOptions.length > 0 || colorSwatches.length > 0;
  const pricing = resolveDisplayPricing(product);
  const isWishlisted = wishlistIds.includes(product.id);

  // Short & Long Description with seamless fallback for legacy products
  const shortDesc = (product.shortDescription?.trim() || product.description?.trim() || '');
  const longDesc = product.longDescription?.trim() || '';

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

  // Verified delivered & confirmed orders eligible to review this product
  const deliveredConfirmedOrders = useMemo(() => {
    if (isGuestCustomer || !customerPhone) return [];
    return orders.filter(
      (o) =>
        o.productId === product.id &&
        o.customerPhone === customerPhone &&
        o.status === 'DELIVERED' &&
        Boolean(o.customerConfirmedReceived)
    );
  }, [orders, product.id, customerPhone, isGuestCustomer]);

  const unreviewedEligibleOrder = useMemo(() => {
    const reviewedOrderIds = new Set(reviews.map((r) => r.orderId));
    return deliveredConfirmedOrders.find((o) => !reviewedOrderIds.has(o.id)) ?? null;
  }, [deliveredConfirmedOrders, reviews]);

  const hasAlreadyReviewed =
    deliveredConfirmedOrders.length > 0 && !unreviewedEligibleOrder;

  // Related / More Products grid: same category first, then all other categories, deduplicated
  const moreProducts = useMemo(() => {
    const currentMain = inferMainCategory(product);
    const currentSub = (product.category || '').trim().toLowerCase();
    const seen = new Set<string>([product.id]);
    const sameCategory: CustomerProduct[] = [];
    const otherCategories: CustomerProduct[] = [];

    for (const p of allProducts) {
      if (!p || !p.id || seen.has(p.id)) continue;
      seen.add(p.id);
      const pMain = inferMainCategory(p);
      const pSub = (p.category || '').trim().toLowerCase();
      if (pMain === currentMain || (currentSub && pSub === currentSub)) {
        sameCategory.push(p);
      } else {
        otherCategories.push(p);
      }
    }

    // Prioritize exact subcategory match inside same-category group
    sameCategory.sort((a, b) => {
      const aSubMatch = (a.category || '').trim().toLowerCase() === currentSub ? 0 : 1;
      const bSubMatch = (b.category || '').trim().toLowerCase() === currentSub ? 0 : 1;
      return aSubMatch - bSubMatch;
    });

    return [...sameCategory, ...otherCategories];
  }, [allProducts, product]);

  const scrollToReviews = () => {
    reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || slides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 38) {
      if (delta < 0) goNext();
      else goPrev();
    }
  };

  const validateSelection = (): boolean => {
    if (structured) {
      if (trackSizes && !selectedSize) {
        setVariantWarning('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
        return false;
      }
      if (trackColors && !selectedColor) {
        setVariantWarning('নির্বাচিত সাইজের জন্য একটি উপলব্ধ রঙ নির্বাচন করুন।');
        return false;
      }
      if (selectedVariantStock !== null && selectedVariantStock <= 0) {
        setVariantWarning('নির্বাচিত ভ্যারিয়েন্টটি বর্তমানে স্টক শেষ।');
        return false;
      }
    }
    if (!product.inStock) return false;
    setVariantWarning('');
    return true;
  };

  const handleAddToCartClick = async () => {
    if (!validateSelection() || addingToCart) return;
    setAddingToCart(true);
    try {
      await onAddToCart({
        product,
        selectedSize,
        selectedColor,
        quantity: 1,
      });
    } finally {
      setAddingToCart(false);
    }
  };

  const handleOrderClick = () => {
    if (!validateSelection()) return;
    onOrder(product, {
      selectedSize,
      selectedColor,
      quantity: 1,
    });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unreviewedEligibleOrder || submittingReview) return;
    setReviewSubmitError('');
    setReviewSubmittedNotice('');
    if (!reviewComment.trim()) {
      setReviewSubmitError('অনুগ্রহ করে আপনার মতামত লিখুন।');
      return;
    }
    setSubmittingReview(true);
    try {
      const saved = await submitProductReview({
        order: unreviewedEligibleOrder,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        rating: reviewRating,
        comment: reviewComment.trim(),
        customerPhone,
      });
      setReviews((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      setReviewComment('');
      setReviewRating(5);
      setReviewSubmittedNotice('আপনার মূল্যবান রিভিউয়ের জন্য ধন্যবাদ!');
    } catch (err) {
      setReviewSubmitError(
        err instanceof Error ? err.message : 'রিভিউ জমা দেওয়া যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const actionDisabled = !product.inStock || (structured && !isSelectedAvailable);

  return (
    <div className="animate-settings-in pb-8 text-[var(--theme-text-primary)]">
      {/* Subtle Top Back Bar (lives cleanly below the Sticky Storefront Header) */}
      <div className="flex items-center justify-between gap-3 pb-3 mb-1">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-[var(--theme-card)] border border-[var(--theme-border)] text-xs font-semibold text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>ফিরে যান</span>
        </button>

        <span className="text-xs font-medium text-[var(--theme-text-secondary)] truncate max-w-[60%]">
          {product.category}
          <span aria-hidden="true" className="mx-1.5 opacity-60">·</span>
          <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
            {product.code}
          </span>
        </span>
      </div>

      {/* Main Above-the-Fold Luxury Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] gap-6 lg:gap-10 lg:items-start">
        {/* 1. IMAGE GALLERY WITH BOTTOM-RIGHT WISHLIST HEART */}
        <section className="space-y-3 min-w-0">
          <div className="relative -mx-4 sm:mx-0">
            {slides.length === 0 ? (
              <div className="w-full aspect-[4/5] sm:aspect-square lg:aspect-[4/5] sm:rounded-2xl bg-[var(--theme-bg-soft)] flex flex-col items-center justify-center gap-2 text-[var(--theme-text-muted)]">
                <Footprints className="w-14 h-14" />
                <span className="text-xs font-medium text-[var(--theme-text-secondary)]">
                  {product.name}
                </span>
              </div>
            ) : (
              <div
                className="relative w-full aspect-[4/5] sm:aspect-square lg:aspect-[4/5] sm:rounded-2xl bg-[var(--theme-bg-soft)] overflow-hidden select-none group border-y sm:border border-[var(--theme-border)]"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
              >
                {/* Sliding Image Track */}
                <div
                  className="flex h-full w-full transition-transform duration-300 ease-out"
                  style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
                >
                  {slides.map((slide) => (
                    <div
                      key={slide.key}
                      className="w-full h-full shrink-0 flex items-center justify-center bg-[var(--theme-bg-soft)]"
                    >
                      <img
                        src={slide.src}
                        alt={slide.label}
                        referrerPolicy="no-referrer"
                        onClick={() => {
                          setZoomed(false);
                          setLightboxOpen(true);
                        }}
                        onError={() =>
                          setFailedSrcs((prev) => ({ ...prev, [slide.src]: true }))
                        }
                        className="w-full h-full object-cover cursor-zoom-in"
                      />
                    </div>
                  ))}
                </div>

                {/* Premium Animated Discount Badge (top-left — hidden when no discount) */}
                {pricing.hasDiscount && pricing.badgeLabel && (
                  <div
                    key={product.id}
                    className="animate-discount-badge absolute top-3 left-3 z-10 pointer-events-none select-none inline-flex items-center px-3 py-1 rounded-full bg-gradient-to-br from-[#E6531B] via-[#D84315] to-[#A93212] border border-white/25 text-white text-[11px] sm:text-xs font-mono-num font-bold tracking-[0.03em] shadow-[0_8px_20px_-6px_rgba(200,75,49,0.7)]"
                  >
                    {pricing.badgeLabel}
                  </div>
                )}

                {/* Top-Right Fullscreen Zoom Icon */}
                <button
                  type="button"
                  onClick={() => {
                    setZoomed(false);
                    setLightboxOpen(true);
                  }}
                  aria-label="বড় করে দেখুন"
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[var(--theme-card)]/90 backdrop-blur-xs border border-[var(--theme-border)] text-[var(--theme-heading)] hover:bg-[var(--theme-card)] flex items-center justify-center shadow-sm transition cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                {/* Bottom-Left Slide Counter (multi-image only) */}
                {slides.length > 1 && (
                  <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-mono-num font-semibold backdrop-blur-xs pointer-events-none">
                    {safeIndex + 1} / {slides.length}
                  </div>
                )}

                {/* Bottom-Right Wishlist Heart Icon */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWishlist(product.id);
                  }}
                  aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                  aria-pressed={isWishlisted}
                  className={`absolute bottom-3 right-3 w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-xs shadow-sm transition-all duration-150 active:scale-90 cursor-pointer ${
                    isWishlisted
                      ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-[var(--theme-on-dark-accent)]'
                      : 'bg-[var(--theme-card)]/92 border-[var(--theme-border)] text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)]'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 transition-transform ${
                      isWishlisted ? 'fill-[var(--theme-on-dark-accent)] scale-105' : ''
                    }`}
                  />
                </button>

                {/* Navigation Arrows (multi-image only) */}
                {slides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="আগের ছবি"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[var(--theme-card)]/85 hover:bg-[var(--theme-card)] text-[var(--theme-heading)] flex items-center justify-center shadow-md backdrop-blur-xs transition opacity-90 lg:opacity-0 lg:group-hover:opacity-100 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="পরের ছবি"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[var(--theme-card)]/85 hover:bg-[var(--theme-card)] text-[var(--theme-heading)] flex items-center justify-center shadow-md backdrop-blur-xs transition opacity-90 lg:opacity-0 lg:group-hover:opacity-100 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Single-image fallback Wishlist Heart when no slides exist */}
            {slides.length === 0 && (
              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-label={isWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                aria-pressed={isWishlisted}
                className={`absolute bottom-3 right-3 w-9 h-9 rounded-full flex items-center justify-center border shadow-sm transition cursor-pointer ${
                  isWishlisted
                    ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-[var(--theme-on-dark-accent)]'
                    : 'bg-[var(--theme-card)] border-[var(--theme-border)] text-[var(--theme-heading)]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${isWishlisted ? 'fill-[var(--theme-on-dark-accent)]' : ''}`}
                />
              </button>
            )}
          </div>

          {/* Thumbnail Gallery (only when multiple images exist) */}
          {slides.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {slides.map((slide, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={slide.key}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={slide.label}
                    aria-current={active ? 'true' : undefined}
                    className={`relative w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-xl overflow-hidden shrink-0 transition-all duration-150 cursor-pointer ${
                      active
                        ? 'ring-2 ring-[var(--theme-btn-primary)] ring-offset-2 ring-offset-[var(--theme-bg)] opacity-100'
                        : 'opacity-65 hover:opacity-100 border border-[var(--theme-border)]'
                    }`}
                  >
                    <img
                      src={slide.src}
                      alt={slide.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. PRODUCT INFORMATION, VARIANT SELECTOR, PRICE + DUAL THEME-MATCHED CTA */}
        <section className="space-y-4 min-w-0">
          {/* Product Name + Small Green Verified Tick (NO arrow icon) */}
          <div className="space-y-2">
            <h1 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--theme-heading)] leading-snug tracking-[0.01em]">
              <span>{product.name}</span>
              <BadgeCheck
                aria-label="Verified Product"
                className="inline-block w-5 h-5 ml-1.5 -mt-0.5 text-[#16A34A] fill-[#16A34A]/15 align-middle shrink-0"
              />
            </h1>

            {/* Always-Visible Short Description directly below Product Name */}
            {shortDesc && (
              <p className="text-sm text-[var(--theme-text-secondary)] leading-relaxed whitespace-pre-line break-words">
                {shortDesc}
              </p>
            )}

            {/* Product Code + Clickable Star Rating (smooth-scrolls to inline Customer Reviews) */}
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 pt-0.5 text-xs sm:text-[13px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--theme-text-secondary)]">
                <span>কোড:</span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                  {product.code}
                </span>
              </span>

              <span aria-hidden="true" className="text-[var(--theme-border-strong)]">|</span>

              <button
                type="button"
                onClick={scrollToReviews}
                aria-label="কাস্টমার রিভিউ দেখুন"
                className="inline-flex items-center gap-1 font-semibold text-[var(--theme-heading)] hover:text-[var(--theme-btn-secondary)] transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-primary)] rounded-sm"
              >
                <Star
                  className={`w-3.5 h-3.5 shrink-0 ${
                    reviews.length > 0
                      ? 'fill-[#C69C4D] text-[#C69C4D]'
                      : 'text-[var(--theme-text-secondary)]'
                  }`}
                />
                {loadingReviews ? (
                  <span className="text-[var(--theme-text-secondary)] tabular-nums">...</span>
                ) : reviews.length > 0 ? (
                  <>
                    <span className="font-mono-num tabular-nums">{avgRating.toFixed(1)}</span>
                    <span className="text-[var(--theme-text-secondary)] font-normal tabular-nums">
                      ({formatCompactCount(reviews.length)} রিভিউ)
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--theme-text-secondary)] font-normal">
                    এখনো রিভিউ নেই
                  </span>
                )}
              </button>

              <span aria-hidden="true" className="text-[var(--theme-border-strong)]">|</span>

              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  product.inStock ? 'text-[var(--theme-success)]' : 'text-rose-600'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{product.inStock ? 'স্টকে আছে' : 'স্টক শেষ'}</span>
              </span>
            </div>
          </div>

          {/* 3. SIZE & COLOR — SINGLE HORIZONTAL LINE */}
          {showVariantRow && (
            <div className="space-y-2 pt-3 border-t border-[var(--theme-border)]">
              <div className="flex items-center gap-3 flex-nowrap min-h-[40px]">
                {/* LEFT: Compact rounded Size buttons */}
                {sizeOptions.length > 0 && (
                  <div
                    role="group"
                    aria-label="Size"
                    className={`flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar py-0.5 ${
                      colorSwatches.length > 0 ? 'min-w-0 flex-1' : 'w-full'
                    }`}
                  >
                    {sizeOptions.map((size) => {
                      const sizeStock = structured
                        ? getTotalStockForSize(product, size)
                        : product.inStock
                          ? 99
                          : 0;
                      const sizeAvailable = sizeStock > 0;
                      const active = selectedSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          disabled={!sizeAvailable}
                          onClick={() => handleSelectSize(size)}
                          aria-pressed={active}
                          aria-label={`${size}${sizeAvailable ? '' : ' (Out of stock)'}`}
                          className={`relative min-h-[34px] min-w-[36px] px-2.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 transition-all duration-150 ${
                            active
                              ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)] shadow-xs cursor-pointer'
                              : sizeAvailable
                                ? 'bg-[var(--theme-card)] text-[var(--theme-heading)] border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-primary)] cursor-pointer'
                                : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-muted)] border-[var(--theme-border)] opacity-45 line-through cursor-not-allowed'
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                )}

                {sizeOptions.length > 0 && colorSwatches.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="h-6 w-px bg-[var(--theme-border-strong)] shrink-0"
                  />
                )}

                {/* RIGHT: Circular Color Swatches */}
                {colorSwatches.length > 0 && (
                  <div
                    role="group"
                    aria-label="Color"
                    className={`flex items-center gap-1 flex-nowrap overflow-x-auto no-scrollbar py-0.5 ${
                      sizeOptions.length > 0 ? 'justify-end max-w-[48%] shrink-0' : 'w-full'
                    }`}
                  >
                    {colorSwatches.map(({ color, colorHex, available }) => {
                      const active = selectedColor === color && available;
                      const lightSwatch = isLightSwatchHex(colorHex);
                      return (
                        <button
                          key={color}
                          type="button"
                          disabled={!available}
                          onClick={() => handleSelectColor(color, available)}
                          aria-pressed={active}
                          aria-label={`${color}${available ? '' : ' (Out of stock)'}`}
                          title={`${color}${available ? '' : ' — স্টক শেষ'}`}
                          className={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-150 ${
                            available ? 'cursor-pointer active:scale-95' : 'cursor-not-allowed'
                          }`}
                        >
                          <span
                            className={`relative w-[26px] h-[26px] rounded-full overflow-hidden block transition-all duration-150 ${
                              active
                                ? 'ring-2 ring-offset-2 ring-offset-[var(--theme-bg)] ring-[var(--theme-btn-primary)] scale-[1.04]'
                                : lightSwatch
                                  ? 'border border-[var(--theme-border-strong)]'
                                  : 'border border-black/15'
                            } ${!available ? 'opacity-40 grayscale-[35%]' : ''}`}
                            style={{ backgroundColor: colorHex }}
                          >
                            {!available && (
                              <span
                                aria-hidden="true"
                                className="absolute inset-0 flex items-center justify-center"
                              >
                                <span className="block w-[140%] h-[2px] -rotate-45 bg-[#DC2626] shadow-[0_0_0_1px_rgba(255,255,255,0.85)]" />
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {variantWarning && (
                <p className="text-xs font-semibold text-[var(--theme-error)]">{variantWarning}</p>
              )}
            </div>
          )}

          {/* 4. PRICE + COMPACT SIDE-BY-SIDE THEME-MATCHED ADD TO CART & ORDER NOW */}
          <div className="pt-4 border-t border-[var(--theme-border)] space-y-3.5">
            <div className="flex items-baseline justify-between gap-3">
              {pricing.hasFixedPrice && pricing.finalPrice !== undefined ? (
                <div className="flex items-baseline gap-2 flex-nowrap min-w-0">
                  <span className="font-mono-num text-[26px] sm:text-3xl font-bold text-[var(--theme-heading)] leading-none tabular-nums whitespace-nowrap">
                    {formatBDT(pricing.finalPrice)}
                  </span>
                  {pricing.hasDiscount && pricing.regularPrice !== undefined && (
                    <span className="font-mono-num text-xs sm:text-sm font-medium text-[var(--theme-text-muted)] line-through decoration-[1.25px] leading-none tabular-nums whitespace-nowrap">
                      {formatBDT(pricing.regularPrice)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-base font-bold text-[var(--theme-heading)] leading-tight">
                  দাম আলোচনা সাপেক্ষে
                </div>
              )}

              {(selectedSize || selectedColor) && (
                <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)] truncate">
                  {[selectedSize, selectedColor].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => void handleAddToCartClick()}
                disabled={actionDisabled || addingToCart}
                className="min-h-[46px] px-3 sm:px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.98] shadow-sm cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>{addingToCart ? 'যোগ হচ্ছে...' : 'কার্টে যোগ করুন'}</span>
              </button>

              <button
                type="button"
                onClick={handleOrderClick}
                disabled={actionDisabled}
                className="min-h-[46px] px-3 sm:px-5 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all duration-150 active:scale-[0.98] shadow-sm cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>অর্ডার করুন</span>
              </button>
            </div>

            {shopPhone && (whatsAppUrl || shopTelHref) && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs font-normal text-[var(--theme-text-secondary)]">
                  এই পণ্য সম্পর্কে বিস্তারিত জানতে
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  {whatsAppUrl && (
                    <a
                      href={whatsAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="WhatsApp"
                      title="WhatsApp"
                      onClick={() => onTrackInquiry?.('whatsapp')}
                      className="w-9 h-9 rounded-full border border-[var(--theme-border)] text-[#16A34A] hover:border-[#16A34A]/50 hover:bg-[#16A34A]/10 inline-flex items-center justify-center transition-all duration-150 active:scale-95"
                    >
                      <WhatsAppGlyph className="w-[18px] h-[18px]" />
                    </a>
                  )}
                  {shopTelHref && (
                    <a
                      href={shopTelHref}
                      aria-label="Call"
                      title="Call"
                      onClick={() => onTrackInquiry?.('call')}
                      className="w-9 h-9 rounded-full border border-[var(--theme-border)] text-[var(--theme-heading)] hover:border-[var(--theme-btn-primary)]/50 hover:bg-[var(--theme-bg-soft)] inline-flex items-center justify-center transition-all duration-150 active:scale-95"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 5. INLINE CUSTOMER REVIEWS SECTION (ALWAYS VISIBLE — Scroll Target) */}
      <section
        id="pdp-reviews-section"
        ref={reviewsSectionRef}
        className="mt-8 pt-6 border-t border-[var(--theme-border)] scroll-mt-24 space-y-5"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--theme-heading)]">
              কাস্টমার রিভিউ
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
              পণ্য গ্রহণ নিশ্চিত করা প্রকৃত কাস্টমারদের মতামত
            </p>
          </div>

          <div className="flex items-center gap-2.5 bg-[var(--theme-card)] border border-[var(--theme-border)] rounded-xl px-3.5 py-2">
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  className={`w-3.5 h-3.5 ${
                    reviews.length > 0 && s <= Math.round(avgRating)
                      ? 'fill-[#C69C4D] text-[#C69C4D]'
                      : 'text-[var(--theme-border-strong)]'
                  }`}
                />
              ))}
            </div>
            <span className="font-mono-num text-sm font-bold text-[var(--theme-heading)] tabular-nums">
              {reviews.length > 0 ? avgRating.toFixed(1) : '0.0'}
            </span>
            <span className="text-xs text-[var(--theme-text-secondary)] tabular-nums">
              ({reviews.length})
            </span>
          </div>
        </div>

        {/* Inline Review Submission Form for Verified Customers */}
        {unreviewedEligibleOrder ? (
          <form
            onSubmit={(e) => void handleSubmitReview(e)}
            className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-sm font-bold text-[var(--theme-heading)]">
                আপনার রিভিউ লিখুন
              </span>
              <span className="text-[11px] font-medium text-[var(--theme-success)] inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>ভেরিফাইড অর্ডার ({unreviewedEligibleOrder.orderNumber})</span>
              </span>
            </div>

            <div className="flex items-center gap-1" role="radiogroup" aria-label="রেটিং দিন">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  aria-label={`${star} স্টার`}
                  className="p-1 cursor-pointer transition-transform hover:scale-110 active:scale-95"
                >
                  <Star
                    className={`w-6 h-6 ${
                      star <= reviewRating
                        ? 'fill-[#C69C4D] text-[#C69C4D]'
                        : 'text-[var(--theme-border-strong)]'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-mono-num font-bold text-[var(--theme-heading)]">
                {reviewRating}/5
              </span>
            </div>

            <textarea
              rows={3}
              maxLength={1000}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="পণ্যের মান, ফিনিশিং ও আপনার অভিজ্ঞতা সম্পর্কে লিখুন..."
              className="w-full rounded-xl bg-[var(--theme-input-bg)] border border-[var(--theme-border-strong)] px-3.5 py-2.5 text-sm text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-placeholder)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
            />

            {reviewSubmitError && (
              <p className="text-xs font-semibold text-rose-600">{reviewSubmitError}</p>
            )}

            <button
              type="submit"
              disabled={submittingReview}
              className="min-h-[40px] px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
            >
              {submittingReview ? 'জমা হচ্ছে...' : 'রিভিউ জমা দিন'}
            </button>
          </form>
        ) : reviewSubmittedNotice || hasAlreadyReviewed ? (
          <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-4 py-3 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {reviewSubmittedNotice || 'এই পণ্যের জন্য আপনার রিভিউ ইতিমধ্যে জমা রয়েছে। ধন্যবাদ!'}
            </span>
          </div>
        ) : null}

        {/* Customer Review List */}
        {loadingReviews ? (
          <p className="text-xs text-[var(--theme-text-secondary)] py-2">রিভিউ লোড হচ্ছে...</p>
        ) : reviewsError ? (
          <p className="text-xs text-rose-600 py-2">{reviewsError}</p>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] px-4 py-6 text-center text-xs text-[var(--theme-text-secondary)]">
            এই পণ্যের জন্য এখনো কোনো কাস্টমার রিভিউ দেওয়া হয়নি।
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {reviews.map((rev) => (
              <article
                key={rev.id}
                className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-bold text-[var(--theme-heading)] truncate">
                      {rev.customerName}
                    </span>
                    {rev.verifiedPurchase && (
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-[#16A34A] shrink-0"
                        aria-label="Verified purchase"
                      />
                    )}
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    aria-label={`${rev.rating} out of 5 stars`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          star <= rev.rating
                            ? 'fill-[#C69C4D] text-[#C69C4D]'
                            : 'text-[var(--theme-border-strong)]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {rev.comment && (
                  <p className="text-xs sm:text-sm text-[var(--theme-text-primary)] leading-relaxed whitespace-pre-wrap break-words">
                    {rev.comment}
                  </p>
                )}
                {rev.createdAt && (
                  <div className="text-[11px] text-[var(--theme-text-muted)] tabular-nums">
                    {formatBanglaTimestamp(rev.createdAt)}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 6. LONG PRODUCT DESCRIPTION (Hidden completely if empty) */}
      {longDesc && (
        <section className="mt-8 pt-6 border-t border-[var(--theme-border)] space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--theme-heading)]">
            পণ্যের বিস্তারিত বিবরণ
          </h2>
          <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 sm:p-6">
            <p className="text-sm sm:text-[15px] text-[var(--theme-text-primary)] leading-[1.8] whitespace-pre-line break-words">
              {longDesc}
            </p>
          </div>
        </section>
      )}

      {/* 7. ALL CATEGORIES — MORE PRODUCTS GRID (Same Category First, Then All Others) */}
      {moreProducts.length > 0 && (
        <section className="mt-9 pt-6 border-t border-[var(--theme-border)] space-y-4">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--theme-heading)]">
            আরও পণ্য দেখুন
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {moreProducts.map((item) => {
              const itemHasImg = Boolean(item.imageDataUrl) && !failedImages[item.id];
              const itemWishlisted = wishlistIds.includes(item.id);
              const itemPricing = resolveDisplayPricing(item);
              return (
                <article
                  key={item.id}
                  onClick={() => onSelectProduct(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectProduct(item);
                    }
                  }}
                  className="group bg-[var(--theme-product-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden flex flex-col hover:border-[var(--theme-btn-secondary)]/50 hover:shadow-sm transition duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[var(--theme-bg-soft)] overflow-hidden flex items-center justify-center">
                    {itemHasImg ? (
                      <img
                        src={item.imageDataUrl}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => onImageError(item.id)}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Footprints className="w-8 h-8 text-[var(--theme-text-muted)]" />
                    )}

                    {itemPricing.hasDiscount && itemPricing.badgeLabel && (
                      <span className="animate-discount-badge absolute top-2 left-2 px-2 py-0.5 rounded-full bg-gradient-to-br from-[#E6531B] to-[#A93212] border border-white/25 text-white text-[10px] font-mono-num font-bold shadow-xs pointer-events-none">
                        {itemPricing.badgeLabel}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWishlist(item.id);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      aria-label={itemWishlisted ? 'উইশলিস্ট থেকে সরান' : 'উইশলিস্টে যোগ করুন'}
                      aria-pressed={itemWishlisted}
                      className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-xs transition shadow-xs cursor-pointer ${
                        itemWishlisted
                          ? 'bg-[var(--theme-btn-primary)] border-[var(--theme-btn-secondary)] text-[var(--theme-on-dark-accent)]'
                          : 'bg-[var(--theme-card)]/90 border-[var(--theme-border)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                      }`}
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          itemWishlisted ? 'fill-[var(--theme-on-dark-accent)]' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1.5">
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] leading-snug line-clamp-2">
                      {item.name}
                    </h3>
                    {itemPricing.hasFixedPrice && itemPricing.finalPrice !== undefined ? (
                      <div className="flex items-baseline gap-1.5 flex-nowrap min-w-0">
                        <span className="font-mono-num text-xs sm:text-sm font-bold text-[var(--theme-heading)] tabular-nums whitespace-nowrap">
                          {formatBDT(itemPricing.finalPrice)}
                        </span>
                        {itemPricing.hasDiscount && itemPricing.regularPrice !== undefined && (
                          <span className="font-mono-num text-[10.5px] text-[var(--theme-text-muted)] line-through tabular-nums whitespace-nowrap">
                            {formatBDT(itemPricing.regularPrice)}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-700">
                        আলোচনা সাপেক্ষে
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Fullscreen Zoom Lightbox */}
      {lightboxOpen && activeSlide && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col justify-between p-4"
          onClick={() => {
            setLightboxOpen(false);
            setZoomed(false);
          }}
        >
          <div
            className="flex items-center justify-between gap-3 text-white shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{product.name}</div>
              {slides.length > 1 && (
                <div className="text-[11px] text-white/70 font-mono-num">
                  {safeIndex + 1} / {slides.length}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'জুম কমান' : 'জুম করুন'}
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomed(false);
                }}
                aria-label="বন্ধ করুন"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-center relative overflow-hidden my-3"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <img
              src={activeSlide.src}
              alt={activeSlide.label}
              referrerPolicy="no-referrer"
              onClick={() => setZoomed((z) => !z)}
              className={`max-h-full max-w-full object-contain transition-transform duration-200 ${
                zoomed ? 'scale-175 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
              }`}
            />
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="আগের ছবি"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="পরের ছবি"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}
          </div>

          {slides.length > 1 && (
            <div
              className="flex items-center justify-center gap-2 overflow-x-auto pb-1 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {slides.map((slide, idx) => (
                <button
                  key={slide.key}
                  type="button"
                  onClick={() => {
                    setZoomed(false);
                    setActiveIndex(idx);
                  }}
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                    idx === safeIndex
                      ? 'border-[#C69C4D]'
                      : 'border-white/30 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={slide.src}
                    alt={slide.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
