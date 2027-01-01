import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Package, User } from 'lucide-react';
import { PaymentBrandMark } from './PaymentBrandMark';
import { OrderJourneyTracker } from './OrderJourneyTracker';
import type {
  CustomerOrder,
  CustomerProfile,
  ManualPaymentBrandKey,
  ManualPaymentStatus,
  OrderBenefitType,
  OrderPaymentMethodKey,
  OrderPaymentPlan,
  OrderRequestStatus,
} from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT, mulMoney } from '../utils/money';
import {
  MANUAL_PAYMENT_STATUS_META,
  resolveManualPaymentBrandKey,
} from '../utils/paymentSettings';

export interface ConfirmedOrderSuccessData {
  orderId: string;
  orderNumber: string;
  productId: string;
  productName: string;
  productImageDataUrl: string;
  selectedSize?: string;
  selectedColor?: string;
  quantity: number;
  unitPrice: number;
  deliveryCharge: number;
  otherCharges?: number;
  discount: number;
  finalTotal: number;
  status: OrderRequestStatus;
  updatedAt?: string;
  paymentMethod?: OrderPaymentMethodKey;
  manualPaymentMethodId?: string;
  manualPaymentMethodName?: string;
  manualPaymentAccountNumber?: string;
  manualPaymentTrxId?: string;
  manualPaymentStatus?: ManualPaymentStatus;
  paymentPlan?: OrderPaymentPlan;
  advancePayAmount?: number;
  appliedCode?: string;
  appliedBenefitType?: OrderBenefitType;
  appliedDiscountAmount?: number;
  paymentDiscountAmount?: number;
  codExtraCharge?: number;
}

interface OrderConfirmationSuccessPageProps {
  order: ConfirmedOrderSuccessData;
  liveOrder?: CustomerOrder | null;
  fallbackImageUrl?: string;
  shopName: string;
  brandLogoSrc: string;
  customerProfile?: CustomerProfile | null;
  onOpenProfile: () => void;
  onGoToMyOrders: () => void;
  onGoHome: () => void;
}

