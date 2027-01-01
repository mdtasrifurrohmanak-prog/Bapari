import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Gift,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { submitComboOrderRequest } from '../firebase/comboStore';
import type {
  ComboCategorySlot,
  ComboOffer,
  ComboOrderItem,
  CustomerProduct,
  CustomerProfile,
  CustomerSession,
  DeliveryChargeSettings,
  DeliveryDestination,
  OrderRequest,
} from '../types/business';
import {
  computeSelectedReferenceValue,
  formatComboValidityBn,
  getComboProgressSummary,
  isComboVariantSelectionValid,
  pickDefaultInStockVariant,
  type ComboSelectionsMap,
} from '../utils/combos';
import {
  buildCustomerDestinationChoices,
  resolveSelectedDestinationCharge,
} from '../utils/deliveryCharges';
import { formatBDT } from '../utils/money';
import {
  getColorsForSize,
  getOrderedColors,
  getOrderedSizes,
  getTotalStockForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  isProductInStock,
} from '../utils/variants';
import { CustomerProductGallery } from './CustomerProductGallery';

interface ComboCustomizationPageProps {
  combo: ComboOffer;
  products: CustomerProduct[];
  customerSession: CustomerSession;
  customerProfile: CustomerProfile | null;
  deliverySettings: DeliveryChargeSettings;
  deliveryDestinations: DeliveryDestination[];
  onBack: () => void;
  onOpenProfile: () => void;
  onOrderSubmitted: (request: OrderRequest) => void;
}

