import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
} from 'lucide-react';
import type {
  CartItem,
  CustomerProduct,
  CustomerProfile,
  CustomerSession,
  OrderRequest,
  QuantityDeliveryConfig,
  QuantityDeliveryRule,
} from '../types/business';
import { formatOrderSubmissionError, submitCartOrderRequest } from '../firebase/orderStore';
import {
  computeCartSelectionSummary,
  resolveCartItems,
} from '../utils/cart';
import {
  calculateQuantityDeliveryCharge,
  formatRuleRangeBn,
} from '../utils/deliveryQuantityRules';
import { formatBDT } from '../utils/money';
import { BD_DISTRICTS } from '../utils/orders';
import { parseCustomerMobileNumber } from '../utils/security';

interface CartPageProps {
  cartItems: CartItem[];
  products: CustomerProduct[];
  quantityRules: QuantityDeliveryRule[];
  quantityConfig: QuantityDeliveryConfig;
  customerSession: CustomerSession;
  customerProfile: CustomerProfile | null;
  loadingCart: boolean;
  onBackToShop: () => void;
  onViewOrders: () => void;
  onRequireLogin: () => void;
  onUpdateQuantity: (itemId: string, nextQty: number) => Promise<void> | void;
  onToggleSelected: (itemId: string, selected: boolean) => Promise<void> | void;
  onSetAllSelected: (itemIds: string[], selected: boolean) => Promise<void> | void;
  onRemoveItem: (itemId: string) => Promise<void> | void;
  onRemoveOrderedItems: (itemIds: string[]) => Promise<void> | void;
}

