import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import {
  formatOrderSubmissionError,
  submitDirectCodOrder,
} from '../firebase/orderStore';
import type {
  CustomerOrder,
  CustomerProduct,
  CustomerProfile,
  ManualPaymentMethodConfig,
  ManualPaymentSettings,
} from '../types/business';
import { buildOrderFormInitialValues } from '../utils/customerProfile';
import { formatBDT, mulMoney, parsePositivePrice, roundMoney } from '../utils/money';
import { BD_DISTRICTS, DELIVERY_OPTIONS } from '../utils/orders';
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
import { PaymentBrandMark } from './PaymentBrandMark';
import { VariantSelector } from './VariantSelector';

interface DirectCheckoutModalProps {
  product: CustomerProduct;
  sessionPhone: string;
  customerProfile?: CustomerProfile | null;
  shopName: string;
  paymentSettings?: ManualPaymentSettings;
  onClose: () => void;
  onSubmitted: (order: CustomerOrder) => void;
}

export const DirectCheckoutModal: React.FC<DirectCheckoutModalProps> = ({
  product,
  sessionPhone,
  customerProfile,
  shopName,
  paymentSettings,
  onClose,
  onSubmitted,
}) => {
  const resolvedPaymentSettings = paymentSettings ?? getDefaultManualPaymentSettings();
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
  const [selectedSize, setSelectedSize] = useState(structuredVariants ? '' : product.size || '');
  const [selectedColor, setSelectedColor] = useState(structuredVariants ? '' : product.color || '');
  const [quantity, setQuantity] = useState(1);
  const [deliveryOptionId, setDeliveryOptionId] = useState(DELIVERY_OPTIONS[0].id);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(defaultMethodId);
  const [trxId, setTrxId] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<CustomerOrder | null>(null);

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

  const selectedDelivery = useMemo(
    () => DELIVERY_OPTIONS.find((opt) => opt.id === deliveryOptionId) ?? DELIVERY_OPTIONS[0],
    [deliveryOptionId]
  );

  const productTotal = useMemo(() => mulMoney(quantity, unitPrice), [quantity, unitPrice]);
  const grandTotal = useMemo(
    () => roundMoney(productTotal + selectedDelivery.charge),
    [productTotal, selectedDelivery.charge]
  );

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
        deliveryOptionId,
        customerNote,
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
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-[#E2E8E4] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0D3B26] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#E5C158] shrink-0" />
              <span>{confirmedOrder ? 'অর্ডার কনফার্ম হয়েছে' : 'ডাইরেক্ট অর্ডার ও পেমেন্ট'}</span>
            </h3>
            <p className="text-[11px] text-[#C8DDD2] truncate">{shopName}</p>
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
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-lg font-bold text-[#0F1F17]">ধন্যবাদ! আপনার অর্ডার কনফার্ম হয়েছে</h4>
              <p className="text-xs text-[#52665C] mt-1">
                পণ্য হাতে পেয়ে টাকা পরিশোধ করবেন (Cash on Delivery)।
              </p>
            </div>

            <div className="rounded-2xl bg-[#F7F9F8] border border-[#E2E8E4] p-4 text-left space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#52665C]">অর্ডার আইডি (Order ID)</span>
                <span className="font-mono-num font-bold text-[#0D3B26]">{confirmedOrder.orderNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#52665C]">পণ্য</span>
                <span className="font-semibold text-[#0F1F17] text-right">
                  {confirmedOrder.productName} × {confirmedOrder.quantity}
                </span>
              </div>
              {(confirmedOrder.selectedSize || confirmedOrder.selectedColor) && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#52665C]">সাইজ / রঙ</span>
                  <span className="font-semibold text-[#0D3B26] text-right">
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
                <span className="text-[#52665C]">পণ্যের দাম</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">
                  {formatBDT(mulMoney(confirmedOrder.quantity, confirmedOrder.adminFinalPrice))}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#52665C]">ডেলিভারি চার্জ</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">
                  {formatBDT(confirmedOrder.deliveryCharge)}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[#E2E8E4] text-sm">
                <span className="font-bold text-[#0F1F17]">
                  {confirmedOrder.manualPaymentStatus === 'pending_verification'
                    ? 'মোট পাঠানো টাকা'
                    : 'মোট প্রদেয় (COD)'}
                </span>
                <span className="font-mono-num font-bold text-[#0D3B26]">
                  {formatBDT(confirmedOrder.finalTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#52665C]">পেমেন্ট স্ট্যাটাস</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                  {confirmedOrder.manualPaymentStatus === 'pending_verification'
                    ? `${confirmedOrder.manualPaymentMethodName || 'Manual'} · Pending Verification`
                    : 'অপরিশোধিত (Cash on Delivery)'}
                </span>
              </div>
              {confirmedOrder.manualPaymentTrxId && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#52665C]">Transaction ID</span>
                  <span className="font-mono-num font-bold text-[#0F1F17]">
                    {confirmedOrder.manualPaymentTrxId}
                  </span>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3 text-[11px] text-[#065F46] leading-relaxed">
              আপনার ইনভয়েস ও অর্ডার স্ট্যাটাস <strong>"আমার অর্ডার"</strong> ট্যাব থেকে যেকোনো সময় দেখতে পারবেন।
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[46px] rounded-xl bg-[#0D3B26] text-white text-sm font-bold hover:bg-[#145335]"
            >
              আমার অর্ডারে যান
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
            {/* Product Summary */}
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F7F9F8] border border-[#E2E8E4]">
              <div className="w-16 h-16 rounded-xl bg-white border border-[#E2E8E4] overflow-hidden shrink-0 flex items-center justify-center">
                {product.imageDataUrl ? (
                  <img src={product.imageDataUrl} alt={product.name} className="w-full h-full object-cover" />
                ) : (
                  <Package className="w-6 h-6 text-[#94A3B8]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#0F1F17] truncate">{product.name}</div>
                <div className="text-[11px] text-[#52665C] font-mono-num">কোড: {product.code}</div>
                <div className="text-sm font-bold text-[#0D3B26] mt-0.5 tabular-nums">
                  {formatBDT(unitPrice)} <span className="text-[10px] font-medium text-[#52665C]">/ প্রতিটি</span>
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
                <span className="font-semibold text-[#52665C]">আপনার পূর্ণ নাম *</span>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="যেমন: মোঃ রহিম উদ্দিন"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-[#52665C]">মোবাইল নম্বর *</span>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full min-h-[42px] rounded-xl border border-[#CBD5E1] px-3 text-sm font-mono-num"
                />
              </label>
            </div>

            {/* Address */}
            <div className="space-y-2.5 p-3.5 rounded-2xl bg-[#F7F9F8] border border-[#E2E8E4]">
              <div className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0D3B26]" />
                <span>ডেলিভারি ঠিকানা</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#52665C]">জেলা *</span>
                  <select
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-2.5 text-sm"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-[#52665C]">উপজেলা / থানা *</span>
                  <input
                    type="text"
                    required
                    value={upazila}
                    onChange={(e) => setUpazila(e.target.value)}
                    placeholder="যেমন: মিরপুর / সদর"
                    className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[#52665C]">গ্রাম / এলাকা / বাজার *</span>
                <input
                  type="text"
                  required
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                  placeholder="যেমন: কাজীপাড়া, রোড ৪"
                  className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-[#52665C]">সম্পূর্ণ ঠিকানা (বাসা/হোল্ডিং নম্বর)</span>
                <textarea
                  rows={2}
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  placeholder="বাসা নং, ফ্লোর, কাছের পরিচিত জায়গা..."
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 text-sm"
                />
              </label>
            </div>

            {/* Delivery Options */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#0D3B26]" />
                <span>ডেলিভারি অপশন নির্বাচন করুন</span>
              </div>
              <div className="space-y-2">
                {DELIVERY_OPTIONS.map((opt) => {
                  const active = opt.id === deliveryOptionId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDeliveryOptionId(opt.id)}
                      className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                        active
                          ? 'bg-[#E7F4EC] border-[#0D3B26] ring-1 ring-[#0D3B26]/20'
                          : 'bg-white border-[#CBD5E1] hover:border-[#0D3B26]/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0F1F17]">{opt.labelBn}</div>
                        <div className="text-[11px] text-[#52665C]">{opt.subtitleBn}</div>
                      </div>
                      <span className="text-xs font-bold font-mono-num text-[#0D3B26] shrink-0">
                        {opt.charge === 0 ? 'ফ্রি' : formatBDT(opt.charge)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Note */}
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[#52665C]">ডেলিভারি নির্দেশনা / নোট (ঐচ্ছিক)</span>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="যেমন: সন্ধ্যার পর ডেলিভারি দিলে ভালো হয়"
                className="w-full min-h-[40px] rounded-xl border border-[#CBD5E1] px-3 text-sm"
              />
            </label>

            {/* Payment Methods Cards */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0D3B26]" />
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
                        className={`relative p-3 rounded-2xl border-2 text-left transition flex items-center gap-2.5 min-h-[64px] ${
                          selected
                            ? 'border-[#059669] bg-[#ECFDF5]/60 ring-2 ring-[#059669]/20 shadow-xs'
                            : 'border-[#E2E8E4] bg-white hover:border-[#94A3B8]'
                        }`}
                      >
                        <PaymentBrandMark
                          brandKey={method.brandKey}
                          accentColor={method.accentColor}
                          size="md"
                        />
                        <div className="min-w-0 flex-1 pr-4">
                          <div
                            className="text-xs font-bold truncate"
                            style={{ color: palette.primary }}
                          >
                            {method.label}
                          </div>
                          <div className="text-[10px] text-[#52665C] truncate">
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
                      className={`relative p-3 rounded-2xl border-2 text-left transition flex items-center gap-2.5 min-h-[64px] ${
                        effectivePaymentId === 'cod'
                          ? 'border-[#059669] bg-[#ECFDF5]/60 ring-2 ring-[#059669]/20 shadow-xs'
                          : 'border-[#E2E8E4] bg-white hover:border-[#94A3B8]'
                      }`}
                    >
                      <PaymentBrandMark brandKey="cod" size="md" />
                      <div className="min-w-0 flex-1 pr-4">
                        <div className="text-xs font-bold text-[#0D3B26] leading-tight">
                          Cash on Delivery
                        </div>
                        <div className="text-[10px] text-[#52665C] truncate">
                          হাতে পেয়ে পেমেন্ট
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
                          <div className="text-[11px] text-[#52665C]">
                            পেমেন্ট টাইপ:{' '}
                            <strong className="text-[#0F1F17]">
                              {effectiveMfsMethod.paymentType || 'Send Money'}
                            </strong>
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] font-semibold text-[#52665C]">মোট পাঠাবেন</div>
                        <div
                          className="font-mono-num text-base font-bold"
                          style={{ color: palette.primary }}
                        >
                          {formatBDT(grandTotal)}
                        </div>
                      </div>
                    </div>

                    {cleanNum ? (
                      <>
                        <div className="rounded-xl bg-white border border-black/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-[#52665C]">
                              {effectiveMfsMethod.label} নম্বর ({effectiveMfsMethod.paymentType || 'Send Money'})
                            </div>
                            <div className="font-mono-num text-base font-bold tracking-wide text-[#0F1F17] truncate">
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

                        <p className="text-[11px] text-[#334155] leading-relaxed">
                          উপরের নম্বরে <strong className="font-mono-num">{formatBDT(grandTotal)}</strong>{' '}
                          <strong>{effectiveMfsMethod.paymentType || 'Send Money'}</strong> করার পর SMS বা অ্যাপ থেকে পাওয়া{' '}
                          <strong>Transaction ID (TrxID)</strong> নিচে লিখুন এবং{' '}
                          <strong>“টাকা পাঠানো হয়েছে”</strong> বাটনে চাপ দিন।
                        </p>

                        <label className="block space-y-1.5 text-xs pt-1">
                          <span className="font-bold text-[#0F1F17]">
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
                            className="w-full min-h-[44px] rounded-xl border-2 bg-white px-3.5 text-sm font-mono-num font-bold tracking-wider text-[#0F1F17] placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-black/10"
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

            {/* Total Summary */}
            <div className="rounded-2xl bg-[#FFFDF7] border border-[#E5C158]/60 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between text-[#52665C]">
                <span>পণ্যের মূল্য ({formatBDT(unitPrice)} × {quantity})</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">{formatBDT(productTotal)}</span>
              </div>
              <div className="flex justify-between text-[#52665C]">
                <span>ডেলিভারি চার্জ ({selectedDelivery.labelBn})</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">
                  {formatBDT(selectedDelivery.charge)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#E5C158]/40 text-sm">
                <span className="font-bold text-[#0F1F17]">সর্বমোট প্রদেয়</span>
                <span className="font-mono-num font-bold text-[#0D3B26] text-base">{formatBDT(grandTotal)}</span>
              </div>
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
              className="w-full min-h-[50px] rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm transition"
            >
              {effectiveMfsMethod ? (
                <CheckCircle2 className="w-4 h-4 text-[#42C995]" />
              ) : (
                <ShoppingBag className="w-4 h-4 text-[#E5C158]" />
              )}
              <span>
                {submitting
                  ? 'অর্ডার জমা হচ্ছে...'
                  : !product.inStock
                    ? 'স্টক শেষ'
                    : effectiveMfsMethod
                      ? `টাকা পাঠানো হয়েছে · ${formatBDT(grandTotal)}`
                      : `অর্ডার কনফার্ম করুন · ${formatBDT(grandTotal)}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
