import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Package, Search, X } from 'lucide-react';
import type { MainCategory, Product } from '../types/business';
import { getCategoryMeta, inferMainCategory, MAIN_CATEGORIES } from '../utils/categories';

interface ProductSelectorDropdownProps {
  products: Product[];
  selectedItems: Array<{ productId?: string; quantity: string }>;
  onSelectProduct: (product: Product) => void;
}

export const ProductSelectorDropdown: React.FC<ProductSelectorDropdownProps> = ({
  products,
  selectedItems,
  onSelectProduct,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mainCatFilter, setMainCatFilter] = useState<MainCategory | 'all'>('all');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const selectedCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of selectedItems) {
      if (item.productId) {
        const qty = parseFloat(item.quantity) || 0;
        map.set(item.productId, (map.get(item.productId) ?? 0) + qty);
      }
    }
    return map;
  }, [selectedItems]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (mainCatFilter !== 'all' && inferMainCategory(p) !== mainCatFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, searchQuery, mainCatFilter]);

  // Close on outside tap/click or Escape key
  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
      return next;
    });
  };

  const handlePick = (prod: Product) => {
    if (prod.stockQuantity <= 0) return;
    onSelectProduct(prod);
    setSearchQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-xs font-bold text-[var(--theme-heading)] mb-1.5">
        পণ্য বাছাই করুন (Select Product)
      </label>

      {/* Dropdown Trigger Field with Downward Arrow */}
      <button
        type="button"
        onClick={handleToggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full min-h-[48px] px-3.5 py-2 rounded-xl border bg-[var(--theme-bg)] text-left flex items-center justify-between gap-3 transition ${
          open
            ? 'border-[var(--theme-btn-secondary)] ring-2 ring-[var(--theme-btn-secondary)]/15 bg-white'
            : 'border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Package className="w-4 h-4 text-[var(--theme-heading)] shrink-0" />
          <span className="text-sm font-semibold text-[var(--theme-heading)] truncate">
            পণ্য বাছাই করুন (Select Product)
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-medium text-[var(--theme-text-secondary)] tabular-nums hidden sm:inline">
            {activeProducts.length}টি পণ্য
          </span>
          <ChevronDown
            className={`w-5 h-5 text-[var(--theme-heading)] transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </div>
      </button>

      {/* Searchable Dropdown List Panel */}
      {open && (
        <div
          role="listbox"
          aria-label="পণ্য তালিকা"
          className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-2xl border border-[var(--theme-border-strong)] bg-white shadow-2xl overflow-hidden"
        >
          {/* Sticky Search Input at Top of Dropdown */}
          <div className="p-2.5 border-b border-[var(--theme-border)] bg-[var(--theme-bg)]">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="পণ্যের নাম বা কোড লিখে খুঁজুন..."
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-9 pr-9 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="খোঁজা মুছুন"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setMainCatFilter('all')}
                className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                  mainCatFilter === 'all' ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-white border border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                }`}
              >
                সব
              </button>
              {MAIN_CATEGORIES.map((mc) => (
                <button
                  key={mc.id}
                  type="button"
                  onClick={() => setMainCatFilter(mc.id)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    mainCatFilter === mc.id ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-white border border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  {mc.labelBn}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Product Options */}
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--theme-bg-soft)]">
            {filteredProducts.length === 0 ? (
              <div className="py-6 px-4 text-center text-xs text-[var(--theme-text-secondary)]">
                "{searchQuery}" অনুযায়ী কোনো পণ্য পাওয়া যায়নি।
              </div>
            ) : (
              filteredProducts.map((prod) => {
                const outOfStock = prod.stockQuantity <= 0;
                const lowStock = !outOfStock && prod.stockQuantity <= prod.lowStockThreshold;
                const alreadyAddedQty = selectedCountById.get(prod.id) ?? 0;

                return (
                  <button
                    key={prod.id}
                    type="button"
                    role="option"
                    aria-selected={alreadyAddedQty > 0}
                    disabled={outOfStock}
                    onClick={() => handlePick(prod)}
                    className={`w-full min-h-[58px] px-3 py-2.5 text-left flex items-center gap-3 transition ${
                      outOfStock
                        ? 'bg-slate-50/70 opacity-55 cursor-not-allowed'
                        : alreadyAddedQty > 0
                        ? 'bg-[var(--theme-bg-soft)] hover:bg-[var(--theme-bg-soft)]'
                        : 'bg-white hover:bg-[var(--theme-bg)] active:bg-[var(--theme-bg-soft)]'
                    }`}
                  >
                    {/* Small Product Thumbnail */}
                    <div className="w-10 h-10 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                      {prod.imageDataUrl ? (
                        <img
                          src={prod.imageDataUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-4 h-4 text-[var(--theme-text-secondary)]" />
                      )}
                    </div>

                    {/* Product Name & Code */}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--theme-heading)] truncate">
                        {prod.name}
                      </div>
                      <div className="text-xs text-[var(--theme-text-secondary)] truncate flex items-center gap-1.5">
                        <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                          {prod.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getCategoryMeta(inferMainCategory(prod)).labelBn}</span>
                        {prod.size && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>সাইজ {prod.size}</span>
                          </>
                        )}
                        {prod.color && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{prod.color}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Stock & Added Status (Unboxed, No Predetermined Price) */}
                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`text-xs font-bold ${
                          outOfStock
                            ? 'text-[var(--theme-error)]'
                            : lowStock
                            ? 'text-[var(--theme-warning)]'
                            : 'text-[var(--theme-success)]'
                        }`}
                      >
                        {outOfStock ? 'স্টক শেষ' : `স্টক: ${prod.stockQuantity}`}
                      </div>
                      {alreadyAddedQty > 0 && (
                        <div className="text-[11px] font-semibold text-[var(--theme-heading)]">
                          ইনভয়েসে: {alreadyAddedQty}টি
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