export const CartPage: React.FC<CartPageProps> = ({
  cartItems,
  products,
  quantityRules,
  quantityConfig,
  customerSession,
  customerProfile,
  loadingCart,
  onBackToShop,
  onViewOrders,
  onRequireLogin,
  onUpdateQuantity,
  onToggleSelected,
  onSetAllSelected,
  onRemoveItem,
  onRemoveOrderedItems,
}) => {
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [customerName, setCustomerName] = useState<string>(
    customerProfile?.name || ''
  );
  const [customerPhone, setCustomerPhone] = useState(
    customerProfile?.phone || (customerSession.isGuest ? '' : customerSession.phone) || ''
  );
  const [district, setDistrict] = useState(customerProfile?.district || 'ঢাকা');
  const [upazila, setUpazila] = useState(customerProfile?.upazila || '');
  const [villageArea, setVillageArea] = useState(customerProfile?.villageArea || '');
  const [fullAddress, setFullAddress] = useState(customerProfile?.fullAddress || '');
  const [customerNote, setCustomerNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<OrderRequest | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const submittingRef = useRef(false);

  // Sync profile fields cleanly when profile loads/changes
  useEffect(() => {
    if (customerProfile) {
      setCustomerName((prev: string) => prev || customerProfile.name || '');
      setCustomerPhone((prev: string) => prev || customerProfile.phone || '');
      setDistrict((prev: string) => prev || customerProfile.district || 'ঢাকা');
      setUpazila((prev: string) => prev || customerProfile.upazila || '');
      setVillageArea((prev: string) => prev || customerProfile.villageArea || '');
      setFullAddress((prev: string) => prev || customerProfile.fullAddress || '');
    } else if (!customerSession.isGuest && customerSession.phone) {
      setCustomerPhone((prev: string) => prev || customerSession.phone);
    }
  }, [customerProfile, customerSession]);

  const resolvedItems = useMemo(
    () => resolveCartItems(cartItems, products),
    [cartItems, products]
  );

  const summary = useMemo(
    () => computeCartSelectionSummary(resolvedItems),
    [resolvedItems]
  );

  const deliveryCalc = useMemo(
    () =>
      calculateQuantityDeliveryCharge({
        selectedQuantity: summary.selectedQuantity,
        rules: quantityRules,
        config: quantityConfig,
      }),
    [summary.selectedQuantity, quantityRules, quantityConfig]
  );

  const grandTotal = useMemo(
    () => summary.productSubtotal + deliveryCalc.charge,
    [summary.productSubtotal, deliveryCalc.charge]
  );

  const activeRules = useMemo(
    () => quantityRules.filter((r) => r.active),
    [quantityRules]
  );

  const availableItemIds = useMemo(
    () => resolvedItems.filter((r) => r.isAvailable).map((r) => r.item.id),
    [resolvedItems]
  );

  const handleToggleAll = () => {
    if (availableItemIds.length === 0) return;
    onSetAllSelected(availableItemIds, !summary.allSelected);
  };

  const handleStartOrder = () => {
    setError('');
    if (summary.selectedItems.length === 0) {
      setError('অর্ডার করতে কমপক্ষে একটি পণ্য সিলেক্ট করুন।');
      return;
    }
    setShowCheckoutForm(true);
    setTimeout(() => {
      const el = document.getElementById('cart-checkout-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (summary.selectedItems.length === 0) {
      setError('অর্ডার করতে কমপক্ষে একটি পণ্য সিলেক্ট করুন।');
      return;
    }

    const parsedPhone = parseCustomerMobileNumber(
      customerPhone || (customerSession.isGuest ? '' : customerSession.phone)
    );
    if (!parsedPhone.valid) {
      setError(parsedPhone.error || 'সঠিক ১১ সংখ্যার মোবাইল নম্বর লিখুন।');
      return;
    }
    if (!customerName.trim()) {
      setError('আপনার পূর্ণ নাম লিখুন।');
      return;
    }
    if (!district.trim()) {
      setError('জেলা নির্বাচন করুন।');
      return;
    }
    if (!upazila.trim()) {
      setError('উপজেলা / থানা লিখুন।');
      return;
    }
    if (!villageArea.trim()) {
      setError('গ্রাম / এলাকা লিখুন।');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const orderedIds = summary.selectedItems.map((entry) => entry.item.id);
      const orderItems = summary.selectedItems
        .filter((entry): entry is typeof entry & { product: CustomerProduct } => Boolean(entry.product))
        .map((entry) => ({
          product: entry.product,
          selectedSize: entry.displaySize,
          selectedColor: entry.displayColor,
          quantity: entry.item.quantity,
        }));

      const createdRequest = await submitCartOrderRequest({
        items: orderItems,
        customerName: customerName.trim(),
        customerPhone: parsedPhone.normalized,
        sessionPhone: customerSession.isGuest ? parsedPhone.normalized : customerSession.phone,
        district: district.trim(),
        upazila: upazila.trim(),
        villageArea: villageArea.trim(),
        fullAddress: fullAddress.trim(),
        customerNote: customerNote.trim(),
        quantityRules,
        quantityConfig,
      });

      // Remove ONLY the ordered items from the cart — unselected items remain preserved!
      await onRemoveOrderedItems(orderedIds);
      setSubmittedOrder(createdRequest);
      setShowCheckoutForm(false);
      setCustomerNote('');
    } catch (err) {
      setError(
        formatOrderSubmissionError(err, 'অর্ডার জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Order Confirmation Success View
  if (submittedOrder) {
    const remainingCount = cartItems.length;
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-5">
        <div className="bg-[#1C1C1C] rounded-3xl border border-[#332A1D] p-6 sm:p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#278A57]/15 text-[#D6B36A] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-extrabold text-[#F5F0E6]">
              অর্ডার রিকোয়েস্ট সফলভাবে জমা হয়েছে!
            </h2>
            <p className="text-sm text-[#B9B3A7]">
              রিকোয়েস্ট আইডি:{' '}
              <span className="font-extrabold text-[#D6B36A] tabular-nums">
                {submittedOrder.requestId}
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-[#332A1D] bg-[#111111] p-4 text-left space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#B9B3A7]">মোট নির্বাচিত পণ্য</span>
              <span className="font-bold text-[#F5F0E6] tabular-nums">
                {submittedOrder.cartItems?.length ?? 1}টি আইটেম ({submittedOrder.totalItemQuantity ?? submittedOrder.quantity}টি পিস)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#B9B3A7]">পণ্যের মোট মূল্য</span>
              <span className="font-bold text-[#F5F0E6] tabular-nums">
                {formatBDT(submittedOrder.subtotal ?? submittedOrder.adminFinalPrice)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#B9B3A7]">ডেলিভারি চার্জ</span>
              <span className="font-bold text-[#D6B36A] tabular-nums">
                {formatBDT(submittedOrder.deliveryCharge)}
              </span>
            </div>
            <div className="pt-2 border-t border-[#332A1D] flex justify-between text-sm">
              <span className="font-bold text-[#F5F0E6]">সর্বমোট</span>
              <span className="font-extrabold text-[#D6B36A] tabular-nums">
                {formatBDT(submittedOrder.finalTotal)}
              </span>
            </div>
          </div>

          {remainingCount > 0 && (
            <p className="text-xs font-semibold text-[#D6B36A] bg-[#278A57]/15 border border-[#B6D7C2] rounded-xl px-3.5 py-2">
              আপনার আনসিলেক্ট করা {remainingCount}টি পণ্য কার্টে নিরাপদে সংরক্ষিত আছে।
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            {!customerSession.isGuest ? (
              <button
                type="button"
                onClick={() => {
                  setSubmittedOrder(null);
                  onViewOrders();
                }}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#1C1812] hover:bg-[#111111] text-white text-sm font-bold transition"
              >
                আমার অর্ডার দেখুন
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSubmittedOrder(null);
                  onRequireLogin();
                }}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#1C1812] hover:bg-[#111111] text-white text-sm font-bold transition"
              >
                অর্ডার ট্র্যাক করতে লগইন করুন
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubmittedOrder(null)}
              className="flex-1 min-h-[46px] rounded-2xl border border-[#332A1D] bg-[#1C1C1C] hover:bg-[#242424] text-[#F5F0E6] text-sm font-bold transition"
            >
              {remainingCount > 0 ? 'কার্টে ফিরে যান' : 'শপিং চালিয়ে যান'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToShop}
            className="w-10 h-10 rounded-full border border-[#332A1D] bg-[#1C1C1C] hover:border-[#D6B36A] text-[#F5F0E6] flex items-center justify-center transition"
            aria-label="শপে ফিরে যান"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#F5F0E6] flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-[#D6B36A]" />
              <span>শপিং কার্ট</span>
            </h1>
            <p className="text-xs text-[#B9B3A7] tabular-nums">
              মোট {summary.totalCartItems}টি আইটেম ({summary.totalCartQuantity}টি পণ্য)
              {summary.selectedCount > 0 && ` · নির্বাচিত ${summary.selectedQuantity}টি পণ্য`}
            </p>
          </div>
        </div>

        {customerSession.isGuest && cartItems.length > 0 && (
          <button
            type="button"
            onClick={onRequireLogin}
            className="text-xs font-bold text-[#D6B36A] bg-[#278A57]/15 border border-[#B6D7C2] rounded-xl px-3.5 min-h-[38px] hover:bg-[#d8eee0] transition"
          >
            অন্য ডিভাইসে কার্ট সিঙ্ক করতে লগইন করুন
          </button>
        )}
      </div>

      {/* Empty State */}
      {loadingCart && cartItems.length === 0 ? (
        <div className="bg-[#1C1C1C] rounded-3xl border border-[#332A1D] p-12 text-center">
          <p className="text-sm font-semibold text-[#B9B3A7]">কার্ট লোড হচ্ছে...</p>
        </div>
      ) : resolvedItems.length === 0 ? (
        <div className="bg-[#1C1C1C] rounded-3xl border border-[#332A1D] p-10 sm:p-14 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#181818] text-[#D6B36A] mx-auto flex items-center justify-center">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-[#F5F0E6]">
              আপনার শপিং কার্ট খালি
            </h2>
            <p className="text-sm text-[#B9B3A7] max-w-sm mx-auto">
              পছন্দের পণ্যগুলোর কার্ট আইকনে ক্লিক করে এখানে যুক্ত করুন এবং একসাথে নির্বাচিত পণ্য অর্ডার করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-2xl bg-[#1C1812] hover:bg-[#111111] text-white text-sm font-bold transition"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>পণ্য দেখুন</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Selection Bar + Cart Item Cards */}
          <div className="lg:col-span-8 space-y-3">
            {/* Select All / Deselect All Bar */}
            <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleAll}
                className="inline-flex items-center gap-2.5 text-sm font-bold text-[#F5F0E6]"
              >
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                    summary.allSelected
                      ? 'bg-[#1C1812] border-[#D6B36A] text-white'
                      : summary.someSelected
                        ? 'bg-[#D6B36A]/15 border-[#D6B36A] text-[#D6B36A]'
                        : 'bg-[#1C1C1C] border-[#4A3A24]'
                  }`}
                >
                  {(summary.allSelected || summary.someSelected) && (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  )}
                </span>
                <span>
                  {summary.allSelected ? 'সব আনসিলেক্ট করুন' : 'সব সিলেক্ট করুন'}
                </span>
              </button>

              <span className="text-xs font-semibold text-[#B9B3A7] tabular-nums">
                নির্বাচিত: <strong className="text-[#D6B36A]">{summary.selectedCount}</strong> / {availableItemIds.length} আইটেম ({summary.selectedQuantity}টি পিস)
              </span>
            </div>

            {/* Items */}
            {resolvedItems.map((entry) => {
              const { item, product, isAvailable, hasFixedPrice, unitPrice, lineTotal, displaySize, displayColor } = entry;
              const isSelected = item.selected && isAvailable;
              const variantText = [
                displaySize ? `সাইজ: ${displaySize}` : '',
                displayColor ? `রঙ: ${displayColor}` : '',
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-2xl border p-3.5 sm:p-4 transition ${
                    !isAvailable
                      ? 'border-dashed border-[#D64545]/45 bg-[#D64545]/15 opacity-80'
                      : isSelected
                        ? 'border-[#D6B36A]/50 ring-1 ring-[#D6B36A]/15'
                        : 'border-[#332A1D]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Selection Checkbox */}
                    <button
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => onToggleSelected(item.id, !item.selected)}
                      className={`mt-1 w-6 h-6 rounded-lg border shrink-0 flex items-center justify-center transition ${
                        !isAvailable
                          ? 'border-[#4A3A24] bg-[#E8EEEA] cursor-not-allowed'
                          : isSelected
                            ? 'bg-[#1C1812] border-[#D6B36A] text-white'
                            : 'bg-[#1C1C1C] border-[#4A3A24] hover:border-[#D6B36A]'
                      }`}
                      aria-label={isSelected ? 'আনসিলেক্ট করুন' : 'সিলেক্ট করুন'}
                    >
                      {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                    </button>

                    {/* Thumbnail */}
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#181818] border border-[#E5ECE8] shrink-0">
                      {product?.imageDataUrl ? (
                        <img
                          src={product.imageDataUrl}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#B9B3A7]">
                          <Package className="w-7 h-7" />
                        </div>
                      )}
                    </div>

                    {/* Product Info & Controls */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-[#F5F0E6] line-clamp-2 leading-snug">
                            {product?.name || 'পণ্যটি আর উপলব্ধ নেই'}
                          </h3>
                          <p className="text-[11px] font-medium text-[#B9B3A7] mt-0.5 tabular-nums">
                            কোড: {product?.code || item.productId}
                            {variantText && ` · ${variantText}`}
                          </p>
                          {!isAvailable && (
                            <p className="text-[11px] font-bold text-[#F87171] mt-0.5">
                              বর্তমানে স্টক/বিক্রি বন্ধ রয়েছে
                            </p>
                          )}
                        </div>

                        {confirmRemoveId === item.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmRemoveId(null);
                                onRemoveItem(item.id);
                              }}
                              className="min-h-[32px] px-2.5 rounded-lg bg-[#D64545] text-white text-[11px] font-bold"
                            >
                              মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="min-h-[32px] px-2 rounded-lg border border-[#4A3A24] bg-[#1C1C1C] text-[11px] font-semibold text-[#B9B3A7]"
                            >
                              না
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(item.id)}
                            className="w-9 h-9 rounded-xl border border-transparent hover:border-[#D64545]/45 hover:bg-[#D64545]/20 text-[#B9B3A7] hover:text-[#F87171] flex items-center justify-center shrink-0 transition"
                            aria-label="কার্ট থেকে বাদ দিন"
                            title="কার্ট থেকে বাদ দিন"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Price + Quantity Stepper */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div>
                          {hasFixedPrice ? (
                            <div className="flex items-baseline gap-2">
                              <span className="text-sm sm:text-base font-extrabold text-[#D6B36A] tabular-nums">
                                {formatBDT(lineTotal)}
                              </span>
                              {item.quantity > 1 && (
                                <span className="text-[11px] text-[#B9B3A7] tabular-nums">
                                  ({formatBDT(unitPrice)} × {item.quantity})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-[#9A6B06]">
                              দাম আলোচনা সাপেক্ষে
                            </span>
                          )}
                        </div>

                        <div className="flex items-center border border-[#4A3A24] rounded-xl overflow-hidden h-[38px] bg-[#111111]">
                          <button
                            type="button"
                            disabled={item.quantity <= 1 || !isAvailable}
                            onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
                            className="w-9 h-full flex items-center justify-center text-[#F5F0E6] hover:bg-[#278A57]/20 disabled:opacity-40 transition"
                            aria-label="পরিমাণ কমান"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[36px] text-center font-extrabold text-sm tabular-nums text-[#F5F0E6]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={item.quantity >= 100 || !isAvailable}
                            onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                            className="w-9 h-full flex items-center justify-center text-[#F5F0E6] hover:bg-[#278A57]/20 disabled:opacity-40 transition"
                            aria-label="পরিমাণ বাড়ান"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Delivery Rules Reference Strip */}
            {quantityConfig.enabled && activeRules.length > 0 && (
              <div className="bg-[#1C1C1C] rounded-2xl border border-[#332A1D] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#D6B36A]">
                  <Truck className="w-4 h-4" />
                  <span>পরিমাণ-ভিত্তিক ডেলিভারি চার্জ তালিকা</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  {activeRules.map((rule) => {
                    const isMatched = deliveryCalc.matchedRule?.id === rule.id;
                    return (
                      <div
                        key={rule.id}
                        className={`rounded-xl border px-2.5 py-2 text-center transition ${
                          isMatched
                            ? 'border-[#D6B36A] bg-[#1C1812] text-white'
                            : 'border-[#332A1D] bg-[#111111] text-[#F5F0E6]'
                        }`}
                      >
                        <p className={`text-[11px] font-semibold tabular-nums ${isMatched ? 'text-[#E8CC8A]' : 'text-[#B9B3A7]'}`}>
                          {formatRuleRangeBn(rule)}
                        </p>
                        <p className="text-xs font-extrabold tabular-nums mt-0.5">
                          {formatBDT(rule.charge)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Embedded Checkout Form */}
            {showCheckoutForm && summary.selectedCount > 0 && (
              <form
                id="cart-checkout-section"
                onSubmit={handleSubmitOrder}
                className="bg-[#1C1C1C] rounded-3xl border-2 border-[#D6B36A]/25 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-[#F5F0E6]">
                  <MapPin className="w-5 h-5 text-[#D6B36A]" />
                  <h2 className="text-base font-extrabold">
                    ডেলিভারি তথ্য ও অর্ডার নিশ্চিতকরণ
                  </h2>
                </div>

                {error && (
                  <div className="rounded-xl border border-[#D64545]/45 bg-[#D64545]/15 px-3.5 py-2.5 text-xs font-semibold text-[#F87171] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <label className="space-y-1">
                    <span className="font-bold text-[#F5F0E6]">আপনার পূর্ণ নাম *</span>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="যেমন: মোঃ তাসনিম আহমেদ"
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#F5F0E6]">মোবাইল নম্বর *</span>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm tabular-nums focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#F5F0E6]">জেলা *</span>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                    >
                      {BD_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="font-bold text-[#F5F0E6]">উপজেলা / থানা *</span>
                    <input
                      type="text"
                      required
                      value={upazila}
                      onChange={(e) => setUpazila(e.target.value)}
                      placeholder="উপজেলা বা থানার নাম"
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#F5F0E6]">গ্রাম / এলাকা / বাজার *</span>
                    <input
                      type="text"
                      required
                      value={villageArea}
                      onChange={(e) => setVillageArea(e.target.value)}
                      placeholder="গ্রাম, মহল্লা বা এলাকার নাম"
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#F5F0E6]">বিস্তারিত ঠিকানা (ঐচ্ছিক)</span>
                    <input
                      type="text"
                      value={fullAddress}
                      onChange={(e) => setFullAddress(e.target.value)}
                      placeholder="বাড়ি নং, রোড নং, নিকটস্থ ল্যান্ডমার্ক"
                      className="checkout-input w-full min-h-[44px] rounded-xl border border-[#4A3A24] px-3 text-sm focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>

                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#F5F0E6]">অতিরিক্ত নির্দেশনা (ঐচ্ছিক)</span>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={customerNote}
                      onChange={(e) => setCustomerNote(e.target.value)}
                      placeholder="যেমন: বিকেলে ডেলিভারি দিলে ভালো হয়..."
                      className="checkout-input w-full rounded-xl border border-[#4A3A24] px-3 py-2 text-sm focus:outline-none focus:border-[#D6B36A]"
                    />
                  </label>
                </div>

                {/* Selected Items Quick Summary */}
                <div className="rounded-xl bg-[#111111] border border-[#332A1D] p-3 text-xs space-y-1.5">
                  <p className="font-bold text-[#D6B36A]">
                    শুধুমাত্র নির্বাচিত {summary.selectedCount}টি আইটেম ({summary.selectedQuantity}টি পিস) অর্ডারে যুক্ত হবে:
                  </p>
                  {summary.selectedItems.map((entry) => (
                    <div key={entry.item.id} className="flex justify-between gap-2 text-[#F5F0E6]">
                      <span className="truncate">
                        {entry.product?.name}
                        {(entry.displaySize || entry.displayColor) &&
                          ` (${[entry.displaySize, entry.displayColor].filter(Boolean).join(', ')})`}
                        {' × '}
                        {entry.item.quantity}
                      </span>
                      <span className="font-bold tabular-nums shrink-0">
                        {entry.hasFixedPrice ? formatBDT(entry.lineTotal) : 'আলোচনা সাপেক্ষে'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowCheckoutForm(false)}
                    className="sm:w-36 min-h-[48px] rounded-2xl border border-[#4A3A24] bg-[#1C1C1C] text-xs font-bold text-[#B9B3A7]"
                  >
                    পিছনে যান
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 min-h-[48px] rounded-2xl bg-[#1C1812] hover:bg-[#111111] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#E8CC8A]" />
                    <span>
                      {submitting
                        ? 'অর্ডার জমা হচ্ছে...'
                        : `অর্ডার কনফার্ম করুন (${formatBDT(grandTotal)})`}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right Column: Sticky Order Summary */}
          <div className="lg:col-span-4 lg:sticky lg:top-20">
            <div className="bg-[#1C1C1C] rounded-3xl border border-[#332A1D] p-5 space-y-4">
              <h2 className="text-base font-extrabold text-[#F5F0E6]">
                অর্ডার সামারি
              </h2>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between text-[#B9B3A7]">
                  <span>নির্বাচিত আইটেম</span>
                  <span className="font-bold text-[#F5F0E6] tabular-nums">
                    {summary.selectedCount}টি ({summary.selectedQuantity} পিস)
                  </span>
                </div>

                <div className="flex items-center justify-between text-[#B9B3A7]">
                  <span>পণ্যের মোট মূল্য</span>
                  <span className="font-bold text-[#F5F0E6] tabular-nums">
                    {formatBDT(summary.productSubtotal)}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-2 text-[#B9B3A7]">
                  <div>
                    <span className="block">ডেলিভারি চার্জ</span>
                    {summary.selectedQuantity > 0 && (
                      <span className="text-[11px] text-[#D6B36A] font-semibold">
                        {deliveryCalc.labelBn}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-[#D6B36A] tabular-nums shrink-0">
                    {summary.selectedQuantity > 0 ? formatBDT(deliveryCalc.charge) : formatBDT(0)}
                  </span>
                </div>

                {summary.hasNegotiableItem && (
                  <p className="rounded-xl bg-[#D6B36A]/12 border border-[#D6B36A]/40 px-3 py-2 text-[11px] font-semibold text-[#E8CC8A]">
                    নির্বাচিত কিছু পণ্যের দাম আলোচনা সাপেক্ষে। অ্যাডমিন চূড়ান্ত মূল্য নির্ধারণ করে আপনাকে জানাবে।
                  </p>
                )}

                <div className="pt-3 border-t border-[#332A1D] flex items-center justify-between">
                  <span className="text-base font-extrabold text-[#F5F0E6]">
                    সর্বমোট
                  </span>
                  <span className="text-xl font-extrabold text-[#D6B36A] tabular-nums">
                    {formatBDT(summary.selectedQuantity > 0 ? grandTotal : 0)}
                  </span>
                </div>
              </div>

              {error && !showCheckoutForm && (
                <div className="rounded-xl border border-[#D64545]/45 bg-[#D64545]/15 px-3 py-2 text-xs font-semibold text-[#F87171]">
                  {error}
                </div>
              )}

              {!showCheckoutForm && (
                <button
                  type="button"
                  disabled={summary.selectedCount === 0}
                  onClick={handleStartOrder}
                  className="w-full min-h-[48px] rounded-2xl bg-[#1C1812] hover:bg-[#111111] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#E8CC8A]" />
                  <span>অর্ডার কনফার্ম করুন</span>
                </button>
              )}

              <p className="text-[11px] text-[#B9B3A7] text-center leading-relaxed">
                শুধুমাত্র টিক চিহ্ন দেওয়া পণ্যগুলো অর্ডারে যাবে। বাকি পণ্য কার্টে সংরক্ষিত থাকবে।
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
