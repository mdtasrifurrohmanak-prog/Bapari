import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Ticket,
  Truck,
  X,
} from 'lucide-react';
import {
  formatOrderSubmissionError,
  submitDirectCodOrder,
} from '../firebase/orderStore';
import { lookupPromoByCode } from '../firebase/voucherStore';
import type {
  CustomerOrder,
  CustomerProduct,
  CustomerProfile,
  CustomerVoucher,
  DeliveryChargeSettings,
  DeliveryDestination,
  ManualPaymentMethodConfig,
  ManualPaymentSettings,
  OrderPaymentPlan,
  PaymentPricingSettings,
  VoucherDefinition,
} from '../types/business';
import { buildOrderFormInitialValues } from '../utils/customerProfile';
import {
  buildCustomerDestinationChoices,
  getDefaultDeliveryChargeSettings,
  getFreeDeliveryRemainingAmount,
  resolveSelectedDestinationCharge,
} from '../utils/deliveryCharges';
import { formatBDT, mulMoney, parsePositivePrice, roundMoney } from '../utils/money';
import { BD_DISTRICTS } from '../utils/orders';
import {
  getBrandPalette,
  getDefaultManualPaymentSettings,
} from '../utils/paymentSettings';
import {
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
} from '../utils/variants';
import {
  computeCheckoutPricing,
  formatDiscountLabel,
  getDefaultPaymentPricingSettings,
  isIsoExpired,
  normalizePromoCode,
  validateCustomerVoucherForSubtotal,
  validatePromoForSubtotal,
} from '../utils/vouchers';
import { PaymentBrandMark } from './PaymentBrandMark';
import { VariantSelector } from './VariantSelector';

interface DirectCheckoutModalProps {
  product: CustomerProduct;
  sessionPhone: string;
  customerProfile?: CustomerProfile | null;
  shopName: string;
  paymentSettings?: ManualPaymentSettings;
  pricingSettings?: PaymentPricingSettings;
  deliverySettings?: DeliveryChargeSettings;
  deliveryDestinations?: DeliveryDestination[];
  vouchers?: VoucherDefinition[];
  customerVouchers?: CustomerVoucher[];
  initialSize?: string;
  initialColor?: string;
  initialQuantity?: number;
  onClose: () => void;
  onSubmitted: (order: CustomerOrder) => void;
}

