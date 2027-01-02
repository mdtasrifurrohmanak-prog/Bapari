import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Maximize2,
  Phone,
  ShoppingCart,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fetchProductGalleryImages } from '../firebase/productGalleryStore';
import { fetchReviewsByProductId } from '../firebase/reviewStore';
import type { CustomerProduct, ProductReview } from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT, parsePositivePrice } from '../utils/money';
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
  mainImageFailed?: boolean;
  shopPhone: string;
  shopTelHref: string;
  whatsAppUrl: string | null;
  onClose: () => void;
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
 * Full-Screen Luxury Product Details Page for BAPARI SHOP.
 * Strictly preserves existing Firestore schema, security rules (zero cost price exposure),
 * lazy gallery reads, real reviews, dynamic Size x Color stock availability, and order pipeline.
 */
export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({
  product,
  mainImageFailed = false,
  shopPhone,
  shopTelHref,
  whatsAppUrl,
  onClose,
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

  // --- Expandable Panels (Reviews & Description) ---
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewsError, setReviewsError] = useState('');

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

  // Lock background page scroll while full-screen PDP is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Reset per-product state when product.id changes
  useEffect(() => {
    setActiveIndex(0);
    setLightboxOpen(false);
    setZoomed(false);
    setReviewsOpen(false);
    setDescriptionOpen(false);
    setVariantWarning('');
    setAdditionalImages([]);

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

  // Fetch additional gallery images lazily (skip extra read if additionalImageCount === 0)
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

  // Fetch real customer reviews from Firestore (no fake/dummy reviews)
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

  // Keyboard support (Escape, Left/Right arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxOpen) {
          setLightboxOpen(false);
          setZoomed(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'ArrowRight') {
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, onClose, goPrev, goNext]);

  // Live color swatches derived from currently selected size
  const colorSwatches = useMemo<Array<{ color: string; colorHex: string; stock: number; available: boolean }>>(() => {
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

  // Keep selected color strictly valid whenever selected size changes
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
  const sellingPrice = parsePositivePrice(product.sellingPrice);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    return Math.round((sum / reviews.length) * 10) / 10;
  }, [reviews]);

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

  const handleOrderClick = () => {
    if (structured) {
      if (trackSizes && !selectedSize) {
        setVariantWarning('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
        return;
      }
      if (trackColors && !selectedColor) {
        setVariantWarning('নির্বাচিত সাইজের জন্য একটি উপলব্ধ রঙ নির্বাচন করুন।');
        return;
      }
      if (selectedVariantStock !== null && selectedVariantStock <= 0) {
        setVariantWarning('নির্বাচিত ভ্যারিয়েন্টটি বর্তমানে স্টক শেষ।');
        return;
      }
    }
    if (!product.inStock) return;
    setVariantWarning('');
    onOrder(product, {
      selectedSize,
      selectedColor,
      quantity: 1,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      className="fixed inset-0 z-50 bg-[var(--theme-bg)] text-[var(--theme-text-primary)] overflow-y-auto overscroll-contain animate-settings-in"
    >
      {/* Floating Minimal Top Back Button (mobile edge-to-edge gallery) + Desktop Header Bar */}
      <div className="sticky top-0 z-20 lg:bg-[var(--theme-bg)]/90 lg:backdrop-blur-md lg:border-b lg:border-[var(--theme-border)] pointer-events-none lg:pointer-events-auto">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 lg:px-8 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="পিছনে যান"
            className="pointer-events-auto w-10 h-10 rounded-full bg-[var(--theme-card)]/90 lg:bg-transparent backdrop-blur-md border border-[var(--theme-border)] lg:border-transparent text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] flex items-center justify-center shadow-sm lg:shadow-none transition cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <span className="hidden lg:block text-xs font-medium text-[var(--theme-text-secondary)] truncate max-w-md">
            {product.category}
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span className="font-mono-num text-[var(--theme-heading)]">{product.code}</span>
          </span>

          {slides.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setZoomed(false);
                setLightboxOpen(true);
              }}
              aria-label="বড় করে দেখুন"
              className="pointer-events-auto w-10 h-10 rounded-full bg-[var(--theme-card)]/90 lg:bg-transparent backdrop-blur-md border border-[var(--theme-border)] lg:border-transparent text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)] flex items-center justify-center shadow-sm lg:shadow-none transition cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Layout: Full-width Mobile / 2-Column Editorial Luxury Desktop */}
      <div className="max-w-6xl mx-auto -mt-[64px] lg:mt-0 lg:px-8 lg:py-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-12 lg:items-start pb-10">
        {/* 1. FULL-SCREEN IMAGE GALLERY */}
        <section className="lg:sticky lg:top-20 space-y-3">
          {slides.length === 0 ? (
            <div className="w-full aspect-[4/5] sm:aspect-[4/4] lg:aspect-[4/5] lg:rounded-2xl bg-[var(--theme-bg-soft)] flex flex-col items-center justify-center gap-2 text-[var(--theme-text-muted)]">
              <Footprints className="w-14 h-14" />
              <span className="text-xs font-medium text-[var(--theme-text-secondary)]">
                {product.name}
              </span>
            </div>
          ) : (
            <div
              className="relative w-full aspect-[4/5] sm:aspect-[4/4] lg:aspect-[4/5] lg:rounded-2xl bg-[var(--theme-bg-soft)] overflow-hidden select-none group"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {/* Smooth Sliding Track */}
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

              {/* Slide Counter (only when multiple images exist) */}
              {slides.length > 1 && (
                <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-mono-num font-semibold backdrop-blur-xs pointer-events-none">
                  {safeIndex + 1} / {slides.length}
                </div>
              )}

              {/* Subtle Navigation Arrows (multi-image only) */}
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

          {/* Horizontal Thumbnail Strip — rendered ONLY when more than 1 image exists */}
          {slides.length > 1 && (
            <div className="px-4 sm:px-6 lg:px-0 flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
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

        {/* 2. PRODUCT INFORMATION, COMPACT SELECTORS, PRICE/CTA & CONTACT */}
        <section className="px-4 sm:px-6 lg:px-0 pt-5 lg:pt-2 space-y-5 min-w-0">
          <div className="space-y-2">
            {/* FIRST LINE: Category · Product Code (Left) + Clickable Star Rating (Far Right) */}
            <div className="flex items-center justify-between gap-3 text-xs sm:text-[13px]">
              <div className="min-w-0 truncate text-[var(--theme-text-secondary)]">
                <span className="font-medium">{product.category}</span>
                <span aria-hidden="true" className="mx-1.5 opacity-60">·</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                  {product.code}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setReviewsOpen((prev) => !prev)}
                aria-expanded={reviewsOpen}
                aria-controls="pdp-reviews-panel"
                className="shrink-0 inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[var(--theme-heading)] hover:opacity-75 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-primary)] rounded-sm"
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
                      ({formatCompactCount(reviews.length)})
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--theme-text-secondary)] font-normal tabular-nums">
                    (0)
                  </span>
                )}
              </button>
            </div>

            {/* Expandable Reviews Panel (directly below first line, smooth animation) */}
            <div
              id="pdp-reviews-panel"
              aria-hidden={!reviewsOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                reviewsOpen
                  ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
                  : 'grid-rows-[0fr] opacity-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden">
                <div className="pt-2 pb-3 border-b border-[var(--theme-border)] space-y-2.5">
                  {loadingReviews ? (
                    <p className="text-xs text-[var(--theme-text-secondary)] py-1">
                      রিভিউ লোড হচ্ছে...
                    </p>
                  ) : reviewsError ? (
                    <p className="text-xs text-[var(--theme-error)] py-1">{reviewsError}</p>
                  ) : reviews.length === 0 ? (
                    <p className="text-xs text-[var(--theme-text-secondary)] py-1">
                      এই পণ্যের জন্য এখনো কোনো কাস্টমার রিভিউ দেওয়া হয়নি।
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                      {reviews.map((rev) => (
                        <article
                          key={rev.id}
                          className="pb-2.5 border-b border-[var(--theme-border)]/70 last:border-b-0 last:pb-0 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-[var(--theme-heading)] truncate">
                                {rev.customerName}
                              </span>
                              {rev.verifiedPurchase && (
                                <CheckCircle2
                                  className="w-3.5 h-3.5 text-[var(--theme-success)] shrink-0"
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
                                  className={`w-3 h-3 ${
                                    star <= rev.rating
                                      ? 'fill-[#C69C4D] text-[#C69C4D]'
                                      : 'text-[var(--theme-border-strong)]'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          {rev.comment && (
                            <p className="text-xs text-[var(--theme-text-primary)] leading-relaxed whitespace-pre-wrap break-words">
                              {rev.comment}
                            </p>
                          )}
                          {rev.createdAt && (
                            <div className="text-[10.5px] text-[var(--theme-text-muted)] tabular-nums">
                              {formatBanglaTimestamp(rev.createdAt)}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* SECOND LINE: Product Name + Expandable Description Downward Chevron (No (i) icon) */}
            <button
              type="button"
              onClick={() => setDescriptionOpen((prev) => !prev)}
              aria-expanded={descriptionOpen}
              aria-controls="pdp-description-panel"
              className="w-full flex items-start justify-between gap-3 text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--theme-btn-primary)] rounded-sm"
            >
              <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[var(--theme-heading)] leading-snug tracking-[0.01em] text-balance">
                {product.name}
              </h1>
              <span
                aria-hidden="true"
                className="mt-1.5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--theme-text-secondary)] group-hover:bg-[var(--theme-bg-soft)] group-hover:text-[var(--theme-heading)] shrink-0 transition"
              >
                <ChevronDown
                  className={`w-5 h-5 transition-transform duration-300 ease-out ${
                    descriptionOpen ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </span>
            </button>

            {/* Expandable Product Description */}
            <div
              id="pdp-description-panel"
              aria-hidden={!descriptionOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                descriptionOpen
                  ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
                  : 'grid-rows-[0fr] opacity-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden">
                <p className="pt-1 pb-2 text-sm text-[var(--theme-text-primary)] leading-relaxed whitespace-pre-wrap break-words">
                  {product.description?.trim()
                    ? product.description
                    : 'এই পণ্যের বিস্তারিত বিবরণ জানতে নিচের যোগাযোগ বাটনে ক্লিক করুন।'}
                </p>
              </div>
            </div>
          </div>

          {/* 3. COMPACT SIZE & COLOR SELECTION — ONE SINGLE HORIZONTAL LINE (NO labels/headings) */}
          {showVariantRow && (
            <div className="space-y-2 pt-1">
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
                      const sizeStock = structured ? getTotalStockForSize(product, size) : product.inStock ? 99 : 0;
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

                {/* Subtle Vertical Divider */}
                {sizeOptions.length > 0 && colorSwatches.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="h-6 w-px bg-[var(--theme-border-strong)] shrink-0"
                  />
                )}

                {/* RIGHT: Circular Color Swatches with diagonal strike-through when unavailable */}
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
                <p className="text-xs font-semibold text-[var(--theme-error)]">
                  {variantWarning}
                </p>
              )}
            </div>
          )}

          {/* 4. PRICE (LEFT) + ORDER BUTTON (RIGHT) */}
          <div className="pt-3 border-t border-[var(--theme-border)] flex items-center justify-between gap-4">
            <div className="min-w-0">
              {sellingPrice !== undefined ? (
                <div className="font-mono-num text-[26px] sm:text-3xl font-bold text-[var(--theme-heading)] leading-none tabular-nums">
                  {formatBDT(sellingPrice)}
                </div>
              ) : (
                <div className="text-base font-bold text-[var(--theme-heading)] leading-tight">
                  আলোচনা সাপেক্ষে
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleOrderClick}
              disabled={!product.inStock || (structured && !isSelectedAvailable)}
              className="min-h-[50px] px-7 sm:px-8 rounded-full bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.98] shadow-[0_12px_24px_-10px_rgba(21,51,47,0.55)] cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>অর্ডার করুন</span>
            </button>
          </div>

          {/* 5. MINIMAL SINGLE-LINE WHATSAPP & CALL CONTACT */}
          <div className="pt-4 border-t border-[var(--theme-border)] flex items-center justify-between gap-3">
            <span className="text-xs sm:text-[13px] font-medium text-[var(--theme-text-secondary)]">
              এই পণ্য সম্পর্কে বিস্তারিত জানতে
            </span>

            {shopPhone ? (
              <div className="flex items-center gap-2 shrink-0">
                {whatsAppUrl && (
                  <a
                    href={whatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="WhatsApp"
                    onClick={() => onTrackInquiry?.('whatsapp')}
                    className="w-10 h-10 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white flex items-center justify-center shadow-xs transition-transform duration-150 active:scale-95"
                  >
                    <WhatsAppGlyph className="w-4 h-4" />
                  </a>
                )}
                {shopTelHref && (
                  <a
                    href={shopTelHref}
                    aria-label="Call"
                    onClick={() => onTrackInquiry?.('call')}
                    className="w-10 h-10 rounded-full bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white flex items-center justify-center shadow-xs transition-transform duration-150 active:scale-95"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-[var(--theme-text-muted)]">—</span>
            )}
          </div>
        </section>
      </div>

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