export const ComboCustomizationPage: React.FC<ComboCustomizationPageProps> = ({
  combo,
  products,
  customerSession,
  customerProfile,
  deliverySettings,
  deliveryDestinations,
  onBack,
  onOpenProfile,
  onOrderSubmitted,
}) => {
  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const [selections, setSelections] = useState<ComboSelectionsMap>({});
  const [galleryProduct, setGalleryProduct] = useState<CustomerProduct | null>(null);

  // Checkout panel state (reuses existing customerProfile & delivery system)
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState(customerProfile?.name || '');
  const [customerPhone, setCustomerPhone] = useState(
    customerProfile?.phone || (customerSession.isGuest ? '' : customerSession.phone)
  );
  const [district, setDistrict] = useState(customerProfile?.district || '');
  const [upazila, setUpazila] = useState(customerProfile?.upazila || '');
  const [villageArea, setVillageArea] = useState(customerProfile?.villageArea || '');
  const [fullAddress, setFullAddress] = useState(customerProfile?.fullAddress || '');
  const [customerNote, setCustomerNote] = useState('');

  const deliveryOptions = useMemo(
    () =>
      buildCustomerDestinationChoices({
        destinations: deliveryDestinations,
        settings: deliverySettings,
      }),
    [deliveryDestinations, deliverySettings]
  );
  const [deliveryDestinationId, setDeliveryDestinationId] = useState(
    deliveryOptions[0]?.id || ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const progress = useMemo(
    () => getComboProgressSummary(combo, selections, productsById),
    [combo, selections, productsById]
  );

  const referenceValue = useMemo(
    () => computeSelectedReferenceValue(selections, productsById),
    [selections, productsById]
  );

  const resolvedDelivery = useMemo(
    () =>
      resolveSelectedDestinationCharge({
        destinationId: deliveryDestinationId || deliveryOptions[0]?.id || '',
        destinations: deliveryDestinations,
        settings: deliverySettings,
        productSubtotal: combo.fixedPrice,
      }),
    [deliveryDestinationId, deliveryOptions, deliveryDestinations, deliverySettings, combo.fixedPrice]
  );

  const deliveryCharge = resolvedDelivery?.charge ?? 0;
  const grandTotal = combo.fixedPrice + deliveryCharge;
  const savings = referenceValue > combo.fixedPrice ? referenceValue - combo.fixedPrice : 0;

  const isGuest = Boolean(customerSession.isGuest || !customerSession.phone);

  const handleToggleProduct = (slot: ComboCategorySlot, product: CustomerProduct) => {
    setErrorMsg('');
    if (!isProductInStock(product)) return;

    setSelections((prev) => {
      const current = prev[slot.id] ?? [];
      const existingIdx = current.findIndex((e) => e.productId === product.id);
      if (existingIdx !== -1) {
        // Deselect already-picked item
        return { ...prev, [slot.id]: current.filter((_, i) => i !== existingIdx) };
      }

      const maxCount = Math.max(1, Math.floor(Number(slot.selectCount) || 1));
      const defaults = pickDefaultInStockVariant(product);
      const nextEntry = {
        productId: product.id,
        selectedSize: defaults.selectedSize,
        selectedColor: defaults.selectedColor,
      };

      // If selectCount === 1, allow smooth swap so customer can switch to another item instantly!
      if (maxCount === 1) {
        return { ...prev, [slot.id]: [nextEntry] };
      }
      if (current.length >= maxCount) {
        return prev;
      }
      return { ...prev, [slot.id]: [...current, nextEntry] };
    });
  };

  const handleUpdateVariant = (
    slotId: string,
    productId: string,
    nextSize: string,
    nextColor: string
  ) => {
    setSelections((prev) => ({
      ...prev,
      [slotId]: (prev[slotId] ?? []).map((entry) =>
        entry.productId === productId
          ? { ...entry, selectedSize: nextSize, selectedColor: nextColor }
          : entry
      ),
    }));
  };

  const handleOpenCheckout = () => {
    if (!progress.allRequiredComplete) {
      setErrorMsg('অনুগ্রহ করে সব বাধ্যতামূলক ক্যাটাগরির পণ্য ও Color/Size নির্বাচন সম্পন্ন করুন।');
      return;
    }
    if (isGuest && !customerProfile) {
      onOpenProfile();
      return;
    }
    // Prefill from latest customerProfile whenever opening checkout
    if (customerProfile) {
      setCustomerName((v) => v || customerProfile.name);
      setCustomerPhone((v) => v || customerProfile.phone);
      setDistrict((v) => v || customerProfile.district);
      setUpazila((v) => v || customerProfile.upazila);
      setVillageArea((v) => v || customerProfile.villageArea);
      setFullAddress((v) => v || customerProfile.fullAddress);
    }
    if (!deliveryDestinationId && deliveryOptions[0]?.id) {
      setDeliveryDestinationId(deliveryOptions[0].id);
    }
    setErrorMsg('');
    setCheckoutOpen(true);
  };

  const handlePlaceComboOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progress.allRequiredComplete) {
      setErrorMsg('সব বাধ্যতামূলক নির্বাচন সম্পন্ন করুন।');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    try {
      const selectedItems: ComboOrderItem[] = [];
      for (const slotProg of progress.categories) {
        const list = selections[slotProg.slot.id] ?? [];
        for (const entry of list) {
          const prod = productsById.get(entry.productId);
          if (!prod) continue;
          selectedItems.push({
            categoryId: slotProg.slot.id,
            categoryName: slotProg.slot.name,
            productId: prod.id,
            productCode: prod.code,
            productName: prod.name,
            selectedSize: entry.selectedSize,
            selectedColor: entry.selectedColor,
            quantity: 1,
          });
        }
      }

      const created = await submitComboOrderRequest({
        combo,
        selectedItems,
        customerName,
        customerPhone,
        sessionPhone: customerProfile?.phone || customerSession.phone || customerPhone,
        district,
        upazila,
        villageArea,
        fullAddress,
        deliveryDestinationId: deliveryDestinationId || deliveryOptions[0]?.id || '',
        customerNote,
      });

      setCheckoutOpen(false);
      onOrderSubmitted(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'কম্বো অর্ডার সম্পন্ন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-28">
      {/* Back Bar */}
      <button
        type="button"
        onClick={onBack}
        className="min-h-[38px] px-3.5 rounded-xl bg-white border border-[var(--theme-border)] text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5 hover:bg-[var(--theme-bg-soft)] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>কম্বো অফারে ফিরুন</span>
      </button>

      {/* Hero Banner */}
      <section className="rounded-3xl overflow-hidden bg-[var(--theme-btn-primary)] text-white border border-[var(--theme-btn-secondary)]/40 shadow-md grid grid-cols-1 md:grid-cols-[1.05fr_1fr]">
        <div className="relative aspect-[16/10] md:aspect-auto md:min-h-[260px] bg-[var(--theme-btn-primary)]">
          {combo.coverImageDataUrl ? (
            <img
              src={combo.coverImageDataUrl}
              alt={combo.name}
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[var(--theme-on-dark-accent)]/50">
              <Gift className="w-16 h-16" />
            </div>
          )}
          <div className="md:hidden absolute inset-0 bg-gradient-to-t from-[var(--theme-btn-primary)] via-transparent to-transparent" />
        </div>

        <div className="p-5 sm:p-7 flex flex-col justify-center gap-3">
          <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-[var(--theme-btn-secondary)]/20 border border-[var(--theme-btn-secondary)]/40 text-[var(--theme-on-dark-accent)] text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>কাস্টমাইজড কম্বো অফার · Fixed Price</span>
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">{combo.name}</h1>

          {combo.description && (
            <p className="text-xs sm:text-sm text-[var(--theme-border-strong)] leading-relaxed">
              {combo.description}
            </p>
          )}

          <div className="flex flex-wrap items-baseline gap-3 pt-1">
            <div>
              <span className="text-[11px] text-[var(--theme-sidebar-text-muted)] block">নির্ধারিত কম্বো মূল্য</span>
              <span className="text-2xl sm:text-3xl font-extrabold font-mono-num text-[var(--theme-on-dark-accent)]">
                {formatBDT(combo.fixedPrice)}
              </span>
            </div>
            {savings > 0 && (
              <div className="text-xs">
                <span className="line-through text-[var(--theme-sidebar-text-muted)] font-mono-num block">
                  আলাদা নিলে: {formatBDT(referenceValue)}
                </span>
                <span className="text-[var(--theme-badge)] font-bold">
                  আপনার সাশ্রয়: {formatBDT(savings)}!
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-[var(--theme-sidebar-text-muted)]">
            <Calendar className="w-3.5 h-3.5 text-[var(--theme-on-dark-accent)]" />
            <span>{formatComboValidityBn(combo)}</span>
          </div>
        </div>
      </section>

      {/* Live Sticky Selection Progress Bar */}
      <section className="sticky top-[62px] z-30 rounded-2xl bg-white/95 backdrop-blur border border-[var(--theme-border-strong)] shadow-sm p-3 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)] flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[var(--theme-heading)]" />
            <span>
              আপনার কম্বো নির্বাচন:{' '}
              <span className="font-mono-num text-[var(--theme-heading)]">
                {progress.completedRequiredItems}/{progress.totalRequiredItems}
              </span>
            </span>
          </div>
          <span
            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
              progress.allRequiredComplete
                ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)]'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {progress.allRequiredComplete
              ? 'সব নির্বাচন সম্পন্ন! অর্ডার করতে পারেন'
              : `আরও ${progress.remainingRequiredItems}টি বাধ্যতামূলক পণ্য বাকি`}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {progress.categories.map((cp) => (
            <span
              key={cp.slot.id}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                cp.isComplete && (!cp.slot.required ? cp.selectedCount > 0 : true)
                  ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                  : cp.missingVariantCount > 0
                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                    : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-primary)] border-[var(--theme-border)]'
              }`}
            >
              {cp.isComplete && cp.selectedCount >= (cp.slot.required ? cp.requiredCount : 1) && (
                <Check className="w-3 h-3 text-[var(--theme-badge)]" />
              )}
              <span>{cp.slot.name}:</span>
              <span className="font-mono-num">
                {cp.completeCount}/{cp.requiredCount}
              </span>
              {!cp.slot.required && <span className="text-[9.5px] opacity-80">(ঐচ্ছিক)</span>}
            </span>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Category-by-Category Product Customization Sections */}
      <div className="space-y-6">
        {progress.categories.map((cp, slotIdx) => {
          const { slot, requiredCount, selectedCount } = cp;
          const selectedList = selections[slot.id] ?? [];
          const slotProducts = slot.productIds
            .map((pid) => productsById.get(pid))
            .filter((p): p is CustomerProduct => Boolean(p));

          return (
            <section
              key={slot.id}
              className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--theme-bg-soft)]">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[var(--theme-btn-primary)] text-[var(--theme-on-dark-accent)] text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0">
                    {slotIdx + 1}
                  </span>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-[var(--theme-heading)] flex items-center gap-2 flex-wrap">
                      <span>{slot.name}</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          slot.required
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {slot.required ? 'বাধ্যতামূলক' : 'ঐচ্ছিক'}
                      </span>
                    </h2>
                    <p className="text-[11px] text-[var(--theme-text-secondary)]">
                      {requiredCount === 1
                        ? 'এই ক্যাটাগরি থেকে যেকোনো ১টি পণ্য নির্বাচন করুন (চাইলে পরিবর্তন করা যাবে)'
                        : `এই ক্যাটাগরি থেকে ${requiredCount}টি পণ্য নির্বাচন করুন`}
                    </p>
                  </div>
                </div>

                <span
                  className={`text-xs font-mono-num font-bold px-3 py-1 rounded-xl ${
                    cp.isComplete && cp.selectedCount === requiredCount
                      ? 'bg-[var(--theme-accent-soft)] text-[var(--theme-heading)]'
                      : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  নির্বাচিত: {selectedCount}/{requiredCount}
                </span>
              </div>

              {slotProducts.length === 0 ? (
                <div className="rounded-xl bg-[var(--theme-bg)] border border-dashed border-[var(--theme-border-strong)] p-6 text-center text-xs text-[var(--theme-text-secondary)]">
                  এই ক্যাটাগরিতে বর্তমানে কোনো সক্রিয় পণ্য উপলব্ধ নেই।
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {slotProducts.map((product) => {
                    const inStock = isProductInStock(product);
                    const selectedEntry = selectedList.find((e) => e.productId === product.id);
                    const isSelected = Boolean(selectedEntry);
                    const limitReached = selectedCount >= requiredCount && !isSelected && requiredCount > 1;
                    const disabled = !inStock || limitReached;

                    const structured = hasStructuredVariants(product);
                    const sizes = structured ? getOrderedSizes(product) : [];
                    const colorsAll = structured ? getOrderedColors(product) : [];
                    const colorsForSelectedSize =
                      structured && selectedEntry?.selectedSize
                        ? getColorsForSize(product, selectedEntry.selectedSize)
                        : colorsAll.map((c) => ({
                            color: c,
                            stock: getVariantStock(product, '', c) ?? 0,
                          }));
                    const variantValid = selectedEntry
                      ? isComboVariantSelectionValid(product, selectedEntry)
                      : false;

                    return (
                      <article
                        key={product.id}
                        className={`rounded-2xl border overflow-hidden flex flex-col transition ${
                          isSelected
                            ? variantValid
                              ? 'border-[var(--theme-btn-secondary)] ring-2 ring-[var(--theme-btn-secondary)]/20 bg-[var(--theme-bg-soft)]'
                              : 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/40'
                            : disabled
                              ? 'border-[var(--theme-border)] bg-[var(--theme-bg)] opacity-65'
                              : 'border-[var(--theme-border)] bg-white hover:border-[var(--theme-btn-secondary)]/60'
                        }`}
                      >
                        {/* Product Image + Gallery trigger */}
                        <div className="relative aspect-[4/3] bg-[var(--theme-bg-soft)] overflow-hidden">
                          {product.imageDataUrl ? (
                            <img
                              src={product.imageDataUrl}
                              alt={product.name}
                              onClick={() => setGalleryProduct(product)}
                              className="w-full h-full object-cover object-center cursor-zoom-in"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[var(--theme-text-muted)]">
                              <Package className="w-8 h-8" />
                            </div>
                          )}

                          {!inStock && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold">
                              স্টক শেষ
                            </span>
                          )}
                          {isSelected && (
                            <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shadow">
                              <Check className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                            </span>
                          )}
                        </div>

                        <div className="p-2.5 sm:p-3 flex-1 flex flex-col gap-2">
                          <div>
                            <h3 className="text-xs font-bold text-[var(--theme-heading)] line-clamp-2 leading-snug">
                              {product.name}
                            </h3>
                            <p className="text-[10px] text-[var(--theme-text-secondary)] font-mono-num mt-0.5">
                              কোড: {product.code}
                            </p>
                          </div>

                          {/* Color & Size Selector (Shown when selected) */}
                          {isSelected && selectedEntry && structured && (
                            <div className="space-y-2 pt-1.5 border-t border-[var(--theme-border-strong)]">
                              {hasStructuredSizes(product) && sizes.length > 0 && (
                                <div className="space-y-1">
                                  <span className="text-[10px] font-bold text-[var(--theme-text-primary)]">
                                    Size:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {sizes.map((s) => {
                                      const stockS = getTotalStockForSize(product, s);
                                      const out = stockS <= 0;
                                      const active = selectedEntry.selectedSize === s;
                                      return (
                                        <button
                                          key={s}
                                          type="button"
                                          disabled={out}
                                          onClick={() => {
                                            const availColors = getColorsForSize(product, s);
                                            const nextColor =
                                              availColors.find((c) => c.color === selectedEntry.selectedColor && c.stock > 0)?.color ??
                                              availColors.find((c) => c.stock > 0)?.color ??
                                              '';
                                            handleUpdateVariant(slot.id, product.id, s, nextColor);
                                          }}
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                            active
                                              ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                                              : out
                                                ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                                                : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]'
                                          }`}
                                        >
                                          {s}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {hasStructuredColors(product) && colorsForSelectedSize.length > 0 && (
                                <div className="space-y-1">
                                  <span className="text-[10px] font-bold text-[var(--theme-text-primary)]">
                                    Color:
                                  </span>
                                  <div className="flex flex-wrap gap-1">
                                    {colorsForSelectedSize.map(({ color, stock }) => {
                                      const out = stock <= 0;
                                      const active = selectedEntry.selectedColor === color;
                                      return (
                                        <button
                                          key={color}
                                          type="button"
                                          disabled={out}
                                          onClick={() =>
                                            handleUpdateVariant(
                                              slot.id,
                                              product.id,
                                              selectedEntry.selectedSize,
                                              color
                                            )
                                          }
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                                            active
                                              ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                                              : out
                                                ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                                                : 'bg-white text-[var(--theme-heading)] border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]'
                                          }`}
                                        >
                                          {color}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {!variantValid && (
                                <p className="text-[10px] font-bold text-rose-700">
                                  অনুগ্রহ করে স্টক থাকা Size ও Color নির্বাচন করুন
                                </p>
                              )}
                            </div>
                          )}

                          {/* Select / Deselect Button */}
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleToggleProduct(slot, product)}
                            className={`mt-auto min-h-[36px] w-full rounded-xl text-[11px] font-bold transition cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--theme-btn-primary)] text-white hover:bg-[var(--theme-btn-primary-hover)]'
                                : !inStock
                                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                  : limitReached
                                    ? 'bg-slate-100 text-slate-500 cursor-not-allowed'
                                    : requiredCount === 1 && selectedCount === 1
                                      ? 'bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/30 text-[var(--theme-heading)] hover:bg-[var(--theme-bg-soft)]'
                                      : 'bg-white border border-[var(--theme-btn-secondary)] text-[var(--theme-heading)] hover:bg-[var(--theme-btn-secondary-hover)] hover:text-white'
                            }`}
                          >
                            {isSelected
                              ? 'নির্বাচিত (বাদ দিন)'
                              : !inStock
                                ? 'স্টক নেই'
                                : limitReached
                                  ? 'সীমা পূর্ণ'
                                  : requiredCount === 1 && selectedCount === 1
                                    ? 'পরিবর্তন করে এটি নিন'
                                    : 'নির্বাচন করুন'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Bottom Fixed Combo Order Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[var(--theme-border-strong)] shadow-[0_-4px_20px_rgba(32,37,34,0.08)]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <span className="text-[10.5px] font-semibold text-[var(--theme-text-secondary)] block">
              Fixed Combo Price (অপরিবর্তনীয়)
            </span>
            <span className="text-lg sm:text-xl font-extrabold font-mono-num text-[var(--theme-heading)]">
              {formatBDT(combo.fixedPrice)}
            </span>
          </div>

          <button
            type="button"
            disabled={!progress.allRequiredComplete}
            onClick={handleOpenCheckout}
            className="min-h-[44px] px-5 sm:px-7 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:bg-[var(--theme-btn-primary-hover)] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-[var(--theme-on-dark-accent)]" />
            <span>
              {progress.allRequiredComplete
                ? 'Order Now (অর্ডার করুন)'
                : `আরও ${progress.remainingRequiredItems}টি নির্বাচন বাকি`}
            </span>
          </button>
        </div>
      </div>

      {/* Product Image Gallery Lightbox */}
      {galleryProduct && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-4 space-y-3 relative">
            <button
              type="button"
              onClick={() => setGalleryProduct(null)}
              className="w-8 h-8 rounded-full bg-[var(--theme-bg-soft)] flex items-center justify-center absolute right-3 top-3 z-10 cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
            <CustomerProductGallery
              product={galleryProduct}
            />
            <div>
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">{galleryProduct.name}</h3>
              {galleryProduct.description && (
                <p className="text-xs text-[var(--theme-text-secondary)] mt-1">{galleryProduct.description}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Checkout Modal (Reuses Existing Customer Login & Delivery System) */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handlePlaceComboOrder}
            className="bg-white rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[92dvh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--theme-border)]">
              <div>
                <h3 className="text-base font-bold text-[var(--theme-heading)]">কম্বো অর্ডার সম্পন্ন করুন</h3>
                <p className="text-[11px] text-[var(--theme-text-secondary)]">{combo.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="w-8 h-8 rounded-full bg-[var(--theme-bg-soft)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Selected Items Summary */}
            <div className="rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-3 space-y-1.5">
              <p className="text-[11px] font-bold text-[var(--theme-heading)]">আপনার নির্বাচিত পণ্যসমূহ:</p>
              <div className="divide-y divide-[var(--theme-border)] text-xs">
                {progress.categories.map((cp) =>
                  (selections[cp.slot.id] ?? []).map((entry, idx) => {
                    const p = productsById.get(entry.productId);
                    return (
                      <div
                        key={`${cp.slot.id}_${entry.productId}_${idx}`}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-[var(--theme-heading)]">{cp.slot.name}:</span>{' '}
                          <span className="font-semibold text-[var(--theme-heading)]">{p?.name}</span>
                        </div>
                        <span className="text-[10.5px] text-[var(--theme-text-secondary)] shrink-0">
                          {[entry.selectedColor, entry.selectedSize].filter(Boolean).join(' / ') || 'স্ট্যান্ডার্ড'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Customer Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-[var(--theme-text-primary)] flex items-center gap-1 mb-1">
                  <User className="w-3 h-3" /> আপনার নাম *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[var(--theme-text-primary)] mb-1 block">
                  মোবাইল নম্বর *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>
            </div>

            {/* Delivery Destination & Address */}
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-[var(--theme-text-primary)] flex items-center gap-1 mb-1">
                  <MapPin className="w-3 h-3" /> ডেলিভারি এলাকা *
                </label>
                <select
                  required
                  value={deliveryDestinationId}
                  onChange={(e) => setDeliveryDestinationId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs bg-[var(--theme-input-bg)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                >
                  {deliveryOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} — {formatBDT(opt.charge)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="জেলা *"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
                <input
                  type="text"
                  required
                  placeholder="উপজেলা/থানা *"
                  value={upazila}
                  onChange={(e) => setUpazila(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
                <input
                  type="text"
                  required
                  placeholder="গ্রাম/এলাকা *"
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                />
              </div>

              <textarea
                rows={2}
                placeholder="বিস্তারিত ঠিকানা (বাসা/রোড/ল্যান্ডমার্ক)"
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                className="w-full rounded-xl border border-[var(--theme-border-strong)] p-2.5 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />

              <input
                type="text"
                placeholder="অতিরিক্ত নোট (ঐচ্ছিক)"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-xs focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </div>

            {/* Locked Fixed Price Breakdown */}
            <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between font-semibold">
                <span className="text-[var(--theme-text-secondary)]">Fixed Combo Price:</span>
                <span className="font-mono-num text-[var(--theme-heading)]">{formatBDT(combo.fixedPrice)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span className="text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ:</span>
                <span className="font-mono-num text-[var(--theme-heading)]">{formatBDT(deliveryCharge)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--theme-border)] text-sm font-extrabold text-[var(--theme-heading)]">
                <span>সর্বমোট (Cash on Delivery):</span>
                <span className="font-mono-num">{formatBDT(grandTotal)}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--theme-heading)] pt-1">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>অর্ডার কনফার্ম হলে স্টক স্বয়ংক্রিয়ভাবে আপডেট হবে।</span>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'অর্ডার জমা হচ্ছে...' : `অর্ডার কনফার্ম করুন (${formatBDT(grandTotal)})`}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
