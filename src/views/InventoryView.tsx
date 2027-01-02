import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckSquare,
  Edit3,
  Eye,
  History,
  Images,
  Package,
  Plus,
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
  toggleCloudProductFeatured,
} from '../firebase/cloudStore';
import {
  fetchProductGalleryImages,
  saveProductGalleryImages,
  type GalleryDraftItem,
} from '../firebase/productGalleryStore';
import type {
  BusinessSettings,
  MainCategory,
  Product,
  ProductCost,
  ProductDiscountType,
  ProductGalleryImage,
  ProductVariant,
  StockMovement,
  UserRoleProfile,
} from '../types/business';
import { AdminProductGalleryManager } from '../components/AdminProductGalleryManager';
import { BarcodePrintModal } from '../components/BarcodePrintModal';
import { computeProductPricing, resolveDisplayPricing } from '../utils/productPricing';
import { VariantInventoryEditor } from '../components/VariantInventoryEditor';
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

interface InventoryViewProps {
  products: Product[];
  productCosts: ProductCost[] | null;
  stockMovements: StockMovement[];
  settings?: Pick<BusinessSettings, 'shopName' | 'logoDataUrl'>;
  actor: UserRoleProfile;
  selectedMainCategory?: MainCategory | 'all';
  onMainCategoryChange?: (cat: MainCategory | 'all') => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  productCosts,
  stockMovements,
  settings = { shopName: 'BAPARI SHOP', logoDataUrl: '' },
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
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [starringId, setStarringId] = useState<string | null>(null);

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
  const [formPurchaseCost, setFormPurchaseCost] = useState('');
  const [formRegularPrice, setFormRegularPrice] = useState('');
  const [formDiscountEnabled, setFormDiscountEnabled] = useState(false);
  const [formDiscountType, setFormDiscountType] = useState<ProductDiscountType>('fixed');
  const [formDiscountAmount, setFormDiscountAmount] = useState('');
  const [formStock, setFormStock] = useState('0');
  const [formLowThreshold, setFormLowThreshold] = useState('3');
  const [formSupplier, setFormSupplier] = useState('');
  const [formShortDesc, setFormShortDesc] = useState('');
  const [formLongDesc, setFormLongDesc] = useState('');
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

  // Additional gallery images state (completely separate from Main Image)
  const [galleryItems, setGalleryItems] = useState<GalleryDraftItem[]>([]);
  const [prevGalleryItems, setPrevGalleryItems] = useState<ProductGalleryImage[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryDirty, setGalleryDirty] = useState(false);

