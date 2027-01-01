import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Footprints,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fetchProductGalleryImages } from '../firebase/productGalleryStore';
import type { CustomerProduct } from '../types/business';

interface CustomerProductGalleryProps {
  product: CustomerProduct;
  mainImageFailed?: boolean;
}

interface GallerySlide {
  key: string;
  src: string;
  isMain: boolean;
  label: string;
}

/**
 * Customer Product Details gallery:
 * - Main Image ALWAYS appears first and remains permanently labeled/anchored as Main Image.
 * - Additional images load lazily from `/products/{id}/gallery` (Spark Free Plan efficient).
 * - Supports thumbnail click switching, horizontal slider arrows, touch swipe, Zoom, and Fullscreen preview.
 * - Never alters or mutates Main Image data.
 */
export const CustomerProductGallery: React.FC<CustomerProductGalleryProps> = ({
  product,
  mainImageFailed = false,
}) => {
  const [additionalImages, setAdditionalImages] = useState<Array<{ id: string; imageDataUrl: string }>>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setActiveIndex(0);
    setZoomed(false);
    setFullscreenOpen(false);
    setAdditionalImages([]);

    // Avoid unnecessary Firestore reads when product explicitly reports 0 additional images
    if (product.additionalImageCount === 0) {
      setLoadingGallery(false);
      return;
    }

    setLoadingGallery(true);
    void fetchProductGalleryImages(product.id)
      .then((imgs) => {
        if (!cancelled) {
          setAdditionalImages(imgs.map((it) => ({ id: it.id, imageDataUrl: it.imageDataUrl })));
        }
      })
      .catch(() => {
        // Non-fatal; Main Image stays visible
      })
      .finally(() => {
        if (!cancelled) setLoadingGallery(false);
      });

    return () => {
      cancelled = true;
    };
  }, [product.id, product.additionalImageCount]);

  const slides: GallerySlide[] = useMemo(() => {
    const list: GallerySlide[] = [];
    if (product.imageDataUrl && !mainImageFailed && !failedSrcs[product.imageDataUrl]) {
      list.push({
        key: 'main',
        src: product.imageDataUrl,
        isMain: true,
        label: 'Main Image',
      });
    }
    additionalImages.forEach((img, idx) => {
      if (img.imageDataUrl && !failedSrcs[img.imageDataUrl]) {
        list.push({
          key: img.id,
          src: img.imageDataUrl,
          isMain: false,
          label: `ছবি ${idx + 2}`,
        });
      }
    });
    return list;
  }, [product.imageDataUrl, mainImageFailed, additionalImages, failedSrcs]);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;
  const activeSlide = slides[safeIndex];

  const goPrev = () => {
    if (slides.length <= 1) return;
    setZoomed(false);
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    if (slides.length <= 1) return;
    setZoomed(false);
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || slides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 40) {
      if (delta < 0) goNext();
      else goPrev();
    }
  };

  if (slides.length === 0) {
    return (
      <div className="aspect-[4/3] w-full rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center">
        <div className="flex flex-col items-center gap-2 text-[var(--theme-text-muted)]">
          <Footprints className="w-12 h-12" />
          <span className="text-xs font-medium text-[var(--theme-text-secondary)]">{product.name}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Main Display Area */}
      <div
        className="relative aspect-[4/3] w-full rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center select-none group"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <img
          src={activeSlide.src}
          alt={`${product.name} — ${activeSlide.label}`}
          referrerPolicy="no-referrer"
          onClick={() => setZoomed((z) => !z)}
          onError={() =>
            setFailedSrcs((prev) => ({ ...prev, [activeSlide.src]: true }))
          }
          className={`w-full h-full object-contain transition-transform duration-200 ${
            zoomed ? 'scale-175 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
          }`}
        />

        {/* Slide Index Badge */}
        {slides.length > 1 && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/60 text-white text-[10.5px] font-bold backdrop-blur-xs">
            {activeSlide.isMain ? 'Main' : `${safeIndex + 1}/${slides.length}`}
          </span>
        )}

        {/* Zoom & Fullscreen Controls */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomed((z) => !z);
            }}
            aria-label={zoomed ? 'জুম কমান' : 'জুম করুন'}
            className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs transition"
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomed(false);
              setFullscreenOpen(true);
            }}
            aria-label="বড় করে দেখুন (Fullscreen)"
            className="w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur-xs transition"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Slider Arrows */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="আগের ছবি"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-[var(--theme-border)] text-[var(--theme-heading)] flex items-center justify-center shadow-sm transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="পরের ছবি"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-[var(--theme-border)] text-[var(--theme-heading)] flex items-center justify-center shadow-sm transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Horizontal Thumbnail Strip */}
      {(slides.length > 1 || loadingGallery) && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {slides.map((slide, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={slide.key}
                type="button"
                onClick={() => {
                  setZoomed(false);
                  setActiveIndex(idx);
                }}
                aria-label={slide.label}
                className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border-2 shrink-0 bg-[var(--theme-bg-soft)] transition ${
                  active
                    ? 'border-[var(--theme-btn-secondary)] ring-2 ring-[var(--theme-btn-secondary)]/30'
                    : 'border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/50'
                }`}
              >
                <img
                  src={slide.src}
                  alt={slide.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {slide.isMain && (
                  <span className="absolute bottom-0 inset-x-0 bg-[var(--theme-btn-primary)]/85 text-white text-[8.5px] font-bold text-center leading-tight py-0.5">
                    Main
                  </span>
                )}
              </button>
            );
          })}
          {loadingGallery && slides.length === 1 && (
            <div className="w-14 h-14 rounded-xl border border-dashed border-[var(--theme-border-strong)] bg-[var(--theme-bg)] flex items-center justify-center shrink-0">
              <span className="w-4 h-4 rounded-full border-2 border-[var(--theme-btn-secondary)] border-t-transparent animate-spin" />
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Lightbox Preview */}
      {fullscreenOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col justify-between p-4"
          onClick={() => setFullscreenOpen(false)}
        >
          <div
            className="flex items-center justify-between gap-3 text-white shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{product.name}</div>
              <div className="text-[11px] text-white/70">
                {activeSlide.isMain ? 'Main Image' : `ছবি ${safeIndex + 1}`} · {safeIndex + 1}/{slides.length}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                aria-label={zoomed ? 'জুম কমান' : 'জুম করুন'}
              >
                {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                aria-label="বন্ধ করুন"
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
              alt={product.name}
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
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="পরের ছবি"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 text-white flex items-center justify-center"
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
                  className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 ${
                    idx === safeIndex ? 'border-[var(--theme-btn-secondary)]' : 'border-white/30 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={slide.src} alt={slide.label} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
