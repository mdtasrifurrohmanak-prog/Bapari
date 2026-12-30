import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  History,
  Images,
  Package,
  Plus,
  Power,
  RotateCw,
  Search,
  Sliders,
  Sparkles,
  Square,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  deleteCloudProduct,
  deleteCloudProductsBulk,
  saveCloudProduct,
  toggleCloudProductActive,
  toggleCloudProductFeatured,
} from '../firebase/cloudStore';
import { fetchProductImages, makeProductImageId } from '../firebase/productImagesStore';
import type {
  MainCategory,
  Product,
  ProductColorVariant,
  ProductCost,
  ProductDiscount,
  ProductSizeStock,
  ProductVariant,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import { VariantInventoryEditor } from '../components/VariantInventoryEditor';
import {
  ProductGalleryManager,
  type EditableGalleryImage,
} from '../components/ProductGalleryManager';
import {
  ProductColorVariantManager,
  type EditableColorVariant,
} from '../components/ProductColorVariantManager';
import { ProductSizeStockManager } from '../components/ProductSizeStockManager';
import { ProductDiscountEditor } from '../components/ProductDiscountEditor';
import {
  computeTotalVariantStock,
  formatProductColorsPreview,
  formatProductSizesPreview,
  getOrderedColors,
  getOrderedSizes,
  hasStructuredVariants,
  summarizeColorsForLegacyField,
  summarizeSizesForLegacyField,
} from '../utils/variants';
import {
  calculateProductPrice,
  getProductDiscountScheduleStatus,
} from '../utils/productPricing';
import {
  generateCategoryProductCode,
  getCategoryMeta,
  getSubCategories,
  inferMainCategory,
  inferStockMovementCategory,
  MAIN_CATEGORIES,
} from '../utils/categories';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT, parsePositivePrice } from '../utils/money';
import { canViewPurchasePrice } from '../utils/permissions';
import {
  analyzeProductWithAI,
  applyStudioPhotoEdits,
  DEFAULT_PHOTO_EDIT,
  PHOTO_PRESETS,
  type PhotoEditSettings,
} from '../utils/productAiStudio';
import { compressProductImage } from '../utils/security';

const DEFAULT_DISCOUNT: ProductDiscount = {
  enabled: false,
  type: 'percentage',
  value: 0,
  startAt: '',
  endAt: '',
};

