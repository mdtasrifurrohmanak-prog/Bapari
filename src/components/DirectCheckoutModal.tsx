import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  formatOrderSubmissionError,
  submitDirectCodOrder,
} from '../firebase/orderStore';
import { upsertSavedAddress } from '../firebase/commerceStore';
import type {
  CustomerAccountProfile,
  CustomerOrder,
  CustomerProduct,
  CustomerSavedAddress,
  PaymentSettings,
  PromoVoucher,
  StorefrontPaymentMethod,
  VoucherRedemption,
} from '../types/business';
import {
  calculateCheckoutBreakdown,
  evaluateScheduledDiscount,
  getDefaultPaymentSettings,
  validateVoucher,
} from '../utils/commerce';
import { formatBDT, mulMoney, parsePositivePrice, roundMoney } from '../utils/money';
import { BD_DISTRICTS, DELIVERY_OPTIONS } from '../utils/orders';
import { generateId } from '../utils/security';
import {
  getVariantStock,
  hasStructuredColors,
  hasStructuredSizes,
  hasStructuredVariants,
} from '../utils/variants';
import { VariantSelector } from './VariantSelector';

interface DirectCheckoutModalProps {
  product: CustomerProduct;
  sessionPhone: string;
  shopName: string;
  paymentSettings?: PaymentSettings;
  vouchers?: PromoVoucher[];
  voucherRedemptions?: VoucherRedemption[];
  customerAccount?: CustomerAccountProfile | null;
  completedOrdersCount?: number;
  onOpenAuthModal?: () => void;
  onClose: () => void;
  onSubmitted: (order: CustomerOrder) => void;
}

const METHOD_LABELS_BN: Record<StorefrontPaymentMethod, string> = {
  cod: 'Cash on Delivery (COD)',
  bkash: 'bKash Advance',
  nagad: 'Nagad Advance',
  manual: 'Manual Payment',
};

