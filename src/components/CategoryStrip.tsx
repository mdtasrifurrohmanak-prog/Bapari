import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../i18n/languageContext';
import type { StoreCategory } from '../types/business';
import {
  BUILTIN_CATEGORY_IMAGES,
  getCategoryDisplayName,
  resolveActiveStoreCategories,
  resolveCategoryImageSrc,
} from '../utils/storeCategories';

interface CategoryStripProps {
  categories?: StoreCategory[];
  selectedCategory?: string;
  onSelect: (category: StoreCategory) => void;
}

/**
 * Full-bleed horizontal category slider preserving the exact 3-column card width,
 * height, and rounded-2xl footprint across mobile, tablet, and desktop.
 * - Entire card area displays the uploaded photo (zero side icons or empty margins)
 * - Centered category label sits at the bottom over a soft gradient scrim
 * - Supports native touch swipe on mobile, mouse drag-to-scroll on desktop, and nav arrows
 * - Displays Bengali or English name strictly matching the active website language
 */
export const CategoryStrip: React.FC<CategoryStripProps> = ({
  categories = [],
  selectedCategory = 'all',
  onSelect,
}) => {
  const { lang } = useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const visibleCategories = resolveActiveStoreCategories(categories);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    const el = trackRef.current;
    if (!el) return;
    const onResize = () => updateScrollButtons();
    window.addEventListener('resize', onResize);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateScrollButtons());
      resizeObserver.observe(el);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
    };
  }, [visibleCategories.length, updateScrollButtons]);

  const handleScrollBy = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(120, Math.round(el.clientWidth * 0.68));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only apply JS drag on mouse; touch devices use ultra-smooth native momentum scroll
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trackRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || e.pointerType !== 'mouse') return;
    const el = trackRef.current;
    if (!el) return;
    const deltaX = e.clientX - drag.startX;
    if (Math.abs(deltaX) > 6 && !drag.moved) {
      drag.moved = true;
      setIsDragging(true);
    }
    if (drag.moved) {
      el.scrollLeft = drag.startScrollLeft - deltaX;
    }
  };

  const endMouseDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    // Reset moved flag after click event tick so accidental click after drag is suppressed
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  return (
    <div className="relative group/catstrip w-full">
      {/* Desktop / Overflow Left Arrow */}
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => handleScrollBy(-1)}
          aria-label={lang === 'en' ? 'Previous categories' : 'আগের ক্যাটাগরি'}
          className="hidden sm:flex items-center justify-center absolute -left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/95 text-[var(--theme-heading)] border border-[var(--theme-border)] shadow-md hover:bg-[var(--theme-btn-secondary-hover)] hover:text-white transition cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}

      {/* Horizontal Swipe / Drag Track (EXACT 3-card width & height preserved) */}
      <div
        ref={trackRef}
        onScroll={updateScrollButtons}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endMouseDrag}
        onPointerCancel={endMouseDrag}
        onPointerLeave={endMouseDrag}
        className={`flex gap-2 sm:gap-3 w-full overflow-x-auto no-scrollbar snap-x snap-mandatory touch-pan-x select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab sm:scroll-smooth'
        }`}
      >
        {visibleCategories.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          const displayName = getCategoryDisplayName(cat, lang);
          const imageSrc = resolveCategoryImageSrc(cat.imageDataUrl);

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                if (dragStateRef.current.moved) return;
                onSelect(cat);
              }}
              className={`group relative overflow-hidden rounded-2xl shrink-0 snap-start w-[calc((100%-16px)/3)] sm:w-[calc((100%-24px)/3)] max-w-none flex-[0_0_calc((100%-16px)/3)] sm:flex-[0_0_calc((100%-24px)/3)] h-[100px] sm:h-[120px] min-w-0 p-0 bg-[var(--theme-btn-primary)] border transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                isSelected
                  ? 'border-[var(--theme-btn-secondary)] ring-2 ring-[var(--theme-btn-secondary)]/75 shadow-md'
                  : 'border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/80 shadow-xs'
              }`}
            >
              {/* Full-bleed category image covering 100% of card area */}
              <img
                src={imageSrc}
                alt={displayName}
                draggable={false}
                loading="eager"
                onError={(e) => {
                  const fallback = BUILTIN_CATEGORY_IMAGES['builtin:shoes'];
                  if (e.currentTarget.src !== fallback && !e.currentTarget.dataset.fallbackApplied) {
                    e.currentTarget.dataset.fallbackApplied = '1';
                    e.currentTarget.src = fallback;
                  }
                }}
                className="block absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
              />

              {/* Subtle bottom gradient scrim for legible white title */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none"
              />

              {/* Centered category name at bottom */}
              <div className="absolute inset-x-0 bottom-0 px-2 pb-2 sm:pb-2.5 flex items-end justify-center text-center pointer-events-none">
                <span
                  data-no-translate="true"
                  className="text-[12px] sm:text-sm font-bold text-white leading-tight truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                >
                  {displayName}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop / Overflow Right Arrow */}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => handleScrollBy(1)}
          aria-label={lang === 'en' ? 'Next categories' : 'পরবর্তী ক্যাটাগরি'}
          className="hidden sm:flex items-center justify-center absolute -right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white/95 text-[var(--theme-heading)] border border-[var(--theme-border)] shadow-md hover:bg-[var(--theme-btn-secondary-hover)] hover:text-white transition cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