interface InventoryViewProps {
  products: Product[];
  productCosts: ProductCost[] | null;
  stockMovements: StockMovement[];
  actor: UserRoleProfile;
  selectedMainCategory?: MainCategory | 'all';
  onMainCategoryChange?: (cat: MainCategory | 'all') => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  productCosts,
  stockMovements,
  actor,
  selectedMainCategory = 'all',
  onMainCategoryChange,
}) => {
  const isOwner = actor.role === 'owner';
  const showPurchasePrice = canViewPurchasePrice(actor);
  const costsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of productCosts ?? []) map.set(c.productId, c.purchaseCost);
    return map;
  }, [productCosts]);

  const [tab, setTab] = useState<'catalog' | 'movements'>('catalog');
  const [localMainCategory, setLocalMainCategory] = useState<MainCategory | 'all'>(selectedMainCategory);
  const activeMainCategory = onMainCategoryChange ? selectedMainCategory : localMainCategory;
  const setActiveMainCategory = (cat: MainCategory | 'all') => {
    setLocalMainCategory(cat);
    onMainCategoryChange?.(cat);
    setCategoryFilter('all');
    setSelectedIds([]);
  };

  useEffect(() => {
    setLocalMainCategory(selectedMainCategory);
    setCategoryFilter('all');
  }, [selectedMainCategory]);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [starringId, setStarringId] = useState<string | null>(null);
  const [togglingActiveId, setTogglingActiveId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | undefined>(undefined);
  const [formMainCategory, setFormMainCategory] = useState<MainCategory>('shoes');
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formCategory, setFormCategory] = useState('Shoes');
  const [formSize, setFormSize] = useState('');
  const [formColor, setFormColor] = useState('');
  const [formSizes, setFormSizes] = useState<string[]>([]);
  const [formColors, setFormColors] = useState<string[]>([]);
  const [formVariants, setFormVariants] = useState<ProductVariant[]>([]);
  const [formColorVariants, setFormColorVariants] = useState<EditableColorVariant[]>([]);
  const [formSizeStocks, setFormSizeStocks] = useState<ProductSizeStock[]>([]);
  const [formDiscount, setFormDiscount] = useState<ProductDiscount>({ ...DEFAULT_DISCOUNT });
  const [formGalleryImages, setFormGalleryImages] = useState<EditableGalleryImage[]>([]);
  const [formGalleryLoading, setFormGalleryLoading] = useState(false);
  const [formRemovedImageIds, setFormRemovedImageIds] = useState<string[]>([]);
  const [formActive, setFormActive] = useState(true);
  const [formIsFeatured, setFormIsFeatured] = useState(false);
  const [showAdvancedMatrix, setShowAdvancedMatrix] = useState(false);
  const [formPurchaseCost, setFormPurchaseCost] = useState('');
  const [formSellingPrice, setFormSellingPrice] = useState('');
  const [formStock, setFormStock] = useState('0');
  const [formLowThreshold, setFormLowThreshold] = useState('3');
  const [formSupplier, setFormSupplier] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formStockNote, setFormStockNote] = useState('');
  const [rawUploadedImage, setRawUploadedImage] = useState('');
  const [editSettings, setEditSettings] = useState<PhotoEditSettings>(DEFAULT_PHOTO_EDIT);
  const [activePresetId, setActivePresetId] = useState('original');
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [autoAiOnUpload, setAutoAiOnUpload] = useState(true);
  const [aiHintText, setAiHintText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiError, setAiError] = useState('');
  const [imageRendering, setImageRendering] = useState(false);

  const editJobRef = useRef(0);
  const galleryFetchGenRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);
  const lastAiFillRef = useRef<{ name: string; desc: string; color: string; size: string }>({
    name: '',
    desc: '',
    color: '',
    size: '',
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const mainCategoryCounts = useMemo(() => {
    const counts: Record<MainCategory, { products: number; stock: number; lowStock: number }> = {
      shoes: { products: 0, stock: 0, lowStock: 0 },
      panjabi: { products: 0, stock: 0, lowStock: 0 },
      'three-piece': { products: 0, stock: 0, lowStock: 0 },
    };
    for (const p of products) {
      const cat = inferMainCategory(p);
      counts[cat].products += 1;
      counts[cat].stock += Math.max(0, Number(p.stockQuantity) || 0);
      if (p.active && p.stockQuantity <= p.lowStockThreshold) {
        counts[cat].lowStock += 1;
      }
    }
    return counts;
  }, [products]);

  const scopedProducts = useMemo(() => {
    if (activeMainCategory === 'all') return products;
    return products.filter((p) => inferMainCategory(p) === activeMainCategory);
  }, [products, activeMainCategory]);

  const scopedMovements = useMemo(() => {
    if (activeMainCategory === 'all') return stockMovements;
    return stockMovements.filter(
      (m) => inferStockMovementCategory(m, productsById) === activeMainCategory
    );
  }, [stockMovements, activeMainCategory, productsById]);

  const availableSubCategories = useMemo(() => {
    if (activeMainCategory !== 'all') {
      return getSubCategories(activeMainCategory);
    }
    const set = new Set<string>();
    for (const mc of MAIN_CATEGORIES) {
      for (const s of mc.subCategories) set.add(s);
    }
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [activeMainCategory, products]);

  const lowStockProducts = useMemo(
    () => scopedProducts.filter((p) => p.active && p.stockQuantity <= p.lowStockThreshold),
    [scopedProducts]
  );

  const scopedStockTotal = useMemo(
    () => scopedProducts.reduce((sum, p) => sum + Math.max(0, Number(p.stockQuantity) || 0), 0),
    [scopedProducts]
  );

  const featuredCount = useMemo(
    () => scopedProducts.filter((p) => p.isFeatured === true).length,
    [scopedProducts]
  );

  const activeCount = useMemo(
    () => scopedProducts.filter((p) => p.active !== false).length,
    [scopedProducts]
  );

  const inactiveCount = useMemo(
    () => scopedProducts.filter((p) => p.active === false).length,
    [scopedProducts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter === 'active' && p.active === false) return false;
      if (statusFilter === 'inactive' && p.active !== false) return false;
      if (lowStockOnly && p.stockQuantity > p.lowStockThreshold) return false;
      if (featuredOnly && p.isFeatured !== true) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.supplierName || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.colorVariants || []).some((cv) => cv.name.toLowerCase().includes(q)) ||
        (p.sizeStocks || []).some((ss) => ss.size.toLowerCase().includes(q))
      );
    });
  }, [scopedProducts, search, categoryFilter, statusFilter, lowStockOnly, featuredOnly]);

  const handleToggleFeatured = async (p: Product) => {
    if (!isOwner || starringId === p.id) return;
    setError('');
    setStarringId(p.id);
    try {
      await toggleCloudProductFeatured(p.id, !(p.isFeatured === true), actor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Star পরিবর্তন করা যায়নি।');
    } finally {
      setStarringId(null);
    }
  };

  const handleToggleActive = async (p: Product) => {
    if (!isOwner || togglingActiveId === p.id) return;
    setError('');
    setTogglingActiveId(p.id);
    try {
      await toggleCloudProductActive(p.id, p.active === false, actor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setTogglingActiveId(null);
    }
  };

  const categorySearchPlaceholder =
    activeMainCategory === 'shoes'
      ? 'জুতার নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
      : activeMainCategory === 'panjabi'
        ? 'পাঞ্জাবির নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
        : activeMainCategory === 'three-piece'
          ? 'থ্রি পিসের নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
          : 'পণ্যের নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...';

  const syncMainImageIntoGallery = (nextUrl: string) => {
    if (!nextUrl) return;
    setFormGalleryImages((prev) => {
      if (prev.length === 0) {
        return [
          {
            id: makeProductImageId('gal'),
            imageDataUrl: nextUrl,
            label: '',
            isMain: true,
            createdAt: new Date().toISOString(),
          },
        ];
      }
      const mainIdx = prev.findIndex((g) => g.isMain);
      const targetIdx = mainIdx >= 0 ? mainIdx : 0;
      return prev.map((g, idx) =>
        idx === targetIdx ? { ...g, imageDataUrl: nextUrl, isMain: true } : { ...g, isMain: false }
      );
    });
  };

  const runPhotoRender = async (sourceImg: string, nextSettings: PhotoEditSettings) => {
    if (!sourceImg) return;
    const jobId = ++editJobRef.current;
    setImageRendering(true);
    try {
      const processed = await applyStudioPhotoEdits(sourceImg, nextSettings);
      if (editJobRef.current === jobId) {
        setFormImage(processed);
        syncMainImageIntoGallery(processed);
      }
    } catch (err) {
      if (editJobRef.current === jobId) {
        setError(err instanceof Error ? err.message : 'ছবি এডিট করা যায়নি।');
      }
    } finally {
      if (editJobRef.current === jobId) {
        setImageRendering(false);
      }
    }
  };

  const updateStudioSettings = (
    patch: Partial<PhotoEditSettings>,
    presetId = 'custom',
    immediate = false
  ) => {
    const next = { ...editSettings, ...patch };
    setEditSettings(next);
    setActivePresetId(presetId);
    setCompareOriginal(false);
    if (!rawUploadedImage) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (immediate) {
      void runPhotoRender(rawUploadedImage, next);
    } else {
      debounceTimerRef.current = window.setTimeout(() => {
        void runPhotoRender(rawUploadedImage, next);
      }, 60);
    }
  };

  const resetStudioPhotoState = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    editJobRef.current += 1;
    setEditSettings(DEFAULT_PHOTO_EDIT);
    setActivePresetId('original');
    setShowPhotoEditor(false);
    setCompareOriginal(false);
    setAiHintText('');
    setAiLoading(false);
    setAiMessage('');
    setAiError('');
    setImageRendering(false);
    lastAiFillRef.current = { name: '', desc: '', color: '', size: '' };
  };

  const openAddModal = () => {
    resetStudioPhotoState();
    galleryFetchGenRef.current += 1;
    const initialCat: MainCategory = activeMainCategory === 'all' ? 'shoes' : activeMainCategory;
    const catMeta = getCategoryMeta(initialCat);
    setEditingProduct(undefined);
    setFormMainCategory(initialCat);
    setFormName('');
    setFormCode(generateCategoryProductCode(initialCat, products));
    setFormCategory(catMeta.defaultSubCategory);
    setFormSize('');
    setFormColor('');
    setFormSizes([]);
    setFormColors([]);
    setFormVariants([]);
    setFormColorVariants([]);
    setFormSizeStocks([]);
    setFormDiscount({ ...DEFAULT_DISCOUNT });
    setFormGalleryImages([]);
    setFormGalleryLoading(false);
    setFormRemovedImageIds([]);
    setFormActive(true);
    setFormIsFeatured(false);
    setShowAdvancedMatrix(false);
    setFormPurchaseCost('');
    setFormSellingPrice('');
    setFormStock('0');
    setFormLowThreshold('3');
    setFormSupplier('');
    setFormDesc('');
    setFormImage('');
    setRawUploadedImage('');
    setFormStockNote('');
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    resetStudioPhotoState();
    const fetchGen = ++galleryFetchGenRef.current;
    const mainCat = inferMainCategory(p);
    setEditingProduct(p);
    setFormMainCategory(mainCat);
    setFormName(p.name);
    setFormCode(p.code);
    setFormCategory(p.category || getCategoryMeta(mainCat).defaultSubCategory);
    setFormSize(p.size);
    setFormColor(p.color);
    const existingSizes = getOrderedSizes(p);
    const existingColors = getOrderedColors(p);
    const existingVariants = Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : [];
    setFormSizes(existingSizes);
    setFormColors(existingColors);
    setFormVariants(existingVariants);

    // Hydrate Size Stock records (backward compatible with legacy products)
    const hydratedSizeStocks: ProductSizeStock[] =
      Array.isArray(p.sizeStocks) && p.sizeStocks.length > 0
        ? p.sizeStocks.map((s) => ({
            size: s.size,
            stockQuantity: Math.max(0, Math.floor(Number(s.stockQuantity) || 0)),
          }))
        : existingSizes.map((s) => ({
            size: s,
            stockQuantity: existingVariants
              .filter((v) => v.size.trim().toLowerCase() === s.trim().toLowerCase())
              .reduce((sum, v) => sum + Math.max(0, Math.floor(Number(v.stock) || 0)), 0),
          }));
    setFormSizeStocks(hydratedSizeStocks);

    // Hydrate Color Variant records (backward compatible with legacy products)
    const hydratedColorVariants: EditableColorVariant[] =
      Array.isArray(p.colorVariants) && p.colorVariants.length > 0
        ? p.colorVariants.map((cv) => ({
            id: cv.id,
            name: cv.name,
            hex: cv.hex || '#111827',
            extraPrice: Math.max(0, Number(cv.extraPrice) || 0),
            stockQuantity: Math.max(0, Math.floor(Number(cv.stockQuantity) || 0)),
            imageId: cv.imageId || undefined,
          }))
        : existingColors.map((col, idx) => ({
            id: `clr_leg_${idx}_${col.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'c'}`,
            name: col,
            hex: '#111827',
            extraPrice: 0,
            stockQuantity: existingVariants
              .filter((v) => v.color.trim().toLowerCase() === col.trim().toLowerCase())
              .reduce((sum, v) => sum + Math.max(0, Math.floor(Number(v.stock) || 0)), 0),
          }));
    setFormColorVariants(hydratedColorVariants);

    setFormDiscount(
      p.discount
        ? {
            enabled: Boolean(p.discount.enabled),
            type: p.discount.type === 'fixed' ? 'fixed' : 'percentage',
            value: Math.max(0, Number(p.discount.value) || 0),
            startAt: p.discount.startAt || '',
            endAt: p.discount.endAt || '',
          }
        : { ...DEFAULT_DISCOUNT }
    );
    setFormActive(p.active !== false);
    setFormIsFeatured(p.isFeatured === true);
    setFormRemovedImageIds([]);
    setShowAdvancedMatrix(
      existingVariants.length > 0 && existingSizes.length > 0 && existingColors.length > 0
    );

    setFormPurchaseCost(String(costsMap.get(p.id) ?? 0));
    const existingSell = parsePositivePrice(p.sellingPrice);
    setFormSellingPrice(existingSell !== undefined ? String(existingSell) : '');
    setFormStock(
      String(existingVariants.length > 0 ? computeTotalVariantStock(existingVariants) : p.stockQuantity)
    );
    setFormLowThreshold(String(p.lowStockThreshold));
    setFormSupplier(p.supplierName);
    setFormDesc(p.description);
    setFormImage(p.imageDataUrl);
    setRawUploadedImage(p.imageDataUrl);
    setFormStockNote('');
    setError('');

    // Seed gallery immediately with existing Main Image while subcollection hydrates
    const seedGallery: EditableGalleryImage[] = p.imageDataUrl
      ? [
          {
            id: makeProductImageId('gal'),
            imageDataUrl: p.imageDataUrl,
            label: '',
            isMain: true,
            createdAt: p.updatedAt || p.createdAt,
          },
        ]
      : [];
    setFormGalleryImages(seedGallery);
    setFormGalleryLoading(true);
    setModalOpen(true);

    void fetchProductImages(p.id)
      .then(({ gallery, byColorId }) => {
        if (galleryFetchGenRef.current !== fetchGen) return;
        if (gallery.length > 0) {
          const mapped: EditableGalleryImage[] = gallery.map((g, idx) => ({
            id: g.id,
            imageDataUrl: g.imageDataUrl,
            label: g.label || '',
            isMain: g.isMain === true,
            createdAt: g.createdAt,
          }));
          if (!mapped.some((g) => g.isMain)) {
            mapped[0] = { ...mapped[0], isMain: true };
          }
          setFormGalleryImages(mapped);
          const mainEntry = mapped.find((g) => g.isMain) ?? mapped[0];
          if (mainEntry?.imageDataUrl) {
            setFormImage(mainEntry.imageDataUrl);
            setRawUploadedImage(mainEntry.imageDataUrl);
          }
        }
        if (Object.keys(byColorId).length > 0) {
          setFormColorVariants((prev) =>
            prev.map((cv) => {
              const matched = byColorId[cv.id];
              return matched
                ? {
                    ...cv,
                    imageId: matched.id,
                    imageDataUrl: matched.imageDataUrl,
                    imageCreatedAt: matched.createdAt,
                  }
                : cv;
            })
          );
        }
      })
      .catch(() => {
        if (galleryFetchGenRef.current !== fetchGen) return;
        setError('অতিরিক্ত গ্যালারি ছবি লোড করতে সমস্যা হয়েছে।');
      })
      .finally(() => {
        if (galleryFetchGenRef.current === fetchGen) {
          setFormGalleryLoading(false);
        }
      });
  };

  const handleFormMainCategoryChange = (nextCat: MainCategory) => {
    setFormMainCategory(nextCat);
    const meta = getCategoryMeta(nextCat);
    if (!meta.subCategories.includes(formCategory)) {
      setFormCategory(meta.defaultSubCategory);
    }
    if (!editingProduct && /^(SH|PJ|TP)-\d+$/i.test(formCode.trim())) {
      setFormCode(generateCategoryProductCode(nextCat, products));
    }
  };

  const runAiProductAssistant = async (
    overrideSourceImage?: string,
    overrideBaseSettings?: PhotoEditSettings
  ) => {
    const targetImg = overrideSourceImage ?? rawUploadedImage;
    setAiError('');
    setAiMessage('');
    setAiLoading(true);
    try {
      const result = await analyzeProductWithAI({
        imageDataUrl: targetImg || undefined,
        hintText: aiHintText.trim() || undefined,
        currentName: formName.trim() || undefined,
        currentCategory: formCategory,
        mainCategory: formMainCategory,
      });

      const prevAi = lastAiFillRef.current;
      if (result.name && (!formName.trim() || formName === prevAi.name)) {
        setFormName(result.name);
      }
      const allowedSubs = getSubCategories(formMainCategory);
      if (result.category && allowedSubs.includes(result.category)) {
        setFormCategory(result.category);
      }
      if (result.color && (!formColor.trim() || formColor === prevAi.color)) {
        setFormColor(result.color);
      }
      if (result.size && (!formSize.trim() || formSize === prevAi.size)) {
        setFormSize(result.size);
      }
      if (result.description && (!formDesc.trim() || formDesc === prevAi.desc)) {
        setFormDesc(result.description);
      }

      lastAiFillRef.current = {
        name: result.name || prevAi.name,
        desc: result.description || prevAi.desc,
        color: result.color || prevAi.color,
        size: result.size || prevAi.size,
      };

      if (targetImg && result.recommendedEdit) {
        const baseSettings = overrideBaseSettings ?? editSettings;
        const aiPhotoSettings: PhotoEditSettings = {
          ...baseSettings,
          brightness: result.recommendedEdit.brightness,
          contrast: result.recommendedEdit.contrast,
          saturation: result.recommendedEdit.saturation,
          warmth: result.recommendedEdit.warmth,
          whiteLift: result.recommendedEdit.whiteLift,
          sharpen: result.recommendedEdit.sharpen,
        };
        setEditSettings(aiPhotoSettings);
        setActivePresetId('ai_studio');
        setCompareOriginal(false);
        setShowPhotoEditor(true);
        await runPhotoRender(targetImg, aiPhotoSettings);
      }

      setAiMessage(
        result.recommendedEdit?.reasonBn ||
          'AI পণ্যের নাম, বিবরণ ও ছবির স্টুডিও মান সফলভাবে সাজিয়েছে।'
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI সহকারী ব্যবহার করা যায়নি।');
    } finally {
      setAiLoading(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setAiError('');
    setAiMessage('');
    try {
      const dataUrl = await compressProductImage(file);
      setRawUploadedImage(dataUrl);
      setFormImage(dataUrl);
      syncMainImageIntoGallery(dataUrl);
      setEditSettings(DEFAULT_PHOTO_EDIT);
      setActivePresetId('original');
      setCompareOriginal(false);
      setShowPhotoEditor(true);
      if (autoAiOnUpload) {
        await runAiProductAssistant(dataUrl, DEFAULT_PHOTO_EDIT);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ছবি আপলোড ব্যর্থ হয়েছে।');
    }
  };

  const handleClearImage = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    editJobRef.current += 1;
    const mainEntry = formGalleryImages.find((g) => g.isMain) ?? formGalleryImages[0];
    if (mainEntry) {
      setFormRemovedImageIds((prev) => Array.from(new Set([...prev, mainEntry.id])));
      const remaining = formGalleryImages.filter((g) => g.id !== mainEntry.id);
      if (remaining.length > 0) {
        remaining[0] = { ...remaining[0], isMain: true };
        setFormGalleryImages(remaining);
        setRawUploadedImage(remaining[0].imageDataUrl);
        setFormImage(remaining[0].imageDataUrl);
      } else {
        setFormGalleryImages([]);
        setRawUploadedImage('');
        setFormImage('');
      }
    } else {
      setRawUploadedImage('');
      setFormImage('');
    }
    setEditSettings(DEFAULT_PHOTO_EDIT);
    setActivePresetId('original');
    setShowPhotoEditor(false);
    setCompareOriginal(false);
  };

  const handleColorVariantsChange = (
    next: EditableColorVariant[],
    removedImageIds?: string[]
  ) => {
    setFormColorVariants(next);
    setFormColors(next.map((c) => c.name));
    if (removedImageIds?.length) {
      setFormRemovedImageIds((prev) => Array.from(new Set([...prev, ...removedImageIds])));
    }
    // Keep matrix variants consistent if a color was removed
    if (formVariants.length > 0) {
      const allowed = new Set(next.map((c) => c.name.trim().toLowerCase()));
      setFormVariants((prev) =>
        next.length === 0 ? prev : prev.filter((v) => !v.color || allowed.has(v.color.trim().toLowerCase()))
      );
    }
  };

  const handleSizeStocksChange = (next: ProductSizeStock[]) => {
    setFormSizeStocks(next);
    setFormSizes(next.map((s) => s.size));
    if (formVariants.length > 0) {
      const allowed = new Set(next.map((s) => s.size.trim().toLowerCase()));
      setFormVariants((prev) =>
        next.length === 0 ? prev : prev.filter((v) => !v.size || allowed.has(v.size.trim().toLowerCase()))
      );
    }
  };

  const resolvedStockSummary = useMemo(() => {
    const usesMatrix =
      showAdvancedMatrix &&
      formVariants.length > 0 &&
      formSizeStocks.length > 0 &&
      formColorVariants.length > 0;
    if (usesMatrix) {
      return {
        mode: 'matrix' as const,
        total: computeTotalVariantStock(formVariants),
        label: 'মোট ভ্যারিয়েন্ট স্টক (স্বয়ংক্রিয়)',
        auto: true,
      };
    }
    if (formSizeStocks.length > 0 && formColorVariants.length === 0) {
      return {
        mode: 'size' as const,
        total: formSizeStocks.reduce((sum, s) => sum + Math.max(0, Math.floor(Number(s.stockQuantity) || 0)), 0),
        label: 'মোট সাইজ স্টক (স্বয়ংক্রিয়)',
        auto: true,
      };
    }
    if (formColorVariants.length > 0 && formSizeStocks.length === 0) {
      return {
        mode: 'color' as const,
        total: formColorVariants.reduce((sum, c) => sum + Math.max(0, Math.floor(Number(c.stockQuantity) || 0)), 0),
        label: 'মোট কালার স্টক (স্বয়ংক্রিয়)',
        auto: true,
      };
    }
    if (formColorVariants.length > 0 && formSizeStocks.length > 0) {
      return {
        mode: 'color-plus-size' as const,
        total: formColorVariants.reduce((sum, c) => sum + Math.max(0, Math.floor(Number(c.stockQuantity) || 0)), 0),
        label: 'মোট কালার স্টক (স্বয়ংক্রিয়)',
        auto: true,
      };
    }
    return {
      mode: 'manual' as const,
      total: Math.max(0, parseInt(formStock, 10) || 0),
      label: 'বর্তমান স্টক *',
      auto: false,
    };
  }, [showAdvancedMatrix, formVariants, formSizeStocks, formColorVariants, formStock]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const parsedSellingPrice = formSellingPrice.trim()
        ? parsePositivePrice(formSellingPrice)
        : undefined;

      const effectiveColors =
        formColorVariants.length > 0 ? formColorVariants.map((c) => c.name) : formColors;
      const effectiveSizes =
        formSizeStocks.length > 0 ? formSizeStocks.map((s) => s.size) : formSizes;

      let resolvedVariants: ProductVariant[] | undefined;
      if (resolvedStockSummary.mode === 'matrix') {
        resolvedVariants = formVariants;
      } else if (resolvedStockSummary.mode === 'size') {
        resolvedVariants = formSizeStocks.map((s) => ({
          size: s.size,
          color: '',
          stock: Math.max(0, Math.floor(Number(s.stockQuantity) || 0)),
        }));
      } else if (resolvedStockSummary.mode === 'color') {
        resolvedVariants = formColorVariants.map((c) => ({
          size: '',
          color: c.name,
          stock: Math.max(0, Math.floor(Number(c.stockQuantity) || 0)),
        }));
      } else {
        resolvedVariants = undefined;
      }

      const colorVariantsPayload: ProductColorVariant[] | undefined =
        formColorVariants.length > 0
          ? formColorVariants.map((c) => ({
              id: c.id,
              name: c.name,
              hex: c.hex,
              extraPrice: Math.max(0, Number(c.extraPrice) || 0),
              stockQuantity: Math.max(0, Math.floor(Number(c.stockQuantity) || 0)),
              hasImage: Boolean(c.imageDataUrl && c.imageId),
              imageId: c.imageDataUrl && c.imageId ? c.imageId : '',
            }))
          : undefined;

      const colorImagesPayload = formColorVariants
        .filter((c) => Boolean(c.imageDataUrl))
        .map((c) => ({
          id: c.imageId || makeProductImageId('clr'),
          colorId: c.id,
          imageDataUrl: c.imageDataUrl!,
          label: c.name,
          createdAt: c.imageCreatedAt,
        }));

      const galleryPayload = formGalleryImages.map((g, idx) => ({
        id: g.id,
        imageDataUrl: g.imageDataUrl,
        label: g.label,
        isMain: g.isMain,
        sortOrder: idx,
        createdAt: g.createdAt,
      }));

      const usesStructured = Boolean(
        effectiveSizes.length > 0 || effectiveColors.length > 0 || (resolvedVariants && resolvedVariants.length > 0)
      );
      const mainGalleryEntry = galleryPayload.find((g) => g.isMain) ?? galleryPayload[0];

      await saveCloudProduct(
        {
          id: editingProduct?.id,
          name: formName,
          code: formCode,
          mainCategory: formMainCategory,
          category: formCategory,
          size: usesStructured ? summarizeSizesForLegacyField(effectiveSizes, formSize) : formSize,
          color: usesStructured ? summarizeColorsForLegacyField(effectiveColors, formColor) : formColor,
          sizes: effectiveSizes.length > 0 ? effectiveSizes : undefined,
          colors: effectiveColors.length > 0 ? effectiveColors : undefined,
          variants: resolvedVariants,
          colorVariants: colorVariantsPayload,
          sizeStocks: formSizeStocks.length > 0 ? formSizeStocks : undefined,
          discount: formDiscount,
          galleryImages: galleryPayload,
          colorImages: colorImagesPayload,
          removedImageIds: formRemovedImageIds,
          purchaseCost: parseFloat(formPurchaseCost) || 0,
          sellingPrice: parsedSellingPrice,
          stockQuantity: resolvedStockSummary.total,
          lowStockThreshold: parseInt(formLowThreshold, 10) || 3,
          supplierName: formSupplier,
          description: formDesc,
          imageDataUrl: mainGalleryEntry?.imageDataUrl ?? formImage,
          isFeatured: formIsFeatured,
          active: formActive,
          stockNote: formStockNote,
        },
        editingProduct,
        products,
        actor
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পণ্য সংরক্ষণ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const toggleSelectProduct = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filtered.map((p) => p.id)])));
    }
  };

  const handleConfirmDeleteProducts = async () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (deleteTargetIds.length === 1) {
        await deleteCloudProduct(deleteTargetIds[0], actor);
      } else {
        await deleteCloudProductsBulk(deleteTargetIds, actor);
      }
      setSelectedIds((prev) => prev.filter((id) => !deleteTargetIds.includes(id)));
      setDeleteTargetIds(null);
      if (selectedIds.length <= deleteTargetIds.length) {
        setSelectionMode(false);
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'পণ্য ডিলিট করা যায়নি।');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F1F17]">
              {activeMainCategory === 'all'
                ? `পণ্য ও স্টক ইনভেন্টরি (${scopedProducts.length})`
                : `${getCategoryMeta(activeMainCategory).fullLabel} — পণ্য ও স্টক (${scopedProducts.length})`}
            </h2>
            <p className="text-xs text-[#52665C]">
              {isOwner
                ? 'জুতা, পাঞ্জাবি ও থ্রি পিসের পণ্য, বিক্রয়মূল্য, ক্রয়মূল্য ও স্টক আলাদাভাবে পরিচালনা করুন'
                : showPurchasePrice
                  ? 'সকল পণ্যের তালিকা, বর্তমান স্টক ও অনুমোদিত ক্রয়মূল্য (শুধুমাত্র দেখার অনুমতি)'
                  : 'সকল পণ্যের তালিকা ও বর্তমান স্টক'}
            </p>
          </div>
          {isOwner && (
            <div className="flex items-center gap-2 flex-wrap">
              {tab === 'catalog' && scopedProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode((v) => !v);
                    setSelectedIds([]);
                  }}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    selectionMode
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-white border-[#CBD5E1] text-[#0F1F17] hover:bg-[#F7F9F8]'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{selectionMode ? 'বাছাই বাতিল' : 'একাধিক / সব মুছুন'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[44px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[#145335] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {activeMainCategory === 'all'
                    ? 'নতুন পণ্য যোগ করুন'
                    : `${getCategoryMeta(activeMainCategory).labelBn} যোগ করুন`}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Main 3-Category Switcher Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setActiveMainCategory('all')}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition ${
              activeMainCategory === 'all'
                ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                : 'bg-[#F7F9F8] text-[#0F1F17] border-[#DCE5DF] hover:border-[#0D3B26]/40'
            }`}
          >
            সব পণ্য ({products.length})
          </button>
          {MAIN_CATEGORIES.map((mc) => {
            const countInfo = mainCategoryCounts[mc.id];
            const active = activeMainCategory === mc.id;
            return (
              <button
                key={mc.id}
                type="button"
                onClick={() => setActiveMainCategory(mc.id)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                    : 'bg-[#F7F9F8] text-[#0F1F17] border-[#DCE5DF] hover:border-[#0D3B26]/40'
                }`}
              >
                <span>{mc.labelBn} ({mc.labelEn})</span>
                <span className={`font-mono-num ${active ? 'text-[#F2D779]' : 'text-[#52665C]'}`}>
                  {countInfo.products}
                </span>
              </button>
            );
          })}
        </div>

        {/* Category Stock Isolation Metrics */}
        <div className="grid grid-cols-3 gap-2.5 pt-0.5">
          <div className="rounded-xl bg-[#F7F9F8] border border-[#E2E8E4] px-3 py-2.5">
            <div className="text-[11px] text-[#52665C]">মোট আইটেম</div>
            <div className="text-sm sm:text-base font-bold text-[#0F1F17] tabular-nums">
              {scopedProducts.length}টি
            </div>
          </div>
          <div className="rounded-xl bg-[#F7F9F8] border border-[#E2E8E4] px-3 py-2.5">
            <div className="text-[11px] text-[#52665C]">মোট স্টক সংখ্যা</div>
            <div className="text-sm sm:text-base font-bold text-[#0D3B26] tabular-nums">
              {scopedStockTotal}টি
            </div>
          </div>
          <div className="rounded-xl bg-[#F7F9F8] border border-[#E2E8E4] px-3 py-2.5">
            <div className="text-[11px] text-[#52665C]">কম স্টক সতর্কতা</div>
            <div
              className={`text-sm sm:text-base font-bold tabular-nums ${
                lowStockProducts.length > 0 ? 'text-amber-700' : 'text-[#15803D]'
              }`}
            >
              {lowStockProducts.length}টি
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex gap-2 p-1 rounded-xl bg-[#F0F4F1] border border-[#DCE5DF]">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
              tab === 'catalog' ? 'bg-[#0D3B26] text-white' : 'text-[#52665C]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>পণ্য তালিকা ({scopedProducts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
              tab === 'movements' ? 'bg-[#0D3B26] text-white' : 'text-[#52665C]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>স্টক চলাচলের ইতিহাস ({scopedMovements.length})</span>
          </button>
        </div>

        {tab === 'catalog' && (
          <div className="space-y-2.5 pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder={categorySearchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] pl-10 pr-4 text-sm"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all' ? 'bg-[#0D3B26] text-white' : 'bg-[#F0F4F1] text-[#52665C]'
                }`}
              >
                সব ধরন
              </button>
              <button
                type="button"
                onClick={() => setFeaturedOnly((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1 ${
                  featuredOnly
                    ? 'bg-[#C9A227] text-[#082819] border-[#C9A227]'
                    : 'bg-[#FFFDF5] text-[#8C6D14] border-[#E5C158]/60'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${featuredOnly ? 'fill-[#082819]' : 'fill-[#C9A227] text-[#C9A227]'}`} />
                <span>Featured ({featuredCount})</span>
              </button>
              {availableSubCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                    categoryFilter === cat ? 'bg-[#0D3B26] text-white' : 'bg-[#F0F4F1] text-[#52665C]'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 border ${
                  lowStockOnly
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                কম স্টক ({lowStockProducts.length})
              </button>
            </div>

            {/* Active / Inactive Status Filter Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {([
                { id: 'all', label: `সব স্ট্যাটাস (${scopedProducts.length})` },
                { id: 'active', label: `Active (${activeCount})` },
                { id: 'inactive', label: `Inactive (${inactiveCount})` },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 transition ${
                    statusFilter === opt.id
                      ? opt.id === 'inactive'
                        ? 'bg-slate-700 text-white border-slate-700'
                        : 'bg-[#0D3B26] text-white border-[#0D3B26]'
                      : 'bg-white text-[#52665C] border-[#DCE5DF] hover:border-[#0D3B26]/40'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Low Stock Warning */}
      {tab === 'catalog' && lowStockProducts.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-center gap-3 text-xs text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            <strong>স্টক সতর্কতা:</strong> {lowStockProducts.length}টি পণ্যের স্টক কমে গেছে বা শেষের দিকে।
          </span>
        </div>
      )}

      {tab === 'catalog' && isOwner && selectionMode && filtered.length > 0 && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="min-h-[36px] px-3 rounded-lg bg-white border border-rose-200 text-xs font-bold text-[#0F1F17] inline-flex items-center gap-1.5"
            >
              {allFilteredSelected ? (
                <CheckSquare className="w-4 h-4 text-rose-600" />
              ) : (
                <Square className="w-4 h-4 text-[#52665C]" />
              )}
              <span>{allFilteredSelected ? 'সব বাছাই সরান' : `সব নির্বাচন (${filtered.length}টি)`}</span>
            </button>
            <span className="text-xs font-bold text-rose-900">
              নির্বাচিত: {selectedIds.length}টি
            </span>
          </div>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => {
              setDeleteError('');
              setDeleteTargetIds(selectedIds);
            }}
            className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-700 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            <span>নির্বাচিত ({selectedIds.length}) ডিলিট করুন</span>
          </button>
        </div>
      )}

      {tab === 'catalog' ? (
        filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E2E8E4] p-8 text-center text-sm text-[#52665C]">
            কোনো পণ্য পাওয়া যায়নি।
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filtered.map((p) => {
              const isLow = p.stockQuantity <= p.lowStockThreshold;
              const isOut = p.stockQuantity === 0;
              const isInactive = p.active === false;
              const cost = showPurchasePrice ? costsMap.get(p.id) : undefined;
              const isSelected = selectedIds.includes(p.id);
              const sellBase = parsePositivePrice(p.sellingPrice);
              const priceCalc =
                sellBase !== undefined
                  ? calculateProductPrice({ sellingPrice: sellBase, discount: p.discount })
                  : null;
              const schedStatus = getProductDiscountScheduleStatus(p.discount);
              const galleryCount = Math.max(0, Number(p.galleryImageCount) || 0);
              const swatches = Array.isArray(p.colorVariants) ? p.colorVariants : [];
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (isOwner && selectionMode) toggleSelectProduct(p.id);
                  }}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                    isOwner && selectionMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'bg-white border-rose-500 ring-2 ring-rose-200'
                      : isInactive
                        ? 'bg-slate-50/80 border-slate-300'
                        : 'bg-white border-[#E2E8E4]'
                  }`}
                >
                  <div className="flex gap-3.5">
                    {isOwner && selectionMode && (
                      <div className="pt-1 shrink-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectProduct(p.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`${p.name} নির্বাচন করুন`}
                          className="h-5 w-5 accent-rose-600"
                        />
                      </div>
                    )}
                    <div className="relative w-20 h-20 rounded-xl bg-[#F7F9F8] border border-[#E2E8E4] overflow-hidden shrink-0 flex items-center justify-center">
                      {p.imageDataUrl ? (
                        <img
                          src={p.imageDataUrl}
                          alt={p.name}
                          className={`w-full h-full object-cover ${isInactive ? 'opacity-65 grayscale-[30%]' : ''}`}
                        />
                      ) : (
                        <Package className="w-7 h-7 text-[#94A3B8]" />
                      )}
                      {galleryCount > 1 && (
                        <span
                          title={`${galleryCount}টি ছবি`}
                          className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-bold inline-flex items-center gap-0.5 tabular-nums"
                        >
                          <Images className="w-2.5 h-2.5" />
                          <span>{galleryCount}</span>
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-bold text-[#0F1F17] line-clamp-1 min-w-0">
                          {p.name}
                        </div>
                        {isOwner ? (
                          <button
                            type="button"
                            disabled={starringId === p.id}
                            aria-label={
                              p.isFeatured ? 'Featured থেকে সরান' : 'Featured হিসেবে Star দিন'
                            }
                            title={
                              p.isFeatured
                                ? 'Featured থেকে সরান'
                                : 'হোমপেজ Featured-এ দেখাতে Star দিন'
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleFeatured(p);
                            }}
                            className={`w-8 h-8 -mt-1 -mr-1 rounded-full border flex items-center justify-center shrink-0 transition active:scale-90 disabled:opacity-50 ${
                              p.isFeatured
                                ? 'bg-[#FFFDF5] border-[#C9A227] text-[#C9A227]'
                                : 'bg-[#F7F9F8] border-[#DCE5DF] text-[#94A3B8] hover:text-[#C9A227] hover:border-[#C9A227]/60'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${p.isFeatured ? 'fill-[#C9A227] text-[#C9A227]' : ''}`}
                            />
                          </button>
                        ) : (
                          p.isFeatured && (
                            <Star
                              aria-label="Featured পণ্য"
                              className="w-4 h-4 shrink-0 text-[#C9A227] fill-[#C9A227]"
                            />
                          )
                        )}
                      </div>
                      <div className="text-xs text-[#52665C] mt-0.5">
                        <span className="font-mono-num font-bold text-[#0D3B26]">{p.code}</span>
                        {' · '}
                        <span className="font-semibold text-[#0F1F17]">
                          {getCategoryMeta(inferMainCategory(p)).labelBn}
                        </span>
                        {' · '}
                        <span>{p.category}</span>
                      </div>
                      <div className="text-xs text-[#52665C] mt-0.5">
                        {formatProductSizesPreview(p) ? `সাইজ: ${formatProductSizesPreview(p)}` : ''}
                        {formatProductSizesPreview(p) && formatProductColorsPreview(p) ? ' · ' : ''}
                        {formatProductColorsPreview(p) ? `রঙ: ${formatProductColorsPreview(p)}` : ''}
                        {hasStructuredVariants(p) && (
                          <span className="ml-1.5 text-[10.5px] font-semibold text-[#0D3B26]">
                            ({p.variants!.length} ভ্যারিয়েন্ট)
                          </span>
                        )}
                      </div>

                      {swatches.length > 0 && (
                        <div className="mt-1 flex items-center gap-1">
                          {swatches.slice(0, 6).map((sw) => (
                            <span
                              key={sw.id}
                              title={`${sw.name}${sw.extraPrice > 0 ? ` (+৳${sw.extraPrice})` : ''} · স্টক ${sw.stockQuantity}`}
                              className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                          {swatches.length > 6 && (
                            <span className="text-[10px] font-bold text-[#52665C]">
                              +{swatches.length - 6}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
                        {sellBase !== undefined && priceCalc ? (
                          priceCalc.discountActive ? (
                            <>
                              <span className="font-bold text-[#0D3B26]">
                                {formatBDT(priceCalc.finalPrice)}
                              </span>
                              <span className="line-through text-[#64748B] text-[11px]">
                                {formatBDT(sellBase)}
                              </span>
                              <span className="text-[10.5px] font-bold text-rose-700">
                                {priceCalc.discountType === 'percentage'
                                  ? `-${priceCalc.discountValue}%`
                                  : `-${formatBDT(priceCalc.discountAmount)}`}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="font-bold text-[#0D3B26]">
                                বিক্রয়মূল্য: {formatBDT(sellBase)}
                              </span>
                              {schedStatus === 'scheduled' && (
                                <span className="text-[10.5px] font-semibold text-amber-700">
                                  অফার নির্ধারিত
                                </span>
                              )}
                            </>
                          )
                        ) : (
                          <span className="text-[10.5px] font-semibold text-amber-800">
                            আলোচনা সাপেক্ষে
                          </span>
                        )}
                        {canViewPurchasePrice(actor) && cost !== undefined && (
                          <span className="font-semibold text-[#9A7815]">
                            ক্রয়: {formatBDT(cost)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[#F1F5F3] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isOut ? 'text-rose-700' : isLow ? 'text-amber-700' : 'text-[#15803D]'
                        }`}
                      >
                        {isOut ? 'স্টক শেষ (0)' : isLow ? `কম স্টক: ${p.stockQuantity}টি` : `স্টক: ${p.stockQuantity}টি`}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span
                        className={`text-[11px] font-bold ${
                          isInactive ? 'text-slate-600' : 'text-[#0D3B26]'
                        }`}
                      >
                        {isInactive ? 'Inactive' : 'Active'}
                      </span>
                    </div>

                    {isOwner && !selectionMode && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={togglingActiveId === p.id}
                          onClick={() => void handleToggleActive(p)}
                          title={isInactive ? 'Active করুন' : 'Inactive করুন'}
                          aria-label={isInactive ? 'Active করুন' : 'Inactive করুন'}
                          className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 ${
                            isInactive
                              ? 'border-[#0D3B26]/40 bg-[#ECFDF5] text-[#0D3B26] hover:bg-[#D1FAE5]'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{isInactive ? 'চালু' : 'বন্ধ'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0F1F17] inline-flex items-center gap-1 hover:bg-[#F7F9F8]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>এডিট</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError('');
                            setDeleteTargetIds([p.id]);
                          }}
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                          aria-label="মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
          {scopedMovements.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#52665C]">এখনও কোনো স্টক পরিবর্তন রেকর্ড হয়নি।</div>
          ) : (
            <div className="divide-y divide-[#F1F5F3]">
              {scopedMovements.map((m) => {
                const moveCat = inferStockMovementCategory(m, productsById);
                return (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0F1F17] truncate">
                      {m.productName}{' '}
                      <span className="font-mono-num text-xs text-[#0D3B26]">({m.productCode})</span>
                      <span className="text-[11px] font-medium text-[#52665C]">
                        {' · '}
                        {getCategoryMeta(moveCat).labelBn}
                      </span>
                    </div>
                    <div className="text-xs text-[#52665C] mt-0.5">
                      {m.note} · {m.createdByName} · {formatBanglaTimestamp(m.createdAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        m.quantityDelta > 0 ? 'text-[#15803D]' : m.quantityDelta < 0 ? 'text-[#B91C1C]' : 'text-[#52665C]'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </div>
                    <div className="text-[11px] text-[#52665C] tabular-nums">
                      {m.previousStock} → {m.newStock}
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Owner Add/Edit Product Modal */}
      {modalOpen && isOwner && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-3xl max-h-[94dvh] rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E2E8E4] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8E4] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F1F17]">
                {editingProduct
                  ? 'পণ্য ও স্টক সম্পাদনা'
                  : `নতুন ${getCategoryMeta(formMainCategory).labelBn} যোগ করুন`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#52665C] hover:bg-[#F7F9F8]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              {/* Image Upload + AI Studio Photo Editor */}
              <div className="rounded-2xl bg-[#F7F9F8] border border-[#DCE5DF] p-3.5 space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-24 h-24 rounded-xl bg-white border border-[#E2E8E4] overflow-hidden flex items-center justify-center shrink-0 relative">
                    {formImage ? (
                      <img
                        src={compareOriginal && rawUploadedImage ? rawUploadedImage : formImage}
                        alt="পণ্য"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-7 h-7 text-[#94A3B8]" />
                    )}
                    {(aiLoading || imageRendering) && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <span className="h-5 w-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="min-h-[38px] px-3 rounded-xl bg-[#0D3B26] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#145335]">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{formImage ? 'ছবি পরিবর্তন' : 'পণ্যের ছবি দিন'}</span>
                        <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                      </label>
                      {formImage && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowPhotoEditor((v) => !v)}
                            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                              showPhotoEditor
                                ? 'bg-[#0D3B26]/10 border-[#0D3B26] text-[#0D3B26]'
                                : 'bg-white border-[#CBD5E1] text-[#0F1F17]'
                            }`}
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>ফটো এডিটর</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleClearImage}
                            className="min-h-[38px] px-2.5 rounded-xl text-xs text-rose-600 font-semibold hover:bg-rose-50"
                          >
                            মুছুন
                          </button>
                        </>
                      )}
                    </div>

                    <label className="inline-flex items-center gap-2 text-[11px] font-medium text-[#475569] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoAiOnUpload}
                        onChange={(e) => setAutoAiOnUpload(e.target.checked)}
                        className="h-4 w-4 accent-[#0D3B26] rounded"
                      />
                      <span>ছবি আপলোডের সাথে সাথে AI ছবি ও পণ্যের তথ্য সাজাবে</span>
                    </label>
                  </div>
                </div>

                {/* AI Product Assistant Bar */}
                <div className="pt-2.5 border-t border-[#E2E8E4] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D3B26]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI প্রোডাক্ট ও ফটো অ্যাসিস্ট্যান্ট</span>
                    </span>
                    <button
                      type="button"
                      disabled={aiLoading || (!rawUploadedImage && !aiHintText.trim() && !formName.trim())}
                      onClick={() => runAiProductAssistant()}
                      className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[#0D3B26] to-[#166534] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 disabled:opacity-50"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{aiLoading ? 'AI কাজ করছে...' : 'AI দিয়ে সাজান ও লিখুন'}</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder={
                      formMainCategory === 'panjabi'
                        ? 'AI-কে ইঙ্গিত দিন (ঐচ্ছিক, যেমন: আইভরি সুতি এমব্রয়ডারি পাঞ্জাবি, সাইজ ৪০-৪৪)'
                        : formMainCategory === 'three-piece'
                          ? 'AI-কে ইঙ্গিত দিন (ঐচ্ছিক, যেমন: সবুজ লন থ্রি পিস, আনস্টিচড)'
                          : 'AI-কে ইঙ্গিত দিন (ঐচ্ছিক, যেমন: কালো চামড়ার লোফার, সাইজ ৪০-৪৪)'
                    }
                    value={aiHintText}
                    onChange={(e) => setAiHintText(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F1F17]"
                  />

                  {aiMessage && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-900">
                      {aiMessage}
                    </div>
                  )}
                  {aiError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-800">
                      {aiError}
                    </div>
                  )}
                </div>

                {/* Studio Photo Editor Panel */}
                {formImage && showPhotoEditor && (
                  <div className="pt-2.5 border-t border-[#E2E8E4] space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {PHOTO_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updateStudioSettings(preset.settings, preset.id, true)}
                            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap border ${
                              activePresetId === preset.id
                                ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                                : 'bg-white text-[#475569] border-[#CBD5E1]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateStudioSettings(
                              {
                                rotationDeg: (((editSettings.rotationDeg + 90) % 360) as
                                  | 0
                                  | 90
                                  | 180
                                  | 270),
                              },
                              activePresetId,
                              true
                            )
                          }
                          className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[#CBD5E1] text-[11px] font-bold text-[#0F1F17] inline-flex items-center gap-1"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>৯০°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompareOriginal((v) => !v)}
                          className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${
                            compareOriginal
                              ? 'bg-amber-100 border-amber-300 text-amber-900'
                              : 'bg-white border-[#CBD5E1] text-[#0F1F17]'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{compareOriginal ? 'আসল দেখছেন' : 'আগে / পরে'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px]">
                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>উজ্জ্বলতা</span>
                          <span className="tabular-nums">{editSettings.brightness}</span>
                        </div>
                        <input
                          type="range"
                          min={-30}
                          max={40}
                          value={editSettings.brightness}
                          onChange={(e) =>
                            updateStudioSettings({ brightness: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>কনট্রাস্ট</span>
                          <span className="tabular-nums">{editSettings.contrast}</span>
                        </div>
                        <input
                          type="range"
                          min={-20}
                          max={40}
                          value={editSettings.contrast}
                          onChange={(e) =>
                            updateStudioSettings({ contrast: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>ব্যাকগ্রাউন্ড সাদা</span>
                          <span className="tabular-nums">{editSettings.whiteLift}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={60}
                          value={editSettings.whiteLift}
                          onChange={(e) =>
                            updateStudioSettings({ whiteLift: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>রঙ (Saturation)</span>
                          <span className="tabular-nums">{editSettings.saturation}</span>
                        </div>
                        <input
                          type="range"
                          min={-30}
                          max={40}
                          value={editSettings.saturation}
                          onChange={(e) =>
                            updateStudioSettings({ saturation: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>শার্পনেস</span>
                          <span className="tabular-nums">{editSettings.sharpen}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={editSettings.sharpen}
                          onChange={(e) =>
                            updateStudioSettings({ sharpen: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[#475569]">
                          <span>জুম</span>
                          <span className="tabular-nums">{editSettings.zoom.toFixed(2)}x</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={1.6}
                          step={0.05}
                          value={editSettings.zoom}
                          onChange={(e) =>
                            updateStudioSettings({ zoom: Number(e.target.value) })
                          }
                          className="w-full accent-[#0D3B26]"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* Multi-Image Product Gallery Manager */}
                <ProductGalleryManager
                  images={formGalleryImages}
                  loading={formGalleryLoading}
                  onChange={(next, removedIds) => {
                    setFormGalleryImages(next);
                    if (removedIds?.length) {
                      setFormRemovedImageIds((prev) => Array.from(new Set([...prev, ...removedIds])));
                    }
                  }}
                  onMainImageSelected={(url) => {
                    setFormImage(url);
                    setRawUploadedImage(url);
                    setEditSettings(DEFAULT_PHOTO_EDIT);
                    setActivePresetId('original');
                    setCompareOriginal(false);
                  }}
                />
              </div>

              {/* Main Product Category Selector */}
              <div>
                <label className="block text-xs font-bold text-[#0F1F17] mb-1.5">
                  প্রধান ক্যাটাগরি *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {MAIN_CATEGORIES.map((mc) => {
                    const active = formMainCategory === mc.id;
                    return (
                      <button
                        key={mc.id}
                        type="button"
                        onClick={() => handleFormMainCategoryChange(mc.id)}
                        className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold transition ${
                          active
                            ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                            : 'bg-[#F7F9F8] text-[#0F1F17] border-[#CBD5E1] hover:border-[#0D3B26]/50'
                        }`}
                      >
                        {mc.labelBn} ({mc.labelEn})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">পণ্যের নাম *</label>
                  <input
                    type="text"
                    required
                    placeholder={
                      formMainCategory === 'panjabi'
                        ? 'যেমন: প্রিমিয়াম সুতি পাঞ্জাবি'
                        : formMainCategory === 'three-piece'
                          ? 'যেমন: জর্জেট এমব্রয়ডারি থ্রি পিস'
                          : 'যেমন: বাটা ক্লাসিক লোফার'
                    }
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">ইউনিক প্রোডাক্ট কোড *</label>
                  <input
                    type="text"
                    required
                    placeholder={`যেমন: ${getCategoryMeta(formMainCategory).shortCode}-101`}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm font-mono-num uppercase"
                  />
                </div>
              </div>

              {/* Status & Featured Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F8] px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#0F1F17]">প্রোডাক্ট স্ট্যাটাস</div>
                    <div className="text-[11px] text-[#52665C]">
                      {formActive ? 'Active — কাস্টমার প্যানেলে দৃশ্যমান' : 'Inactive — কাস্টমার প্যানেলে লুকানো'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={formActive}
                    onClick={() => setFormActive((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition ${
                      formActive
                        ? 'bg-[#0D3B26] border-[#0D3B26] text-white'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {formActive ? 'Active' : 'Inactive'}
                  </button>
                </div>

                <div className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F8] px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#0F1F17] flex items-center gap-1">
                      <Star className={`w-3.5 h-3.5 ${formIsFeatured ? 'fill-[#C9A227] text-[#C9A227]' : 'text-[#64748B]'}`} />
                      <span>Featured Product</span>
                    </div>
                    <div className="text-[11px] text-[#52665C]">
                      {formIsFeatured ? 'হোমপেজ Featured সেকশনে দেখানো হবে' : 'সাধারণ তালিকায় দেখানো হবে'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={formIsFeatured}
                    onClick={() => setFormIsFeatured((v) => !v)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition ${
                      formIsFeatured
                        ? 'bg-[#C9A227] border-[#C9A227] text-[#082819]'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    {formIsFeatured ? 'চালু' : 'বন্ধ'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">ধরন (Sub-Category)</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-sm"
                  >
                    {getSubCategories(formMainCategory).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">
                    {formSizeStocks.length > 0 ? 'একক সাইজ (স্বয়ংক্রিয়)' : 'একক সাইজ (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    placeholder={getCategoryMeta(formMainCategory).sizePlaceholder}
                    value={
                      formSizeStocks.length > 0
                        ? summarizeSizesForLegacyField(
                            formSizeStocks.map((s) => s.size),
                            formSize
                          )
                        : formSize
                    }
                    onChange={(e) => setFormSize(e.target.value)}
                    disabled={formSizeStocks.length > 0}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm disabled:bg-[#F1F5F3] disabled:text-[#52665C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">
                    {formColorVariants.length > 0 ? 'একক রঙ (স্বয়ংক্রিয়)' : 'একক রঙ (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    placeholder="যেমন: Black"
                    value={
                      formColorVariants.length > 0
                        ? summarizeColorsForLegacyField(
                            formColorVariants.map((c) => c.name),
                            formColor
                          )
                        : formColor
                    }
                    onChange={(e) => setFormColor(e.target.value)}
                    disabled={formColorVariants.length > 0}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm disabled:bg-[#F1F5F3] disabled:text-[#52665C]"
                  />
                </div>
              </div>

              {/* Color Variant Manager */}
              <ProductColorVariantManager
                colorVariants={formColorVariants}
                onChange={handleColorVariantsChange}
              />

              {/* Size & Stock Manager */}
              <ProductSizeStockManager
                sizeStocks={formSizeStocks}
                sizePlaceholder={getCategoryMeta(formMainCategory).sizePlaceholder}
                onChange={handleSizeStocksChange}
              />

              {/* Optional Advanced Size x Color Matrix Stock */}
              {(formColorVariants.length > 0 && formSizeStocks.length > 0) || formVariants.length > 0 ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedMatrix((v) => !v)}
                    className="w-full min-h-[40px] px-3.5 rounded-xl border border-dashed border-[#0D3B26]/40 bg-white text-xs font-bold text-[#0D3B26] flex items-center justify-between hover:bg-[#ECFDF5]/40 transition"
                  >
                    <span>অ্যাডভান্সড Size × Color কম্বো স্টক ম্যাট্রিক্স (ঐচ্ছিক)</span>
                    {showAdvancedMatrix ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                  {showAdvancedMatrix && (
                    <VariantInventoryEditor
                      sizes={formSizeStocks.length > 0 ? formSizeStocks.map((s) => s.size) : formSizes}
                      colors={formColorVariants.length > 0 ? formColorVariants.map((c) => c.name) : formColors}
                      variants={formVariants}
                      sizePlaceholder={getCategoryMeta(formMainCategory).sizePlaceholder}
                      onChange={({ sizes, colors, variants }) => {
                        setFormSizes(sizes);
                        setFormColors(colors);
                        setFormVariants(variants);
                        if (variants.length > 0) {
                          setFormStock(String(computeTotalVariantStock(variants)));
                        }
                      }}
                    />
                  )}
                </div>
              ) : null}

              {/* Purchase & Selling Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80">
                  <label className="block text-xs font-bold text-amber-950 mb-1">
                    ক্রয়মূল্য / Purchase Price (৳) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder="০"
                    value={formPurchaseCost}
                    onChange={(e) => setFormPurchaseCost(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-amber-300 bg-white px-3 text-sm font-bold tabular-nums"
                  />
                  <span className="text-[11px] text-amber-900 mt-1 block">
                    গোপন ক্রয়মূল্য — শুধু মালিক ও অনুমোদিত স্টাফ দেখতে পারবেন।
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                  <label className="block text-xs font-bold text-emerald-950 mb-1">
                    বিক্রয়মূল্য / Selling Price (৳)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="ঐচ্ছিক (দরদামযোগ্য হলে ফাঁকা রাখুন)"
                    value={formSellingPrice}
                    onChange={(e) => setFormSellingPrice(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-emerald-300 bg-white px-3 text-sm font-bold tabular-nums"
                  />
                  <span className="text-[11px] text-emerald-900 mt-1 block">
                    মূল্য দিলে কাস্টমার ওয়েবসাইটে দেখাবে ও "অর্ডার করুন" (COD) চালু হবে। ফাঁকা রাখলে "দাম আলোচনা সাপেক্ষে" দেখাবে।
                  </span>
                </div>
              </div>

              {/* Product Discount / Offer & Live Price Calculation Preview */}
              <ProductDiscountEditor
                sellingPrice={Math.max(0, Number(formSellingPrice) || 0)}
                colorVariants={formColorVariants}
                discount={formDiscount}
                onChange={setFormDiscount}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">
                    {resolvedStockSummary.label}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    disabled={resolvedStockSummary.auto}
                    value={
                      resolvedStockSummary.auto
                        ? String(resolvedStockSummary.total)
                        : formStock
                    }
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm font-bold tabular-nums disabled:bg-[#ECFDF5] disabled:text-[#0D3B26]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">কম স্টক সতর্কতা</label>
                  <input
                    type="number"
                    min="0"
                    value={formLowThreshold}
                    onChange={(e) => setFormLowThreshold(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">সাপ্লায়ার (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="সাপ্লায়ারের নাম"
                    value={formSupplier}
                    onChange={(e) => setFormSupplier(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52665C] mb-1">বিবরণ (ঐচ্ছিক)</label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD5E1] p-3 text-sm"
                />
              </div>

              {editingProduct && (
                <div>
                  <label className="block text-xs font-semibold text-[#52665C] mb-1">স্টক পরিবর্তনের নোট (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="যেমন: নতুন কার্টন স্টক যুক্ত হয়েছে"
                    value={formStockNote}
                    onChange={(e) => setFormStockNote(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-xs"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 min-h-[46px] rounded-xl border border-[#CBD5E1] text-sm font-semibold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || imageRendering || formGalleryLoading}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#0D3B26] text-white text-sm font-bold hover:bg-[#145335] disabled:opacity-60"
                >
                  {saving
                    ? 'সংরক্ষণ হচ্ছে...'
                    : formGalleryLoading
                      ? 'ছবি লোড হচ্ছে...'
                      : imageRendering
                        ? 'ছবি প্রস্তুত হচ্ছে...'
                        : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Delete Product(s) Confirmation Modal */}
      {isOwner && deleteTargetIds && deleteTargetIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-[#E2E8E4] space-y-4">
            <h3 className="text-base font-bold text-rose-700">পণ্য ডিলিট নিশ্চিত করুন</h3>
            <p className="text-xs text-[#52665C] leading-relaxed">
              আপনি কি নিশ্চিতভাবে{' '}
              <strong className="text-[#0F1F17]">
                {deleteTargetIds.length === 1
                  ? products.find((p) => p.id === deleteTargetIds[0])?.name || 'এই পণ্যটি'
                  : `${deleteTargetIds.length}টি নির্বাচিত পণ্য`}
              </strong>{' '}
              ও এর ক্রয়মূল্য তথ্য ইনভেন্টরি থেকে স্থায়ীভাবে মুছে ফেলতে চান?
            </p>
            {deleteError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {deleteError}
              </div>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTargetIds(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] text-sm font-semibold"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteProducts}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'মুছে ফেলা হচ্ছে...' : 'ডিলিট করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