export const DirectCheckoutModal: React.FC<DirectCheckoutModalProps> = ({
  product,
  sessionPhone,
  shopName,
  paymentSettings: paymentSettingsProp,
  vouchers = [],
  voucherRedemptions = [],
  customerAccount = null,
  completedOrdersCount = 0,
  onOpenAuthModal,
  onClose,
  onSubmitted,
}) => {
  const paymentSettings = paymentSettingsProp ?? getDefaultPaymentSettings();
  const baseUnitPrice = roundMoney(parsePositivePrice(product.sellingPrice) ?? 0);

  const defaultAddr = useMemo<CustomerSavedAddress | null>(() => {
    if (!customerAccount) return null;
    const found = customerAccount.addresses?.find((a) => a.id === customerAccount.defaultAddressId);
    return found ?? customerAccount.addresses?.[0] ?? null;
  }, [customerAccount]);

  const [customerName, setCustomerName] = useState(
    () => defaultAddr?.recipientName || customerAccount?.fullName || ''
  );
  const [customerPhone, setCustomerPhone] = useState(
    () => defaultAddr?.contactPhone || customerAccount?.mobileNumber || sessionPhone
  );
  const [district, setDistrict] = useState(
    () => defaultAddr?.district || customerAccount?.district || 'ঢাকা'
  );
  const [upazila, setUpazila] = useState(
    () => defaultAddr?.upazila || customerAccount?.upazila || ''
  );
  const [villageArea, setVillageArea] = useState(
    () => defaultAddr?.villageArea || customerAccount?.villageArea || ''
  );
  const [fullAddress, setFullAddress] = useState(
    () => defaultAddr?.addressDetails || customerAccount?.addressDetails || ''
  );
  const [saveAsNewAddress, setSaveAsNewAddress] = useState(false);

  const structuredVariants = hasStructuredVariants(product);
  const [selectedSize, setSelectedSize] = useState(structuredVariants ? '' : product.size || '');
  const [selectedColor, setSelectedColor] = useState(structuredVariants ? '' : product.color || '');
  const [quantity, setQuantity] = useState(1);
  const [deliveryOptionId, setDeliveryOptionId] = useState(DELIVERY_OPTIONS[0].id);
  const [customerNote, setCustomerNote] = useState('');

  const enabledMethods = useMemo(() => {
    const order: StorefrontPaymentMethod[] = ['cod', 'bkash', 'nagad', 'manual'];
    const active = order.filter((m) => paymentSettings[m]?.enabled);
    return active.length > 0 ? active : (['cod'] as StorefrontPaymentMethod[]);
  }, [paymentSettings]);

  const [paymentMethod, setPaymentMethod] = useState<StorefrontPaymentMethod>(
    () => enabledMethods[0] ?? 'cod'
  );
  const [paymentAdvanceMode, setPaymentAdvanceMode] = useState<'full' | 'delivery_only'>('delivery_only');
  const [paymentTransactionId, setPaymentTransactionId] = useState('');
  const [paymentSenderNumber, setPaymentSenderNumber] = useState('');

  // Voucher state
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<PromoVoucher | null>(null);
  const [voucherError, setVoucherError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<CustomerOrder | null>(null);

  useEffect(() => {
    if (!enabledMethods.includes(paymentMethod)) {
      setPaymentMethod(enabledMethods[0] ?? 'cod');
    }
  }, [enabledMethods, paymentMethod]);

  const isRegistered = Boolean(customerAccount?.uid);
  const activeMethodCfg = paymentSettings[paymentMethod];

  const selectedDelivery = useMemo(
    () => DELIVERY_OPTIONS.find((opt) => opt.id === deliveryOptionId) ?? DELIVERY_OPTIONS[0],
    [deliveryOptionId]
  );

  const scheduledEval = useMemo(
    () => evaluateScheduledDiscount(product),
    [product]
  );

  const appliedVoucherCheck = useMemo(() => {
    if (!appliedVoucher) return { valid: false, discountAmount: 0 };
    const subAfterSched = mulMoney(
      quantity,
      scheduledEval.active ? scheduledEval.discountedPrice : baseUnitPrice
    );
    return validateVoucher({
      voucher: appliedVoucher,
      orderSubtotal: subAfterSched,
      customerPhone: customerPhone || sessionPhone,
      customerUid: customerAccount?.uid,
      redemptions: voucherRedemptions,
    });
  }, [appliedVoucher, quantity, scheduledEval, baseUnitPrice, customerPhone, sessionPhone, customerAccount?.uid, voucherRedemptions]);

  const breakdown = useMemo(
    () =>
      calculateCheckoutBreakdown({
        product,
        quantity,
        deliveryCharge: selectedDelivery.charge,
        paymentMethod,
        paymentAdvanceMode: paymentMethod === 'cod' ? 'full' : paymentAdvanceMode,
        paymentSettings,
        isRegistered,
        completedOrdersCount,
        appliedVoucherDiscount: appliedVoucherCheck.valid ? appliedVoucherCheck.discountAmount : 0,
      }),
    [
      product,
      quantity,
      selectedDelivery.charge,
      paymentMethod,
      paymentAdvanceMode,
      paymentSettings,
      isRegistered,
      completedOrdersCount,
      appliedVoucherCheck,
    ]
  );

  const selectedVariantStock = structuredVariants
    ? getVariantStock(product, selectedSize, selectedColor)
    : null;
  const variantInvalid =
    structuredVariants &&
    ((hasStructuredSizes(product) && !selectedSize) ||
      (hasStructuredColors(product) && !selectedColor) ||
      (selectedVariantStock !== null && selectedVariantStock < quantity));

  const applySavedAddress = (addr: CustomerSavedAddress) => {
    setCustomerName(addr.recipientName || customerAccount?.fullName || customerName);
    setCustomerPhone(addr.contactPhone || customerAccount?.mobileNumber || customerPhone);
    if (addr.district) setDistrict(addr.district);
    setUpazila(addr.upazila || '');
    setVillageArea(addr.villageArea || '');
    setFullAddress(addr.addressDetails || '');
  };

  const handleApplyVoucher = () => {
    setVoucherError('');
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setAppliedVoucher(null);
      return;
    }
    const found = vouchers.find((v) => v.code.trim().toUpperCase() === code);
    if (!found) {
      setAppliedVoucher(null);
      setVoucherError('ভাউচার কোডটি সঠিক নয়।');
      return;
    }
    const baseSub = mulMoney(quantity, scheduledEval.active ? scheduledEval.discountedPrice : baseUnitPrice);
    const check = validateVoucher({
      voucher: found,
      orderSubtotal: baseSub,
      customerPhone: customerPhone || sessionPhone,
      customerUid: customerAccount?.uid,
      redemptions: voucherRedemptions,
    });
    if (!check.valid) {
      setAppliedVoucher(null);
      setVoucherError(check.error || 'ভাউচারটি এই অর্ডারে প্রযোজ্য নয়।');
      return;
    }
    setAppliedVoucher(found);
  };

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
    if (paymentMethod !== 'cod') {
      if (!paymentSenderNumber.trim()) {
        setError('যে নম্বর থেকে পেমেন্ট পাঠিয়েছেন সেই নম্বরটি লিখুন।');
        return;
      }
      if (!paymentTransactionId.trim()) {
        setError('পেমেন্টের Transaction ID (TrxID) লিখুন।');
        return;
      }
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
        paymentMethod,
        paymentAdvanceMode: paymentMethod === 'cod' ? 'full' : paymentAdvanceMode,
        paymentTransactionId: paymentMethod === 'cod' ? undefined : paymentTransactionId.trim(),
        paymentSenderNumber: paymentMethod === 'cod' ? undefined : paymentSenderNumber.trim(),
        paymentSettings,
        appliedVoucher,
        voucherRedemptions,
        isRegisteredCustomer: isRegistered,
        completedOrdersCount,
        customerUid: customerAccount?.uid,
        accountPhone: customerAccount?.mobileNumber,
      });

      // Only save a new delivery address to the customer's profile if explicitly checked
      if (saveAsNewAddress && customerAccount?.uid) {
        const snapshotFull = [fullAddress.trim(), villageArea.trim(), upazila.trim(), district.trim()]
          .filter(Boolean)
          .join(', ');
        upsertSavedAddress(customerAccount, {
          id: generateId(),
          label: 'Other',
          recipientName: customerName.trim(),
          contactPhone: customerPhone.trim(),
          division: customerAccount.division || 'ঢাকা',
          district: district.trim(),
          upazila: upazila.trim(),
          villageArea: villageArea.trim(),
          addressDetails: fullAddress.trim(),
          fullAddress: snapshotFull,
          isDefault: false,
        }).catch(() => {});
      }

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
              <span>{confirmedOrder ? 'অর্ডার কনফার্ম হয়েছে' : 'ডাইরেক্ট অর্ডার চেকআউট'}</span>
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
                {confirmedOrder.paymentMethod && confirmedOrder.paymentMethod !== 'cod'
                  ? 'আপনার পেমেন্ট তথ্য (TrxID) মালিক যাচাই করার পর পেমেন্ট স্ট্যাটাস Paid হিসেবে আপডেট হবে।'
                  : 'পণ্য হাতে পেয়ে টাকা পরিশোধ করবেন (Cash on Delivery)।'}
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
              {confirmedOrder.discount > 0 && (
                <div className="flex justify-between gap-2 text-[#15803D]">
                  <span>মোট ছাড় (ডিসকাউন্ট)</span>
                  <span className="font-mono-num font-semibold">− {formatBDT(confirmedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 border-t border-[#E2E8E4] text-sm">
                <span className="font-bold text-[#0F1F17]">সর্বমোট বিল</span>
                <span className="font-mono-num font-bold text-[#0D3B26]">
                  {formatBDT(confirmedOrder.finalTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#52665C]">পেমেন্ট পদ্ধতি</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                  {confirmedOrder.paymentMethod && confirmedOrder.paymentMethod !== 'cod'
                    ? `${
                        confirmedOrder.paymentMethod === 'bkash' ||
                        confirmedOrder.paymentMethod === 'nagad' ||
                        confirmedOrder.paymentMethod === 'manual'
                          ? METHOD_LABELS_BN[confirmedOrder.paymentMethod]
                          : 'Negotiated'
                      } (যাচাই পেন্ডিং)`
                    : 'অপরিশোধিত (Cash on Delivery)'}
                </span>
              </div>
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
                <div className="flex items-center gap-2 mt-0.5 tabular-nums">
                  <span className="text-sm font-bold text-[#0D3B26]">
                    {formatBDT(scheduledEval.active ? scheduledEval.discountedPrice : baseUnitPrice)}
                  </span>
                  {scheduledEval.active && (
                    <>
                      <span className="text-xs text-[#94A3B8] line-through">
                        {formatBDT(baseUnitPrice)}
                      </span>
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        -{scheduledEval.percentOff}%
                      </span>
                    </>
                  )}
                  <span className="text-[10px] font-medium text-[#52665C]">/ প্রতিটি</span>
                </div>
              </div>
            </div>

            {/* Smart Account Bar / Saved Addresses */}
            {customerAccount ? (
              <div className="rounded-2xl bg-[#F0F8F3] border border-[#CBE0D3] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0D3B26] inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>লগইন: {customerAccount.fullName}</span>
                  </span>
                  <span className="text-[10px] text-[#52665C]">
                    ডেলিভারি নম্বর ও ঠিকানা আলাদা দিতে পারবেন
                  </span>
                </div>
                {customerAccount.addresses && customerAccount.addresses.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {customerAccount.addresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className="rounded-lg border border-[#0D3B26]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0D3B26] hover:bg-[#E7F4EC]"
                      >
                        {addr.label}
                        {addr.id === customerAccount.defaultAddressId ? ' (Default)' : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              onOpenAuthModal && (
                <div className="rounded-xl bg-[#FAFBFB] border border-[#E2E8E4] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#52665C]">অ্যাকাউন্ট থাকলে ঠিকানা অটো-ফিল ও ভাউচার পাবেন।</span>
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="font-bold text-[#0D3B26] hover:underline shrink-0"
                  >
                    লগইন / রেজিস্টার
                  </button>
                </div>
              )
            )}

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
                <span className="font-semibold text-[#52665C]">ডেলিভারি মোবাইল নম্বর *</span>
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
              {customerAccount && (
                <label className="flex items-center gap-2 text-[11px] text-[#374151] pt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsNewAddress}
                    onChange={(e) => setSaveAsNewAddress(e.target.checked)}
                    className="accent-[#0D3B26]"
                  />
                  <span>এই ঠিকানাটি আমার প্রোফাইলে নতুন সেভড ঠিকানা হিসেবে রাখুন (Default ঠিকানা পরিবর্তন হবে না)</span>
                </label>
              )}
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

            {/* Payment Method Selection */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-[#0F1F17] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#0D3B26]" />
                <span>পেমেন্ট পদ্ধতি নির্বাচন করুন</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {enabledMethods.map((m) => {
                  const cfg = paymentSettings[m];
                  const active = paymentMethod === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        active
                          ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                          : 'bg-white text-[#0F1F17] border-[#CBD5E1] hover:border-[#0D3B26]/50'
                      }`}
                    >
                      <div className="font-bold truncate">{cfg.labelBn || METHOD_LABELS_BN[m]}</div>
                      {cfg.discountValue > 0 && (
                        <div className={`text-[10px] mt-0.5 ${active ? 'text-[#F2D779]' : 'text-[#15803D]'}`}>
                          ছাড়: {cfg.discountType === 'percent' ? `${cfg.discountValue}%` : formatBDT(cfg.discountValue)}
                        </div>
                      )}
                      {cfg.additionalCharge > 0 && (
                        <div className={`text-[10px] mt-0.5 ${active ? 'text-amber-200' : 'text-amber-700'}`}>
                          অতিরিক্ত চার্জ +{formatBDT(cfg.additionalCharge)}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {paymentMethod !== 'cod' && activeMethodCfg && (
                <div className="rounded-2xl bg-amber-50/70 border border-amber-200 p-3.5 space-y-2.5 text-xs">
                  {activeMethodCfg.accountNumber && (
                    <div className="flex items-center justify-between gap-2 bg-white rounded-xl border border-amber-200 px-3 py-2">
                      <span className="text-[#52665C]">পেমেন্ট নম্বর:</span>
                      <span className="font-mono-num font-bold text-[#0D3B26] text-sm">
                        {activeMethodCfg.accountNumber}
                      </span>
                    </div>
                  )}
                  {activeMethodCfg.instructions && (
                    <p className="text-[11px] text-amber-950 leading-relaxed">
                      {activeMethodCfg.instructions}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentAdvanceMode('delivery_only')}
                      className={`min-h-[36px] rounded-xl border px-2 text-[11px] font-bold ${
                        paymentAdvanceMode === 'delivery_only'
                          ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                          : 'bg-white text-[#0F1F17] border-amber-300'
                      }`}
                    >
                      শুধু ডেলিভারি চার্জ ({formatBDT(selectedDelivery.charge)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentAdvanceMode('full')}
                      className={`min-h-[36px] rounded-xl border px-2 text-[11px] font-bold ${
                        paymentAdvanceMode === 'full'
                          ? 'bg-[#0D3B26] text-white border-[#0D3B26]'
                          : 'bg-white text-[#0F1F17] border-amber-300'
                      }`}
                    >
                      সম্পূর্ণ অগ্রিম
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={paymentSenderNumber}
                      onChange={(e) => setPaymentSenderNumber(e.target.value)}
                      placeholder="যেই নম্বর থেকে পাঠিয়েছেন *"
                      className="min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs font-mono-num"
                    />
                    <input
                      type="text"
                      required
                      value={paymentTransactionId}
                      onChange={(e) => setPaymentTransactionId(e.target.value)}
                      placeholder="Transaction ID (TrxID) *"
                      className="min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs font-mono-num uppercase"
                    />
                  </div>
                  <p className="text-[10.5px] text-amber-900">
                    মালিক TrxID যাচাই করার আগ পর্যন্ত পেমেন্ট স্ট্যাটাস পেন্ডিং থাকবে (স্বয়ংক্রিয়ভাবে Paid হবে না)।
                  </p>
                </div>
              )}
            </div>

            {/* Promo Code / Voucher */}
            <div className="rounded-2xl bg-[#FAFBFB] border border-[#E2E8E4] p-3 space-y-2 text-xs">
              <div className="font-bold text-[#0F1F17] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#0D3B26]" />
                <span>প্রোমো কোড / ভাউচার (ঐচ্ছিক)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  placeholder="ভাউচার কোড লিখুন..."
                  className="flex-1 min-h-[38px] rounded-xl border border-[#CBD5E1] bg-white px-3 text-xs font-mono-num uppercase"
                />
                <button
                  type="button"
                  onClick={handleApplyVoucher}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0D3B26] text-white text-xs font-bold hover:bg-[#145335]"
                >
                  প্রয়োগ
                </button>
              </div>
              {voucherError && (
                <p className="text-[11px] font-semibold text-rose-700">{voucherError}</p>
              )}
              {appliedVoucher && !voucherError && (
                <div className="flex items-center justify-between text-[11px] text-[#15803D] font-semibold">
                  <span>ভাউচার "{appliedVoucher.code}" প্রয়োগ করা হয়েছে!</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedVoucher(null);
                      setVoucherInput('');
                    }}
                    className="text-rose-700 hover:underline"
                  >
                    সরান
                  </button>
                </div>
              )}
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

            {/* Live Price Breakdown */}
            <div className="rounded-2xl bg-[#FFFDF7] border border-[#E5C158]/60 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5C158]/30">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#0D3B26]">
                  <ShieldCheck className="w-4 h-4 text-[#C9A227]" />
                  <span>মূল্য বিবরণী</span>
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#0D3B26] text-white text-[10.5px] font-bold">
                  {METHOD_LABELS_BN[paymentMethod]}
                </span>
              </div>
              <div className="flex justify-between text-[#52665C]">
                <span>আসল পণ্যের মূল্য ({formatBDT(baseUnitPrice)} × {quantity})</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">
                  {formatBDT(breakdown.originalSubtotal)}
                </span>
              </div>
              {breakdown.scheduledDiscountTotal > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>সিডিউলড প্রোডাক্ট ডিসকাউন্ট</span>
                  <span className="font-mono-num font-semibold">
                    − {formatBDT(breakdown.scheduledDiscountTotal)}
                  </span>
                </div>
              )}
              {breakdown.paymentDiscount > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>পেমেন্ট মেথড ডিসকাউন্ট</span>
                  <span className="font-mono-num font-semibold">
                    − {formatBDT(breakdown.paymentDiscount)}
                  </span>
                </div>
              )}
              {breakdown.voucherDiscount > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>ভাউচার ছাড় ({appliedVoucher?.code})</span>
                  <span className="font-mono-num font-semibold">
                    − {formatBDT(breakdown.voucherDiscount)}
                  </span>
                </div>
              )}
              {breakdown.paymentAdditionalCharge > 0 && (
                <div className="flex justify-between text-amber-800">
                  <span>অতিরিক্ত পেমেন্ট চার্জ</span>
                  <span className="font-mono-num font-semibold">
                    + {formatBDT(breakdown.paymentAdditionalCharge)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#52665C]">
                <span>ডেলিভারি চার্জ ({selectedDelivery.labelBn})</span>
                <span className="font-mono-num font-semibold text-[#0F1F17]">
                  {formatBDT(breakdown.deliveryCharge)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-[#E5C158]/40 text-sm">
                <span className="font-bold text-[#0F1F17]">সর্বমোট প্রদেয়</span>
                <span className="font-mono-num font-bold text-[#0D3B26] text-base">
                  {formatBDT(breakdown.grandTotal)}
                </span>
              </div>
              {paymentMethod !== 'cod' && (
                <div className="pt-1.5 border-t border-dashed border-[#E5C158]/40 space-y-1 text-[11px]">
                  <div className="flex justify-between text-[#0D3B26] font-bold">
                    <span>এখন অগ্রিম পাঠাবেন</span>
                    <span className="font-mono-num">{formatBDT(breakdown.payableAdvanceAmount)}</span>
                  </div>
                  <div className="flex justify-between text-[#52665C]">
                    <span>ডেলিভারির সময় বাকি</span>
                    <span className="font-mono-num">{formatBDT(breakdown.dueOnDeliveryAmount)}</span>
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
              disabled={submitting || !product.inStock || variantInvalid}
              className="w-full min-h-[48px] rounded-xl bg-[#0D3B26] hover:bg-[#145335] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <ShoppingBag className="w-4 h-4 text-[#E5C158]" />
              <span>
                {submitting
                  ? 'অর্ডার কনফার্ম হচ্ছে...'
                  : !product.inStock
                    ? 'স্টক শেষ'
                    : `অর্ডার কনফার্ম করুন · ${formatBDT(breakdown.grandTotal)}`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

