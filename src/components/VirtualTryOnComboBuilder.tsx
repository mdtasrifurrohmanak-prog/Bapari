import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Glasses,
  Minus,
  Plus,
  RotateCcw,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UserRound,
  Watch,
  X,
} from 'lucide-react';
import type { CustomerProduct } from '../types/business';
import {
  TRYON_3D_WEARABLE_CATEGORIES,
  type TryOn3DAsset,
  type TryOn3DCameraPreset,
  type TryOn3DSelectionItem,
  type TryOn3DSelections,
  type TryOn3DWearableCategory,
} from '../types/tryon3d';
import { subscribeTryOn3DAssets } from '../firebase/tryon3dStore';
import { formatBDT } from '../utils/money';
import { resolveDisplayPricing } from '../utils/productPricing';
import { TryOn3DViewer } from './TryOn3DViewer';

interface VirtualTryOnComboBuilderProps {
  products: CustomerProduct[];
  onAddToCart: (params: {
    product: CustomerProduct;
    selectedSize: string;
    selectedColor: string;
    quantity: number;
  }) => Promise<void>;
  onOrderNow: (params: {
    products: Array<{
      product: CustomerProduct;
      selectedSize: string;
      selectedColor: string;
    }>;
  }) => Promise<void>;
}

interface CatalogCandidate {
  id: string;
  category: TryOn3DWearableCategory;
  name: string;
  price?: number;
  regularPrice?: number;
  hasDiscount?: boolean;
  colorHex: string;
  colorName?: string;
  imageUrl?: string;
  product?: CustomerProduct;
  asset?: TryOn3DAsset;
  isDemo?: boolean;
}

const DEFAULT_SWATCH_PRESETS: Record<
  TryOn3DWearableCategory,
  Array<{ name: string; hex: string; samplePrice: number }>
> = {
  panjabi: [
    { name: 'Royal Ivory Panjabi', hex: '#f5efe6', samplePrice: 0 },
    { name: 'Deep Navy Panjabi', hex: '#1e3a5f', samplePrice: 0 },
    { name: 'Emerald Panjabi', hex: '#14532d', samplePrice: 0 },
    { name: 'Maroon Silk Panjabi', hex: '#6b1d2f', samplePrice: 0 },
    { name: 'Charcoal Black Panjabi', hex: '#1e293b', samplePrice: 0 },
  ],
  pajama: [
    { name: 'Classic White Pajama', hex: '#f8fafc', samplePrice: 0 },
    { name: 'Warm Cream Pajama', hex: '#ece6d8', samplePrice: 0 },
    { name: 'Slate Grey Pajama', hex: '#475569', samplePrice: 0 },
    { name: 'Jet Black Pajama', hex: '#18181b', samplePrice: 0 },
  ],
  shoes: [
    { name: 'Cognac Leather Loafer', hex: '#8b4513', samplePrice: 0 },
    { name: 'Espresso Oxford', hex: '#3d2415', samplePrice: 0 },
    { name: 'Classic Black Leather', hex: '#111827', samplePrice: 0 },
    { name: 'Burgundy Loafer', hex: '#5c1a24', samplePrice: 0 },
  ],
  watch: [
    { name: 'Dark Leather Chronograph', hex: '#3b2416', samplePrice: 0 },
    { name: 'Black Classic Strap', hex: '#18181b', samplePrice: 0 },
    { name: 'Silver Steel Edition', hex: '#94a3b8', samplePrice: 0 },
  ],
  glasses: [
    { name: 'Matte Black Frame', hex: '#111827', samplePrice: 0 },
    { name: 'Brushed Gold Frame', hex: '#c5a059', samplePrice: 0 },
    { name: 'Gunmetal Frame', hex: '#475569', samplePrice: 0 },
  ],
};