export const DirectCheckoutModal: React.FC<DirectCheckoutModalProps> = ({
  product,
  sessionPhone,
  customerProfile,
  shopName,
  paymentSettings,
  pricingSettings,
  deliverySettings,
  deliveryDestinations = [],
  vouchers = [],
  customerVouchers = [],
  initialSize,
  initialColor,
  initialQuantity,
  onClose,
  onSubmitted,
}) => {
  const resolvedPaymentSettings = paymentSettings ?? getDefaultManualPaymentSettings();
  const resolvedPricingSettings = pricingSettings ?? getDefaultPaymentPricingSettings();
  const resolvedDeliverySettings = deliverySettings ?? getDefaultDeliveryChargeSettings();
  const enabledMfsMethods = useMemo<ManualPaymentMethodConfig[]>(
    () => resolvedPaymentSettings.methods.filter((m) => m.enabled),
    [resolvedPaymentSettings.methods]
  );
  const codEnabled = resolvedPaymentSettings.codEnabled !== false;
  const defaultMethodId = codEnabled
    ? 'cod'
    : enabledMfsMethods[0]?.id || 'cod';

  const unitPrice = roundMoney(parsePositivePrice(product.sellingPrice) ?? 0);
  const initialDraft = buildOrderFormInitialValues(customerProfile, sessionPhone, 'ঢাকা');
  const [customerName, setCustomerName] = useState(initialDraft.name);
  const [customerPhone, setCustomerPhone] = useState(initialDraft.phone);
  const [district, setDistrict] = useState(initialDraft.district || 'ঢাকা');
  const [upazila, setUpazila] = useState(initialDraft.upazila);
  const [villageArea, setVillageArea] = useState(initialDraft.villageArea);
  const [fullAddress, setFullAddress] = useState(initialDraft.fullAddress);
  const structuredVariants = hasStructuredVariants(product);
  const [selectedSize, setSelectedSize] = useState(
    initialSize !== undefined ? initialSize : structuredVariants ? '' : product.size || ''
  );
  const [selectedColor, setSelectedColor] = useState(
    initialColor !== undefined ? initialColor : structuredVariants ? '' : product.color || ''
  );
  const [quantity, setQuantity] = useState(
    initialQuantity && initialQuantity >= 1 ? Math.min(100, Math.floor(initialQuantity)) : 1
  );
  const [selectedDestinationId, setSelectedDestinationId] = useState<string>('');
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(defaultMethodId);
  const [mfsPlan, setMfsPlan] = useState<'full_advance' | 'delivery_advance'>('full_advance');
  const [trxId, setTrxId] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<CustomerOrder | null>(null);

  // Strict Mutual Exclusion: EITHER Voucher OR Promo Code (never both)
  const [selectedVoucherId, setSelectedVoucherId] = useState<string>('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<VoucherDefinition | null>(null);
  const [promoMsg, setPromoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const activeMfsMethod = useMemo<ManualPaymentMethodConfig | null>(() => {
    if (selectedPaymentId === 'cod') return null;
    return enabledMfsMethods.find((m) => m.id === selectedPaymentId) ?? null;
  }, [enabledMfsMethods, selectedPaymentId]);

  const effectivePaymentId =
    selectedPaymentId === 'cod' && codEnabled
      ? 'cod'
      : activeMfsMethod
        ? activeMfsMethod.id
        : codEnabled
          ? 'cod'
          : enabledMfsMethods[0]?.id || '';

  const effectiveMfsMethod =
    effectivePaymentId === 'cod'
      ? null
      : enabledMfsMethods.find((m) => m.id === effectivePaymentId) ?? null;

  const effectivePaymentPlan: OrderPaymentPlan = effectiveMfsMethod ? mfsPlan : 'cod';

  const missingMfsNumber =
    Boolean(effectiveMfsMethod) && !effectiveMfsMethod?.accountNumber.trim();
  const normalizedTrxId = trxId.trim().replace(/\s+/g, '').toUpperCase();
  const missingTrxId = Boolean(effectiveMfsMethod) && normalizedTrxId.length < 4;
  const noPaymentMethodsAvailable = !codEnabled && enabledMfsMethods.length === 0;

  const handleCopyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNumber(true);
      setTimeout(() => setCopiedNumber(false), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const productTotal = useMemo(() => mulMoney(quantity, unitPrice), [quantity, unitPrice]);

  const destinationChoices = useMemo(
    () =>
      buildCustomerDestinationChoices({
        destinations: deliveryDestinations,
        settings: resolvedDeliverySettings,
      }),
    [deliveryDestinations, resolvedDeliverySettings]
  );

  const effectiveDestinationId = useMemo(() => {
    if (
      selectedDestinationId &&
      destinationChoices.some((c) => c.id === selectedDestinationId)
    ) {
      return selectedDestinationId;
    }
    return destinationChoices[0]?.id ?? '';
  }, [selectedDestinationId, destinationChoices]);

  const selectedDelivery = useMemo(
    () =>
      effectiveDestinationId
        ? resolveSelectedDestinationCharge({
            destinationId: effectiveDestinationId,
            destinations: deliveryDestinations,
            settings: resolvedDeliverySettings,
            productSubtotal: productTotal,
          })
        : null,
    [effectiveDestinationId, deliveryDestinations, resolvedDeliverySettings, productTotal]
  );

  const activeDeliveryCharge = selectedDelivery?.charge ?? 0;

  const freeDeliveryRemaining = useMemo(
    () => getFreeDeliveryRemainingAmount(resolvedDeliverySettings, productTotal),
    [resolvedDeliverySettings, productTotal]
  );

  const activeCustomerVouchers = useMemo(
    () =>
      customerVouchers.filter(
        (cv) => cv.status === 'active' && !isIsoExpired(cv.expiresAt)
      ),
    [customerVouchers]
  );

  const selectedVoucher = useMemo(
    () => activeCustomerVouchers.find((cv) => cv.id === selectedVoucherId) ?? null,
    [activeCustomerVouchers, selectedVoucherId]
  );

  // If subtotal drops below minOrderAmount for selected voucher/promo, ignore its discount safely
  const activeBenefit = useMemo(() => {
    if (selectedVoucher) {
      const check = validateCustomerVoucherForSubtotal(
        selectedVoucher,
        sessionPhone,
        productTotal
      );
      if (check.valid) {
        return {
          kind: 'voucher' as const,
          code: selectedVoucher.code,
          discountType: selectedVoucher.discountType,
          discountValue: selectedVoucher.discountValue,
          minOrderAmount: selectedVoucher.minOrderAmount,
          maxDiscountAmount: selectedVoucher.maxDiscountAmount,
        };
      }
      return null;
    }
    if (appliedPromo) {
      const check = validatePromoForSubtotal(appliedPromo, productTotal, 0);
      if (check.valid) {
        return {
          kind: 'promo' as const,
          code: appliedPromo.code,
          discountType: appliedPromo.discountType,
          discountValue: appliedPromo.discountValue,
          minOrderAmount: appliedPromo.minOrderAmount,
          maxDiscountAmount: appliedPromo.maxDiscountAmount,
        };
      }
      return null;
    }
    return null;
  }, [selectedVoucher, appliedPromo, sessionPhone, productTotal]);

  const pricingBreakdown = useMemo(
    () =>
      computeCheckoutPricing({
        unitPrice,
        quantity,
        deliveryCharge: activeDeliveryCharge,
        paymentPlan: effectivePaymentPlan,
        pricingSettings: resolvedPricingSettings,
        benefit: activeBenefit,
      }),
    [unitPrice, quantity, activeDeliveryCharge, effectivePaymentPlan, resolvedPricingSettings, activeBenefit]
  );

  const grandTotal = pricingBreakdown.finalTotal;
  const payNowAmount = pricingBreakdown.payNowAmount;

  const handleSelectVoucher = (cv: CustomerVoucher) => {
    if (appliedPromo) return; // Mutual exclusion lock
    if (selectedVoucherId === cv.id) {
      setSelectedVoucherId('');
      setPromoMsg(null);
      return;
    }
    const check = validateCustomerVoucherForSubtotal(cv, sessionPhone, productTotal);
    if (!check.valid) {
      setPromoMsg({ type: 'err', text: check.reason || 'এই ভাউচারটি ব্যবহার করা যাচ্ছে না।' });
      return;
    }
    setSelectedVoucherId(cv.id);
    setPromoInput('');
    setPromoMsg({
      type: 'ok',
      text: `ভাউচার "${cv.code}" প্রয়োগ হয়েছে (-${formatBDT(check.discountAmount)})।`,
    });
  };

  const handleApplyPromo = async () => {
    if (selectedVoucher) return; // Mutual exclusion lock
    const code = normalizePromoCode(promoInput);
    if (!code) {
      setPromoMsg({ type: 'err', text: 'প্রোমো কোড লিখুন।' });
      return;
    }
    setCheckingPromo(true);
    setPromoMsg(null);
    try {
      let found =
        vouchers.find((v) => v.voucherKind === 'promo' && normalizePromoCode(v.code) === code && v.active) ??
        null;
      if (!found) {
        found = await lookupPromoByCode(code);
      }
      if (!found) {
        setPromoMsg({ type: 'err', text: 'এই প্রোমো কোডটি পাওয়া যায়নি।' });
        return;
      }
      const check = validatePromoForSubtotal(found, productTotal, 0);
      if (!check.valid) {
        setPromoMsg({ type: 'err', text: check.reason || 'এই প্রোমো কোডটি ব্যবহার করা যাচ্ছে না।' });
        return;
      }
      setAppliedPromo(found);
      setSelectedVoucherId('');
      setPromoMsg({
        type: 'ok',
        text: `প্রোমো কোড "${found.code}" প্রয়োগ হয়েছে (-${formatBDT(check.discountAmount)})।`,
      });
    } catch {
      setPromoMsg({ type: 'err', text: 'প্রোমো কোড যাচাই করতে সমস্যা হয়েছে।' });
    } finally {
      setCheckingPromo(false);
    }
  };

  const selectedVariantStock = structuredVariants
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;
  const variantInvalid =
    structuredVariants &&
    ((hasStructuredSizes(product) && !selectedSize) ||
      (hasStructuredColors(product) && !selectedColor) ||
      (selectedVariantStock !== null && selectedVariantStock < quantity));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (structuredVariants) {
      if (hasStructuredSizes(product) && !selectedSize) {
        setError('অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।');
        return;
      }
      if (hasStructuredColors(product) && !selectedColor) {
        setError('অনুগ্রহ করে একটি রঙ নির্বাচন করুন।');
        return;
      }
      if (selectedVariantStock !== null && selectedVariantStock <= 0) {
        setError('দুঃখিত, নির্বাচিত সাইজ ও রঙটি বর্তমানে স্টক শেষ।');
        return;
      }
      if (selectedVariantStock !== null && quantity > selectedVariantStock) {
        setError(`দুঃখিত, এই ভ্যারিয়েন্টে মাত্র ${selectedVariantStock}টি স্টকে রয়েছে।`);
        return;
      }
    }
    if (noPaymentMethodsAvailable) {
      setError('এই মুহূর্তে কোনো পেমেন্ট মেথড চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।');
      return;
    }
    if (effectiveMfsMethod && !effectiveMfsMethod.accountNumber.trim()) {
      setError('অ্যাডমিন এখনো এই পেমেন্ট নম্বর সেট করেননি। অনুগ্রহ করে Cash on Delivery বেছে নিন।');
      return;
    }
    if (!selectedDelivery) {
      setError('অনুগ্রহ করে একটি ডেলিভারি এলাকা (Delivery Destination) নির্বাচন করুন।');
      return;
    }
    if (effectiveMfsMethod && normalizedTrxId.length < 4) {
      setError('টাকা পাঠানোর পর সঠিক Transaction ID (TrxID) লিখুন (কমপক্ষে ৪ অক্ষর)।');
      return;
    }
    setSubmitting(true);
    try {
      const { order } = await submitDirectCodOrder({
        product,
        customerName,
        customerPhone,
        sessionPhone,
        district,
        upazila,
        villageArea,
        fullAddress,
        selectedSize,
        selectedColor,
        quantity,
        deliveryDestinationId: selectedDelivery.destinationId,
        deliveryOptionId: selectedDelivery.destinationId,
        customerNote,
        paymentPlan: effectivePaymentPlan,
        appliedVoucherId: activeBenefit?.kind === 'voucher' && selectedVoucher ? selectedVoucher.id : undefined,
        appliedPromoId: activeBenefit?.kind === 'promo' && appliedPromo ? appliedPromo.id : undefined,
        manualPayment: effectiveMfsMethod
          ? {
              methodId: effectiveMfsMethod.id,
              methodName: effectiveMfsMethod.label,
              brandKey: effectiveMfsMethod.brandKey,
              accountNumber: effectiveMfsMethod.accountNumber.trim(),
              trxId: normalizedTrxId,
              paymentType: effectiveMfsMethod.paymentType || 'Send Money',
            }
          : undefined,
      });
      setConfirmedOrder(order);
      onSubmitted(order);
    } catch (err) {
      console.error('Direct order submission failed:', err);
      setError(
        formatOrderSubmissionError(err, 'অর্ডার জমা দিতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[var(--theme-on-dark-accent)] shrink-0" />
              <span>{confirmedOrder ? 'অর্ডার কনফার্ম হয়েছে' : 'ডাইরেক্ট অর্ডার ও পেমেন্ট'}</span>
            </h3>
            <p className="text-[11px] text-[var(--theme-border-strong)] truncate">{shopName}</p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {confirmedOrder ? (
          <div className="p-6 overflow-y-auto space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-lg font-bold text-[var(--theme-heading)]">ধন্যবাদ! আপনার অর্ডার কনফার্ম হয়েছে</h4>
              <p className="text-xs text-[var(--theme-text-secondary)] mt-1">
                পণ্য হাতে পেয়ে টাকা পরিশোধ করবেন (Cash on Delivery)।
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">অর্ডার আইডি (Order ID)</span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)]">{confirmedOrder.orderNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পণ্য</span>
                <span className="font-semibold text-[var(--theme-heading)] text-right">
                  {confirmedOrder.productName} × {confirmedOrder.quantity}
                </span>
              </div>
              {(confirmedOrder.selectedSize || confirmedOrder.selectedColor) && (
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">সাইজ / রঙ</span>
                  <span className="font-semibold text-[var(--theme-heading)] text-right">
                    {[
                      confirmedOrder.selectedSize ? `সাইজ: ${confirmedOrder.selectedSize}` : '',
                      confirmedOrder.selectedColor ? `রঙ: ${confirmedOrder.selectedColor}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পণ্যের দাম</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                  {formatBDT(mulMoney(confirmedOrder.quantity, confirmedOrder.adminFinalPrice))}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                  {formatBDT(confirmedOrder.deliveryCharge)}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--theme-border)] text-sm">
                <span className="font-bold text-[var(--theme-heading)]">
                  {confirmedOrder.manualPaymentStatus === 'pending_verification'
                    ? 'মোট পাঠানো টাকা'
                    : 'মোট প্রদেয় (COD)'}
                </span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                  {formatBDT(confirmedOrder.finalTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পেমেন্ট স্ট্যাটাস</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                  {confirmedOrder.manualPaymentStatus === 'pending_verification'
                    ? `${confirmedOrder.manualPaymentMethodName || 'Manual'} · Pending Verification`
                    : 'অপরিশোধিত (Cash on Delivery)'}
                </span>
              </div>
              {confirmedOrder.manualPaymentTrxId && (
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--theme-text-secondary)]">Transaction ID</span>
                  <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                    {confirmedOrder.manualPaymentTrxId}
                  </span>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] p-3 text-[11px] text-[var(--theme-success)] leading-relaxed">
              আপনার ইনভয়েস ও অর্ডার স্ট্যাটাস <strong>"আমার অর্ডার"</strong> ট্যাব থেকে যেকোনো সময় দেখতে পারবেন।
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[46px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-sm font-bold hover:bg-[var(--theme-btn-primary-hover)]"
            >
              আমার অর্ডারে যান
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
            {/* Product Summary */}
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
              <div className="w-16 h-16 rounded-xl bg-white border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                {product.imageDataUrl ? (
                  <img src={product.imageDataUrl} alt={product.name} className="w-full h-full object-cover" />
                ) : (
                  <Package className="w-6 h-6 text-[var(--theme-text-muted)]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[var(--theme-heading)] truncate">{product.name}</div>
                <div className="text-[11px] text-[var(--theme-text-secondary)] font-mono-num">কোড: {product.code}</div>
                <div className="text-sm font-bold text-[var(--theme-heading)] mt-0.5 tabular-nums">
                  {formatBDT(unitPrice)} <span className="text-[10px] font-medium text-[var(--theme-text-secondary)]">/ প্রতিটি</span>
                </div>
              </div>
            </div>

            {/* Size / Color / Quantity */}
            <VariantSelector
              product={product}
              selectedSize={selectedSize}
              selectedColor={selectedColor}
              quantity={quantity}
              onSelectSize={setSelectedSize}
              onSelectColor={setSelectedColor}
              onQuantityChange={setQuantity}
              enforceVariantStock={true}
            />

            {/* Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[var(--theme-text-secondary)]">আপনার পূর্ণ নাম *</span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="যেমন: মোঃ রহিম উদ্দিন"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[var(--theme-text-secondary)]">মোবাইল নম্বর *</span>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm font-mono-num"
                />
              </label>
            </div>

            {/* Address */}
            <div className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)]">
              <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                <span>ডেলিভারি ঠিকানা</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[var(--theme-text-secondary)]">জেলা *</span>
                  <select
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-sm"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[var(--theme-text-secondary)]">উপজেলা / থানা *</span>
                  <input
                    type="text"
                    required
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    placeholder="যেমন: মিরপুর / সদর"
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[var(--theme-text-secondary)]">গ্রাম / এলাকা / বাজার *</span>
                <input
                  type="text"
                  required
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                  placeholder="যেমন: কাজীপাড়া, রোড ৪"
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[var(--theme-text-secondary)]">সম্পূর্ণ ঠিকানা (বাসা/হোল্ডিং নম্বর)</span>
                <textarea
                  rows={2}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাসা নং, ফ্লোর, কাছের পরিচিত জায়গা..."
                  className="w-full rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] p-2.5 text-sm"
                />
              </label>
            </div>

            {/* Delivery Destination */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                <span>Delivery Destination (ডেলিভারি এলাকা নির্বাচন করুন) *</span>
              </div>

              {destinationChoices.length === 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                  বর্তমানে কোনো ডেলিভারি এলাকা চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।
                </div>
              ) : destinationChoices.length > 6 ? (
                <div className="space-y-2">
                  <select
                    value={effectiveDestinationId}
                    onChange={(e) => setSelectedDestinationId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-semibold text-[var(--theme-heading)]"
                  >
                    {destinationChoices.map((choice) => {
                      const resolved = resolveSelectedDestinationCharge({
                        destinationId: choice.id,
                        destinations: deliveryDestinations,
                        settings: resolvedDeliverySettings,
                        productSubtotal: productTotal,
                      });
                      const ch = resolved?.charge ?? choice.charge;
                      return (
                        <option key={choice.id} value={choice.id}>
                          {choice.name} — {ch === 0 ? 'ফ্রি (৳0)' : formatBDT(ch)}
                        </option>
                      );
                    })}
                  </select>
                  {selectedDelivery && (
                    <div className="rounded-xl bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--theme-heading)]">
                          {selectedDelivery.destinationName}
                        </div>
                        {selectedDelivery.description && (
                          <div className="text-[11px] text-[var(--theme-text-secondary)]">
                            {selectedDelivery.description}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        {selectedDelivery.isFreeDeliveryApplied && selectedDelivery.baseCharge > 0 && (
                          <div className="text-[10px] font-mono-num text-[var(--theme-text-secondary)] line-through">
                            {formatBDT(selectedDelivery.baseCharge)}
                          </div>
                        )}
                        <span className="text-xs font-bold font-mono-num text-[var(--theme-heading)]">
                          {selectedDelivery.charge === 0 ? 'ফ্রি' : formatBDT(selectedDelivery.charge)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {destinationChoices.map((choice) => {
                    const active = choice.id === effectiveDestinationId;
                    const resolved = resolveSelectedDestinationCharge({
                      destinationId: choice.id,
                      destinations: deliveryDestinations,
                      settings: resolvedDeliverySettings,
                      productSubtotal: productTotal,
                    });
                    const displayCharge = resolved?.charge ?? choice.charge;
                    const isFreeApplied = Boolean(resolved?.isFreeDeliveryApplied);
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        onClick={() => setSelectedDestinationId(choice.id)}
                        className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          active
                            ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-btn-secondary)] ring-1 ring-[var(--theme-btn-secondary)]/20'
                            : 'bg-white border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                            <span>{choice.name}</span>
                            {active && <Check className="w-3.5 h-3.5 text-[var(--theme-heading)] shrink-0" />}
                          </div>
                          {choice.description && (
                            <div className="text-[11px] text-[var(--theme-text-secondary)]">
                              {choice.description}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          {isFreeApplied && (resolved?.baseCharge ?? 0) > 0 && (
                            <div className="text-[10px] font-mono-num text-[var(--theme-text-secondary)] line-through">
                              {formatBDT(resolved?.baseCharge ?? 0)}
                            </div>
                          )}
                          <span className="text-xs font-bold font-mono-num text-[var(--theme-heading)]">
                            {displayCharge === 0 ? 'ফ্রি' : formatBDT(displayCharge)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedDelivery && selectedDelivery.kind !== 'pickup' && freeDeliveryRemaining > 0 && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-800">
                  আর {formatBDT(freeDeliveryRemaining)} টাকার পণ্য কিনলে ফ্রি ডেলিভারি পাবেন!
                </div>
              )}
            </div>

            {/* Note */}
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--theme-text-secondary)]">ডেলিভারি নির্দেশনা / নোট (ঐচ্ছিক)</span>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="যেমন: সন্ধ্যার পর ডেলিভারি দিলে ভালো হয়"
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
              />
            </label>

            {/* Payment Methods Cards */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                <span>পেমেন্ট মেথড নির্বাচন করুন</span>
              </div>

              {noPaymentMethodsAvailable ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900">
                  বর্তমানে কোনো পেমেন্ট মেথড চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {enabledMfsMethods.map((method) => {
                    const selected = effectivePaymentId === method.id;
                    const palette = getBrandPalette(method.brandKey, method.accentColor);
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => {
                          setSelectedPaymentId(method.id);
                          setCopiedNumber(false);
                          setError('');
                        }}
                        className={`relative p-3 rounded-2xl border-2 text-left transition flex flex-col items-start justify-center gap-1.5 sm:flex-row sm:items-center sm:gap-2.5 min-h-[76px] sm:min-h-[68px] ${
                          selected
                            ? 'border-[#059669] bg-[var(--theme-success-bg)]/60 ring-2 ring-[#059669]/20 shadow-xs'
                            : 'border-[var(--theme-border)] bg-white hover:border-[var(--theme-text-muted)]'
                        }`}
                      >
                        <PaymentBrandMark
                          brandKey={method.brandKey}
                          accentColor={method.accentColor}
                          size="md"
                        />
                        <div className="min-w-0 w-full sm:flex-1 sm:pr-4">
                          <div
                            className="text-xs font-bold truncate"
                            style={{ color: palette.primary }}
                          >
                            {method.label}
                          </div>
                          <div className="text-[10px] text-[var(--theme-text-secondary)] truncate">
                            {method.paymentType || 'Send Money'}
                          </div>
                        </div>
                        {selected && (
                          <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#059669] text-white flex items-center justify-center">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {codEnabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPaymentId('cod');
                        setCopiedNumber(false);
                        setError('');
                      }}
                      className={`relative p-3 rounded-2xl border-2 text-left transition flex flex-col items-start justify-center gap-1.5 sm:flex-row sm:items-center sm:gap-2.5 min-h-[76px] sm:min-h-[68px] ${
                        effectivePaymentId === 'cod'
                          ? 'border-[#059669] bg-[var(--theme-success-bg)]/60 ring-2 ring-[#059669]/20 shadow-xs'
                          : 'border-[var(--theme-border)] bg-white hover:border-[var(--theme-text-muted)]'
                      }`}
                    >
                      <PaymentBrandMark brandKey="cod" size="md" />
                      <div className="min-w-0 w-full sm:flex-1 sm:pr-4">
                        <div className="text-xs font-bold text-[var(--theme-heading)] leading-tight">
                          Cash on Delivery
                        </div>
                        <div className="text-[10px] text-[var(--theme-text-secondary)] truncate">
                          {resolvedPricingSettings.codExtraCharge > 0
                            ? `+${formatBDT(resolvedPricingSettings.codExtraCharge)} চার্জ`
                            : 'হাতে পেয়ে পেমেন্ট'}
                        </div>
                      </div>
                      {effectivePaymentId === 'cod' && (
                        <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#059669] text-white flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Manual MFS Payment Details Panel */}
              {effectiveMfsMethod && (() => {
                const palette = getBrandPalette(
                  effectiveMfsMethod.brandKey,
                  effectiveMfsMethod.accentColor
                );
                const cleanNum = effectiveMfsMethod.accountNumber.trim();
                return (
                  <div
                    className="rounded-2xl border-2 p-3.5 sm:p-4 space-y-3"
                    style={{
                      backgroundColor: palette.softBg,
                      borderColor: palette.softBorder,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PaymentBrandMark
                          brandKey={effectiveMfsMethod.brandKey}
                          accentColor={effectiveMfsMethod.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div
                            className="text-sm font-bold truncate"
                            style={{ color: palette.text }}
                          >
                            {effectiveMfsMethod.label} পেমেন্ট নির্দেশনা
                          </div>
                          <div className="text-[11px] text-[var(--theme-text-secondary)]">
                            পেমেন্ট টাইপ:{' '}
                            <strong className="text-[var(--theme-heading)]">
                              {effectiveMfsMethod.paymentType || 'Send Money'}
                            </strong>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold text-[var(--theme-text-secondary)]">
                          {mfsPlan === 'delivery_advance' ? 'এখন পাঠাবেন (ডেলিভারি)' : 'মোট পাঠাবেন'}
                        </div>
                        <div
                          className="font-mono-num text-base font-bold"
                          style={{ color: palette.primary }}
                        >
                          {formatBDT(payNowAmount)}
                        </div>
                      </div>
                    </div>

                    {/* Advance Payment Plan Choice: Delivery Charge Only vs Full Order Advance */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMfsPlan('full_advance')}
                        className={`rounded-xl border-2 p-2.5 text-left transition ${
                          mfsPlan === 'full_advance'
                            ? 'bg-white border-[#059669] shadow-xs'
                            : 'bg-white/60 border-black/10 hover:bg-white'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-[var(--theme-heading)]">সম্পূর্ণ অগ্রিম</div>
                        {resolvedPricingSettings.fullAdvanceDiscountValue > 0 ? (
                          <div className="text-[10px] font-bold text-emerald-700">
                            {formatDiscountLabel(
                              resolvedPricingSettings.fullAdvanceDiscountType,
                              resolvedPricingSettings.fullAdvanceDiscountValue
                            )}
                          </div>
                        ) : (
                          <div className="text-[10px] text-[var(--theme-text-secondary)]">পুরো টাকা এখন</div>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMfsPlan('delivery_advance')}
                        className={`rounded-xl border-2 p-2.5 text-left transition ${
                          mfsPlan === 'delivery_advance'
                            ? 'bg-white border-[#059669] shadow-xs'
                            : 'bg-white/60 border-black/10 hover:bg-white'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-[var(--theme-heading)]">ডেলিভারি চার্জ অগ্রিম</div>
                        {resolvedPricingSettings.deliveryAdvanceDiscountValue > 0 ? (
                          <div className="text-[10px] font-bold text-emerald-700">
                            {formatDiscountLabel(
                              resolvedPricingSettings.deliveryAdvanceDiscountType,
                              resolvedPricingSettings.deliveryAdvanceDiscountValue
                            )}
                          </div>
                        ) : (
                          <div className="text-[10px] text-[var(--theme-text-secondary)]">বাকি হাতে পেয়ে</div>
                        )}
                      </button>
                    </div>

                    {cleanNum ? (
                      <>
                        <div className="rounded-xl bg-white border border-black/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-[var(--theme-text-secondary)]">
                              {effectiveMfsMethod.label} নম্বর ({effectiveMfsMethod.paymentType || 'Send Money'})
                            </div>
                            <div className="font-mono-num text-base font-bold tracking-wide text-[var(--theme-heading)] truncate">
                              {cleanNum}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyNumber(cleanNum)}
                            className="min-h-[36px] px-3 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition active:scale-95"
                            style={{ backgroundColor: palette.primary }}
                          >
                            {copiedNumber ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedNumber ? 'কপি হয়েছে' : 'কপি করুন'}</span>
                          </button>
                        </div>

                        <p className="text-[11px] text-[var(--theme-text-primary)] leading-relaxed">
                          উপরের নম্বরে <strong className="font-mono-num">{formatBDT(payNowAmount)}</strong>{' '}
                          <strong>{effectiveMfsMethod.paymentType || 'Send Money'}</strong> করার পর SMS বা অ্যাপ থেকে পাওয়া{' '}
                          <strong>Transaction ID (TrxID)</strong> নিচে লিখুন এবং{' '}
                          <strong>“টাকা পাঠানো হয়েছে”</strong> বাটনে চাপ দিন।
                          {mfsPlan === 'delivery_advance' && pricingBreakdown.dueOnDeliveryAmount > 0 && (
                            <>
                              {' '}বাকি <strong className="font-mono-num">{formatBDT(pricingBreakdown.dueOnDeliveryAmount)}</strong> পণ্য হাতে পেয়ে পরিশোধ করবেন।
                            </>
                          )}
                        </p>

                        <label className="block space-y-1.5 text-xs pt-1">
                          <span className="font-bold text-[var(--theme-heading)]">
                            Transaction ID (TrxID) *
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={64}
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            value={trxId}
                            onChange={(e) => {
                              setTrxId(e.target.value.toUpperCase());
                              if (error) setError('');
                            }}
                            placeholder="যেমন: BKA1234XYZ"
                            className="w-full min-h-[44px] rounded-xl border-2 bg-white px-3.5 text-sm font-mono-num font-bold tracking-wider text-[var(--theme-heading)] placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-black/10"
                            style={{ borderColor: palette.softBorder }}
                          />
                        </label>
                      </>
                    ) : (
                      <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2.5 text-xs font-semibold text-amber-900">
                        অ্যাডমিন এখনো {effectiveMfsMethod.label} নম্বর সেট করেননি। অনুগ্রহ করে{' '}
                        <strong>Cash on Delivery</strong> বেছে নিন অথবা দোকানের সাথে যোগাযোগ করুন।
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Voucher OR Promo Code Section (Strict Mutual Exclusion) */}
            <div className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                  <span>ভাউচার অথবা প্রোমো কোড</span>
                </div>
                <span className="text-[10px] font-bold text-[var(--theme-text-secondary)]">যেকোনো ১টি প্রযোজ্য</span>
              </div>

              {/* Promo Code Input */}
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-[var(--theme-text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      disabled={Boolean(selectedVoucher) || Boolean(appliedPromo)}
                      value={appliedPromo ? appliedPromo.code : promoInput}
                      onChange={(e) => setPromoInput(normalizePromoCode(e.target.value))}
                      placeholder={
                        selectedVoucher
                          ? 'ভাউচার নির্বাচিত (প্রোমো বন্ধ)'
                          : 'প্রোমো কোড লিখুন (যেমন BAPARI10)'
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-8 pr-3 text-xs font-mono-num font-bold uppercase disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                  {appliedPromo ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                        setPromoMsg(null);
                      }}
                      className="px-3.5 min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold shrink-0"
                    >
                      সরিয়ে ফেলুন
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(selectedVoucher) || checkingPromo || !promoInput.trim()}
                      onClick={handleApplyPromo}
                      className="px-3.5 min-h-[40px] rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold shrink-0 disabled:opacity-45"
                    >
                      {checkingPromo ? 'যাচাই...' : 'প্রয়োগ'}
                    </button>
                  )}
                </div>
                {selectedVoucher && (
                  <div className="text-[10px] font-semibold text-amber-800">
                    একটি অর্ডারে ভাউচার এবং প্রোমো কোড একসাথে ব্যবহার করা যাবে না। প্রোমো দিতে আগে ভাউচার সরিয়ে ফেলুন।
                  </div>
                )}
              </div>

              {/* Customer Active Vouchers Picker */}
              {activeCustomerVouchers.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[var(--theme-border)]">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--theme-text-secondary)]">
                    <span>আপনার সক্রিয় ভাউচার ({activeCustomerVouchers.length})</span>
                    {appliedPromo && (
                      <span className="text-[10px] text-amber-800 font-bold">প্রোমো চালু (ভাউচার বন্ধ)</span>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                    {activeCustomerVouchers.map((cv) => {
                      const isSelected = selectedVoucherId === cv.id;
                      const check = validateCustomerVoucherForSubtotal(cv, sessionPhone, productTotal);
                      const disabled = Boolean(appliedPromo) || (!isSelected && !check.valid);
                      return (
                        <button
                          key={cv.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => handleSelectVoucher(cv)}
                          className={`w-full rounded-xl border p-2.5 text-left flex items-center justify-between gap-2 transition ${
                            isSelected
                              ? 'bg-[var(--theme-success-bg)] border-[#059669] ring-1 ring-[#059669]/20'
                              : disabled
                                ? 'bg-slate-100 border-slate-200 opacity-55 cursor-not-allowed'
                                : 'bg-white border-[var(--theme-border-strong)] hover:border-[var(--theme-btn-secondary)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--theme-heading)] truncate">
                              {cv.title}{' '}
                              <span className="font-mono-num text-[10px] text-emerald-700">({cv.code})</span>
                            </div>
                            <div className="text-[10px] text-[var(--theme-text-secondary)]">
                              {formatDiscountLabel(cv.discountType, cv.discountValue, cv.maxDiscountAmount)}
                              {cv.minOrderAmount > 0 ? ` · মিনিমাম ৳${cv.minOrderAmount}` : ''}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-1 rounded-lg shrink-0 ${
                              isSelected
                                ? 'bg-[#059669] text-white'
                                : 'bg-slate-100 text-[var(--theme-heading)]'
                            }`}
                          >
                            {isSelected ? 'নির্বাচিত' : 'ব্যবহার'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {promoMsg && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] font-bold ${
                    promoMsg.type === 'ok'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border border-rose-200 text-rose-700'
                  }`}
                >
                  {promoMsg.text}
                </div>
              )}
            </div>

            {/* Total Summary */}
            <div className="rounded-2xl bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]/60 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between text-[var(--theme-text-secondary)]">
                <span>পণ্যের মূল্য ({formatBDT(unitPrice)} × {quantity})</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{formatBDT(productTotal)}</span>
              </div>
              <div className="flex justify-between text-[var(--theme-text-secondary)]">
                <span>
                  ডেলিভারি চার্জ{selectedDelivery ? ` (${selectedDelivery.destinationName})` : ''}
                </span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)]">
                  {!selectedDelivery
                    ? '—'
                    : selectedDelivery.charge === 0
                      ? 'ফ্রি (৳0)'
                      : formatBDT(selectedDelivery.charge)}
                </span>
              </div>
              {pricingBreakdown.codExtraCharge > 0 && (
                <div className="flex justify-between text-amber-800">
                  <span>COD অতিরিক্ত চার্জ</span>
                  <span className="font-mono-num font-semibold">
                    +{formatBDT(pricingBreakdown.codExtraCharge)}
                  </span>
                </div>
              )}
              {pricingBreakdown.benefitDiscount > 0 && activeBenefit && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    {activeBenefit.kind === 'voucher' ? 'ভাউচার ছাড়' : 'প্রোমো ছাড়'} ({activeBenefit.code})
                  </span>
                  <span className="font-mono-num">-{formatBDT(pricingBreakdown.benefitDiscount)}</span>
                </div>
              )}
              {pricingBreakdown.paymentDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    {mfsPlan === 'delivery_advance'
                      ? 'ডেলিভারি অগ্রিম পেমেন্ট ছাড়'
                      : 'সম্পূর্ণ অগ্রিম পেমেন্ট ছাড়'}
                  </span>
                  <span className="font-mono-num">-{formatBDT(pricingBreakdown.paymentDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-[var(--theme-btn-secondary)]/40 text-sm">
                <span className="font-bold text-[var(--theme-heading)]">সর্বমোট মূল্য</span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)] text-base">{formatBDT(grandTotal)}</span>
              </div>
              {effectiveMfsMethod && mfsPlan === 'delivery_advance' && (
                <div className="pt-1.5 border-t border-dashed border-[var(--theme-btn-secondary)]/60 space-y-1 text-[11px]">
                  <div className="flex justify-between font-bold text-[var(--theme-heading)]">
                    <span>এখন পাঠাবেন (ডেলিভারি চার্জ)</span>
                    <span className="font-mono-num">{formatBDT(payNowAmount)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[var(--theme-text-secondary)]">
                    <span>পণ্য হাতে পেয়ে দিবেন</span>
                    <span className="font-mono-num">{formatBDT(pricingBreakdown.dueOnDeliveryAmount)}</span>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                !product.inStock ||
                variantInvalid ||
                missingMfsNumber ||
                missingTrxId ||
                noPaymentMethodsAvailable
              }
              className="w-full min-h-[50px] rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm transition"
            >
              {effectiveMfsMethod ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--theme-badge)]" />
              ) : (
                <ShoppingBag className="w-4 h-4 text-[var(--theme-on-dark-accent)]" />
              )}
              <span>
                {submitting
                  ? 'অর্ডার জমা হচ্ছে...'
                  : !product.inStock
                    ? 'স্টক শেষ'
                    : effectiveMfsMethod
                      ? `টাকা পাঠানো হয়েছে · ${formatBDT(payNowAmount)}`
                      : `অর্ডার কনফার্ম করুন · ${formatBDT(grandTotal)}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
