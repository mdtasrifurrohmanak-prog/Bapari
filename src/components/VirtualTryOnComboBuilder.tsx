import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Glasses,
  Minus,
  Plus,
  RotateCcw,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Trash2,
  UserRound,
  Watch,
  X,
} from 'lucide-react';
import malePreviewImg from '../assets/images/tryon_male_preview_1798904760054.jpg';
import femalePreviewImg from '../assets/images/tryon_female_preview_1798904760130.jpg';
import type { CustomerProduct } from '../types/business';
import {
  getWearableCategoriesForGender,
  type TryOn3DAsset,
  type TryOn3DAvatarGender,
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
  colorName?: string;
  imageUrl?: string;
  product?: CustomerProduct;
  asset?: TryOn3DAsset;
}

function matchProductToCategory(
  product: CustomerProduct,
  category: TryOn3DWearableCategory,
  gender: TryOn3DAvatarGender
): boolean {
  const hay = `${product.category} ${product.name} ${product.mainCategory || ''}`.toLowerCase();
  switch (category) {
    case 'panjabi':
      return /panjabi|punjabi|পাঞ্জাবি|jubba|জুব্বা|kabli|কাবলি/.test(hay);
    case 'pajama':
      return /pajama|payjama|পায়জামা|পাইজামা|পাজামা/.test(hay);
    case 'three_piece':
      return /three\s*-?\s*piece|3\s*-?\s*piece|থ্রি\s*-?\s*পিস|থ্রিপিস|salwar\s*kameez/.test(hay);
    case 'salwar':
      return /salwar|সালোয়ার|সালওয়ার|palazzo|প্লাজো/.test(hay);
    case 'kamiz':
      return /kamiz|kameez|কামিজ|kurti|কুর্তি|tunic/.test(hay);
    case 'orna':
      return /orna|dupatta|ওড়না|ওড়না|scarf|স্কার্ফ|hijab|হিজাব|shawl/.test(hay);
    case 'shoes': {
      const isShoe = /shoe|shoes|জুতা|loafer|লোফার|sandal|স্যান্ডেল|heel|হিল|nagra|নাগরা|oxford|sneaker|boot|slipper|flats|মোজরি/.test(
        hay
      );
      if (!isShoe) return false;
      if (gender === 'female') return !/\bmen'?s\b|পুরুষ/.test(hay);
      return !/\bwomen'?s\b|মহিলা|ladies|লেডিস/.test(hay);
    }
    case 'watch':
      return /watch|ঘড়ি|ঘড়ি|timepiece/.test(hay);
    case 'glasses':
      return /glass|glasses|sunglass|চশমা|eyewear|shades/.test(hay);
    case 'accessories':
      return /bag|purse|clutch|bangle|jewelry|earring|necklace|ring|bracelet|accessory|accessories|গয়না|ব্যাগ|দুল|মালা|চুড়ি/.test(
        hay
      );
  }
}

function renderCategoryIcon(category: TryOn3DWearableCategory, className = 'w-4 h-4') {
  switch (category) {
    case 'panjabi':
    case 'three_piece':
    case 'kamiz':
      return <Shirt className={className} />;
    case 'pajama':
    case 'salwar':
      return <UserRound className={className} />;
    case 'orna':
      return <Sparkles className={className} />;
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
    case 'accessories':
      return <ShoppingBag className={className} />;
  }
}

