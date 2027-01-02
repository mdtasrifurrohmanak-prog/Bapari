import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Minus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Ticket,
  Truck,
  XCircle,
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
  DEFAULT_OTHERS_NAME,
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
import { parseCustomerMobileNumber } from '../utils/security';
import {
  getColorsForSize,
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
  resolveColorSwatchHex,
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
import { CompactVariantRow } from './CompactVariantRow';
import { PaymentBrandMark } from './PaymentBrandMark';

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
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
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
  const initialDraft = buildOrderFormInitialValues(customerProfile, sessionPhone, '');

  // --- 2-Step Checkout Navigation ---
  const [step, setStep] = useState<1 | 2>(1);
  const [imageFailed, setImageFailed] = useState(false);

  // --- Step 1 State: Variant, Quantity & Customer Information ---
  const [customerName, setCustomerName] = useState(initialDraft.name);
  const [customerPhone, setCustomerPhone] = useState(initialDraft.phone);
  const [district, setDistrict] = useState(initialDraft.district || '');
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

  // --- Delivery Selection (Step 1) & Payment/Promo (Step 2) ---
  const [selectedDestinationId, setSelectedDestinationId] = useState<string>('');
  const userManuallyPickedDeliveryRef = useRef(false);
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

  // Lock background scroll & support Escape navigation
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        if (!confirmedOrder && step === 2) {
          setStep(1);
          setError('');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmedOrder, onClose, step, submitting]);

  // Reset scroll to top on step change
  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [step, confirmedOrder]);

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

  const isJamalpurName = (name: string) => {
    const lower = name.trim().toLowerCase();
    return lower.includes('জামালপুর') || lower.includes('jamalpur');
  };

  const destinationChoices = useMemo(
    () =>
      buildCustomerDestinationChoices({
        destinations: deliveryDestinations,
        settings: resolvedDeliverySettings,
      }),
    [deliveryDestinations, resolvedDeliverySettings]
  );

  const customChoices = useMemo(
    () => destinationChoices.filter((c) => c.kind === 'destination'),
    [destinationChoices]
  );

  const jamalpurChoice = useMemo(
    () => customChoices.find((c) => isJamalpurName(c.name)) ?? customChoices[0] ?? null,
    [customChoices]
  );

  const outsideChoice = useMemo(
    () => destinationChoices.find((c) => c.kind === 'others') ?? null,
    [destinationChoices]
  );

  const pickupChoice = useMemo(
    () => destinationChoices.find((c) => c.kind === 'pickup') ?? null,
    [destinationChoices]
  );

  const extraCustomChoices = useMemo(
    () => customChoices.filter((c) => c.id !== jamalpurChoice?.id),
    [customChoices, jamalpurChoice]
  );

  const matchDestinationIdForDistrict = (nextDistrict: string): string => {
    const trimmed = nextDistrict.trim();
    if (!trimmed) return '';
    if (isJamalpurName(trimmed)) {
      return jamalpurChoice?.id ?? outsideChoice?.id ?? '';
    }
    const exactExtra = extraCustomChoices.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exactExtra) return exactExtra.id;
    return outsideChoice?.id ?? jamalpurChoice?.id ?? '';
  };

  // Auto-select matching delivery option when customer has a saved district or destinations finish loading
  useEffect(() => {
    if (userManuallyPickedDeliveryRef.current) return;
    if (!district.trim()) return;
    const autoId = matchDestinationIdForDistrict(district);
    if (autoId && autoId !== selectedDestinationId) {
      setSelectedDestinationId(autoId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district, jamalpurChoice?.id, outsideChoice?.id, extraCustomChoices.length]);

  const effectiveDestinationId = useMemo(() => {
    if (
      selectedDestinationId &&
      destinationChoices.some((c) => c.id === selectedDestinationId)
    ) {
      return selectedDestinationId;
    }
    return '';
  }, [selectedDestinationId, destinationChoices]);

  const outsideDisplayLabel = useMemo(() => {
    const trimmed = district.trim();
    if (trimmed && !isJamalpurName(trimmed)) {
      return trimmed;
    }
    const adminOthersName = outsideChoice?.name?.trim() || '';
    if (adminOthersName && adminOthersName !== DEFAULT_OTHERS_NAME) {
      return adminOthersName;
    }
    return 'জামালপুরের বাইরে';
  }, [district, outsideChoice]);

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

  const selectedDeliveryDisplayName = useMemo(() => {
    if (!selectedDelivery) return '';
    if (selectedDelivery.kind === 'others') return outsideDisplayLabel;
    if (selectedDelivery.kind === 'pickup') return 'দোকান থেকে সংগ্রহ';
    return selectedDelivery.destinationName;
  }, [selectedDelivery, outsideDisplayLabel]);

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

  const selectedVariantStock = structuredVariants
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;
  const isStockAvailable =
    product.inStock && (!structuredVariants || selectedVariantStock === null || selectedVariantStock > 0);
  const maxQty =
    structuredVariants && selectedVariantStock !== null
      ? Math.max(0, Math.min(100, selectedVariantStock))
      : 100;
  const variantInvalid =
    structuredVariants &&
    ((hasStructuredSizes(product) && !selectedSize) ||
      (hasStructuredColors(product) && !selectedColor) ||
      (selectedVariantStock !== null && selectedVariantStock < quantity));

  const selectedColorHex = useMemo(() => {
    if (!selectedColor) return '';
    if (structuredVariants) {
      const match = getColorsForSize(product, selectedSize).find((c) => c.color === selectedColor);
      return resolveColorSwatchHex(selectedColor, match?.colorHex);
    }
    return resolveColorSwatchHex(selectedColor);
  }, [product, selectedColor, selectedSize, structuredVariants]);

  const handleSelectVoucher = (cv: CustomerVoucher) => {
    if (appliedPromo) return;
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
    if (selectedVoucher) return;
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

  const validateStep1 = (): string | null => {
    if (!product.inStock) {
      return 'দুঃখিত, এই পণ্যটি বর্তমানে স্টক শেষ।';
    }
    if (structuredVariants) {
      if (hasStructuredSizes(product) && !selectedSize) {
        return 'অনুগ্রহ করে একটি সাইজ নির্বাচন করুন।';
      }
      if (hasStructuredColors(product) && !selectedColor) {
        return 'অনুগ্রহ করে একটি রঙ নির্বাচন করুন।';
      }
      if (selectedVariantStock !== null && selectedVariantStock <= 0) {
        return 'দুঃখিত, নির্বাচিত সাইজ ও রঙটি বর্তমানে স্টক শেষ।';
      }
      if (selectedVariantStock !== null && quantity > selectedVariantStock) {
        return `দুঃখিত, এই ভ্যারিয়েন্টে মাত্র ${selectedVariantStock}টি স্টকে রয়েছে।`;
      }
    }
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 100) {
      return 'পরিমাণ ১ থেকে ১০০ এর মধ্যে হতে হবে।';
    }
    const parsedPhone = parseCustomerMobileNumber(customerPhone);
    if (!parsedPhone.valid) {
      return parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।';
    }
    if (!customerName.trim()) {
      return 'আপনার পূর্ণ নাম লিখুন।';
    }
    if (!district.trim()) {
      return 'জেলা নির্বাচন করুন।';
    }
    if (!upazila.trim()) {
      return 'উপজেলা / থানা লিখুন।';
    }
    if (!villageArea.trim()) {
      return 'গ্রাম / এলাকা লিখুন।';
    }
    if (!selectedDelivery) {
      return 'অনুগ্রহ করে একটি ডেলিভারি অপশন নির্বাচন করুন।';
    }
    return null;
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateStep1();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError('');
    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const step1Err = validateStep1();
    if (step1Err) {
      setError(step1Err);
      setStep(1);
      return;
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
        appliedVoucherId:
          activeBenefit?.kind === 'voucher' && selectedVoucher ? selectedVoucher.id : undefined,
        appliedPromoId:
          activeBenefit?.kind === 'promo' && appliedPromo ? appliedPromo.id : undefined,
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

  const priceEquationText =
    quantity > 1
      ? `${formatBDT(unitPrice)} × ${quantity} = ${formatBDT(productTotal)}`
      : formatBDT(unitPrice);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--theme-bg)] text-[var(--theme-text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label="অর্ডার"
    >
      {/* Slim Full-Screen Header */}
      <header className="sticky top-0 z-20 h-14 shrink-0 bg-[var(--theme-card)] border-b border-[var(--theme-border)]">
        <div className="h-full max-w-xl mx-auto px-3 sm:px-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              if (!confirmedOrder && step === 2) {
                setStep(1);
                setError('');
              } else {
                onClose();
              }
            }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-bg)] transition cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="পিছনে যান"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 text-center flex-1">
            <h1 className="text-sm font-bold text-[var(--theme-heading)] truncate leading-tight">
              {confirmedOrder
                ? 'অর্ডার সম্পন্ন'
                : step === 1
                  ? 'অর্ডার তথ্য'
                  : 'পেমেন্ট ও সামারি'}
            </h1>
            {!confirmedOrder && (
              <div className="text-[11px] font-medium text-[var(--theme-text-secondary)] truncate leading-tight">
                {shopName}
              </div>
            )}
          </div>

          {!confirmedOrder ? (
            <span className="font-mono-num text-xs font-bold text-[var(--theme-text-secondary)] tabular-nums shrink-0 w-9 text-right">
              {step}/2
            </span>
          ) : (
            <span className="w-9 shrink-0" aria-hidden="true" />
          )}
        </div>
        {!confirmedOrder && (
          <div className="h-[2px] w-full bg-[var(--theme-border)] overflow-hidden">
            <div
              className="h-full bg-[var(--theme-btn-primary)] transition-transform duration-300 ease-out origin-left"
              style={{ transform: `scaleX(${step === 1 ? 0.5 : 1})` }}
            />
          </div>
        )}
      </header>

      {/* Main Scrollable Full-Screen Content */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-contain"
      >
        {confirmedOrder ? (
          <div className="max-w-xl mx-auto px-4 py-8 space-y-5 text-center">
            <div className="w-14 h-14 rounded-full bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[var(--theme-heading)]">
                ধন্যবাদ! আপনার অর্ডার কনফার্ম হয়েছে
              </h2>
              <p className="text-xs text-[var(--theme-text-secondary)]">
                অর্ডার আইডি: <strong className="font-mono-num text-[var(--theme-heading)]">{confirmedOrder.orderNumber}</strong>
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-4 text-left space-y-2 text-xs">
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
                    {[confirmedOrder.selectedSize, confirmedOrder.selectedColor]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">পণ্যের দাম</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)] tabular-nums">
                  {formatBDT(mulMoney(confirmedOrder.quantity, confirmedOrder.adminFinalPrice))}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ</span>
                <span className="font-mono-num font-semibold text-[var(--theme-heading)] tabular-nums">
                  {formatBDT(confirmedOrder.deliveryCharge)}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--theme-border)] text-sm">
                <span className="font-bold text-[var(--theme-heading)]">মোট</span>
                <span className="font-mono-num font-bold text-[var(--theme-heading)] tabular-nums">
                  {formatBDT(confirmedOrder.finalTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[48px] rounded-full bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-sm font-bold transition cursor-pointer"
            >
              আমার অর্ডারে যান
            </button>
          </div>
        ) : step === 1 ? (
          /* ======================= STEP 1: PRODUCT, VARIANT & CUSTOMER INFO ======================= */
          <form
            onSubmit={handleNextStep}
            noValidate
            className="max-w-xl mx-auto px-3.5 sm:px-4 py-3.5 sm:py-5 space-y-3.5 pb-8 animate-settings-in"
          >
            {/* Unified Product + Price/Qty + Size/Color Card */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                  {product.imageDataUrl && !imageFailed ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-6 h-6 text-[var(--theme-text-muted)]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  {/* Product Name + Green Check / Red Cross Icon ONLY */}
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm sm:text-[15px] font-bold text-[var(--theme-heading)] leading-snug line-clamp-2">
                      {product.name}
                    </h2>
                    {isStockAvailable ? (
                      <CheckCircle2
                        className="w-[18px] h-[18px] text-[#16A34A] dark:text-[#4ADE80] shrink-0 mt-0.5"
                        aria-label="In stock"
                      />
                    ) : (
                      <XCircle
                        className="w-[18px] h-[18px] text-[#DC2626] dark:text-[#F87171] shrink-0 mt-0.5"
                        aria-label="Out of stock"
                      />
                    )}
                  </div>

                  {/* Product Code */}
                  <div className="text-[11px] text-[var(--theme-text-secondary)] font-mono-num">
                    {product.code}
                  </div>

                  {/* Real-time Price Calculation (LEFT) + Compact Quantity Selector (RIGHT) */}
                  <div className="pt-0.5 flex items-center justify-between gap-2">
                    <div className="font-mono-num text-sm sm:text-[15px] font-bold text-[var(--theme-heading)] tabular-nums truncate">
                      {priceEquationText}
                    </div>

                    <div className="inline-flex items-center rounded-full border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] h-8 shrink-0">
                      <button
                        type="button"
                        disabled={quantity <= 1}
                        onClick={() => {
                          setQuantity((prev) => Math.max(1, prev - 1));
                          if (error) setError('');
                        }}
                        className="w-8 h-full rounded-l-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-border)]/50 disabled:opacity-35 transition cursor-pointer disabled:cursor-not-allowed"
                        aria-label="কমান"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono-num text-xs font-bold text-[var(--theme-heading)] tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={maxQty > 0 ? quantity >= maxQty : true}
                        onClick={() => {
                          setQuantity((prev) => Math.min(Math.max(1, maxQty), prev + 1));
                          if (error) setError('');
                        }}
                        className="w-8 h-full rounded-r-full flex items-center justify-center text-[var(--theme-heading)] hover:bg-[var(--theme-border)]/50 disabled:opacity-35 transition cursor-pointer disabled:cursor-not-allowed"
                        aria-label="বাড়ান"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Single Horizontal Row: Size (LEFT) | divider | Color Swatches (RIGHT) */}
              <CompactVariantRow
                product={product}
                selectedSize={selectedSize}
                selectedColor={selectedColor}
                quantity={quantity}
                onSelectSize={(size) => {
                  setSelectedSize(size);
                  if (error) setError('');
                }}
                onSelectColor={(color) => {
                  setSelectedColor(color);
                  if (error) setError('');
                }}
                onQuantityChange={setQuantity}
                enforceVariantStock={true}
              />
            </section>

            {/* Compact Customer Information Card */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5">
              <h2 className="text-xs font-bold text-[var(--theme-heading)]">
                কাস্টমার তথ্য
              </h2>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--theme-text-secondary)]">
                  মোবাইল নম্বর *
                </span>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="01XXXXXXXXX"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] font-mono-num text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--theme-text-secondary)]">
                  পূর্ণ নাম *
                </span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="আপনার পূর্ণ নাম লিখুন"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </label>

              <div className="space-y-2 pt-0.5">
                <span className="block text-xs font-medium text-[var(--theme-text-secondary)]">
                  সম্পূর্ণ ডেলিভারি ঠিকানা *
                </span>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    required
                    value={district}
                    onChange={(e) => {
                      const nextDist = e.target.value;
                      userManuallyPickedDeliveryRef.current = false;
                      setDistrict(nextDist);
                      setSelectedDestinationId(matchDestinationIdForDistrict(nextDist));
                      if (error) setError('');
                    }}
                    aria-label="জেলা"
                    className={`w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-[13px] focus:outline-none focus:border-[var(--theme-btn-primary)] transition ${
                      district ? 'text-[var(--theme-heading)]' : 'text-[var(--theme-text-muted)]'
                    }`}
                  >
                    <option value="">জেলা নির্বাচন করুন *</option>
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d} className="text-[var(--theme-heading)]">
                        {d}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    required
                    value={upazila}
                    onChange={(e) => {
                      setUpazila(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="উপজেলা / থানা *"
                    aria-label="উপজেলা / থানা"
                    className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                  />
                </div>

                <input
                  type="text"
                  required
                  value={villageArea}
                  onChange={(e) => {
                    setVillageArea(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="গ্রাম / এলাকা / বাজার *"
                  aria-label="গ্রাম / এলাকা / বাজার"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />

                <input
                  type="text"
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাসা / হোল্ডিং / রোড নং, ল্যান্ডমার্ক (ঐচ্ছিক)"
                  aria-label="বাসা / হোল্ডিং / রোড নং"
                  className="w-full h-10 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-[13px] text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
                />
              </div>
            </section>

            {/* Delivery Options Section (Moved to Step 1, Admin Settings synced) */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                <span>Delivery Options</span>
              </div>

              {destinationChoices.length === 0 ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  বর্তমানে কোনো ডেলিভারি অপশন চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।
                </div>
              ) : (
                <div className="space-y-1.5">
                  {[
                    ...(jamalpurChoice
                      ? [
                          {
                            choice: jamalpurChoice,
                            label: jamalpurChoice.name,
                            icon: 'local' as const,
                          },
                        ]
                      : []),
                    ...(outsideChoice
                      ? [
                          {
                            choice: outsideChoice,
                            label: outsideDisplayLabel,
                            icon: 'outside' as const,
                          },
                        ]
                      : []),
                    ...extraCustomChoices.map((c) => ({
                      choice: c,
                      label: c.name,
                      icon: 'local' as const,
                    })),
                    ...(pickupChoice
                      ? [
                          {
                            choice: pickupChoice,
                            label: 'দোকান থেকে সংগ্রহ',
                            icon: 'pickup' as const,
                          },
                        ]
                      : []),
                  ].map(({ choice, label, icon }) => {
                    const active = choice.id === effectiveDestinationId;
                    const resolved = resolveSelectedDestinationCharge({
                      destinationId: choice.id,
                      destinations: deliveryDestinations,
                      settings: resolvedDeliverySettings,
                      productSubtotal: productTotal,
                    });
                    const displayCharge = resolved?.charge ?? choice.charge;
                    const isFreeApplied = Boolean(resolved?.isFreeDeliveryApplied);
                    const chargeLabel = displayCharge === 0 ? 'ফ্রি' : formatBDT(displayCharge);
                    const timeDesc =
                      icon === 'pickup'
                        ? choice.description || 'কোনো ডেলিভারি চার্জ নেই'
                        : choice.description || '';

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        onClick={() => {
                          userManuallyPickedDeliveryRef.current = true;
                          setSelectedDestinationId(choice.id);
                          if (error) setError('');
                        }}
                        className={`w-full px-3 py-2 rounded-xl border text-left flex items-center gap-2.5 transition-all duration-150 cursor-pointer ${
                          active
                            ? 'bg-[var(--theme-success-bg)]/75 border-[#16A34A] dark:border-[#4ADE80] ring-1 ring-[#16A34A]/20'
                            : 'bg-[var(--theme-input-bg)] border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition ${
                            active
                              ? 'bg-[#16A34A]/15 text-[#16A34A] dark:text-[#4ADE80]'
                              : 'bg-[var(--theme-bg-soft)] text-[var(--theme-text-secondary)]'
                          }`}
                        >
                          {icon === 'pickup' ? (
                            <Store className="w-3.5 h-3.5" />
                          ) : icon === 'outside' ? (
                            <Truck className="w-3.5 h-3.5" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5 leading-snug">
                            <span className="truncate">{label}</span>
                            <span aria-hidden="true" className="text-[var(--theme-text-muted)] font-normal">—</span>
                            {isFreeApplied && (resolved?.baseCharge ?? 0) > 0 && (
                              <span className="font-mono-num text-[10.5px] font-normal text-[var(--theme-text-muted)] line-through shrink-0">
                                {formatBDT(resolved?.baseCharge ?? 0)}
                              </span>
                            )}
                            <span className="font-mono-num tabular-nums shrink-0 text-[var(--theme-heading)]">
                              {chargeLabel}
                            </span>
                          </div>
                          {timeDesc && (
                            <div className="text-[10.5px] text-[var(--theme-text-secondary)] truncate leading-tight mt-0.5">
                              {timeDesc}
                            </div>
                          )}
                        </div>

                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition ${
                            active
                              ? 'bg-[#16A34A] text-white'
                              : 'border border-[var(--theme-border-strong)] bg-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          {active && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedDelivery && selectedDelivery.kind !== 'pickup' && freeDeliveryRemaining > 0 && (
                <div className="rounded-lg bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--theme-success)]">
                  আর {formatBDT(freeDeliveryRemaining)} টাকার পণ্য কিনলে ফ্রি ডেলিভারি পাবেন!
                </div>
              )}
            </section>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-[var(--theme-btn-secondary)] to-[var(--theme-btn-secondary-hover)] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] shadow-[0_10px_22px_-8px_var(--theme-glow-accent)] cursor-pointer"
            >
              <span>NEXT</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>
        ) : (
          /* ======================= STEP 2: PAYMENT METHOD, PROMO & ORDER SUMMARY ======================= */
          <form
            onSubmit={handleSubmit}
            className="max-w-xl mx-auto px-3.5 sm:px-4 py-3.5 sm:py-5 space-y-3.5 pb-8 animate-settings-in"
          >

            {/* Compact Payment Methods Section (All MFS + COD preserved) */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                <span>পেমেন্ট মেথড নির্বাচন করুন</span>
              </div>

              {noPaymentMethodsAvailable ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  বর্তমানে কোনো পেমেন্ট মেথড চালু নেই। অনুগ্রহ করে দোকানের সাথে যোগাযোগ করুন।
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                        className={`relative px-2.5 py-2 rounded-xl border text-left transition flex items-center gap-2 min-h-[54px] cursor-pointer ${
                          selected
                            ? 'border-[#059669] bg-[var(--theme-success-bg)]/60 ring-1 ring-[#059669]/25'
                            : 'border-[var(--theme-border)] bg-[var(--theme-input-bg)] hover:border-[var(--theme-border-strong)]'
                        }`}
                      >
                        <PaymentBrandMark
                          brandKey={method.brandKey}
                          accentColor={method.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1 pr-3">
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
                          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#059669] text-white flex items-center justify-center">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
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
                      className={`relative px-2.5 py-2 rounded-xl border text-left transition flex items-center gap-2 min-h-[54px] cursor-pointer ${
                        effectivePaymentId === 'cod'
                          ? 'border-[#059669] bg-[var(--theme-success-bg)]/60 ring-1 ring-[#059669]/25'
                          : 'border-[var(--theme-border)] bg-[var(--theme-input-bg)] hover:border-[var(--theme-border-strong)]'
                      }`}
                    >
                      <PaymentBrandMark brandKey="cod" size="sm" />
                      <div className="min-w-0 flex-1 pr-3">
                        <div className="text-[11.5px] font-bold text-[var(--theme-heading)] leading-tight truncate">
                          Cash on Delivery
                        </div>
                        <div className="text-[10px] text-[var(--theme-text-secondary)] truncate">
                          {resolvedPricingSettings.codExtraCharge > 0
                            ? `+${formatBDT(resolvedPricingSettings.codExtraCharge)}`
                            : 'হাতে পেয়ে'}
                        </div>
                      </div>
                      {effectivePaymentId === 'cod' && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#059669] text-white flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Manual MFS Payment Details Panel (Expands cleanly on selection) */}
              {effectiveMfsMethod && (() => {
                const palette = getBrandPalette(
                  effectiveMfsMethod.brandKey,
                  effectiveMfsMethod.accentColor
                );
                const cleanNum = effectiveMfsMethod.accountNumber.trim();
                return (
                  <div
                    className="rounded-xl border p-3 space-y-2.5"
                    style={{
                      backgroundColor: `${palette.primary}10`,
                      borderColor: `${palette.primary}45`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PaymentBrandMark
                          brandKey={effectiveMfsMethod.brandKey}
                          accentColor={effectiveMfsMethod.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div
                            className="text-xs font-bold truncate"
                            style={{ color: palette.primary }}
                          >
                            {effectiveMfsMethod.label} পেমেন্ট নির্দেশনা
                          </div>
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">
                            {effectiveMfsMethod.paymentType || 'Send Money'}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-[var(--theme-text-secondary)]">
                          {mfsPlan === 'delivery_advance' ? 'এখন পাঠাবেন' : 'মোট পাঠাবেন'}
                        </div>
                        <div
                          className="font-mono-num text-sm font-bold tabular-nums"
                          style={{ color: palette.primary }}
                        >
                          {formatBDT(payNowAmount)}
                        </div>
                      </div>
                    </div>

                    {/* Advance Plan Toggle */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMfsPlan('full_advance')}
                        className={`rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                          mfsPlan === 'full_advance'
                            ? 'bg-[var(--theme-card)] border-[#059669]'
                            : 'bg-[var(--theme-card)]/60 border-[var(--theme-border)]'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-[var(--theme-heading)]">সম্পূর্ণ অগ্রিম</div>
                        {resolvedPricingSettings.fullAdvanceDiscountValue > 0 ? (
                          <div className="text-[10px] font-bold text-[var(--theme-success)]">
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
                        className={`rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                          mfsPlan === 'delivery_advance'
                            ? 'bg-[var(--theme-card)] border-[#059669]'
                            : 'bg-[var(--theme-card)]/60 border-[var(--theme-border)]'
                        }`}
                      >
                        <div className="text-[11px] font-bold text-[var(--theme-heading)]">ডেলিভারি চার্জ অগ্রিম</div>
                        {resolvedPricingSettings.deliveryAdvanceDiscountValue > 0 ? (
                          <div className="text-[10px] font-bold text-[var(--theme-success)]">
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
                        <div className="rounded-lg bg-[var(--theme-card)] border border-[var(--theme-border)] px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] text-[var(--theme-text-secondary)]">
                              {effectiveMfsMethod.label} নম্বর ({effectiveMfsMethod.paymentType || 'Send Money'})
                            </div>
                            <div className="font-mono-num text-sm font-bold tracking-wide text-[var(--theme-heading)] truncate tabular-nums">
                              {cleanNum}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyNumber(cleanNum)}
                            className="min-h-[32px] px-2.5 rounded-lg text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition active:scale-95 cursor-pointer"
                            style={{ backgroundColor: palette.primary }}
                          >
                            {copiedNumber ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedNumber ? 'কপি হয়েছে' : 'কপি'}</span>
                          </button>
                        </div>

                        <p className="text-[10.5px] text-[var(--theme-text-primary)] leading-relaxed">
                          উপরের নম্বরে <strong className="font-mono-num">{formatBDT(payNowAmount)}</strong>{' '}
                          <strong>{effectiveMfsMethod.paymentType || 'Send Money'}</strong> করার পর{' '}
                          <strong>Transaction ID (TrxID)</strong> নিচে দিন।
                          {mfsPlan === 'delivery_advance' && pricingBreakdown.dueOnDeliveryAmount > 0 && (
                            <>
                              {' '}বাকি <strong className="font-mono-num">{formatBDT(pricingBreakdown.dueOnDeliveryAmount)}</strong> হাতে পেয়ে দিবেন।
                            </>
                          )}
                        </p>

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
                          placeholder="Transaction ID (TrxID) — যেমন: BKA1234XYZ"
                          aria-label="Transaction ID (TrxID)"
                          className="w-full h-10 rounded-xl border bg-[var(--theme-input-bg)] px-3 text-xs font-mono-num font-bold tracking-wider text-[var(--theme-heading)] placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:ring-2 focus:ring-black/10"
                          style={{ borderColor: `${palette.primary}60` }}
                        />
                      </>
                    ) : (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-3 py-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        অ্যাডমিন এখনো {effectiveMfsMethod.label} নম্বর সেট করেননি। অনুগ্রহ করে Cash on Delivery বেছে নিন।
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>

            {/* Compact Voucher OR Promo Code Section (Strict Mutual Exclusion preserved) */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-[var(--theme-heading)]" />
                  <span>ভাউচার / প্রোমো কোড</span>
                </div>
                <span className="text-[10px] text-[var(--theme-text-secondary)]">যেকোনো ১টি</span>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-[var(--theme-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    disabled={Boolean(selectedVoucher) || Boolean(appliedPromo)}
                    value={appliedPromo ? appliedPromo.code : promoInput}
                    onChange={(e) => setPromoInput(normalizePromoCode(e.target.value))}
                    placeholder={
                      selectedVoucher
                        ? 'ভাউচার নির্বাচিত'
                        : 'প্রোমো কোড লিখুন'
                    }
                    aria-label="প্রোমো কোড"
                    className="w-full h-9 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] pl-8 pr-3 text-xs font-mono-num font-bold uppercase text-[var(--theme-heading)] placeholder:font-normal placeholder:normal-case placeholder:text-[var(--theme-text-muted)] disabled:opacity-55"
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
                    className="px-3 h-9 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    বাদ দিন
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(selectedVoucher) || checkingPromo || !promoInput.trim()}
                    onClick={handleApplyPromo}
                    className="px-3.5 h-9 rounded-xl bg-[var(--theme-btn-primary)] text-white text-xs font-bold shrink-0 disabled:opacity-45 cursor-pointer"
                  >
                    {checkingPromo ? 'যাচাই...' : 'প্রয়োগ'}
                  </button>
                )}
              </div>

              {activeCustomerVouchers.length > 0 && (
                <div className="space-y-1.5 max-h-32 overflow-y-auto pt-1 border-t border-[var(--theme-border)]">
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
                        className={`w-full rounded-xl border px-2.5 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--theme-success-bg)] border-[#059669]'
                            : disabled
                              ? 'bg-[var(--theme-bg)] border-[var(--theme-border)] opacity-55 cursor-not-allowed'
                              : 'bg-[var(--theme-input-bg)] border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-bold text-[var(--theme-heading)] truncate">
                            {cv.title} <span className="font-mono-num text-[10px] text-[var(--theme-success)]">({cv.code})</span>
                          </div>
                          <div className="text-[10px] text-[var(--theme-text-secondary)]">
                            {formatDiscountLabel(cv.discountType, cv.discountValue, cv.maxDiscountAmount)}
                            {cv.minOrderAmount > 0 ? ` · মিনিমাম ৳${cv.minOrderAmount}` : ''}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-[var(--theme-heading)] shrink-0">
                          {isSelected ? 'নির্বাচিত' : 'ব্যবহার'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {promoMsg && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                    promoMsg.type === 'ok'
                      ? 'bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)]'
                      : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
                  }`}
                >
                  {promoMsg.text}
                </div>
              )}
            </section>

            {/* Optional Delivery Note */}
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="ডেলিভারি নির্দেশনা / নোট (ঐচ্ছিক)"
              aria-label="ডেলিভারি নির্দেশনা"
              className="w-full h-10 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-card)] px-3.5 text-xs text-[var(--theme-heading)] placeholder:text-[var(--theme-text-muted)] focus:outline-none focus:border-[var(--theme-btn-primary)] transition"
            />

            {/* Compact Order Summary Card */}
            <section className="rounded-2xl bg-[var(--theme-card)] border border-[var(--theme-border)] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5 pb-2.5 border-b border-[var(--theme-border)]">
                <div className="w-12 h-12 rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden shrink-0 flex items-center justify-center">
                  {product.imageDataUrl && !imageFailed ? (
                    <img
                      src={product.imageDataUrl}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-5 h-5 text-[var(--theme-text-muted)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-bold text-[var(--theme-heading)] leading-snug line-clamp-1">
                    {product.name}
                  </div>
                  <div className="text-[11px] text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono-num">Code: {product.code}</span>
                    {selectedSize && (
                      <span>
                        <span aria-hidden="true">· </span>Size: <strong className="text-[var(--theme-heading)]">{selectedSize}</strong>
                      </span>
                    )}
                    {selectedColor && (
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true">· </span>
                        <span
                          className="inline-block w-3 h-3 rounded-full ring-1 ring-inset ring-black/20 dark:ring-white/25"
                          style={{ backgroundColor: selectedColorHex }}
                          title={selectedColor}
                          aria-hidden="true"
                        />
                        <strong className="text-[var(--theme-heading)]">{selectedColor}</strong>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--theme-text-secondary)] tabular-nums">
                    Qty: <strong className="font-mono-num text-[var(--theme-heading)]">{quantity}</strong>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between gap-2 text-[var(--theme-text-secondary)]">
                  <span>Price</span>
                  <span className="font-mono-num font-semibold text-[var(--theme-heading)] tabular-nums">
                    {priceEquationText}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-[var(--theme-text-secondary)]">
                  <span className="truncate">
                    Delivery Charge{selectedDeliveryDisplayName ? ` (${selectedDeliveryDisplayName})` : ''}
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--theme-heading)] tabular-nums shrink-0">
                    {!selectedDelivery
                      ? '—'
                      : selectedDelivery.charge === 0
                        ? 'ফ্রি'
                        : formatBDT(selectedDelivery.charge)}
                  </span>
                </div>
                {pricingBreakdown.codExtraCharge > 0 && (
                  <div className="flex justify-between gap-2 text-amber-800 dark:text-amber-300">
                    <span>COD চার্জ</span>
                    <span className="font-mono-num font-semibold tabular-nums">
                      +{formatBDT(pricingBreakdown.codExtraCharge)}
                    </span>
                  </div>
                )}
                {pricingBreakdown.benefitDiscount > 0 && activeBenefit && (
                  <div className="flex justify-between gap-2 text-[var(--theme-success)] font-semibold">
                    <span>
                      {activeBenefit.kind === 'voucher' ? 'ভাউচার ছাড়' : 'Promo Discount'} ({activeBenefit.code})
                    </span>
                    <span className="font-mono-num tabular-nums">
                      -{formatBDT(pricingBreakdown.benefitDiscount)}
                    </span>
                  </div>
                )}
                {pricingBreakdown.paymentDiscount > 0 && (
                  <div className="flex justify-between gap-2 text-[var(--theme-success)] font-semibold">
                    <span>অগ্রিম পেমেন্ট ছাড়</span>
                    <span className="font-mono-num tabular-nums">
                      -{formatBDT(pricingBreakdown.paymentDiscount)}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[var(--theme-border)] flex items-center justify-between gap-2 text-sm">
                <span className="font-bold text-[var(--theme-heading)]">Grand Total</span>
                <span className="font-mono-num text-base font-bold text-[var(--theme-heading)] tabular-nums">
                  {formatBDT(grandTotal)}
                </span>
              </div>

              {effectiveMfsMethod && mfsPlan === 'delivery_advance' && (
                <div className="pt-1.5 border-t border-dashed border-[var(--theme-border-strong)] space-y-1 text-[11px]">
                  <div className="flex justify-between font-bold text-[var(--theme-heading)]">
                    <span>এখন পাঠাবেন</span>
                    <span className="font-mono-num tabular-nums">{formatBDT(payNowAmount)}</span>
                  </div>
                  <div className="flex justify-between text-[var(--theme-text-secondary)]">
                    <span>পণ্য হাতে পেয়ে দিবেন</span>
                    <span className="font-mono-num tabular-nums">{formatBDT(pricingBreakdown.dueOnDeliveryAmount)}</span>
                  </div>
                </div>
              )}
            </section>

            {error && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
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
              className="w-full min-h-[50px] rounded-full bg-gradient-to-r from-[var(--theme-btn-secondary)] to-[var(--theme-btn-secondary-hover)] hover:brightness-105 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none transition-all duration-200 active:scale-[0.98] shadow-[0_10px_22px_-8px_var(--theme-glow-accent)] cursor-pointer"
            >
              {effectiveMfsMethod ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <ShoppingBag className="w-4 h-4 shrink-0" />
              )}
              <span>
                {submitting
                  ? 'অর্ডার জমা হচ্ছে...'
                  : effectiveMfsMethod
                    ? `টাকা পাঠানো হয়েছে · ${formatBDT(payNowAmount)}`
                    : `PLACE ORDER · ${formatBDT(grandTotal)}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