function guessColorHex(text: string, fallback: string): string {
  const s = text.toLowerCase();
  if (/black|কালো|jet|charcoal/.test(s)) return '#1e293b';
  if (/white|সাদা|ivory|অফ/.test(s)) return '#f5f2eb';
  if (/cream|ক্রিম|beige|sand|khaki/.test(s)) return '#e5d9c3';
  if (/navy|নেভি/.test(s)) return '#1e3a5f';
  if (/blue|নীল|sky|royal/.test(s)) return '#2563eb';
  if (/green|সবুজ|emerald|olive/.test(s)) return '#14532d';
  if (/maroon|মেরুন|burgundy|wine/.test(s)) return '#6b1d2f';
  if (/red|লাল/.test(s)) return '#991b1b';
  if (/brown|বাদামী|tan|cognac|coffee|chocolate/.test(s)) return '#7c4322';
  if (/gold|সোনালী|golden/.test(s)) return '#c5a059';
  if (/silver|সিলভার|grey|gray|ধূসর|ash/.test(s)) return '#64748b';
  return fallback;
}

function matchProductToCategory(
  product: CustomerProduct,
  category: TryOn3DWearableCategory
): boolean {
  const hay = `${product.category} ${product.name} ${product.mainCategory || ''}`.toLowerCase();
  switch (category) {
    case 'panjabi':
      return /panjabi|punjabi|পাঞ্জাবি|jubba|জুব্বা|kabli|কাবলি/.test(hay);
    case 'pajama':
      return /pajama|payjama|পায়জামা|পাইজামা|পাজামা|trouser|salwar|সালোয়ার/.test(hay);
    case 'shoes':
      return /shoe|shoes|জুতা|loafer|লোফার|sandal|স্যান্ডেল|nagra|নাগরা|oxford|sneaker|boot|leather|slipper/.test(
        hay
      );
    case 'watch':
      return /watch|ঘড়ি|ঘড়ি|timepiece/.test(hay);
    case 'glasses':
      return /glass|glasses|sunglass|চশমা|eyewear|shades/.test(hay);
  }
}

function renderCategoryIcon(category: TryOn3DWearableCategory, className = 'w-4 h-4') {
  switch (category) {
    case 'panjabi':
      return <Shirt className={className} />;
    case 'pajama':
      return <UserRound className={className} />;
    case 'shoes':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
          <path d="M3 16h18v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2Z" />
          <path d="M4 16v-5l4-2 3 4h4l5 1.5V16" />
        </svg>
      );
    case 'watch':
      return <Watch className={className} />;
    case 'glasses':
      return <Glasses className={className} />;
  }
}