export const VirtualTryOnComboBuilder: React.FC<VirtualTryOnComboBuilderProps> = ({
  products,
  onAddToCart,
  onOrderNow,
}) => {
  const [assets, setAssets] = useState<TryOn3DAsset[]>([]);
  const [selectedGender, setSelectedGender] = useState<TryOn3DAvatarGender | null>(null);
  const [activeCategory, setActiveCategory] = useState<TryOn3DWearableCategory>('panjabi');
  const [selections, setSelections] = useState<TryOn3DSelections>({});
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>('');
  const [cameraPreset, setCameraPreset] = useState<{
    preset: TryOn3DCameraPreset;
    nonce: number;
  } | null>(null);
  const [zoomCommand, setZoomCommand] = useState<{ dir: 1 | -1; nonce: number } | null>(null);
  const [busyAction, setBusyAction] = useState<'cart' | 'order' | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const unsub = subscribeTryOn3DAssets((list) => {
      setAssets(list.filter((a) => a.active));
    });
    return () => unsub();
  }, []);

  const maleAvatars = useMemo(
    () => assets.filter((a) => a.category === 'avatar' && a.gender === 'male'),
    [assets]
  );
  const femaleAvatars = useMemo(
    () => assets.filter((a) => a.category === 'avatar' && a.gender === 'female'),
    [assets]
  );

  const activeGenderAvatars = selectedGender === 'female' ? femaleAvatars : maleAvatars;

  // Automatically pick Default Realistic Avatar for selected gender
  useEffect(() => {
    if (!selectedGender) return;
    const pool = selectedGender === 'female' ? femaleAvatars : maleAvatars;
    if (pool.length === 0) {
      setSelectedAvatarId('');
      return;
    }
    const stillValid = pool.some((a) => a.id === selectedAvatarId);
    if (!stillValid) {
      const def = pool.find((a) => a.isDefaultAvatar) ?? pool[0];
      setSelectedAvatarId(def.id);
    }
  }, [selectedGender, maleAvatars, femaleAvatars, selectedAvatarId]);

  const activeAvatarAsset = useMemo(
    () => activeGenderAvatars.find((a) => a.id === selectedAvatarId) ?? null,
    [activeGenderAvatars, selectedAvatarId]
  );

  const wearableCategories = useMemo(
    () => (selectedGender ? getWearableCategoriesForGender(selectedGender) : []),
    [selectedGender]
  );

  const genderWearableAssets = useMemo(() => {
    if (!selectedGender) return [];
    return assets.filter(
      (a) => a.category !== 'avatar' && (a.gender === selectedGender || a.gender === 'unisex')
    );
  }, [assets, selectedGender]);

  const handleSelectGender = (g: TryOn3DAvatarGender) => {
    setSelectedGender(g);
    setSelections({});
    setNotice('');
    setActiveCategory(g === 'female' ? 'three_piece' : 'panjabi');
    const pool = g === 'female' ? femaleAvatars : maleAvatars;
    const def = pool.find((a) => a.isDefaultAvatar) ?? pool[0];
    setSelectedAvatarId(def?.id ?? '');
    setCameraPreset({ preset: 'front', nonce: Date.now() });
  };

  // Build candidate items for each category (Admin 3D GLB/GLTF models first, then real store products)
  const candidatesByCategory = useMemo(() => {
    const out: Partial<Record<TryOn3DWearableCategory, CatalogCandidate[]>> = {};
    if (!selectedGender) return out;

    for (const { id: cat } of wearableCategories) {
      const items: CatalogCandidate[] = [];
      const usedProductIds = new Set<string>();

      const catAssets = genderWearableAssets.filter((a) => a.category === cat);
      for (const asset of catAssets) {
        const linked = asset.linkedProductId
          ? products.find((p) => p.id === asset.linkedProductId)
          : undefined;
        if (linked) usedProductIds.add(linked.id);
        const pricing = linked ? resolveDisplayPricing(linked) : null;
        items.push({
          id: `asset:${asset.id}`,
          category: cat,
          name: linked?.name || asset.name,
          price: pricing?.finalPrice,
          regularPrice: pricing?.regularPrice,
          hasDiscount: pricing?.hasDiscount,
          colorName: linked?.color,
          imageUrl: linked?.imageDataUrl,
          product: linked,
          asset,
        });
      }

      const matchedProducts = products.filter(
        (p) => !usedProductIds.has(p.id) && matchProductToCategory(p, cat, selectedGender)
      );
      for (const prod of matchedProducts) {
        const pricing = resolveDisplayPricing(prod);
        items.push({
          id: `prod:${prod.id}`,
          category: cat,
          name: prod.name,
          price: pricing.finalPrice,
          regularPrice: pricing.regularPrice,
          hasDiscount: pricing.hasDiscount,
          colorName: prod.color || prod.colors?.[0],
          imageUrl: prod.imageDataUrl,
          product: prod,
        });
      }

      out[cat] = items;
    }

    return out;
  }, [selectedGender, wearableCategories, genderWearableAssets, products]);

  const activeCandidates = candidatesByCategory[activeCategory] ?? [];

  const selectedList = useMemo(() => {
    const list: TryOn3DSelectionItem[] = [];
    for (const { id: cat } of wearableCategories) {
      const sel = selections[cat];
      if (sel) list.push(sel);
    }
    return list;
  }, [selections, wearableCategories]);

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
    return false;
  };

  const toggleCandidate = (cand: CatalogCandidate) => {
    if (!selectedGender) return;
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
          gender: selectedGender,
          productId: cand.product?.id,
          assetId: cand.asset?.id,
          name: cand.name,
          price: cand.price,
          regularPrice: cand.regularPrice,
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

  // --- STEP 1: Side-by-Side Realistic Full-Body Selection Screen (পুরুষ | মহিলা) ---
  if (!selectedGender) {
    return (
      <div className="space-y-5 py-2">
        <div className="text-center max-w-xl mx-auto space-y-1.5">
          <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--theme-heading)]">
            আপনার জন্য 3D Virtual Try-On শুরু করুন
          </h2>
          <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)]">
            পুরুষ অথবা মহিলা নির্বাচন করে ৩৬০° Realistic 3D স্টুডিওতে পছন্দমতো পোশাক ও Accessories মিলিয়ে দেখুন
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-6 max-w-4xl mx-auto">
          {/* Male Selection Card */}
          <button
            type="button"
            onClick={() => handleSelectGender('male')}
            className="group bg-white rounded-3xl border border-slate-200 hover:border-[var(--theme-btn-primary)] p-2.5 sm:p-4 text-left flex flex-col items-center gap-3 shadow-[0_8px_30px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_40px_rgba(15,23,42,0.1)] transition duration-300 cursor-pointer"
          >
            <div className="w-full aspect-[3/4] rounded-2xl overflow-hidden bg-white flex items-end justify-center">
              <img
                src={malePreviewImg}
                alt="পুরুষ Realistic Full Body 3D Model"
                className="w-full h-full object-contain object-bottom group-hover:scale-[1.03] transition duration-500"
              />
            </div>
            <div className="w-full text-center space-y-1 pb-1">
              <div className="text-base sm:text-xl font-extrabold text-slate-900">
                ১. পুরুষ
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500">
                পাঞ্জাবি · পায়জামা · জুতা · ঘড়ি · চশমা
              </p>
              <div className="pt-1.5">
                <span className="inline-flex items-center justify-center min-h-[36px] sm:min-h-[40px] px-4 sm:px-6 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold group-hover:bg-[var(--theme-btn-primary-hover)] transition">
                  পুরুষ স্টুডিও খুলুন
                </span>
              </div>
            </div>
          </button>

          {/* Female Selection Card */}
          <button
            type="button"
            onClick={() => handleSelectGender('female')}
            className="group bg-white rounded-3xl border border-slate-200 hover:border-[var(--theme-btn-primary)] p-2.5 sm:p-4 text-left flex flex-col items-center gap-3 shadow-[0_8px_30px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_40px_rgba(15,23,42,0.1)] transition duration-300 cursor-pointer"
          >
            <div className="w-full aspect-[3/4] rounded-2xl overflow-hidden bg-white flex items-end justify-center">
              <img
                src={femalePreviewImg}
                alt="মহিলা Realistic Full Body 3D Model"
                className="w-full h-full object-contain object-bottom group-hover:scale-[1.03] transition duration-500"
              />
            </div>
            <div className="w-full text-center space-y-1 pb-1">
              <div className="text-base sm:text-xl font-extrabold text-slate-900">
                ২. মহিলা
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500">
                থ্রি-পিস · সালোয়ার · কামিজ · ওড়না · জুতা
              </p>
              <div className="pt-1.5">
                <span className="inline-flex items-center justify-center min-h-[36px] sm:min-h-[40px] px-4 sm:px-6 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold group-hover:bg-[var(--theme-btn-primary-hover)] transition">
                  মহিলা স্টুডিও খুলুন
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // --- STEP 2: Active Realistic 3D Try-On Studio ---
  return (
    <div className="space-y-4">
      {/* Top Gender Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setSelectedGender(null)}
          className="min-h-[38px] px-3 rounded-xl bg-white border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)] inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>পুরুষ / মহিলা পরিবর্তন</span>
        </button>

        <div className="inline-flex items-center rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] p-1 gap-1">
          <button
            type="button"
            onClick={() => handleSelectGender('male')}
            className={`min-h-[34px] px-4 rounded-lg text-xs font-bold transition cursor-pointer ${
              selectedGender === 'male'
                ? 'bg-[var(--theme-btn-primary)] text-white'
                : 'text-[var(--theme-heading)] hover:bg-slate-100'
            }`}
          >
            পুরুষ
          </button>
          <button
            type="button"
            onClick={() => handleSelectGender('female')}
            className={`min-h-[34px] px-4 rounded-lg text-xs font-bold transition cursor-pointer ${
              selectedGender === 'female'
                ? 'bg-[var(--theme-btn-primary)] text-white'
                : 'text-[var(--theme-heading)] hover:bg-slate-100'
            }`}
          >
            মহিলা
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Dominant Pure White Interactive 3D Stage */}
        <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-20">
          <TryOn3DViewer
            gender={selectedGender}
            avatarAsset={activeAvatarAsset}
            wearableAssets={genderWearableAssets}
            selections={selections}
            cameraPreset={cameraPreset}
            zoomCommand={zoomCommand}
            emptyAvatarReferenceImage={
              selectedGender === 'female' ? femalePreviewImg : malePreviewImg
            }
            className="h-[460px] sm:h-[560px] lg:h-[600px]"
          >
            {activeAvatarAsset && (
              <>
                {/* Top-left hint (solid pill, NO backdrop-blur) */}
                <div className="pointer-events-none absolute top-3 left-3 z-10 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-xs text-[10.5px] font-bold text-slate-700">
                  360° Studio • ড্র্যাগ ও পিন্চ করে দেখুন
                </div>

                {/* Zoom controls */}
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

                {/* Camera Preset Strip */}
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
              </>
            )}
          </TryOn3DViewer>

          {/* Switch between uploaded Realistic Avatars for this gender */}
          {activeGenderAvatars.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-[11px] font-bold text-[var(--theme-text-secondary)] shrink-0">
                Avatar:
              </span>
              {activeGenderAvatars.map((av) => (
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

        {/* RIGHT: Wardrobe Category Picker + Outfit Summary */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--theme-heading)]">
                {selectedGender === 'female' ? 'মহিলার পোশাক ও Accessories' : 'পুরুষের পোশাক ও Accessories'}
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

            {/* Category Tabs (5 Male / 6 Female) */}
            <div
              className={`grid gap-1.5 ${
                wearableCategories.length === 6 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-5'
              }`}
            >
              {wearableCategories.map((cat) => {
                const isActive = activeCategory === cat.id;
                const hasSelection = Boolean(selections[cat.id]);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[10px] font-bold transition cursor-pointer ${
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

            {/* Items List */}
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
              {activeCandidates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--theme-border-strong)] bg-white p-6 text-center space-y-1">
                  <p className="text-xs font-bold text-[var(--theme-heading)]">
                    এই ক্যাটাগরিতে এখনো কোনো 3D মডেল বা পণ্য যুক্ত হয়নি
                  </p>
                  <p className="text-[11px] text-[var(--theme-text-secondary)]">
                    Admin Panel → Settings → 3D Asset Management থেকে GLB/GLTF মডেল আপলোড করতে পারবেন।
                  </p>
                </div>
              ) : (
                activeCandidates.map((cand) => {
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
                          <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700">
                            3D
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[var(--theme-heading)] truncate">
                              {cand.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                            {typeof cand.price === 'number' && cand.price > 0 ? (
                              <>
                                <span className="font-extrabold font-mono-num text-[var(--theme-heading)]">
                                  {formatBDT(cand.price)}
                                </span>
                                {cand.hasDiscount && cand.regularPrice && (
                                  <span className="font-mono-num text-slate-400 line-through">
                                    {formatBDT(cand.regularPrice)}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-[var(--theme-text-secondary)]">
                                3D ট্রাই-অন মডেল
                              </span>
                            )}
                            {cand.asset && (
                              <span className="text-emerald-700 font-bold">· 3D Ready</span>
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
                        {active ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Summary & Checkout Actions */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                নির্বাচিত কম্বো ({selectedList.length}/{wearableCategories.length})
              </h3>
              <span className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                মোট মূল্য স্বয়ংক্রিয়ভাবে হিসাব হবে
              </span>
            </div>

            {selectedList.length === 0 ? (
              <p className="text-xs text-[var(--theme-text-secondary)] py-3 text-center">
                উপরের ক্যাটাগরি থেকে পছন্দমতো পোশাক বা Accessories নির্বাচন করুন।
              </p>
            ) : (
              <div className="space-y-2 divide-y divide-[var(--theme-border)]">
                {selectedList.map((item) => (
                  <div
                    key={item.category}
                    className="pt-2 first:pt-0 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-[var(--theme-heading)] truncate">
                      {item.name}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                        {typeof item.price === 'number' && item.price > 0
                          ? formatBDT(item.price)
                          : '3D'}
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
          </div>
        </div>
      </div>
    </div>
  );
};