  // Barcode print modal state (single or bulk)
  const [barcodeModalProducts, setBarcodeModalProducts] = useState<Product[] | null>(null);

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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProducts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (lowStockOnly && p.stockQuantity > p.lowStockThreshold) return false;
      if (featuredOnly && p.isFeatured !== true) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.barcodeValue || '').toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.supplierName || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.shortDescription || '').toLowerCase().includes(q) ||
        (p.longDescription || '').toLowerCase().includes(q)
      );
    });
  }, [scopedProducts, search, categoryFilter, lowStockOnly, featuredOnly]);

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

  const categorySearchPlaceholder =
    activeMainCategory === 'shoes'
      ? 'জুতার নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
      : activeMainCategory === 'panjabi'
        ? 'পাঞ্জাবির নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
        : activeMainCategory === 'three-piece'
          ? 'থ্রি পিসের নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...'
          : 'পণ্যের নাম, কোড, ব্র্যান্ড, সাইজ বা রঙ দিয়ে খুঁজুন...';

  const runPhotoRender = async (sourceImg: string, nextSettings: PhotoEditSettings) => {
    if (!sourceImg) return;
    const jobId = ++editJobRef.current;
    setImageRendering(true);
    try {
      const processed = await applyStudioPhotoEdits(sourceImg, nextSettings);
      if (editJobRef.current === jobId) {
        setFormImage(processed);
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
    setFormPurchaseCost('');
    setFormRegularPrice('');
    setFormDiscountEnabled(false);
    setFormDiscountType('fixed');
    setFormDiscountAmount('');
    setFormStock('0');
    setFormLowThreshold('3');
    setFormSupplier('');
    setFormShortDesc('');
    setFormLongDesc('');
    setFormImage('');
    setRawUploadedImage('');
    setFormStockNote('');
    setGalleryItems([]);
    setPrevGalleryItems([]);
    setGalleryLoading(false);
    setGalleryDirty(false);
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    resetStudioPhotoState();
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
    setFormPurchaseCost(String(costsMap.get(p.id) ?? 0));
    const existingRegular = parsePositivePrice(p.regularPrice) ?? parsePositivePrice(p.sellingPrice);
    setFormRegularPrice(existingRegular !== undefined ? String(existingRegular) : '');
    const existingDiscountType: ProductDiscountType =
      p.discountType === 'percent' ? 'percent' : 'fixed';
    const existingDiscountAmount =
      typeof p.discountAmount === 'number' && Number.isFinite(p.discountAmount) && p.discountAmount > 0
        ? p.discountAmount
        : 0;
    setFormDiscountEnabled(Boolean(p.discountEnabled && existingDiscountAmount > 0 && existingRegular));
    setFormDiscountType(existingDiscountType);
    setFormDiscountAmount(existingDiscountAmount > 0 ? String(existingDiscountAmount) : '');
    setFormStock(
      String(existingVariants.length > 0 ? computeTotalVariantStock(existingVariants) : p.stockQuantity)
    );
    setFormLowThreshold(String(p.lowStockThreshold));
    setFormSupplier(p.supplierName);
    setFormShortDesc(p.shortDescription ?? p.description ?? '');
    setFormLongDesc(p.longDescription ?? '');
    setFormImage(p.imageDataUrl);
    setRawUploadedImage(p.imageDataUrl);
    setFormStockNote('');
    setGalleryItems([]);
    setPrevGalleryItems([]);
    setGalleryDirty(false);
    setError('');
    setModalOpen(true);

    // Load additional gallery images separately (Main Image stays untouched)
    setGalleryLoading(true);
    void fetchProductGalleryImages(p.id, { forceRefresh: true })
      .then((imgs) => {
        setPrevGalleryItems(imgs);
        setGalleryItems(
          imgs.map((it, idx) => ({
            id: it.id,
            clientKey: it.id,
            imageDataUrl: it.imageDataUrl,
            sortOrder: idx,
          }))
        );
      })
      .catch(() => {
        // Non-fatal; Main Image remains intact
      })
      .finally(() => {
        setGalleryLoading(false);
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
      if (result.description && (!formShortDesc.trim() || formShortDesc === prevAi.desc)) {
        setFormShortDesc(result.description);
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
    setRawUploadedImage('');
    setFormImage('');
    setEditSettings(DEFAULT_PHOTO_EDIT);
    setActivePresetId('original');
    setShowPhotoEditor(false);
    setCompareOriginal(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const parsedRegularPrice = formRegularPrice.trim()
        ? parsePositivePrice(formRegularPrice)
        : undefined;
      const rawDiscountNum = formDiscountAmount.trim() ? Number(formDiscountAmount) : 0;
      if (formDiscountEnabled && parsedRegularPrice !== undefined) {
        if (!Number.isFinite(rawDiscountNum) || rawDiscountNum < 0) {
          throw new Error('সঠিক Discount Amount লিখুন।');
        }
        if (formDiscountType === 'percent' && rawDiscountNum > 100) {
          throw new Error('শতাংশে ছাড় ০% থেকে ১০০%-এর মধ্যে হতে হবে।');
        }
        if (formDiscountType === 'fixed' && rawDiscountNum > parsedRegularPrice) {
          throw new Error('ছাড়ের পরিমাণ Regular Price-এর চেয়ে বেশি হতে পারবে না।');
        }
      }
      const computedSavePricing = computeProductPricing({
        regularPrice: parsedRegularPrice,
        discountEnabled: formDiscountEnabled,
        discountType: formDiscountType,
        discountAmount: rawDiscountNum,
      });
      if (
        formDiscountEnabled &&
        parsedRegularPrice !== undefined &&
        (computedSavePricing.finalPrice ?? 0) <= 0
      ) {
        throw new Error('Discount Price অবশ্যই ০ টাকার বেশি হতে হবে।');
      }
      const usesVariants = formVariants.length > 0;
      const computedStock = usesVariants
        ? computeTotalVariantStock(formVariants)
        : Math.max(0, parseInt(formStock, 10) || 0);
      const savedProductId = await saveCloudProduct(
        {
          id: editingProduct?.id,
          name: formName,
          code: formCode,
          mainCategory: formMainCategory,
          category: formCategory,
          size: usesVariants ? summarizeSizesForLegacyField(formSizes, formSize) : formSize,
          color: usesVariants ? summarizeColorsForLegacyField(formColors, formColor) : formColor,
          sizes: formSizes.length > 0 ? formSizes : undefined,
          colors: formColors.length > 0 ? formColors : undefined,
          variants: usesVariants ? formVariants : undefined,
          purchaseCost: parseFloat(formPurchaseCost) || 0,
          regularPrice: parsedRegularPrice,
          discountEnabled: computedSavePricing.hasDiscount,
          discountType: computedSavePricing.discountType,
          discountAmount: computedSavePricing.hasDiscount ? computedSavePricing.discountAmount : 0,
          sellingPrice: computedSavePricing.finalPrice,
          stockQuantity: computedStock,
          lowStockThreshold: parseInt(formLowThreshold, 10) || 3,
          supplierName: formSupplier,
          description: formShortDesc,
          shortDescription: formShortDesc,
          longDescription: formLongDesc,
          imageDataUrl: formImage,
          additionalImageCount: galleryDirty
            ? galleryItems.length
            : editingProduct?.additionalImageCount,
          active: true,
          stockNote: formStockNote,
        },
        editingProduct,
        products,
        actor
      );
      // Save additional gallery images independently (NEVER modifies Main Image)
      if (galleryDirty || (!editingProduct && galleryItems.length > 0)) {
        await saveProductGalleryImages(savedProductId, galleryItems, prevGalleryItems, actor);
      }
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
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--theme-heading)]">
              {activeMainCategory === 'all'
                ? `পণ্য ও স্টক ইনভেন্টরি (${scopedProducts.length})`
                : `${getCategoryMeta(activeMainCategory).fullLabel} — পণ্য ও স্টক (${scopedProducts.length})`}
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              {isOwner
                ? 'জুতা, পাঞ্জাবি ও থ্রি পিসের পণ্য, বিক্রয়মূল্য, ক্রয়মূল্য ও স্টক আলাদাভাবে পরিচালনা করুন'
                : showPurchasePrice
                  ? 'সকল পণ্যের তালিকা, বর্তমান স্টক ও অনুমোদিত ক্রয়মূল্য (শুধুমাত্র দেখার অনুমতি)'
                  : 'সকল পণ্যের তালিকা ও বর্তমান স্টক'}
            </p>
          </div>
          {isOwner && (
            <div className="flex items-center gap-2 flex-wrap">
              {tab === 'catalog' && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const targets =
                      selectionMode && selectedIds.length > 0
                        ? products.filter((p) => selectedIds.includes(p.id))
                        : filtered;
                    setBarcodeModalProducts(targets);
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-bg)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--theme-success-bg)] whitespace-nowrap"
                >
                  <Barcode className="w-4 h-4" />
                  <span>
                    {selectionMode && selectedIds.length > 0
                      ? `বারকোড প্রিন্ট (${selectedIds.length})`
                      : 'বারকোড প্রিন্ট'}
                  </span>
                </button>
              )}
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
                      : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-heading)] hover:bg-[var(--theme-bg)]'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{selectionMode ? 'বাছাই বাতিল' : 'একাধিক / সব মুছুন'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-btn-primary-hover)] whitespace-nowrap"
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
                ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                : 'bg-[var(--theme-bg)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/40'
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
                    ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                    : 'bg-[var(--theme-bg)] text-[var(--theme-heading)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/40'
                }`}
              >
                <span>{mc.labelBn} ({mc.labelEn})</span>
                <span className={`font-mono-num ${active ? 'text-[var(--theme-on-dark-accent)]' : 'text-[var(--theme-text-secondary)]'}`}>
                  {countInfo.products}
                </span>
              </button>
            );
          })}
        </div>

        {/* Category Stock Isolation Metrics */}
        <div className="grid grid-cols-3 gap-2.5 pt-0.5">
          <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-3 py-2.5">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">মোট আইটেম</div>
            <div className="text-sm sm:text-base font-bold text-[var(--theme-heading)] tabular-nums">
              {scopedProducts.length}টি
            </div>
          </div>
          <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-3 py-2.5">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">মোট স্টক সংখ্যা</div>
            <div className="text-sm sm:text-base font-bold text-[var(--theme-heading)] tabular-nums">
              {scopedStockTotal}টি
            </div>
          </div>
          <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-3 py-2.5">
            <div className="text-[11px] text-[var(--theme-text-secondary)]">কম স্টক সতর্কতা</div>
            <div
              className={`text-sm sm:text-base font-bold tabular-nums ${
                lowStockProducts.length > 0 ? 'text-amber-700' : 'text-[var(--theme-success)]'
              }`}
            >
              {lowStockProducts.length}টি
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="flex gap-2 p-1 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)]">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
              tab === 'catalog' ? 'bg-[var(--theme-btn-primary)] text-white' : 'text-[var(--theme-text-secondary)]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>পণ্য তালিকা ({scopedProducts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`flex-1 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
              tab === 'movements' ? 'bg-[var(--theme-btn-primary)] text-white' : 'text-[var(--theme-text-secondary)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>স্টক চলাচলের ইতিহাস ({scopedMovements.length})</span>
          </button>
        </div>

        {tab === 'catalog' && (
          <div className="space-y-2.5 pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder={categorySearchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] pl-10 pr-4 text-sm"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                  categoryFilter === 'all' ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)]'
                }`}
              >
                সব ধরন
              </button>
              <button
                type="button"
                onClick={() => setFeaturedOnly((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1 ${
                  featuredOnly
                    ? 'bg-[var(--theme-btn-secondary)] text-white border-[var(--theme-btn-secondary)]'
                    : 'bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] border-[var(--theme-btn-secondary)]/60'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${featuredOnly ? 'fill-[#FFFFFF]' : 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'}`} />
                <span>Featured ({featuredCount})</span>
              </button>
              {availableSubCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 ${
                    categoryFilter === cat ? 'bg-[var(--theme-btn-primary)] text-white' : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)]'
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
              className="min-h-[36px] px-3 rounded-lg bg-white border border-rose-200 text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5"
            >
              {allFilteredSelected ? (
                <CheckSquare className="w-4 h-4 text-rose-600" />
              ) : (
                <Square className="w-4 h-4 text-[var(--theme-text-secondary)]" />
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
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-8 text-center text-sm text-[var(--theme-text-secondary)]">
            কোনো পণ্য পাওয়া যায়নি।
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filtered.map((p) => {
              const isLow = p.stockQuantity <= p.lowStockThreshold;
              const isOut = p.stockQuantity === 0;
              const cost = showPurchasePrice ? costsMap.get(p.id) : undefined;
              const isSelected = selectedIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (isOwner && selectionMode) toggleSelectProduct(p.id);
                  }}
                  className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                    isOwner && selectionMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected ? 'border-rose-500 ring-2 ring-rose-200' : 'border-[var(--theme-border)]'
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
                    <div className="w-20 h-20 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center relative">
                      {p.imageDataUrl ? (
                        <img src={p.imageDataUrl} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Package className="w-7 h-7 text-[var(--theme-text-muted)]" />
                      )}
                      {typeof p.additionalImageCount === 'number' && p.additionalImageCount > 0 && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[9.5px] font-bold inline-flex items-center gap-0.5">
                          <Images className="w-2.5 h-2.5" />
                          <span>+{p.additionalImageCount}</span>
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-bold text-[var(--theme-heading)] line-clamp-1 min-w-0">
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
                                ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'
                                : 'bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-text-muted)] hover:text-[var(--theme-badge)] hover:border-[var(--theme-btn-secondary)]/60'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${p.isFeatured ? 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]' : ''}`}
                            />
                          </button>
                        ) : (
                          p.isFeatured && (
                            <Star
                              aria-label="Featured পণ্য"
                              className="w-4 h-4 shrink-0 text-[var(--theme-badge)] fill-[var(--theme-btn-secondary)]"
                            />
                          )
                        )}
                      </div>
                      <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        <span className="font-mono-num font-bold text-[var(--theme-heading)]">{p.code}</span>
                        {' · '}
                        <span className="font-semibold text-[var(--theme-heading)]">
                          {getCategoryMeta(inferMainCategory(p)).labelBn}
                        </span>
                        {' · '}
                        <span>{p.category}</span>
                      </div>
                      <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                        {formatProductSizesPreview(p) ? `সাইজ: ${formatProductSizesPreview(p)}` : ''}
                        {formatProductSizesPreview(p) && formatProductColorsPreview(p) ? ' · ' : ''}
                        {formatProductColorsPreview(p) ? `রঙ: ${formatProductColorsPreview(p)}` : ''}
                        {hasStructuredVariants(p) && (
                          <span className="ml-1.5 inline-flex items-center rounded bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--theme-heading)]">
                            {p.variants!.length}টি ভ্যারিয়েন্ট
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
                        {(() => {
                          const dp = resolveDisplayPricing(p);
                          if (!dp.hasFixedPrice || dp.finalPrice === undefined) {
                            return (
                              <span className="text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                                আলোচনা সাপেক্ষে (রিকোয়েস্ট)
                              </span>
                            );
                          }
                          return (
                            <>
                              <span className="font-bold text-[var(--theme-heading)] inline-flex items-baseline gap-1.5">
                                <span>বিক্রয়মূল্য: {formatBDT(dp.finalPrice)}</span>
                                {dp.hasDiscount && dp.regularPrice !== undefined && (
                                  <span className="text-[11px] font-normal line-through text-[var(--theme-text-muted)]">
                                    {formatBDT(dp.regularPrice)}
                                  </span>
                                )}
                              </span>
                              {dp.hasDiscount && (
                                <span className="text-[10px] font-bold text-white bg-[var(--theme-btn-secondary)] px-1.5 py-0.5 rounded-md">
                                  {dp.badgeLabel}
                                </span>
                              )}
                              <span className="text-[10.5px] font-bold text-[var(--theme-success)] bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-1.5 py-0.5 rounded-md">
                                ডাইরেক্ট অর্ডার চালু
                              </span>
                            </>
                          );
                        })()}
                        {canViewPurchasePrice(actor) && cost !== undefined && (
                          <span className="font-semibold text-[var(--theme-accent-soft-text)]">
                            ক্রয়মূল্য: {formatBDT(cost)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--theme-bg-soft)] flex items-center justify-between gap-2">
                    <div
                      className={`text-xs font-bold tabular-nums ${
                        isOut ? 'text-rose-700' : isLow ? 'text-amber-700' : 'text-[var(--theme-success)]'
                      }`}
                    >
                      {isOut ? 'স্টক শেষ (0)' : isLow ? `কম স্টক: ${p.stockQuantity}টি` : `স্টক: ${p.stockQuantity}টি`}
                    </div>

                    {!selectionMode && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBarcodeModalProducts([p]);
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[var(--theme-btn-secondary)]/30 bg-[var(--theme-bg)] text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1 hover:bg-[var(--theme-success-bg)]"
                          title="বারকোড দেখুন ও প্রিন্ট করুন"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                          <span>Barcode</span>
                        </button>
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="min-h-[36px] px-3 rounded-lg border border-[var(--theme-border-strong)] text-xs font-semibold text-[var(--theme-heading)] inline-flex items-center gap-1 hover:bg-[var(--theme-bg)]"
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
                              className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100"
                              aria-label="মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] overflow-hidden">
          {scopedMovements.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--theme-text-secondary)]">এখনও কোনো স্টক পরিবর্তন রেকর্ড হয়নি।</div>
          ) : (
            <div className="divide-y divide-[var(--theme-bg-soft)]">
              {scopedMovements.map((m) => {
                const moveCat = inferStockMovementCategory(m, productsById);
                return (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--theme-heading)] truncate">
                      {m.productName}{' '}
                      <span className="font-mono-num text-xs text-[var(--theme-heading)]">({m.productCode})</span>
                      <span className="text-[11px] font-medium text-[var(--theme-text-secondary)]">
                        {' · '}
                        {getCategoryMeta(moveCat).labelBn}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                      {m.note} · {m.createdByName} · {formatBanglaTimestamp(m.createdAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        m.quantityDelta > 0 ? 'text-[var(--theme-success)]' : m.quantityDelta < 0 ? 'text-[var(--theme-error)]' : 'text-[var(--theme-text-secondary)]'
                      }`}
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-secondary)] tabular-nums">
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
          <div className="w-full max-w-xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--theme-border)] flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--theme-heading)]">
                {editingProduct
                  ? 'পণ্য ও স্টক সম্পাদনা'
                  : `নতুন ${getCategoryMeta(formMainCategory).labelBn} যোগ করুন`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              {/* Image Upload + AI Studio Photo Editor */}
              <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3.5 space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-24 h-24 rounded-xl bg-white border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0 relative">
                    {formImage ? (
                      <img
                        src={compareOriginal && rawUploadedImage ? rawUploadedImage : formImage}
                        alt="পণ্য"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-7 h-7 text-[var(--theme-text-muted)]" />
                    )}
                    {(aiLoading || imageRendering) && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <span className="h-5 w-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <label className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--theme-btn-primary-hover)]">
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
                                ? 'bg-[var(--theme-btn-primary)]/10 border-[var(--theme-btn-secondary)] text-[var(--theme-heading)]'
                                : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-heading)]'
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

                    <label className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--theme-text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoAiOnUpload}
                        onChange={(e) => setAutoAiOnUpload(e.target.checked)}
                        className="h-4 w-4 accent-[var(--theme-btn-primary)] rounded"
                      />
                      <span>ছবি আপলোডের সাথে সাথে AI ছবি ও পণ্যের তথ্য সাজাবে</span>
                    </label>
                  </div>
                </div>

                {/* Main Image permanence badge */}
                <div className="text-[10.5px] font-bold text-[var(--theme-heading)] bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
                  <span>মূল ছবি (Main Image) — শুধুমাত্র উপরের বাটন থেকে Main Image বদলাবে</span>
                </div>

                {/* Additional Gallery Images Manager (Separate from Main Image) */}
                <AdminProductGalleryManager
                  items={galleryItems}
                  loading={galleryLoading}
                  onChange={(next) => {
                    setGalleryItems(next);
                    setGalleryDirty(true);
                  }}
                />

                {/* AI Product Assistant Bar */}
                <div className="pt-2.5 border-t border-[var(--theme-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--theme-heading)]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI প্রোডাক্ট ও ফটো অ্যাসিস্ট্যান্ট</span>
                    </span>
                    <button
                      type="button"
                      disabled={aiLoading || (!rawUploadedImage && !aiHintText.trim() && !formName.trim())}
                      onClick={() => runAiProductAssistant()}
                      className="min-h-[36px] px-3 rounded-xl bg-gradient-to-r from-[var(--theme-btn-primary)] to-[var(--theme-success)] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-110 disabled:opacity-50"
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
                    className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-xs text-[var(--theme-heading)]"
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
                  <div className="pt-2.5 border-t border-[var(--theme-border)] space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {PHOTO_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => updateStudioSettings(preset.settings, preset.id, true)}
                            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap border ${
                              activePresetId === preset.id
                                ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                                : 'bg-white text-[var(--theme-text-secondary)] border-[var(--theme-border-strong)]'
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
                          className="min-h-[32px] px-2.5 rounded-lg bg-white border border-[var(--theme-border-strong)] text-[11px] font-bold text-[var(--theme-heading)] inline-flex items-center gap-1"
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
                              : 'bg-white border-[var(--theme-border-strong)] text-[var(--theme-heading)]'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{compareOriginal ? 'আসল দেখছেন' : 'আগে / পরে'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px]">
                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>

                      <label className="space-y-1">
                        <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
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
                          className="w-full accent-[var(--theme-btn-primary)]"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Main Product Category Selector */}
              <div>
                <label className="block text-xs font-bold text-[var(--theme-heading)] mb-1.5">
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
                            ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                            : 'bg-[var(--theme-bg)] text-[var(--theme-heading)] border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]/50'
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
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">পণ্যের নাম *</label>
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
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">ইউনিক প্রোডাক্ট কোড *</label>
                  <input
                    type="text"
                    required
                    placeholder={`যেমন: ${getCategoryMeta(formMainCategory).shortCode}-101`}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-mono-num uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">ধরন (Sub-Category)</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-sm"
                  >
                    {getSubCategories(formMainCategory).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                    {formVariants.length > 0 ? 'একক সাইজ (স্বয়ংক্রিয়)' : 'একক সাইজ (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    placeholder={getCategoryMeta(formMainCategory).sizePlaceholder}
                    value={formVariants.length > 0 ? summarizeSizesForLegacyField(formSizes, formSize) : formSize}
                    onChange={(e) => setFormSize(e.target.value)}
                    disabled={formVariants.length > 0}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm disabled:bg-[var(--theme-bg-soft)] disabled:text-[var(--theme-text-secondary)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                    {formVariants.length > 0 ? 'একক রঙ (স্বয়ংক্রিয়)' : 'একক রঙ (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    placeholder="যেমন: Black"
                    value={formVariants.length > 0 ? summarizeColorsForLegacyField(formColors, formColor) : formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    disabled={formVariants.length > 0}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm disabled:bg-[var(--theme-bg-soft)] disabled:text-[var(--theme-text-secondary)]"
                  />
                </div>
              </div>

              <VariantInventoryEditor
                sizes={formSizes}
                colors={formColors}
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

              <div className="space-y-3">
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
                      className="w-full min-h-[44px] rounded-xl border border-amber-300 bg-[var(--theme-input-bg)] px-3 text-sm font-bold tabular-nums"
                    />
                    <span className="text-[11px] text-amber-900 mt-1 block">
                      গোপন ক্রয়মূল্য — শুধু মালিক ও অনুমোদিত স্টাফ দেখতে পারবেন।
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                    <label className="block text-xs font-bold text-emerald-950 mb-1">
                      Regular Selling Price (৳)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="যেমন: 500 (দরদামযোগ্য হলে ফাঁকা রাখুন)"
                      value={formRegularPrice}
                      onChange={(e) => setFormRegularPrice(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-emerald-300 bg-[var(--theme-input-bg)] px-3 text-sm font-bold tabular-nums"
                    />
                    <span className="text-[11px] text-emerald-900 mt-1 block">
                      প্রোডাক্টের স্বাভাবিক মূল বিক্রয়মূল্য। ফাঁকা রাখলে "দাম আলোচনা সাপেক্ষে" দেখাবে।
                    </span>
                  </div>
                </div>

                {/* Discount Management Box (Automatic Final Selling Price Calculation) */}
                {(() => {
                  const previewPricing = computeProductPricing({
                    regularPrice: formRegularPrice.trim() ? parsePositivePrice(formRegularPrice) : undefined,
                    discountEnabled: formDiscountEnabled,
                    discountType: formDiscountType,
                    discountAmount: formDiscountAmount.trim() ? Number(formDiscountAmount) : 0,
                  });
                  const hasRegPrice = parsePositivePrice(formRegularPrice) !== undefined;
                  const invalidZeroFinal =
                    formDiscountEnabled && hasRegPrice && (previewPricing.finalPrice ?? 0) <= 0;

                  return (
                    <div className="p-3.5 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--theme-heading)]">
                            ডিসকাউন্ট ম্যানেজমেন্ট (Discount Price)
                          </div>
                          <div className="text-[11px] text-[var(--theme-text-secondary)]">
                            চালু করলে Final Selling Price স্বয়ংক্রিয়ভাবে হিসাব হবে
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={formDiscountEnabled}
                          aria-label="ডিসকাউন্ট চালু বা বন্ধ করুন"
                          onClick={() => setFormDiscountEnabled((prev) => !prev)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
                            formDiscountEnabled ? 'bg-[var(--theme-btn-secondary)]' : 'bg-[var(--theme-border-strong)]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
                              formDiscountEnabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>

                      {formDiscountEnabled && (
                        <div className="space-y-3 pt-2 border-t border-[var(--theme-border)]">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-[var(--theme-text-secondary)] mb-1.5">
                                Discount Type
                              </label>
                              <div className="grid grid-cols-2 gap-1.5 bg-[var(--theme-card)] border border-[var(--theme-border)] rounded-xl p-1">
                                <button
                                  type="button"
                                  onClick={() => setFormDiscountType('fixed')}
                                  className={`min-h-[36px] rounded-lg text-xs font-bold transition cursor-pointer ${
                                    formDiscountType === 'fixed'
                                      ? 'bg-[var(--theme-btn-primary)] text-white shadow-xs'
                                      : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                                  }`}
                                >
                                  Fixed (৳)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setFormDiscountType('percent')}
                                  className={`min-h-[36px] rounded-lg text-xs font-bold transition cursor-pointer ${
                                    formDiscountType === 'percent'
                                      ? 'bg-[var(--theme-btn-primary)] text-white shadow-xs'
                                      : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
                                  }`}
                                >
                                  Percentage (%)
                                </button>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-[var(--theme-text-secondary)] mb-1.5">
                                Discount Amount ({formDiscountType === 'percent' ? '%' : '৳'})
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={formDiscountType === 'percent' ? 100 : undefined}
                                placeholder={formDiscountType === 'percent' ? 'যেমন: 10' : 'যেমন: 50'}
                                value={formDiscountAmount}
                                onChange={(e) => setFormDiscountAmount(e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-bold tabular-nums"
                              />
                            </div>
                          </div>

                          {!hasRegPrice ? (
                            <p className="text-[11px] font-medium text-amber-700">
                              স্বয়ংক্রিয় হিসাব দেখতে প্রথমে উপরে Regular Selling Price লিখুন।
                            </p>
                          ) : invalidZeroFinal ? (
                            <p className="text-[11px] font-semibold text-rose-600">
                              ছাড়ের পরিমাণ কমান — Final Selling Price অবশ্যই ০ টাকার বেশি হতে হবে।
                            </p>
                          ) : (
                            <div className="rounded-xl bg-[var(--theme-card)] border border-[var(--theme-border)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-baseline gap-2">
                                <span className="text-[var(--theme-text-secondary)] font-semibold">
                                  Final Selling Price:
                                </span>
                                {previewPricing.hasDiscount && previewPricing.regularPrice !== undefined && (
                                  <span className="line-through text-[var(--theme-text-muted)] font-mono-num">
                                    {formatBDT(previewPricing.regularPrice)}
                                  </span>
                                )}
                                <span className="font-mono-num text-base font-bold text-[var(--theme-heading)] tabular-nums">
                                  {formatBDT(previewPricing.finalPrice ?? 0)}
                                </span>
                              </div>
                              {previewPricing.hasDiscount && (
                                <span className="px-2 py-0.5 rounded-md bg-[var(--theme-btn-secondary)] text-white text-[10.5px] font-bold font-mono-num">
                                  {previewPricing.badgeLabel}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                    {formVariants.length > 0 ? 'মোট স্টক (স্বয়ংক্রিয়)' : 'বর্তমান স্টক *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    disabled={formVariants.length > 0}
                    value={formVariants.length > 0 ? String(computeTotalVariantStock(formVariants)) : formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-bold tabular-nums disabled:bg-[var(--theme-success-bg)] disabled:text-[var(--theme-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">কম স্টক সতর্কতা</label>
                  <input
                    type="number"
                    min="0"
                    value={formLowThreshold}
                    onChange={(e) => setFormLowThreshold(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">সাপ্লায়ার (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="সাপ্লায়ারের নাম"
                    value={formSupplier}
                    onChange={(e) => setFormSupplier(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[var(--theme-text-secondary)]">
                      সংক্ষিপ্ত বিবরণ (Short Description)
                    </label>
                    <span className="text-[10px] font-mono-num text-[var(--theme-text-muted)]">
                      {formShortDesc.length}/500
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="প্রোডাক্টের নামের ঠিক নিচে দেখাবে (সংক্ষিপ্ত ও আকর্ষণীয় বিবরণ)..."
                    value={formShortDesc}
                    onChange={(e) => setFormShortDesc(e.target.value)}
                    className="w-full rounded-xl border border-[var(--theme-border-strong)] p-3 text-sm"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-semibold text-[var(--theme-text-secondary)]">
                      বিস্তারিত বিবরণ (Long Description)
                    </label>
                    <span className="text-[10px] font-mono-num text-[var(--theme-text-muted)]">
                      {formLongDesc.length}/5000
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    maxLength={5000}
                    placeholder="কাপড়/উপাদান, ডিজাইন, কেয়ার গাইড, সাইজ ফিট এবং বিস্তারিত তথ্য লিখুন..."
                    value={formLongDesc}
                    onChange={(e) => setFormLongDesc(e.target.value)}
                    className="w-full rounded-xl border border-[var(--theme-border-strong)] p-3 text-sm leading-relaxed"
                  />
                </div>
              </div>

              {editingProduct && (
                <div>
                  <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">স্টক পরিবর্তনের নোট (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="যেমন: নতুন কার্টন স্টক যুক্ত হয়েছে"
                    value={formStockNote}
                    onChange={(e) => setFormStockNote(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs"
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
                  className="flex-1 min-h-[46px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || imageRendering}
                  className="flex-1 min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে...' : imageRendering ? 'ছবি প্রস্তুত হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Delete Product(s) Confirmation Modal */}
      {isOwner && deleteTargetIds && deleteTargetIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--theme-popup-bg)] p-5 shadow-2xl border border-[var(--theme-border)] space-y-4">
            <h3 className="text-base font-bold text-rose-700">পণ্য ডিলিট নিশ্চিত করুন</h3>
            <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
              আপনি কি নিশ্চিতভাবে{' '}
              <strong className="text-[var(--theme-heading)]">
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
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] text-sm font-semibold"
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

      {/* Barcode Preview / Generator / Thermal Print Modal */}
      {barcodeModalProducts && barcodeModalProducts.length > 0 && (
        <BarcodePrintModal
          initialProducts={barcodeModalProducts}
          allProducts={products}
          settings={settings}
          actor={actor}
          onClose={() => setBarcodeModalProducts(null)}
        />
      )}
    </div>
  );
};
