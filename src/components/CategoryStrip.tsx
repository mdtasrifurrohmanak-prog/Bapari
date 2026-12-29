import React from 'react';
import type { MainCategory } from '../types/business';
import { MAIN_CATEGORIES } from '../utils/categories';

interface CategoryStripProps {
  counts: Record<MainCategory, number>;
  selectedCategory?: MainCategory | 'all';
  countSuffix?: string;
  showCounts?: boolean;
  onSelect: (category: MainCategory) => void;
}

/**
 * Compact, luxury 3-column category strip locked to ONE single horizontal line
 * across mobile (320px+), tablet, and desktop. Each category uses its own
 * distinct editorial surface style harmonized with the Dark Green & Gold brand palette.
 */
export const CategoryStrip: React.FC<CategoryStripProps> = ({
  counts,
  selectedCategory = 'all',
  countSuffix = 'টি',
  showCounts = true,
  onSelect,
}) => {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full">
      {MAIN_CATEGORIES.map((cat) => {
        const isSelected = selectedCategory === cat.id;
        const count = counts[cat.id] ?? 0;

        if (cat.id === 'shoes') {
          // Style 1: Obsidian-Emerald Luxury with Gold Top Accent & Arch Photo
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelect(cat.id)}
              className={`group relative overflow-hidden rounded-2xl p-2 sm:p-3 text-left flex flex-col justify-between min-w-0 transition-all duration-200 active:scale-[0.97] bg-gradient-to-br from-[#062216] via-[#0D3B26] to-[#134B31] border ${
                isSelected
                  ? 'border-[#F2D779] ring-2 ring-[#C9A227]/60 shadow-md'
                  : 'border-[#C9A227]/45 hover:border-[#F2D779]/85 shadow-sm'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#E5C158] to-transparent"
              />
              <div className="flex items-center justify-between gap-1">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl overflow-hidden border border-[#E5C158]/50 bg-[#0A2E1E] shrink-0 shadow-xs">
                  <img
                    src={cat.image}
                    alt={cat.fullLabel}
                    className={`w-full h-full object-cover ${cat.imagePosition} transition-transform duration-300 group-hover:scale-110`}
                  />
                </div>
                {showCounts && (
                  <span className="text-[10px] sm:text-[11px] font-mono-num font-bold text-[#F2D779] tabular-nums truncate">
                    {count}
                    {countSuffix}
                  </span>
                )}
              </div>
              <div className="mt-2 min-w-0">
                <div className="text-[12px] sm:text-sm font-bold text-white leading-tight truncate">
                  {cat.labelBn}
                </div>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-[#E5C158]/90 truncate mt-0.5">
                  {cat.labelEn}
                </div>
              </div>
            </button>
          );
        }

        if (cat.id === 'panjabi') {
          // Style 2: Warm Champagne-Ivory Heritage Card with Emerald Trim & Circular Photo
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelect(cat.id)}
              className={`group relative overflow-hidden rounded-2xl p-2 sm:p-3 text-left flex flex-col justify-between min-w-0 transition-all duration-200 active:scale-[0.97] bg-gradient-to-br from-[#FFFDF7] via-[#FAF3DE] to-[#EFE1B8] border ${
                isSelected
                  ? 'border-[#0D3B26] ring-2 ring-[#C9A227]/65 shadow-md'
                  : 'border-[#D9C074] hover:border-[#0D3B26]/70 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-[#0D3B26]/35 bg-white shrink-0 shadow-xs">
                  <img
                    src={cat.image}
                    alt={cat.fullLabel}
                    className={`w-full h-full object-cover ${cat.imagePosition} transition-transform duration-300 group-hover:scale-110`}
                  />
                </div>
                {showCounts && (
                  <span className="text-[10px] sm:text-[11px] font-mono-num font-bold text-[#0D3B26] tabular-nums truncate">
                    {count}
                    {countSuffix}
                  </span>
                )}
              </div>
              <div className="mt-2 min-w-0">
                <div className="text-[12px] sm:text-sm font-bold text-[#0D3B26] leading-tight truncate">
                  {cat.labelBn}
                </div>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-[#8C6D14] truncate mt-0.5">
                  {cat.labelEn}
                </div>
              </div>
            </button>
          );
        }

        // Style 3: Deep Forest-Teal & Satin Gold Atelier Card with Framed Photo
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelect(cat.id)}
            className={`group relative overflow-hidden rounded-2xl p-2 sm:p-3 text-left flex flex-col justify-between min-w-0 transition-all duration-200 active:scale-[0.97] bg-gradient-to-br from-[#0A302B] via-[#12463E] to-[#082420] border ${
              isSelected
                ? 'border-[#F2D779] ring-2 ring-[#C9A227]/60 shadow-md'
                : 'border-[#5BA89B]/45 hover:border-[#E5C158]/80 shadow-sm'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 -bottom-4 w-14 h-14 rounded-full border border-[#E5C158]/20"
            />
            <div className="flex items-center justify-between gap-1">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg overflow-hidden border border-[#F2D779]/50 bg-[#0D3B35] shrink-0 shadow-xs">
                <img
                  src={cat.image}
                  alt={cat.fullLabel}
                  className={`w-full h-full object-cover ${cat.imagePosition} transition-transform duration-300 group-hover:scale-110`}
                />
              </div>
              {showCounts && (
                <span className="text-[10px] sm:text-[11px] font-mono-num font-bold text-[#F2D779] tabular-nums truncate">
                  {count}
                  {countSuffix}
                </span>
              )}
            </div>
            <div className="mt-2 min-w-0">
              <div className="text-[12px] sm:text-sm font-bold text-white leading-tight truncate">
                {cat.labelBn}
              </div>
              <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider text-[#B6E2D9] truncate mt-0.5">
                {cat.labelEn}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