export const OrderConfirmationSuccessPage: React.FC<OrderConfirmationSuccessPageProps> = ({
  order,
  liveOrder = null,
  fallbackImageUrl = '',
  shopName,
  brandLogoSrc,
  customerProfile = null,
  onOpenProfile,
  onGoToMyOrders,
  onGoHome,
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [order.orderId, order.orderNumber]);

  const resolvedOrderNumber = liveOrder?.orderNumber || order.orderNumber;
  const resolvedProductName = liveOrder?.productName || order.productName;
  const resolvedSize = liveOrder?.selectedSize ?? order.selectedSize ?? '';
  const resolvedColor = liveOrder?.selectedColor ?? order.selectedColor ?? '';
  const resolvedQuantity = liveOrder?.quantity ?? order.quantity;
  const resolvedUnitPrice =
    liveOrder && liveOrder.adminFinalPrice > 0 ? liveOrder.adminFinalPrice : order.unitPrice;
  const resolvedDelivery = liveOrder?.deliveryCharge ?? order.deliveryCharge;
  const resolvedOtherCharges = liveOrder?.otherCharges ?? order.otherCharges ?? 0;
  const resolvedCodExtra = liveOrder?.codExtraCharge ?? order.codExtraCharge ?? 0;
  const resolvedDiscount = liveOrder?.discount ?? order.discount;
  const resolvedAppliedCode = liveOrder?.appliedCode ?? order.appliedCode ?? '';
  const resolvedBenefitType = liveOrder?.appliedBenefitType ?? order.appliedBenefitType ?? 'none';
  const resolvedBenefitDiscount = liveOrder?.appliedDiscountAmount ?? order.appliedDiscountAmount ?? 0;
  const resolvedPaymentDiscount = liveOrder?.paymentDiscountAmount ?? order.paymentDiscountAmount ?? 0;
  const resolvedPaymentPlan = liveOrder?.paymentPlan ?? order.paymentPlan ?? 'cod';
  const resolvedAdvancePay = liveOrder?.advancePayAmount ?? order.advancePayAmount ?? 0;
  const itemSubtotal = mulMoney(resolvedQuantity, resolvedUnitPrice);
  const resolvedTotal =
    liveOrder && liveOrder.finalTotal > 0 ? liveOrder.finalTotal : order.finalTotal;
  const resolvedStatus: OrderRequestStatus = liveOrder?.status || order.status || 'CONFIRMED';
  const resolvedUpdatedAt = liveOrder?.updatedAt || order.updatedAt || '';
  const updatedAtLabel = resolvedUpdatedAt ? formatBanglaTimestamp(resolvedUpdatedAt) : undefined;
  const resolvedPaymentMethod = liveOrder?.paymentMethod ?? order.paymentMethod ?? 'cod';
  const resolvedManualMethodName =
    liveOrder?.manualPaymentMethodName ?? order.manualPaymentMethodName ?? '';
  const resolvedManualAccount =
    liveOrder?.manualPaymentAccountNumber ?? order.manualPaymentAccountNumber ?? '';
  const resolvedManualTrxId =
    liveOrder?.manualPaymentTrxId ?? order.manualPaymentTrxId ?? '';
  const resolvedManualStatus: ManualPaymentStatus =
    liveOrder?.manualPaymentStatus ?? order.manualPaymentStatus ?? 'none';
  const isManualMfs = resolvedManualStatus !== 'none' || ['bkash', 'nagad', 'rocket', 'manual'].includes(resolvedPaymentMethod);
  const brandKey: ManualPaymentBrandKey = resolveManualPaymentBrandKey(
    resolvedPaymentMethod,
    liveOrder?.manualPaymentMethodId ?? order.manualPaymentMethodId,
    resolvedManualMethodName
  );

  const rawImage =
    liveOrder?.productImageDataUrl || order.productImageDataUrl || fallbackImageUrl || '';
  const showImage = Boolean(rawImage) && !imageFailed;

  const variantParts = [
    resolvedSize ? `সাইজ: ${resolvedSize}` : '',
    resolvedColor ? `রঙ: ${resolvedColor}` : '',
  ].filter(Boolean);

  return (
    <div className="min-h-dvh bg-[var(--theme-bg)] text-[var(--theme-heading)] flex flex-col">
      {/* Minimal Luxury Top Bar: BAPARI SHOP Logo + Profile Icon */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[var(--theme-bg-disabled)] pt-safe">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 min-w-0 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-btn-secondary)] rounded-xl"
            aria-label={`${shopName} হোমে ফিরে যান`}
          >
            <div className="w-9 h-9 rounded-xl bg-white border border-[var(--theme-border)] p-1 flex items-center justify-center shrink-0 transition group-hover:border-[var(--theme-btn-secondary)]/40">
              <img
                src={brandLogoSrc}
                alt={shopName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain pointer-events-none"
              />
            </div>
            <span className="font-display text-sm sm:text-base font-bold tracking-wide text-[var(--theme-heading)] whitespace-nowrap truncate">
              {shopName}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="আমার প্রোফাইল (Me)"
            title={customerProfile ? `প্রোফাইল: ${customerProfile.name}` : 'প্রোফাইল (Me)'}
            className={`min-h-[40px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-btn-secondary)] ${
              customerProfile
                ? 'bg-[var(--theme-footer-bg)] border-[var(--theme-header-border)] text-white hover:bg-[var(--theme-btn-secondary-hover)]'
                : 'bg-[var(--theme-bg-soft)] border-[var(--theme-border)] text-[var(--theme-heading)] hover:border-[var(--theme-btn-secondary)]'
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline max-w-[90px] truncate">
              {customerProfile ? customerProfile.name.split(' ')[0] : 'Me'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Minimal Luxury Confirmation Canvas */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-7 sm:py-12">
        <div className="bg-white rounded-3xl border border-[var(--theme-border)] shadow-[0_20px_56px_rgba(32,37,34,0.06)] overflow-hidden">
          {/* Thin Emerald Top Accent Hairline */}
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-r from-[var(--theme-btn-primary)] via-[var(--theme-btn-secondary)] to-[var(--theme-btn-secondary)]"
          />

          <div className="px-5 sm:px-9 py-8 sm:py-10 space-y-7 sm:space-y-8">
            {/* Hero Success Check + Headline */}
            <div className="text-center space-y-4">
              <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] shadow-[0_0_32px_rgba(22,101,52,0.16)]"
                />
                <div className="relative w-14 h-14 rounded-full bg-[var(--theme-btn-primary)] text-white flex items-center justify-center shadow-[0_8px_20px_rgba(32,37,34,0.24)]">
                  <Check className="w-7 h-7 stroke-[2.75]" />
                </div>
              </div>

              <div className="space-y-1.5">
                <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[var(--theme-heading)] leading-tight">
                  অর্ডার সফল হয়েছে!
                </h1>
                <p className="text-sm sm:text-[15px] text-[var(--theme-text-secondary)]">
                  আপনার কেনাকাটার জন্য ধন্যবাদ।
                </p>
              </div>

              {/* Prominent Order Number */}
              <div className="mx-auto max-w-xs sm:max-w-sm rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] px-5 py-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--theme-text-secondary)]">
                  অর্ডার নম্বর
                </div>
                <div className="mt-1 font-mono-num text-xl sm:text-2xl font-bold tracking-[0.06em] text-[var(--theme-heading)] tabular-nums break-all">
                  {resolvedOrderNumber}
                </div>
              </div>
            </div>

            {/* Subtle Divider */}
            <div className="border-t border-[var(--theme-bg-hover)]" />

            {/* Order Item Details */}
            <section aria-label="Order Item" className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--theme-text-secondary)]">
                  Order Item
                </h2>
                <span className="text-[11px] font-medium text-[var(--theme-text-secondary)]">
                  পরিমাণ: <span className="font-mono-num font-bold text-[var(--theme-heading)]">{resolvedQuantity}</span>
                </span>
              </div>

              <div className="flex items-center gap-4 p-3.5 sm:p-4 rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-bg-disabled)]">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-white border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                  {showImage ? (
                    <img
                      src={rawImage}
                      alt={resolvedProductName}
                      referrerPolicy="no-referrer"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-8 h-8 text-[var(--theme-sidebar-text-muted)]" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-sm sm:text-base font-bold text-[var(--theme-heading)] leading-snug line-clamp-2">
                    {resolvedProductName}
                  </div>
                  {variantParts.length > 0 && (
                    <div className="text-xs text-[var(--theme-text-secondary)]">
                      {variantParts.join(' · ')}
                    </div>
                  )}
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                    <span className="text-xs text-[var(--theme-text-secondary)] font-mono-num tabular-nums">
                      {resolvedQuantity} × {formatBDT(resolvedUnitPrice)}
                    </span>
                    <span className="font-mono-num text-sm sm:text-base font-bold text-[var(--theme-heading)] tabular-nums">
                      {formatBDT(itemSubtotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Clean Minimal Total Amount Summary */}
              <div className="pt-2 space-y-2 text-xs sm:text-sm">
                <div className="flex items-center justify-between text-[var(--theme-text-secondary)]">
                  <span>পণ্যের মূল্য</span>
                  <span className="font-mono-num font-medium text-[var(--theme-heading)] tabular-nums">
                    {formatBDT(itemSubtotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[var(--theme-text-secondary)]">
                  <span>ডেলিভারি চার্জ</span>
                  <span className="font-mono-num font-medium text-[var(--theme-heading)] tabular-nums">
                    {formatBDT(resolvedDelivery)}
                  </span>
                </div>
                {resolvedOtherCharges > 0 && (
                  <div className="flex items-center justify-between text-[var(--theme-text-secondary)]">
                    <span>অন্যান্য চার্জ</span>
                    <span className="font-mono-num font-medium text-[var(--theme-heading)] tabular-nums">
                      {formatBDT(resolvedOtherCharges)}
                    </span>
                  </div>
                )}
                {resolvedCodExtra > 0 && (
                  <div className="flex items-center justify-between text-amber-800">
                    <span>COD অতিরিক্ত চার্জ</span>
                    <span className="font-mono-num font-medium tabular-nums">
                      +{formatBDT(resolvedCodExtra)}
                    </span>
                  </div>
                )}
                {resolvedBenefitDiscount > 0 && resolvedAppliedCode ? (
                  <div className="flex items-center justify-between text-[var(--theme-heading)]">
                    <span>
                      {resolvedBenefitType === 'voucher' ? 'ভাউচার ছাড়' : 'প্রোমো ছাড়'} ({resolvedAppliedCode})
                    </span>
                    <span className="font-mono-num font-semibold tabular-nums">
                      -{formatBDT(resolvedBenefitDiscount)}
                    </span>
                  </div>
                ) : (
                  resolvedDiscount > 0 && resolvedPaymentDiscount === 0 && (
                    <div className="flex items-center justify-between text-[var(--theme-heading)]">
                      <span>ছাড়</span>
                      <span className="font-mono-num font-semibold tabular-nums">
                        -{formatBDT(resolvedDiscount)}
                      </span>
                    </div>
                  )
                )}
                {resolvedPaymentDiscount > 0 && (
                  <div className="flex items-center justify-between text-[var(--theme-heading)]">
                    <span>অগ্রিম পেমেন্ট ছাড়</span>
                    <span className="font-mono-num font-semibold tabular-nums">
                      -{formatBDT(resolvedPaymentDiscount)}
                    </span>
                  </div>
                )}

                <div className="pt-3 mt-1 border-t border-[var(--theme-bg-disabled)] flex items-baseline justify-between gap-3">
                  <div>
                    <div className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
                      Total Amount
                    </div>
                    <div className="text-[11px] text-[var(--theme-text-secondary)]">মোট প্রদেয় মূল্য</div>
                  </div>
                  <div className="font-mono-num text-xl sm:text-2xl font-bold text-[var(--theme-heading)] tabular-nums">
                    {formatBDT(resolvedTotal)}
                  </div>
                </div>
                {resolvedPaymentPlan === 'delivery_advance' && resolvedAdvancePay > 0 && (
                  <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ অগ্রিম পাঠানো হয়েছে</span>
                    <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                      {formatBDT(resolvedAdvancePay)}
                    </span>
                  </div>
                )}

                {/* Live Payment Method & Verification Status */}
                <div className="pt-3 mt-2 border-t border-[var(--theme-bg-hover)] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <PaymentBrandMark
                      brandKey={isManualMfs ? brandKey : 'cod'}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--theme-heading)] truncate">
                        {isManualMfs
                          ? resolvedManualMethodName || resolvedPaymentMethod.toUpperCase()
                          : 'Cash on Delivery'}
                      </div>
                      {isManualMfs && resolvedManualAccount && (
                        <div className="text-[11px] font-mono-num text-[var(--theme-text-secondary)] truncate">
                          {resolvedManualAccount}
                        </div>
                      )}
                      {isManualMfs && resolvedManualTrxId && (
                        <div className="text-[11px] font-mono-num font-bold text-[var(--theme-heading)] truncate">
                          TrxID: {resolvedManualTrxId}
                        </div>
                      )}
                    </div>
                  </div>

                  {isManualMfs ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                        MANUAL_PAYMENT_STATUS_META[
                          resolvedManualStatus === 'none'
                            ? 'pending_verification'
                            : resolvedManualStatus
                        ].badgeClass
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          MANUAL_PAYMENT_STATUS_META[
                            resolvedManualStatus === 'none'
                              ? 'pending_verification'
                              : resolvedManualStatus
                          ].dotColor
                        }`}
                      />
                      <span>
                        {
                          MANUAL_PAYMENT_STATUS_META[
                            resolvedManualStatus === 'none'
                              ? 'pending_verification'
                              : resolvedManualStatus
                          ].labelBn
                        }
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full border border-[var(--theme-border)] bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-[11px] font-bold">
                      পণ্য হাতে পেয়ে পেমেন্ট
                    </span>
                  )}
                </div>

                {isManualMfs && resolvedManualStatus === 'pending_verification' && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                    আপনার পেমেন্ট তথ্য পাওয়া গেছে। অ্যাডমিন অ্যাকাউন্ট যাচাই করে নিশ্চিত করলে স্ট্যাটাস{' '}
                    <strong>Paid</strong> হয়ে যাবে।
                  </p>
                )}
              </div>
            </section>

            {/* Existing 5-Stage Order Journey Tracker (Unchanged, Read-Only, Live Synced) */}
            <OrderJourneyTracker
              orderId={resolvedOrderNumber}
              status={resolvedStatus}
              updatedAtLabel={updatedAtLabel}
            />

            {/* Bottom Primary Button: My Orders */}
            <div className="pt-1">
              <button
                type="button"
                onClick={onGoToMyOrders}
                className="w-full min-h-[52px] px-6 rounded-2xl bg-[var(--theme-footer-bg)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-sm sm:text-base font-bold tracking-[0.02em] inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(32,37,34,0.18)] transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-btn-secondary)]"
              >
                <span>My Orders</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
