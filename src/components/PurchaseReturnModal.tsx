import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, X } from 'lucide-react';
import {
  createPurchaseReturnRecord,
  updatePurchaseReturnRefund,
} from '../firebase/purchaseStore';
import type {
  CustomerOrder,
  MainCategory,
  PaymentMethod,
  PurchaseRecord,
  PurchaseReturnRecord,
  PurchaseReturnType,
  PurchaseStockCondition,
  RefundStatus,
  UserRoleProfile,
} from '../types/business';
import { inferMainCategory, MAIN_CATEGORIES } from '../utils/categories';
import { getDhakaDateString } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META, PAYMENT_METHODS_LIST, roundMoney } from '../utils/money';

interface PurchaseReturnModalProps {
  open: boolean;
  defaultCategory: MainCategory;
  defaultPurchase?: PurchaseRecord | null;
  preselectedOrder?: CustomerOrder | null;
  editingReturn?: PurchaseReturnRecord | null;
  orders: CustomerOrder[];
  existingReturns: PurchaseReturnRecord[];
  actor: UserRoleProfile;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export const PurchaseReturnModal: React.FC<PurchaseReturnModalProps> = ({
  open,
  defaultCategory,
  defaultPurchase,
  preselectedOrder,
  editingReturn,
  orders,
  existingReturns,
  actor,
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(editingReturn);

  const [sourceType, setSourceType] = useState<'order' | 'manual'>(
    editingReturn
      ? editingReturn.sourceType === 'order'
        ? 'order'
        : 'manual'
      : preselectedOrder
        ? 'order'
        : 'order'
  );
  const [selectedOrderId, setSelectedOrderId] = useState(
    editingReturn?.orderId || preselectedOrder?.id || ''
  );
  const [returnType, setReturnType] = useState<PurchaseReturnType>(
    editingReturn?.returnType ||
      (preselectedOrder?.status === 'SHIPPED' ? 'courier_return' : 'customer_return')
  );
  const [mainCategory, setMainCategory] = useState<MainCategory>(
    editingReturn?.mainCategory || defaultCategory
  );
  const [productName, setProductName] = useState(
    editingReturn?.productName || preselectedOrder?.productName || ''
  );
  const [productCode, setProductCode] = useState(
    editingReturn?.productCode || preselectedOrder?.productCode || ''
  );
  const [returnDate, setReturnDate] = useState(
    editingReturn?.returnDate || getDhakaDateString()
  );
  const [returnQuantity, setReturnQuantity] = useState(
    editingReturn?.returnQuantity || preselectedOrder?.quantity || 1
  );
  const [originalSaleAmount, setOriginalSaleAmount] = useState(
    editingReturn?.originalSaleAmount ||
      (preselectedOrder
        ? roundMoney(
            Math.max(
              0,
              (preselectedOrder.adminFinalPrice || 0) * (preselectedOrder.quantity || 1) -
                (preselectedOrder.discount || 0)
            )
          )
        : 0)
  );
  const [refundAmount, setRefundAmount] = useState(
    editingReturn?.refundAmount ??
      (preselectedOrder
        ? roundMoney(
            preselectedOrder.refundAmount ||
              Math.max(
                0,
                (preselectedOrder.adminFinalPrice || 0) * (preselectedOrder.quantity || 1) -
                  (preselectedOrder.discount || 0)
              )
          )
        : 0)
  );
  const [refundStatus, setRefundStatus] = useState<RefundStatus>(
    editingReturn?.refundStatus ||
      (preselectedOrder?.refundStatus === 'refunded' ? 'refunded' : 'pending')
  );
  const [refundMethod, setRefundMethod] = useState<PaymentMethod | ''>(
    editingReturn?.refundMethod || preselectedOrder?.refundMethod || 'bkash'
  );
  const [refundReference, setRefundReference] = useState(
    editingReturn?.refundReference || preselectedOrder?.refundReference || ''
  );
  const [courierCharge, setCourierCharge] = useState(editingReturn?.courierCharge || 0);
  const [returnCharge, setReturnCharge] = useState(editingReturn?.returnCharge || 0);
  const [otherLoss, setOtherLoss] = useState(editingReturn?.otherLoss || 0);
  const [stockCondition, setStockCondition] = useState<PurchaseStockCondition>(
    editingReturn?.stockCondition || 'resellable'
  );
  const [restoreSellableStock, setRestoreSellableStock] = useState(
    editingReturn ? false : !preselectedOrder?.returnStockRestored
  );
  const [reason, setReason] = useState(
    editingReturn?.reason || preselectedOrder?.returnReason || ''
  );
  const [note, setNote] = useState(editingReturn?.note || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Orders eligible for return/refund (DELIVERED, SHIPPED, or already marked returned)
  const eligibleOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          o.status === 'DELIVERED' ||
          o.status === 'SHIPPED' ||
          (o.returnStatus && o.returnStatus !== 'NONE') ||
          o.refundStatus === 'refunded'
      )
      .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  }, [orders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const isDuplicateOrderReturn = useMemo(() => {
    if (isEditing || sourceType !== 'order' || !selectedOrderId) return false;
    return existingReturns.some(
      (r) => r.orderId === selectedOrderId && r.returnType === returnType
    );
  }, [isEditing, sourceType, selectedOrderId, returnType, existingReturns]);

  if (!open) return null;

  const totalReturnExpense = roundMoney(
    (Number(courierCharge) || 0) + (Number(returnCharge) || 0) + (Number(otherLoss) || 0)
  );

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    const ord = orders.find((o) => o.id === orderId);
    if (!ord) return;
    const netSale = roundMoney(
      Math.max(0, (ord.adminFinalPrice || 0) * (ord.quantity || 1) - (ord.discount || 0))
    );
    setProductName(ord.productName);
    setProductCode(ord.productCode);
    setMainCategory(inferMainCategory({ code: ord.productCode, name: ord.productName }));
    setReturnQuantity(Math.max(1, ord.quantity || 1));
    setOriginalSaleAmount(netSale);
    setRefundAmount(ord.refundAmount && ord.refundAmount > 0 ? ord.refundAmount : netSale);
    setReturnType(ord.status === 'SHIPPED' ? 'courier_return' : 'customer_return');
    setRestoreSellableStock(!ord.returnStockRestored);
    if (ord.returnReason) setReason(ord.returnReason);
    if (ord.refundStatus === 'refunded') setRefundStatus('refunded');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (isEditing && editingReturn) {
      setSaving(true);
      try {
        await updatePurchaseReturnRefund(editingReturn.id, {
          refundAmount: returnType === 'customer_return' ? refundAmount : 0,
          refundStatus: returnType === 'customer_return' ? refundStatus : 'none',
          refundMethod: returnType === 'customer_return' ? refundMethod : '',
          refundReference,
          courierCharge,
          returnCharge,
          otherLoss,
          note,
        });
        onSaved('রিটার্ন / রিফান্ড তথ্য সফলভাবে আপডেট হয়েছে।');
        onClose();
      } catch (err) {
        setErrorMsg(
          err instanceof Error && !err.message.startsWith('{')
            ? err.message
            : 'আপডেট করা যায়নি।'
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isDuplicateOrderReturn) {
      setErrorMsg('এই অর্ডারের জন্য এই ধরনের রিটার্ন ইতিমধ্যে নিবন্ধিত আছে।');
      return;
    }
    if (sourceType === 'order' && !selectedOrder) {
      setErrorMsg('একটি অর্ডার নির্বাচন করুন অথবা ম্যানুয়াল এন্ট্রি বেছে নিন।');
      return;
    }
    if (!productName.trim()) {
      setErrorMsg('পণ্যের নাম লিখুন।');
      return;
    }
    if (returnType === 'customer_return' && refundStatus === 'refunded' && refundAmount <= 0) {
      setErrorMsg('রিফান্ড সম্পন্ন করতে হলে ফেরত দেওয়া টাকার পরিমাণ লিখুন।');
      return;
    }

    setSaving(true);
    try {
      const { stockRestoredNow } = await createPurchaseReturnRecord(
        {
          sourceType,
          orderId: sourceType === 'order' ? selectedOrder?.id : '',
          orderNumber: sourceType === 'order' ? selectedOrder?.orderNumber : '',
          invoiceId: sourceType === 'order' ? selectedOrder?.invoiceId : '',
          invoiceNumber: sourceType === 'order' ? selectedOrder?.invoiceNumber : '',
          productId: sourceType === 'order' ? selectedOrder?.productId : '',
          productCode: sourceType === 'order' ? selectedOrder?.productCode || productCode : productCode,
          productName: productName.trim(),
          mainCategory,
          purchaseId: defaultPurchase?.id || '',
          purchaseDate: defaultPurchase?.purchaseDate || '',
          returnDate,
          returnType,
          returnQuantity: Math.max(1, Math.floor(returnQuantity || 1)),
          originalSaleAmount,
          refundAmount: returnType === 'customer_return' ? refundAmount : 0,
          refundStatus: returnType === 'customer_return' ? refundStatus : 'none',
          refundMethod: returnType === 'customer_return' ? refundMethod : '',
          refundReference,
          courierCharge,
          returnCharge,
          otherLoss,
          stockCondition,
          restoreSellableStock:
            stockCondition === 'resellable' &&
            restoreSellableStock &&
            !(selectedOrder?.returnStockRestored),
          reason,
          note,
        },
        actor
      );
      onSaved(
        stockRestoredNow
          ? 'রিটার্ন সংরক্ষিত হয়েছে এবং বিক্রয়যোগ্য পণ্য স্টকে পুনরায় যোগ হয়েছে।'
          : stockCondition === 'damaged'
            ? 'রিটার্ন সংরক্ষিত হয়েছে। নষ্ট পণ্য মূল স্টকে যোগ না করে Damaged/Returned Stock-এ রাখা হয়েছে।'
            : 'রিটার্ন ও রিফান্ড হিসাব সফলভাবে সংরক্ষিত হয়েছে।'
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'রিটার্ন রেকর্ড সংরক্ষণ করা যায়নি।'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--theme-footer-bg)]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full max-w-2xl max-h-[94vh] bg-[var(--theme-popup-bg)] rounded-3xl border border-[var(--theme-border)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[var(--theme-btn-primary)] text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0 border-b border-[var(--theme-btn-secondary)]/30">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--theme-btn-secondary)]/20 text-[var(--theme-on-dark-accent)] flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                {isEditing ? 'রিফান্ড ও চার্জ আপডেট' : 'রিটার্ন, রিফান্ড ও স্টক সমন্বয়'}
              </h3>
              <p className="text-[11px] text-[var(--theme-border-strong)]">
                একই অর্ডারের রিটার্ন/রিফান্ড দুইবার গণনা হবে না।
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[var(--theme-bg)]"
        >
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              {errorMsg}
            </div>
          )}

          {!isEditing && (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
              {/* Return Type Selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReturnType('courier_return')}
                  className={`min-h-[46px] rounded-xl border px-3 text-xs font-bold transition ${
                    returnType === 'courier_return'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-on-dark-accent)] border-[var(--theme-btn-primary)]'
                      : 'bg-[var(--theme-bg)] text-[var(--theme-text-primary)] border-[var(--theme-border)]'
                  }`}
                >
                  কুরিয়ার থেকে ফেরত
                </button>
                <button
                  type="button"
                  onClick={() => setReturnType('customer_return')}
                  className={`min-h-[46px] rounded-xl border px-3 text-xs font-bold transition ${
                    returnType === 'customer_return'
                      ? 'bg-[var(--theme-btn-primary)] text-[var(--theme-on-dark-accent)] border-[var(--theme-btn-primary)]'
                      : 'bg-[var(--theme-bg)] text-[var(--theme-text-primary)] border-[var(--theme-border)]'
                  }`}
                >
                  কাস্টমার রিটার্ন ও রিফান্ড
                </button>
              </div>

              {/* Source Mode */}
              <div className="flex items-center gap-4 text-xs font-semibold text-[var(--theme-text-primary)] pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={sourceType === 'order'}
                    onChange={() => setSourceType('order')}
                    className="accent-[var(--theme-btn-primary)]"
                  />
                  <span>অর্ডার থেকে নির্বাচন</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={sourceType === 'manual'}
                    onChange={() => setSourceType('manual')}
                    className="accent-[var(--theme-btn-primary)]"
                  />
                  <span>ম্যানুয়াল এন্ট্রি</span>
                </label>
              </div>

              {sourceType === 'order' ? (
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    সংশ্লিষ্ট অর্ডার *
                  </label>
                  <select
                    value={selectedOrderId}
                    onChange={(e) => handleSelectOrder(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-semibold text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-primary)]"
                  >
                    <option value="">অর্ডার বেছে নিন...</option>
                    {eligibleOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} — {o.productName} ({o.quantity} পিস) • {o.status}
                      </option>
                    ))}
                  </select>
                  {isDuplicateOrderReturn && (
                    <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>এই অর্ডারের জন্য একই ধরনের রিটার্ন ইতিমধ্যে যুক্ত আছে।</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                      ক্যাটাগরি
                    </label>
                    <select
                      value={mainCategory}
                      onChange={(e) => setMainCategory(e.target.value as MainCategory)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-semibold text-[var(--theme-heading)]"
                    >
                      {MAIN_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.labelBn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                      পণ্যের নাম *
                    </label>
                    <input
                      type="text"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm text-[var(--theme-heading)]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    তারিখ
                  </label>
                  <input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2 text-xs text-[var(--theme-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    পিস
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={returnQuantity || ''}
                    onChange={(e) => setReturnQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    মূল বিক্রয় (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={originalSaleAmount || ''}
                    onChange={(e) => setOriginalSaleAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Refund Section (for Customer Return) */}
          {returnType === 'customer_return' && (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[var(--theme-heading)]">রিফান্ড হিসাব (পূর্ণ বা আংশিক)</h4>
                {originalSaleAmount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRefundAmount(originalSaleAmount)}
                      className="px-2 py-0.5 rounded-md bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] text-[10px] font-bold"
                    >
                      সম্পূর্ণ
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefundAmount(roundMoney(originalSaleAmount / 2))}
                      className="px-2 py-0.5 rounded-md bg-[var(--theme-bg)] border border-[var(--theme-border)] text-[var(--theme-text-primary)] text-[10px] font-bold"
                    >
                      ৫০%
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    রিফান্ড টাকার পরিমাণ (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={refundAmount || ''}
                    onChange={(e) => setRefundAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm font-mono-num font-bold text-[var(--theme-error)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    রিফান্ড স্ট্যাটাস
                  </label>
                  <select
                    value={refundStatus}
                    onChange={(e) => setRefundStatus(e.target.value as RefundStatus)}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-bold text-[var(--theme-heading)]"
                  >
                    <option value="pending">প্রক্রিয়াধীন (Pending)</option>
                    <option value="refunded">সম্পন্ন (Refunded)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                    মাধ্যম
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as PaymentMethod | '')}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs font-semibold text-[var(--theme-heading)]"
                  >
                    <option value="">নির্বাচন করুন</option>
                    {PAYMENT_METHODS_LIST.map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_META[m].shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <input
                type="text"
                placeholder="ট্রানজেকশন / রেফারেন্স নম্বর (ঐচ্ছিক)"
                value={refundReference}
                onChange={(e) => setRefundReference(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs text-[var(--theme-heading)]"
              />
            </div>
          )}

          {/* Courier / Return Charges & Losses */}
          <div className="bg-[var(--theme-input-bg)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-[var(--theme-heading)]">কুরিয়ার ও রিটার্ন ক্ষতি</h4>
              <span className="text-xs font-mono-num font-bold text-[var(--theme-error)]">
                মোট খরচ: {formatBDT(totalReturnExpense)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                  কুরিয়ার চার্জ (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={courierCharge || ''}
                  onChange={(e) => setCourierCharge(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                  ফেরত চার্জ (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={returnCharge || ''}
                  onChange={(e) => setReturnCharge(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-[var(--theme-text-secondary)] mb-1">
                  অন্যান্য ক্ষতি (৳)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={otherLoss || ''}
                  onChange={(e) => setOtherLoss(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-2.5 text-sm font-mono-num text-[var(--theme-heading)]"
                />
              </div>
            </div>
          </div>

          {/* Stock Condition (Resellable vs Damaged) */}
          {!isEditing && (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[var(--theme-heading)]">পণ্যের অবস্থা ও স্টক সমন্বয়</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setStockCondition('resellable')}
                  className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                    stockCondition === 'resellable'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <div>বিক্রয়যোগ্য (ভালো)</div>
                  <div className="text-[10px] font-normal mt-0.5">স্টকে ফেরত যোগ করা যাবে</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStockCondition('damaged');
                    setRestoreSellableStock(false);
                  }}
                  className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                    stockCondition === 'damaged'
                      ? 'bg-rose-50 border-rose-400 text-rose-900'
                      : 'bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                  }`}
                >
                  <div>নষ্ট / Damaged</div>
                  <div className="text-[10px] font-normal mt-0.5">মূল স্টকে যোগ হবে না</div>
                </button>
                {returnType === 'customer_return' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStockCondition('none');
                      setRestoreSellableStock(false);
                    }}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition ${
                      stockCondition === 'none'
                        ? 'bg-[var(--theme-accent-soft)] border-[var(--theme-btn-secondary)] text-[var(--theme-heading)]'
                        : 'bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                    }`}
                  >
                    <div>শুধু আংশিক রিফান্ড</div>
                    <div className="text-[10px] font-normal mt-0.5">পণ্য কাস্টমারের কাছে</div>
                  </button>
                )}
              </div>

              {stockCondition === 'resellable' &&
                sourceType === 'order' &&
                selectedOrder &&
                !selectedOrder.returnStockRestored && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--theme-badge)] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={restoreSellableStock}
                      onChange={(e) => setRestoreSellableStock(e.target.checked)}
                      className="accent-[var(--theme-btn-secondary)]"
                    />
                    <span>পণ্যটি মূল বিক্রয়যোগ্য স্টকে (+{returnQuantity} পিস) পুনরায় যোগ করুন</span>
                  </label>
                )}

              {stockCondition === 'resellable' && selectedOrder?.returnStockRestored && (
                <div className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>এই অর্ডারের স্টক আগেই পুনরায় যুক্ত করা হয়েছে (দ্বিতীয়বার যোগ হবে না)।</span>
                </div>
              )}
            </div>
          )}

          {/* Reason / Note */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                কারণ
              </label>
              <input
                type="text"
                placeholder="যেমন: কাস্টমার রিসিভ করেনি, সাইজ সমস্যা..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs text-[var(--theme-heading)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[var(--theme-heading)] mb-1">
                অতিরিক্ত নোট
              </label>
              <input
                type="text"
                placeholder="সংক্ষিপ্ত মন্তব্য..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-xs text-[var(--theme-heading)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] text-sm font-bold text-[var(--theme-text-secondary)]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={saving || isDuplicateOrderReturn}
              className="min-h-[44px] px-6 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary)] disabled:opacity-60 text-[var(--theme-on-dark-accent)] text-sm font-bold inline-flex items-center gap-2 transition"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isEditing ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
