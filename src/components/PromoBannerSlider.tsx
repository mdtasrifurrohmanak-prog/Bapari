import React, { useEffect, useRef, useState } from 'react';
import type { PromoBanner } from '../types/business';
import {
  getSafeBannerHref,
  isExternalBannerLink,
  parseBannerFeaturedSkus,
} from '../utils/promoBanners';

interface PromoBannerSliderProps {
  banners: PromoBanner[];
  onBannerClick?: (banner: PromoBanner, skus: string[]) => void;
}

const AUTO_SLIDE_INTERVAL_MS = 4500;
const SWIPE_THRESHOLD_PX = 40;

/**
 * Clean, image-only promotional slider rendered directly beneath the Header.
 * Strictly NO text overlays or action buttons on top of banner images.
 * Supports auto-slide, touch swipe, dot indicators, and SKU collection clicks.
 */
export const PromoBannerSlider: React.FC<PromoBannerSliderProps> = ({
  banners,
  onBannerClick,
}) => {
  const activeBanners = banners.filter((b) => b.active !== false && Boolean(b.imageDataUrl));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const count = activeBanners.length;
  const safeIndex = count > 0 ? currentIndex % count : 0;

  useEffect(() => {
    if (currentIndex >= count && count > 0) {
      setCurrentIndex(0);
    }
  }, [count, currentIndex]);

  useEffect(() => {
    if (count <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % count);
    }, AUTO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [count, isPaused]);

  if (count === 0) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    setIsPaused(true);
    didSwipeRef.current = false;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    setIsPaused(false);
    if (startX === null || endX === null || count <= 1) return;
    const delta = endX - startX;
    if (delta <= -SWIPE_THRESHOLD_PX) {
      didSwipeRef.current = true;
      setCurrentIndex((prev) => (prev + 1) % count);
    } else if (delta >= SWIPE_THRESHOLD_PX) {
      didSwipeRef.current = true;
      setCurrentIndex((prev) => (prev - 1 + count) % count);
    }
  };

  return (
    <section
      aria-label="প্রোমোশনাল ব্যানার"
      className="w-full"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div
        className="relative w-full overflow-hidden rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] shadow-xs touch-pan-y"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${safeIndex * 100}%)` }}
        >
          {activeBanners.map((banner, idx) => {
            const skus = parseBannerFeaturedSkus(banner.linkUrl);
            const safeHref = skus.length === 0 ? getSafeBannerHref(banner.linkUrl) : '';
            const isExternal = isExternalBannerLink(safeHref);
            const imgNode = (
              <img
                src={banner.imageDataUrl}
                alt={`প্রোমোশনাল ব্যানার ${idx + 1}`}
                loading={idx === 0 ? 'eager' : 'lazy'}
                draggable={false}
                className="w-full aspect-[16/7] sm:aspect-[16/6] object-cover block select-none"
              />
            );

            return (
              <div key={banner.id} className="w-full shrink-0">
                {skus.length > 0 && onBannerClick ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (didSwipeRef.current) {
                        didSwipeRef.current = false;
                        return;
                      }
                      onBannerClick(banner, skus);
                    }}
                    aria-label={`ব্যানার ${idx + 1}-এর পণ্যসমূহ দেখুন`}
                    className="block w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                  >
                    {imgNode}
                  </button>
                ) : safeHref ? (
                  <a
                    href={safeHref}
                    target={isExternal ? '_blank' : undefined}
                    rel={isExternal ? 'noopener noreferrer' : undefined}
                    aria-label={`ব্যানার ${idx + 1} খুলুন`}
                    className="block w-full focus-visible:outline-2 focus-visible:outline-[var(--theme-btn-primary)]"
                  >
                    {imgNode}
                  </a>
                ) : (
                  imgNode
                )}
              </div>
            );
          })}
        </div>
      </div>

      {count > 1 && (
        <div
          className="flex items-center justify-center gap-1.5 mt-2.5"
          role="tablist"
          aria-label="ব্যানার স্লাইড নির্বাচন"
        >
          {activeBanners.map((banner, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={banner.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`স্লাইড ${idx + 1}`}
                onClick={() => setCurrentIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  isActive
                    ? 'w-6 bg-[var(--theme-btn-primary)]'
                    : 'w-1.5 bg-[var(--theme-btn-primary)]/25 hover:bg-[var(--theme-btn-secondary-hover)]/50'
                }`}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