export const VirtualTryOnComboBuilder: React.FC<VirtualTryOnComboBuilderProps> = ({
  products,
  onAddToCart,
  onOrderNow,
}) => {
  const [assets, setAssets] = useState<TryOn3DAsset[]>([]);
  const [activeCategory, setActiveCategory] = useState<TryOn3DWearableCategory>('panjabi');
  const [selections, setSelections] = useState<TryOn3DSelections>({
    panjabi: {
      category: 'panjabi',
      name: 'Royal Ivory Panjabi',
      colorHex: '#f5efe6',
    },
    pajama: {
      category: 'pajama',
      name: 'Classic White Pajama',
      colorHex: '#f8fafc',
    },
    shoes: {
      category: 'shoes',
      name: 'Cognac Leather Loafer',
      colorHex: '#8b4513',
    },
  });

  const [selectedAvatarId, setSelectedAvatarId] = useState<string>('default');
  const [cameraPreset, setCameraPreset] = useState<{ preset: TryOn3DCameraPreset; nonce: number } | null>(
    null
  );
  const [zoomCommand, setZoomCommand] = useState<{ dir: 1 | -1; nonce: number } | null>(null);
  const [busyAction, setBusyAction] = useState<'cart' | 'order' | null>(null);
  const [notice, setNotice] = useState('');

  // Live subscription to Admin-uploaded 3D assets
  useEffect(() => {
    const unsub = subscribeTryOn3DAssets((list) => {
      setAssets(list.filter((a) => a.active));
    });
    return () => unsub();
  }, []);

  const avatarAssets = useMemo(
    () => assets.filter((a) => a.category === 'avatar'),
    [assets]
  );

  const wearableAssets = useMemo(
    () => assets.filter((a) => a.category !== 'avatar'),
    [assets]
  );

  // Respect Admin's Default Avatar automatically once assets load
  useEffect(() => {
    if (avatarAssets.length === 0) {
      setSelectedAvatarId('default');
      return;
    }
    const stillExists =
      selectedAvatarId === 'default' || avatarAssets.some((a) => a.id === selectedAvatarId);
    if (!stillExists) {
      const def = avatarAssets.find((a) => a.isDefaultAvatar);
      setSelectedAvatarId(def ? def.id : 'default');
    }
  }, [avatarAssets, selectedAvatarId]);

  const activeAvatarAsset = useMemo(() => {
    if (selectedAvatarId === 'default') return null;
    return avatarAssets.find((a) => a.id === selectedAvatarId) ?? null;
  }, [selectedAvatarId, avatarAssets]);

  // Build item list for active category (Admin 3D assets -> matched Store products -> style swatches)
  const candidatesByCategory = useMemo(() => {
    const out: Record<TryOn3DWearableCategory, CatalogCandidate[]> = {
      panjabi: [],
      pajama: [],
      shoes: [],
      watch: [],
      glasses: [],
    };

    for (const { id: cat } of TRYON_3D_WEARABLE_CATEGORIES) {
      const usedProductIds = new Set<string>();
      const catAssets = wearableAssets.filter((a) => a.category === cat);

      for (const asset of catAssets) {
        const linked = asset.linkedProductId
          ? products.find((p) => p.id === asset.linkedProductId)
          : undefined;
        if (linked) usedProductIds.add(linked.id);
        const pricing = linked ? resolveDisplayPricing(linked) : null;
        out[cat].push({
          id: `asset:${asset.id}`,
          category: cat,
          name: linked?.name || asset.name,
          price: pricing?.finalPrice,
          regularPrice: pricing?.regularPrice,
          hasDiscount: pricing?.hasDiscount,
          colorHex: asset.colorTint || guessColorHex(linked?.color || asset.name, '#1e3a5f'),
          colorName: linked?.color,
          imageUrl: linked?.imageDataUrl,
          product: linked,
          asset,
        });
      }

      // Real BAPARI SHOP products matching this wearable category
      const matchedProducts = products.filter(
        (p) => !usedProductIds.has(p.id) && matchProductToCategory(p, cat)
      );
      for (const prod of matchedProducts) {
        const pricing = resolveDisplayPricing(prod);
        out[cat].push({
          id: `prod:${prod.id}`,
          category: cat,
          name: prod.name,
          price: pricing.finalPrice,
          regularPrice: pricing.regularPrice,
          hasDiscount: pricing.hasDiscount,
          colorHex: guessColorHex(
            `${prod.color || ''} ${prod.name}`,
            DEFAULT_SWATCH_PRESETS[cat][0].hex
          ),
          colorName: prod.color || prod.colors?.[0],
          imageUrl: prod.imageDataUrl,
          product: prod,
        });
      }

      // Always keep curated studio style swatches so Try-On is instantly rich even before inventory grows
      for (const swatch of DEFAULT_SWATCH_PRESETS[cat]) {
        out[cat].push({
          id: `swatch:${cat}:${swatch.hex}`,
          category: cat,
          name: swatch.name,
          colorHex: swatch.hex,
          colorName: swatch.name,
          isDemo: true,
        });
      }
    }

    return out;
  }, [wearableAssets, products]);

  // If real store products exist for a category on initial load, auto-highlight cleanly when clicked
  const activeCandidates = candidatesByCategory[activeCategory];

  const selectedList = useMemo(() => {
    const items: TryOn3DSelectionItem[] = [];
    for (const { id: cat } of TRYON_3D_WEARABLE_CATEGORIES) {
      const sel = selections[cat];
      if (sel) items.push(sel);
    }
    return items;
  }, [selections]);

  const totalComboPrice = useMemo(
    () => selectedList.reduce((sum, item) => sum + (Number(item.price) || 0), 0),
    [selectedList]
  );

  const selectedStoreProducts = useMemo(() => {
    const list: Array<{
      product: CustomerProduct;
      selectedSize: string;
      selectedColor: string;
    }> = [];
    for (const item of selectedList) {
      if (!item.productId) continue;
      const p = products.find((prod) => prod.id === item.productId);
      if (!p || !p.inStock) continue;
      list.push({
        product: p,
        selectedSize: item.size || p.size || p.sizes?.[0] || '',
        selectedColor: item.colorName || p.color || p.colors?.[0] || '',
      });
    }
    return list;
  }, [selectedList, products]);

  const isSelectedCandidate = (cand: CatalogCandidate): boolean => {
    const cur = selections[cand.category];
    if (!cur) return false;
    if (cand.asset && cur.assetId === cand.asset.id) return true;
    if (cand.product && cur.productId === cand.product.id) return true;
    if (cand.isDemo && !cur.productId && !cur.assetId && cur.colorHex === cand.colorHex) return true;
    return false;
  };

  const toggleCandidate = (cand: CatalogCandidate) => {
    setNotice('');
    setSelections((prev) => {
      if (isSelectedCandidate(cand)) {
        const next = { ...prev };
        delete next[cand.category];
        return next;
      }
      return {
        ...prev,
        [cand.category]: {
          category: cand.category,
          productId: cand.product?.id,
          assetId: cand.asset?.id,
          name: cand.name,
          price: cand.price,
          regularPrice: cand.regularPrice,
          colorHex: cand.colorHex,
          colorName: cand.colorName,
          imageUrl: cand.imageUrl,
          size: cand.product?.size || cand.product?.sizes?.[0],
        },
      };
    });
  };

  const removeCategory = (cat: TryOn3DWearableCategory) => {
    setSelections((prev) => {
      const next = { ...prev };
      delete next[cat];
      return next;
    });
  };

  const triggerPreset = (preset: TryOn3DCameraPreset) => {
    setCameraPreset({ preset, nonce: Date.now() + Math.random() });
  };

  const triggerZoom = (dir: 1 | -1) => {
    setZoomCommand({ dir, nonce: Date.now() + Math.random() });
  };

  const handleAddComboToCart = async () => {
    setNotice('');
    if (selectedStoreProducts.length === 0) {
      setNotice('কার্টে যুক্ত করতে অন্তত একটি দোকানের পণ্য নির্বাচন করুন।');
      return;
    }
    setBusyAction('cart');
    try {
      for (const entry of selectedStoreProducts) {
        await onAddToCart({
          product: entry.product,
          selectedSize: entry.selectedSize,
          selectedColor: entry.selectedColor,
          quantity: 1,
        });
      }
      setNotice(`${selectedStoreProducts.length}টি নির্বাচিত পণ্য কার্টে যুক্ত হয়েছে!`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOrderComboNow = async () => {
    setNotice('');
    if (selectedStoreProducts.length === 0) {
      setNotice('অর্ডার করতে অন্তত একটি দোকানের পণ্য নির্বাচন করুন।');
      return;
    }
    setBusyAction('order');
    try {
      await onOrderNow({ products: selectedStoreProducts });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Pure White Interactive 3D Studio Stage */}
        <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-20">
          <TryOn3DViewer
            avatarAsset={activeAvatarAsset}
            wearableAssets={wearableAssets}
            selections={selections}
            cameraPreset={cameraPreset}
            zoomCommand={zoomCommand}
            className="h-[430px] sm:h-[520px] lg:h-[560px]"
          >
            {/* Top-left Avatar label (solid crisp pill — NO backdrop-blur over WebGL) */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-xs text-[10.5px] font-bold text-slate-700">
              360° Studio • ড্র্যাগ ও পিন্চ করে দেখুন
            </div>

            {/* Right-side Zoom +/- buttons */}
            <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => triggerZoom(1)}
                className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 flex items-center justify-center transition cursor-pointer"
                aria-label="Zoom In"
                title="Zoom In"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => triggerZoom(-1)}
                className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-50 flex items-center justify-center transition cursor-pointer"
                aria-label="Zoom Out"
                title="Zoom Out"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom Camera Preset Strip (Front / Back / Side / Reset) */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 bg-white border border-slate-200 rounded-full p-1 shadow-sm max-w-[95%] overflow-x-auto">
              {(
                [
                  { id: 'front', label: 'সামনে' },
                  { id: 'left', label: 'বাম পাশ' },
                  { id: 'right', label: 'ডান পাশ' },
                  { id: 'back', label: 'পিছনে' },
                ] as Array<{ id: TryOn3DCameraPreset; label: string }>
              ).map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => triggerPreset(view.id)}
                  className="px-3 py-1.5 rounded-full text-[11px] font-bold text-slate-800 hover:bg-slate-100 whitespace-nowrap transition cursor-pointer"
                >
                  {view.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => triggerPreset('reset')}
                className="w-7 h-7 rounded-full text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0 transition cursor-pointer"
                aria-label="Reset View"
                title="Reset View"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </TryOn3DViewer>

          {/* Optional Avatar Switcher when Admin uploads custom avatars */}
          {avatarAssets.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-[11px] font-bold text-[var(--theme-text-secondary)] shrink-0">
                অ্যাভাটার:
              </span>
              <button
                type="button"
                onClick={() => setSelectedAvatarId('default')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap transition cursor-pointer ${
                  selectedAvatarId === 'default'
                    ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
                    : 'bg-[var(--theme-card)] text-[var(--theme-heading)] border-[var(--theme-border)]'
                }`}
              >
                স্ট্যান্ডার্ড অ্যাভাটার
              </button>
              {avatarAssets.map((av) => (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setSelectedAvatarId(av.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap transition cursor-pointer ${
                    selectedAvatarId === av.id
                      ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)]'
                      : 'bg-[var(--theme-card)] text-[var(--theme-heading)] border-[var(--theme-border)]'
                  }`}
                >
                  {av.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Wardrobe Category Picker + Outfit Summary & Cart/Order */}
        <div className="lg:col-span-5 space-y-4">
          {/* 5 Category Tabs */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--theme-heading)]">
                আপনার কম্বো পোশাক বাছাই করুন
              </h2>
              {selectedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelections({})}
                  className="text-[11px] font-bold text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  সব খুলুন
                </button>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {TRYON_3D_WEARABLE_CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                const hasSelection = Boolean(selections[cat.id]);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[10.5px] font-bold transition cursor-pointer ${
                      isActive
                        ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-primary)] shadow-xs'
                        : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]'
                    }`}
                  >
                    {renderCategoryIcon(cat.id, 'w-4 h-4')}
                    <span className="truncate max-w-full">{cat.labelBn}</span>
                    {hasSelection && (
                      <span
                        className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                          isActive ? 'bg-amber-400' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Items for Active Category */}
            <div className="space-y-2 max-h-[290px] overflow-y-auto pr-0.5">
              {activeCandidates.map((cand) => {
                const active = isSelectedCandidate(cand);
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => toggleCandidate(cand)}
                    className={`w-full rounded-xl border p-2.5 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-[var(--theme-btn-primary)] bg-[var(--theme-btn-primary)]/[0.04] ring-1 ring-[var(--theme-btn-primary)]/20'
                        : 'border-[var(--theme-border)] bg-white hover:border-[var(--theme-btn-secondary)]/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {cand.imageUrl ? (
                        <img
                          src={cand.imageUrl}
                          alt={cand.name}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-lg border border-slate-200 shrink-0 flex items-center justify-center"
                          style={{ backgroundColor: cand.colorHex }}
                        >
                          <span
                            className="text-[9px] font-bold px-1 rounded bg-white/85 text-slate-900"
                          >
                            3D
                          </span>
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[var(--theme-heading)] truncate">
                            {cand.name}
                          </span>
                          {cand.asset && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold shrink-0">
                              3D
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {typeof cand.price === 'number' && cand.price > 0 ? (
                            <>
                              <span className="text-xs font-extrabold font-mono-num text-[var(--theme-heading)]">
                                {formatBDT(cand.price)}
                              </span>
                              {cand.hasDiscount && cand.regularPrice && (
                                <span className="text-[10.5px] font-mono-num text-slate-400 line-through">
                                  {formatBDT(cand.regularPrice)}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[10.5px] text-[var(--theme-text-secondary)]">
                              স্টুডিও কালার প্রিভিউ
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition ${
                        active
                          ? 'bg-[var(--theme-btn-primary)] text-white'
                          : 'border border-slate-300 text-slate-400'
                      }`}
                    >
                      {active ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Outfit Summary & Total Price */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                নির্বাচিত কম্বো ({selectedList.length}/৫)
              </h3>
              <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                মোট মূল্য স্বয়ংক্রিয়ভাবে হিসাব হবে
              </span>
            </div>

            {selectedList.length === 0 ? (
              <p className="text-xs text-[var(--theme-text-secondary)] py-3 text-center">
                বাম পাশের 3D অ্যাভাটারে সাজাতে উপর থেকে যেকোনো পোশাক বা এক্সেসরিজ নির্বাচন করুন।
              </p>
            ) : (
              <div className="space-y-2 divide-y divide-[var(--theme-border)]">
                {selectedList.map((item) => (
                  <div
                    key={item.category}
                    className="pt-2 first:pt-0 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: item.colorHex }}
                      />
                      <span className="font-semibold text-[var(--theme-heading)] truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                        {typeof item.price === 'number' && item.price > 0
                          ? formatBDT(item.price)
                          : 'প্রিভিউ'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeCategory(item.category)}
                        className="w-6 h-6 rounded-full hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center transition cursor-pointer"
                        aria-label={`${item.name} খুলুন`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--theme-border-strong)] flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--theme-text-secondary)]">
                মোট কম্বো মূল্য
              </span>
              <span className="text-lg font-extrabold font-mono-num text-[var(--theme-heading)]">
                {totalComboPrice > 0 ? formatBDT(totalComboPrice) : '৳০'}
              </span>
            </div>

            {notice && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-900">
                {notice}
              </div>
            )}

            {/* Add to Cart & Order Now Actions */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null || selectedStoreProducts.length === 0}
                onClick={() => void handleAddComboToCart()}
                className="min-h-[46px] px-3 rounded-xl border border-[var(--theme-btn-primary)] bg-white text-[var(--theme-heading)] hover:bg-slate-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>Add to Cart</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null || selectedStoreProducts.length === 0}
                onClick={() => void handleOrderComboNow()}
                className="min-h-[46px] px-3 rounded-xl bg-[var(--theme-btn-primary)] text-white hover:bg-[var(--theme-btn-primary-hover)] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>Order Now</span>
              </button>
            </div>
            {selectedStoreProducts.length === 0 && selectedList.length > 0 && (
              <p className="text-[10.5px] text-[var(--theme-text-secondary)] text-center">
                কার্টে যুক্ত বা অর্ডার করতে দামের চিহ্নসহ দোকানের আসল পণ্য বাছাই করুন।
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
