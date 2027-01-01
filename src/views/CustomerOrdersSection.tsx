import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  FileText,
  Footprints,
  History,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  ShoppingBag,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  autoPurgeExpiredCustomerTrash,
  bulkDeleteCustomerCancelledInvoices,
  moveCustomerConfirmedInvoiceToTrash,
  permanentlyPurgeCustomerTrashEntry,
  recoverCustomerInvoiceFromTrash,
  subscribeCustomerInvoiceTrash,
} from '../firebase/customerInvoiceStore';
import {
  cancelConfirmedOrderByCustomer,
  cancelOrderRequestByCustomer,
  confirmCustomerFinalOrder,
  submitCustomerReturnRequest,
  subscribeOrderHistory,
} from '../firebase/orderStore';
import { CustomerInvoiceTrashModal } from '../components/CustomerInvoiceTrashModal';
import type { ConfirmedOrderSuccessData } from '../components/OrderConfirmationSuccessPage';
import { filterSelectableIds, isTrashExpired } from '../utils/invoiceTrash';
import type {
  CustomerInvoiceTrashEntry,
  CustomerOrder,
  OrderRequest,
  OrderStatusHistoryEntry,
} from '../types/business';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META } from '../utils/money';
import {
  calculateOrderTotal,
  calculateRefundableProductAmount,
  canCustomerCancelStatus,
  formatRemainingDurationBn,
  getReturnWindowRemainingMs,
  isOfferExpired,
  ORDER_STATUS_META,
  PAYMENT_STATUS_LABEL_BN,
  REFUND_STATUS_META,
  RETURN_REASONS,
  RETURN_STATUS_META,
} from '../utils/orders';
import { OrderJourneyTracker } from '../components/OrderJourneyTracker';
import { PaymentBrandMark } from '../components/PaymentBrandMark';
import { DeliveryConfirmationAndReview } from '../components/DeliveryConfirmationAndReview';
import { fetchReviewsByOrderIds } from '../firebase/reviewStore';
import type { ManualPaymentBrandKey, ProductReview } from '../types/business';
import {
  isManualMfsOrder,
  MANUAL_PAYMENT_STATUS_META,
  resolveManualPaymentBrandKey,
} from '../utils/paymentSettings';
import { parseCustomerMobileNumber } from '../utils/security';

interface CustomerOrdersSectionProps {
  customerPhone: string;
  orderRequests: OrderRequest[];
  orders: CustomerOrder[];
  shopPhone?: string;
  onBrowseProducts: () => void;
  onAttachPhone?: (normalizedPhone: string) => void;
  onOrderConfirmedSuccess?: (order: ConfirmedOrderSuccessData) => void;
}

type CustomerFilterKey = 'all' | 'awaiting' | 'pending' | 'active' | 'delivered' | 'cancelled';

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function formatCustomerHelpTelHref(rawPhone: string): string {
  const ascii = rawPhone.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
  const primary = (ascii.split(/[/,;|]/)[0] ?? ascii).trim();
  const hasPlus = primary.startsWith('+');
  const digits = primary.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) return `tel:+88${digits}`;
  if (digits.startsWith('880') && digits.length >= 13) return `tel:+${digits}`;
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

const OrderHistoryBlock: React.FC<{ requestDocId: string }> = ({ requestDocId }) => {
  const [entries, setEntries] = useState<OrderStatusHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeOrderHistory(requestDocId, (list) => {
      setEntries(list);
      setLoading(false);
    });
    return () => unsub();
  }, [requestDocId]);

  if (loading) {
    return (
      <div className="text-[11px] text-[var(--theme-text-secondary)] py-2">ইতিহাস লোড হচ্ছে...</div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="text-[11px] text-[var(--theme-text-secondary)] py-2">কোনো স্ট্যাটাস ইতিহাস নেই।</div>
    );
  }

  return (
    <div className="space-y-2 pt-2">
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="flex items-start gap-2.5 text-[11px] text-[var(--theme-text-primary)] bg-[var(--theme-bg)] border border-[var(--theme-bg-soft)] rounded-xl px-3 py-2"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-btn-primary)] mt-1.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-semibold text-[var(--theme-heading)] leading-snug">{entry.note}</div>
            <div className="text-[10.5px] text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-x-2">
              <span>{formatBanglaTimestamp(entry.createdAt)}</span>
              {entry.actorName && <span>· {entry.actorName}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export const CustomerOrdersSection: React.FC<CustomerOrdersSectionProps> = ({
  customerPhone,
  orderRequests,
  orders,
  shopPhone,
  onBrowseProducts,
  onAttachPhone,
  onOrderConfirmedSuccess,
}) => {
  const [guestPhoneInput, setGuestPhoneInput] = useState('');
  const [guestPhoneError, setGuestPhoneError] = useState('');
  const [filter, setFilter] = useState<CustomerFilterKey>('all');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Record<string, string>>({});
  const [actionSuccess, setActionSuccess] = useState<Record<string, string>>({});

  // Cancel confirmation modal state (handles BOTH pre-confirm requests AND confirmed orders before SHIPPED!)
  const [cancelTarget, setCancelTarget] = useState<{
    req: OrderRequest;
    order?: CustomerOrder;
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  // 24-hour Return Request modal state
  const [returnTarget, setReturnTarget] = useState<{
    req: OrderRequest;
    order: CustomerOrder;
  } | null>(null);
  const [returnReason, setReturnReason] = useState<string>(RETURN_REASONS[0]);
  const [returnNote, setReturnNote] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState('');

  // Live clock for 24-hour return countdown (ticks every 1s only while at least one order is eligible)
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasActiveReturnWindow = useMemo(() => {
    return orders.some(
      (o) =>
        o.status === 'DELIVERED' &&
        (!o.returnStatus || o.returnStatus === 'NONE') &&
        getReturnWindowRemainingMs(o.deliveredAtServer, o.deliveredAt, nowMs) > 0
    );
  }, [orders, nowMs]);

  useEffect(() => {
    if (!hasActiveReturnWindow) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveReturnWindow]);

  // Read-only customer invoice modal
  const [invoiceTarget, setInvoiceTarget] = useState<{
    req: OrderRequest;
    order?: CustomerOrder;
  } | null>(null);

  // Invoice Deletion & 7-Day Recycle Bin state (isolated from orders/stock/accounting)
  const [trashEntries, setTrashEntries] = useState<CustomerInvoiceTrashEntry[]>([]);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [softDeleteTarget, setSoftDeleteTarget] = useState<{
    req: OrderRequest;
    order?: CustomerOrder;
    invoiceNumber: string;
    totalAmount: number;
  } | null>(null);
  const [softDeleting, setSoftDeleting] = useState(false);
  const [trashNotice, setTrashNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Cancelled multi-select bulk delete state
  const [cancelMultiSelect, setCancelMultiSelect] = useState(false);
  const [selectedCancelReqIds, setSelectedCancelReqIds] = useState<string[]>([]);
  const [confirmBulkCancelDeleteOpen, setConfirmBulkCancelDeleteOpen] = useState(false);
  const [bulkDeletingCancelled, setBulkDeletingCancelled] = useState(false);
  const [bulkCancelError, setBulkCancelError] = useState('');
  const [singleCancelDeleteId, setSingleCancelDeleteId] = useState<string | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressedRef = useRef(false);

  const ordersByReqDocId = useMemo(() => {
    const map = new Map<string, CustomerOrder>();
    for (const o of orders) {
      map.set(o.requestDocId, o);
    }
    return map;
  }, [orders]);

  useEffect(() => {
    if (!customerPhone) {
      setTrashEntries([]);
      return;
    }
    const unsub = subscribeCustomerInvoiceTrash(customerPhone, (list) => {
      setTrashEntries(list);
    });
    return () => unsub();
  }, [customerPhone]);

  // Automatic client-side purge for expired (> 7 days) confirmed trash entries
  const expiredTrashIdsKey = useMemo(
    () =>
      trashEntries
        .filter((e) => e.kind === 'confirmed_trash' && e.status === 'trashed' && isTrashExpired(e, nowMs))
        .map((e) => e.id)
        .sort()
        .join(','),
    [trashEntries, nowMs]
  );

  useEffect(() => {
    if (!expiredTrashIdsKey) return;
    void autoPurgeExpiredCustomerTrash(trashEntries);
  }, [expiredTrashIdsKey, trashEntries]);

  useEffect(() => {
    if (filter !== 'cancelled') {
      setCancelMultiSelect(false);
      setSelectedCancelReqIds([]);
      setConfirmBulkCancelDeleteOpen(false);
    }
  }, [filter]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) {
        window.clearTimeout(pressTimerRef.current);
      }
    };
  }, []);

  const hiddenRequestIdSet = useMemo(() => {
    const hidden = new Set<string>();
    for (const e of trashEntries) {
      if (e.status === 'trashed' || e.status === 'permanently_deleted') {
        hidden.add(e.requestDocId);
      }
    }
    return hidden;
  }, [trashEntries]);

  const recoverableTrashCount = useMemo(
    () =>
      trashEntries.filter(
        (e) => e.kind === 'confirmed_trash' && e.status === 'trashed' && !isTrashExpired(e, nowMs)
      ).length,
    [trashEntries, nowMs]
  );

  const visibleOrderRequests = useMemo(
    () =>
      orderRequests.filter(
        (r) =>
          !hiddenRequestIdSet.has(r.id) &&
          (!customerPhone || r.customerPhone === customerPhone)
      ),
    [orderRequests, hiddenRequestIdSet, customerPhone]
  );

  // Verified product reviews for customer's delivered orders (loaded once per delivered order set)
  const [orderReviews, setOrderReviews] = useState<ProductReview[]>([]);
  const [localConfirmedMap, setLocalConfirmedMap] = useState<Record<string, string>>({});
  const deliveredOrderIdsKey = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'DELIVERED')
        .map((o) => o.id)
        .sort()
        .join(','),
    [orders]
  );

  useEffect(() => {
    if (!deliveredOrderIdsKey) return;
    let active = true;
    const ids = deliveredOrderIdsKey.split(',').filter(Boolean);
    fetchReviewsByOrderIds(ids)
      .then((list) => {
        if (active) setOrderReviews(list);
      })
      .catch(() => {
        // Non-blocking review fetch
      });
    return () => {
      active = false;
    };
  }, [deliveredOrderIdsKey]);

  const counts = useMemo(() => {
    const c = { all: 0, awaiting: 0, pending: 0, active: 0, delivered: 0, cancelled: 0 };
    for (const r of visibleOrderRequests) {
      const linkedOrder = ordersByReqDocId.get(r.id);
      const effectiveStatus = linkedOrder?.status ?? r.status;
      c.all += 1;
      if (effectiveStatus === 'AWAITING_CUSTOMER_CONFIRMATION') c.awaiting += 1;
      else if (effectiveStatus === 'PENDING_ADMIN_REVIEW') c.pending += 1;
      else if (
        effectiveStatus === 'CONFIRMED' ||
        effectiveStatus === 'PROCESSING' ||
        effectiveStatus === 'READY_FOR_DELIVERY' ||
        effectiveStatus === 'SHIPPED'
      ) {
        c.active += 1;
      } else if (effectiveStatus === 'DELIVERED') c.delivered += 1;
      else c.cancelled += 1;
    }
    return c;
  }, [visibleOrderRequests, ordersByReqDocId]);

  const filteredRequests = useMemo(() => {
    return visibleOrderRequests.filter((r) => {
      const linkedOrder = ordersByReqDocId.get(r.id);
      const effectiveStatus = linkedOrder?.status ?? r.status;
      if (filter === 'all') return true;
      if (filter === 'awaiting') return effectiveStatus === 'AWAITING_CUSTOMER_CONFIRMATION';
      if (filter === 'pending') return effectiveStatus === 'PENDING_ADMIN_REVIEW';
      if (filter === 'active') {
        return (
          effectiveStatus === 'CONFIRMED' ||
          effectiveStatus === 'PROCESSING' ||
          effectiveStatus === 'READY_FOR_DELIVERY' ||
          effectiveStatus === 'SHIPPED'
        );
      }
      if (filter === 'delivered') return effectiveStatus === 'DELIVERED';
      return effectiveStatus === 'CUSTOMER_CANCELLED' || effectiveStatus === 'ADMIN_CANCELLED';
    });
  }, [visibleOrderRequests, ordersByReqDocId, filter]);

  const cancelledVisibleIds = useMemo(() => {
    return filteredRequests
      .filter((r) => {
        const eff = ordersByReqDocId.get(r.id)?.status ?? r.status;
        return eff === 'CUSTOMER_CANCELLED' || eff === 'ADMIN_CANCELLED';
      })
      .map((r) => r.id);
  }, [filteredRequests, ordersByReqDocId]);

  const cancelledVisibleIdSet = useMemo(() => new Set(cancelledVisibleIds), [cancelledVisibleIds]);

  const validSelectedCancelIds = useMemo(
    () => filterSelectableIds(selectedCancelReqIds, cancelledVisibleIdSet),
    [selectedCancelReqIds, cancelledVisibleIdSet]
  );

  const allCancelledSelected =
    cancelledVisibleIds.length > 0 && validSelectedCancelIds.length === cancelledVisibleIds.length;

  const clearLongPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  const startCancelLongPress = (
    reqId: string,
    isCancelledItem: boolean,
    e: React.PointerEvent<HTMLElement>
  ) => {
    if (filter !== 'cancelled' || !isCancelledItem) return;
    longPressedRef.current = false;
    clearLongPressTimer();
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    pressTimerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      setCancelMultiSelect(true);
      setSelectedCancelReqIds((prev) => (prev.includes(reqId) ? prev : [...prev, reqId]));
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore vibration failure
        }
      }
    }, 420);
  };

  const handleCancelLongPressMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!pressStartRef.current || pressTimerRef.current === null) return;
    const dx = Math.abs(e.clientX - pressStartRef.current.x);
    const dy = Math.abs(e.clientY - pressStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPressTimer();
    }
  };

  const toggleCancelSelection = (reqId: string) => {
    if (!cancelledVisibleIdSet.has(reqId)) return;
    setSelectedCancelReqIds((prev) =>
      prev.includes(reqId) ? prev.filter((id) => id !== reqId) : [...prev, reqId]
    );
  };

  const handleConfirmSoftDelete = async () => {
    if (!softDeleteTarget || softDeleting) return;
    setSoftDeleting(true);
    setTrashNotice(null);
    try {
      await moveCustomerConfirmedInvoiceToTrash({
        normalizedPhone: customerPhone,
        requestDocId: softDeleteTarget.req.id,
        orderId: softDeleteTarget.order?.id ?? '',
        invoiceNumber: softDeleteTarget.invoiceNumber,
        productName: softDeleteTarget.req.productName,
        totalAmount: softDeleteTarget.totalAmount,
      });
      setSoftDeleteTarget(null);
      setTrashNotice({
        type: 'ok',
        msg: 'ইনভয়েসটি Recycle Bin-এ পাঠানো হয়েছে। ৭ দিনের মধ্যে যেকোনো সময় এটি Recover করতে পারবেন।',
      });
    } catch (err) {
      setTrashNotice({
        type: 'err',
        msg:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'ইনভয়েসটি Recycle Bin-এ পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    } finally {
      setSoftDeleting(false);
    }
  };

  const handleConfirmBulkDeleteCancelled = async () => {
    const targetIds = singleCancelDeleteId ? [singleCancelDeleteId] : validSelectedCancelIds;
    if (targetIds.length === 0 || bulkDeletingCancelled) return;
    setBulkDeletingCancelled(true);
    setBulkCancelError('');
    setTrashNotice(null);
    try {
      const items = targetIds
        .map((reqId) => {
          const r = visibleOrderRequests.find((item) => item.id === reqId);
          if (!r || !customerPhone || r.customerPhone !== customerPhone) return null;
          const ord = ordersByReqDocId.get(r.id);
          const effStatus = ord?.status ?? r.status;
          if (effStatus !== 'CUSTOMER_CANCELLED' && effStatus !== 'ADMIN_CANCELLED') return null;
          return {
            requestDocId: r.id,
            orderId: ord?.id ?? '',
            invoiceNumber: ord?.invoiceNumber || ord?.orderNumber || r.requestId,
            productName: r.productName,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (items.length === 0) {
        throw new Error('মুছে ফেলার মতো বৈধ বাতিল ইনভয়েস পাওয়া যায়নি।');
      }
      const count = await bulkDeleteCustomerCancelledInvoices({
        normalizedPhone: customerPhone,
        items,
      });
      setCancelMultiSelect(false);
      setSelectedCancelReqIds([]);
      setSingleCancelDeleteId(null);
      setConfirmBulkCancelDeleteOpen(false);
      setTrashNotice({
        type: 'ok',
        msg: `${count}টি বাতিল ইনভয়েস আপনার তালিকা থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
      });
    } catch (err) {
      const msg =
        err instanceof Error && !err.message.trim().startsWith('{')
          ? err.message
          : 'বাতিল ইনভয়েস মুছে ফেলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
      setBulkCancelError(msg);
      setTrashNotice({
        type: 'err',
        msg,
      });
    } finally {
      setBulkDeletingCancelled(false);
    }
  };

  const handleConfirmOrder = async (req: OrderRequest) => {
    if (confirmingId) return;
    setConfirmingId(req.id);
    setActionError((prev) => ({ ...prev, [req.id]: '' }));
    setActionSuccess((prev) => ({ ...prev, [req.id]: '' }));
    try {
      const result = await confirmCustomerFinalOrder({
        request: req,
        customerPhone,
      });
      setActionSuccess((prev) => ({
        ...prev,
        [req.id]: result.alreadyConfirmed
          ? `এই অর্ডারটি আগেই কনফার্ম করা হয়েছে (${result.orderNumber || req.orderNumber})।`
          : `আপনার অর্ডার সফলভাবে কনফার্ম হয়েছে! অর্ডার নং: ${result.orderNumber}।`,
      }));
      if (!result.alreadyConfirmed && result.orderId && onOrderConfirmedSuccess) {
        const computedTotal =
          req.finalTotal > 0
            ? req.finalTotal
            : calculateOrderTotal({
                unitPrice: req.adminFinalPrice,
                quantity: req.quantity,
                deliveryCharge: req.deliveryCharge,
                otherCharges: req.otherCharges ?? 0,
                discount: req.discount,
              }).finalTotal;
        onOrderConfirmedSuccess({
          orderId: result.orderId,
          orderNumber: result.orderNumber || req.orderNumber,
          productId: req.productId,
          productName: req.productName,
          productImageDataUrl: req.productImageDataUrl || '',
          selectedSize: req.selectedSize,
          selectedColor: req.selectedColor,
          quantity: req.quantity,
          unitPrice: req.adminFinalPrice,
          deliveryCharge: req.deliveryCharge,
          otherCharges: req.otherCharges ?? 0,
          discount: req.discount,
          finalTotal: computedTotal,
          status: 'CONFIRMED',
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      let friendlyMsg = 'অর্ডার কনফার্ম করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।';
      if (err instanceof Error && err.message) {
        if (err.message.trim().startsWith('{')) {
          try {
            const parsed = JSON.parse(err.message) as { error?: string };
            const raw = (parsed.error || '').toLowerCase();
            if (raw.includes('permission') || raw.includes('insufficient')) {
              friendlyMsg = 'নিরাপত্তা যাচাই বা অনুমতিজনিত সমস্যা হয়েছে। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
            } else if (raw.includes('offline') || raw.includes('network') || raw.includes('unavailable')) {
              friendlyMsg = 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
            }
          } catch {
            // Keep default Bengali message
          }
        } else {
          friendlyMsg = err.message;
        }
      }
      setActionError((prev) => ({
        ...prev,
        [req.id]: friendlyMsg,
      }));
    } finally {
      setConfirmingId(null);
    }
  };

  const handleOpenCancelModal = (req: OrderRequest, order?: CustomerOrder) => {
    setCancelTarget({ req, order });
    setCancelReason('');
    setCancelError('');
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelling) return;
    setCancelling(true);
    setCancelError('');
    try {
      const { req, order } = cancelTarget;
      if (order) {
        const res = await cancelConfirmedOrderByCustomer({
          order,
          customerPhone,
          reason: cancelReason,
        });
        setActionSuccess((prev) => ({
          ...prev,
          [req.id]: res.stockRestoredNow
            ? 'আপনার অর্ডারটি বাতিল করা হয়েছে এবং স্টক স্বয়ংক্রিয়ভাবে সমন্বয় করা হয়েছে।'
            : 'আপনার অর্ডারটি সফলভাবে বাতিল করা হয়েছে।',
        }));
      } else {
        await cancelOrderRequestByCustomer({
          request: req,
          customerPhone,
          reason: cancelReason,
        });
        setActionSuccess((prev) => ({
          ...prev,
          [req.id]: 'আপনার অর্ডার রিকোয়েস্ট বাতিল করা হয়েছে। কোনো ইনভয়েস বা স্টক কাটা হয়নি।',
        }));
      }
      setCancelTarget(null);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'অর্ডার বাতিল করা যায়নি।');
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReturn = async () => {
    if (!returnTarget || submittingReturn) return;
    if (!returnReason.trim()) {
      setReturnError('রিটার্নের কারণ নির্বাচন করুন।');
      return;
    }
    setSubmittingReturn(true);
    setReturnError('');
    try {
      await submitCustomerReturnRequest({
        order: returnTarget.order,
        customerPhone,
        reason: returnReason,
        note: returnNote,
      });
      setActionSuccess((prev) => ({
        ...prev,
        [returnTarget.req.id]:
          'আপনার রিটার্ন রিকোয়েস্ট সফলভাবে জমা হয়েছে। দোকান মালিক পর্যালোচনা করে শীঘ্রই আপনাকে জানাবেন।',
      }));
      setReturnTarget(null);
      setReturnNote('');
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : 'রিটার্ন রিকোয়েস্ট জমা দেওয়া যায়নি।');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const toggleHistory = (id: string) => {
    setExpandedHistoryIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filterTabs: Array<{ key: CustomerFilterKey; label: string; count: number; highlight?: boolean }> = [
    { key: 'all', label: 'সব', count: counts.all },
    { key: 'awaiting', label: 'কনফার্ম করুন', count: counts.awaiting, highlight: counts.awaiting > 0 },
    { key: 'pending', label: 'যাচাই চলছে', count: counts.pending },
    { key: 'active', label: 'চলমান', count: counts.active },
    { key: 'delivered', label: 'সম্পন্ন', count: counts.delivered },
    { key: 'cancelled', label: 'বাতিল', count: counts.cancelled },
  ];

  if (!customerPhone) {
    const handleGuestAttachSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      setGuestPhoneError('');
      const parsed = parseCustomerMobileNumber(guestPhoneInput);
      if (!parsed.valid) {
        setGuestPhoneError(parsed.error || 'সঠিক মোবাইল নম্বর দিন।');
        return;
      }
      onAttachPhone?.(parsed.normalized);
    };

    return (
      <div className="max-w-md mx-auto bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-6 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] flex items-center justify-center mx-auto">
          <ShoppingBag className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[var(--theme-heading)]">আমার অর্ডার দেখতে মোবাইল নম্বর দিন</h2>
          <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed">
            আপনি বর্তমানে গেস্ট হিসেবে ব্রাউজ করছেন। আগের বা নতুন অর্ডার দেখতে আপনার মোবাইল নম্বরটি দিন অথবা পণ্য তালিকা দেখুন।
          </p>
        </div>
        <form onSubmit={handleGuestAttachSubmit} className="space-y-3 text-left">
          <input
            type="tel"
            inputMode="tel"
            placeholder="017XXXXXXXX"
            value={guestPhoneInput}
            onChange={(e) => {
              setGuestPhoneInput(e.target.value);
              if (guestPhoneError) setGuestPhoneError('');
            }}
            className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3.5 text-sm font-mono-num font-semibold text-[var(--theme-heading)] focus:bg-[var(--theme-input-bg)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
          />
          {guestPhoneError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
              {guestPhoneError}
            </div>
          )}
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
          >
            <Phone className="w-4 h-4 text-[var(--theme-on-dark-accent)]" />
            <span>অর্ডার দেখুন</span>
          </button>
        </form>
        <button
          type="button"
          onClick={onBrowseProducts}
          className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-white hover:bg-[var(--theme-bg)] text-[var(--theme-text-secondary)] text-xs font-semibold transition"
        >
          পণ্য তালিকা দেখুন
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[var(--theme-heading)]" />
            <h1 className="text-base sm:text-lg font-bold text-[var(--theme-heading)]">আমার অর্ডার ও রিকোয়েস্ট</h1>
          </div>
          <p className="text-xs text-[var(--theme-text-secondary)]">
            দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠানো হলে এখান থেকে পর্যালোচনা ও কনফার্ম করতে পারবেন।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {counts.awaiting > 0 && (
            <button
              type="button"
              onClick={() => setFilter('awaiting')}
              className="min-h-[38px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{counts.awaiting}টি অর্ডার কনফার্মের অপেক্ষায়</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setNowMs(Date.now());
              setTrashModalOpen(true);
            }}
            aria-label="মুছে ফেলা ইনভয়েস (Recycle Bin)"
            title="মুছে ফেলা ইনভয়েস (Recycle Bin)"
            className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-bg-soft)] hover:bg-[var(--theme-bg-hover)] border border-[var(--theme-border-strong)] text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>রিসাইকেল বিন</span>
            {recoverableTrashCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--theme-btn-secondary)] text-white text-[10px] font-bold font-mono-num inline-flex items-center justify-center leading-none">
                {recoverableTrashCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {trashNotice && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            trashNotice.type === 'ok'
              ? 'bg-[var(--theme-success-bg)] border-[var(--theme-success-border)] text-[var(--theme-success)]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{trashNotice.msg}</span>
          <button
            type="button"
            onClick={() => setTrashNotice(null)}
            className="p-1 rounded-lg hover:bg-black/5 shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {filterTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition inline-flex items-center gap-1.5 ${
              filter === tab.key
                ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                : tab.highlight
                  ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                  : 'bg-white text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:text-[var(--theme-heading)]'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-md ${
                filter === tab.key ? 'bg-white/20 text-white' : 'bg-[var(--theme-bg-soft)] text-[var(--theme-heading)]'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Cancelled Tab Multi-Select Delete Bar (Deep Emerald Green, White & Black Theme) */}
      {filter === 'cancelled' && cancelledVisibleIds.length > 0 && (
        !cancelMultiSelect ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-3.5 py-2.5 text-xs text-[var(--theme-text-primary)]">
            <span>
              একাধিক বাতিল ইনভয়েস ডিলিট করতে যেকোনোটিতে <strong className="text-[var(--theme-heading)]">Long Press</strong> করুন বা সিলেক্ট বাটনে ক্লিক করুন।
            </span>
            <button
              type="button"
              onClick={() => setCancelMultiSelect(true)}
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--theme-footer-bg)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition"
            >
              <CheckSquare className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
              <span>একাধিক সিলেক্ট</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--theme-footer-bg)] border border-[var(--theme-header-border)] px-3.5 py-3 text-xs text-white shadow-[0_8px_24px_rgba(32,37,34,0.18)]">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setSelectedCancelReqIds(allCancelledSelected ? [] : cancelledVisibleIds)
                }
                className="min-h-[36px] px-3 rounded-xl bg-[var(--theme-btn-primary-hover)] hover:bg-[var(--theme-btn-primary-hover)] border border-[var(--theme-btn-secondary)]/50 text-white font-bold inline-flex items-center gap-1.5 transition"
              >
                {allCancelledSelected ? (
                  <CheckSquare className="w-4 h-4 text-[var(--theme-badge)]" />
                ) : (
                  <Square className="w-4 h-4 text-[var(--theme-accent-soft)]" />
                )}
                <span>{allCancelledSelected ? 'Deselect All' : 'Select All'}</span>
              </button>
              <span className="font-semibold text-[var(--theme-border-strong)] font-mono-num">
                নির্বাচিত: <strong className="text-white">{validSelectedCancelIds.length}</strong> / {cancelledVisibleIds.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelMultiSelect(false);
                  setSelectedCancelReqIds([]);
                }}
                className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={validSelectedCancelIds.length === 0}
                onClick={() => {
                  setSingleCancelDeleteId(null);
                  setBulkCancelError('');
                  setConfirmBulkCancelDeleteOpen(true);
                }}
                className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 disabled:opacity-45 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete ({validSelectedCancelIds.length})</span>
              </button>
            </div>
          </div>
        )
      )}

      {/* Empty State */}
      {visibleOrderRequests.length === 0 ? (
        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-10 text-center space-y-3">
          <ShoppingBag className="w-10 h-10 text-[var(--theme-text-muted)] mx-auto" />
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-[var(--theme-heading)]">
              এখনও কোনো অর্ডার রিকোয়েস্ট নেই
            </h2>
            <p className="text-xs text-[var(--theme-text-secondary)] max-w-md mx-auto leading-relaxed">
              পণ্য তালিকা থেকে পছন্দের পণ্যে <strong>“অর্ডার রিকোয়েস্ট”</strong> বাটনে ক্লিক করে রিকোয়েস্ট পাঠান। WhatsApp-এ দাম আলোচনা শেষে দোকান থেকে চূড়ান্ত মূল্য পাঠানো হবে।
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseProducts}
            className="min-h-[42px] px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-2 transition"
          >
            <Package className="w-4 h-4" />
            <span>পণ্য তালিকা দেখুন</span>
          </button>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-8 text-center space-y-1.5">
          <Package className="w-7 h-7 text-[var(--theme-text-muted)] mx-auto" />
          <p className="text-xs font-semibold text-[var(--theme-heading)]">এই তালিকায় কোনো অর্ডার পাওয়া যায়নি</p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="text-xs font-bold text-[var(--theme-heading)] hover:underline"
          >
            সব অর্ডার দেখুন
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRequests.map((req) => {
            const linkedOrder = ordersByReqDocId.get(req.id);
            const effectiveStatus = linkedOrder?.status ?? req.status;
            const statusMeta = ORDER_STATUS_META[effectiveStatus];
            const isCancelled =
              effectiveStatus === 'CUSTOMER_CANCELLED' || effectiveStatus === 'ADMIN_CANCELLED';
            const isAwaiting = effectiveStatus === 'AWAITING_CUSTOMER_CONFIRMATION';
            const isPending = effectiveStatus === 'PENDING_ADMIN_REVIEW';
            const expired = isAwaiting && isOfferExpired(req.offerExpiry);
            const hasAdminPrice = req.adminFinalPrice > 0 || (linkedOrder?.adminFinalPrice ?? 0) > 0;
            const pricingUnit = linkedOrder?.adminFinalPrice ?? req.adminFinalPrice;
            const pricingDelivery = linkedOrder?.deliveryCharge ?? req.deliveryCharge;
            const pricingDiscount = linkedOrder?.discount ?? req.discount;
            const breakdown = hasAdminPrice
              ? calculateOrderTotal({
                  unitPrice: pricingUnit,
                  quantity: req.quantity,
                  deliveryCharge: pricingDelivery,
                  discount: pricingDiscount,
                })
              : null;

            const historyExpanded = Boolean(expandedHistoryIds[req.id]);
            const errMsg = actionError[req.id];
            const okMsg = actionSuccess[req.id];
            const invoiceNum = linkedOrder?.invoiceNumber || req.invoiceNumber;
            const paymentStatus = linkedOrder?.paymentStatus ?? req.paymentStatus;
            const paymentMeta = PAYMENT_STATUS_LABEL_BN[paymentStatus];
            const orderNum = linkedOrder?.orderNumber || req.orderNumber;
            const isConfirmBusy = confirmingId === req.id;

            const isSelectedCancel =
              filter === 'cancelled' && cancelMultiSelect && validSelectedCancelIds.includes(req.id);

            return (
              <article
                key={req.id}
                onPointerDown={(e) => startCancelLongPress(req.id, isCancelled, e)}
                onPointerMove={handleCancelLongPressMove}
                onPointerUp={clearLongPressTimer}
                onPointerCancel={clearLongPressTimer}
                onPointerLeave={clearLongPressTimer}
                onContextMenu={(e) => {
                  if (filter === 'cancelled' && isCancelled) {
                    e.preventDefault();
                  }
                }}
                onClick={() => {
                  if (longPressedRef.current) {
                    longPressedRef.current = false;
                    return;
                  }
                  if (filter === 'cancelled' && cancelMultiSelect && isCancelled) {
                    toggleCancelSelection(req.id);
                  }
                }}
                className={`bg-white rounded-2xl border overflow-hidden shadow-xs transition touch-pan-y ${
                  isSelectedCancel
                    ? 'border-[var(--theme-btn-secondary)] ring-2 ring-[var(--theme-btn-secondary)]/30 select-none'
                    : isAwaiting
                      ? 'border-blue-300 ring-1 ring-blue-100'
                      : 'border-[var(--theme-border)]'
                }`}
              >
                {/* Top Meta Bar */}
                <div
                  className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                    isSelectedCancel
                      ? 'bg-[var(--theme-success-bg)] border-[var(--theme-accent-soft)]'
                      : isAwaiting
                        ? 'bg-blue-50/70 border-blue-200'
                        : 'bg-[var(--theme-bg)] border-[var(--theme-border)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    {filter === 'cancelled' && cancelMultiSelect && isCancelled && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCancelSelection(req.id);
                        }}
                        aria-label={isSelectedCancel ? 'সিলেকশন বাদ দিন' : 'সিলেক্ট করুন'}
                        className="p-0.5 rounded-md hover:bg-[#D1FAE5]"
                      >
                        {isSelectedCancel ? (
                          <CheckSquare className="w-5 h-5 text-[var(--theme-heading)]" />
                        ) : (
                          <Square className="w-5 h-5 text-[var(--theme-text-secondary)]" />
                        )}
                      </button>
                    )}
                    <span className="font-mono-num font-bold text-[var(--theme-heading)]">
                      {req.requestId}
                    </span>
                    {orderNum && (
                      <span className="font-mono-num font-bold text-[var(--theme-heading)] bg-white border border-[var(--theme-border)] px-2 py-0.5 rounded-md text-[11px]">
                        অর্ডার: {orderNum}
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--theme-text-secondary)] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatBanglaTimestamp(req.requestedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${statusMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                      {statusMeta.labelBn}
                    </span>
                    {orderNum && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${paymentMeta.className}`}
                      >
                        <CreditCard className="w-3 h-3" />
                        পেমেন্ট: {paymentMeta.labelBn}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {/* Product & Delivery Info */}
                  <div className="flex items-start gap-3.5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
                      {req.productImageDataUrl ? (
                        <img
                          src={req.productImageDataUrl}
                          alt={req.productName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Footprints className="w-7 h-7 text-[var(--theme-text-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-sm sm:text-base font-bold text-[var(--theme-heading)] leading-snug">
                        {req.productName}
                      </h3>
                      <div className="text-xs text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                          কোড: <strong className="font-mono-num text-[var(--theme-heading)]">{req.productCode}</strong>
                        </span>
                        <span>· পরিমাণ: <strong className="text-[var(--theme-heading)]">{req.quantity}টি</strong></span>
                        {(linkedOrder?.selectedSize || req.selectedSize) && (
                          <span className="inline-flex items-center rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-[11px] font-bold text-[var(--theme-heading)]">
                            সাইজ: {linkedOrder?.selectedSize || req.selectedSize}
                          </span>
                        )}
                        {(linkedOrder?.selectedColor || req.selectedColor) && (
                          <span className="inline-flex items-center rounded-md bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] px-2 py-0.5 text-[11px] font-bold text-[var(--theme-heading)]">
                            রঙ: {linkedOrder?.selectedColor || req.selectedColor}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--theme-text-primary)] flex items-start gap-1.5 pt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--theme-heading)] shrink-0 mt-0.5" />
                        <span>
                          <strong>{req.customerName}</strong> ({req.customerPhone}) — {req.deliveryAddress}
                        </span>
                      </div>
                      {req.customerNote && (
                        <div className="text-[11px] text-[var(--theme-text-secondary)] bg-[var(--theme-bg)] border border-[var(--theme-bg-soft)] rounded-lg px-2.5 py-1.5">
                          আপনার নোট: {req.customerNote}
                        </div>
                      )}
                    </div>
                  </div>

                  {req.isCartOrder && Array.isArray(req.cartItems) && req.cartItems.length > 0 && (
                    <div className="rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-soft)] p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--theme-heading)]">
                        <span>অর্ডারকৃত পণ্যসমূহ ({req.cartItems.length}টি আইটেম · মোট {req.totalItemQuantity ?? req.quantity}টি পিস)</span>
                        {req.deliveryRuleLabel && (
                          <span className="text-[10.5px] font-semibold text-[var(--theme-text-secondary)]">{req.deliveryRuleLabel}</span>
                        )}
                      </div>
                      <div className="divide-y divide-[var(--theme-border)] bg-white rounded-lg border border-[var(--theme-border)] px-2.5">
                        {req.cartItems.map((ci, ciIdx) => (
                          <div key={`${ci.productId}_${ciIdx}`} className="py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-[var(--theme-heading)] truncate">{ci.productName}</p>
                              <p className="text-[10.5px] text-[var(--theme-text-secondary)] tabular-nums">
                                কোড: {ci.productCode}
                                {ci.selectedSize && ` · সাইজ: ${ci.selectedSize}`}
                                {ci.selectedColor && ` · রঙ: ${ci.selectedColor}`}
                                {` · পরিমাণ: ${ci.quantity}টি`}
                              </p>
                            </div>
                            <span className="font-bold text-[var(--theme-heading)] tabular-nums shrink-0">
                              {ci.unitPrice > 0 ? formatBDT(ci.lineTotal) : 'আলোচনা সাপেক্ষে'}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-semibold text-[var(--theme-text-primary)] tabular-nums">
                        <span>পণ্যের মূল্য: {formatBDT(req.subtotal ?? req.adminFinalPrice)} · ডেলিভারি চার্জ: {formatBDT(req.deliveryCharge)}</span>
                        <span className="text-xs font-extrabold text-[var(--theme-heading)]">সর্বমোট: {formatBDT(req.finalTotal)}</span>
                      </div>
                    </div>
                  )}

                  {req.isComboOrder && Array.isArray(req.comboItems) && req.comboItems.length > 0 && (
                    <div className="rounded-xl border border-[var(--theme-btn-secondary)] bg-[var(--theme-accent-soft)] p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--theme-accent-soft-text)]">
                        <span>কম্বো অফার: {req.comboName || req.productName}</span>
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[var(--theme-accent-soft)] border border-[var(--theme-btn-secondary)]">
                          {req.comboItems.length}টি পণ্য
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--theme-accent-soft)] bg-white rounded-lg border border-[var(--theme-accent-soft)] px-2.5">
                        {req.comboItems.map((ci, ciIdx) => (
                          <div key={`${ci.categoryId}_${ci.productId}_${ciIdx}`} className="py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-[var(--theme-accent-soft-text)] block">{ci.categoryName}</span>
                              <p className="font-bold text-[var(--theme-heading)] truncate">{ci.productName}</p>
                              <p className="text-[10.5px] text-[var(--theme-text-secondary)] tabular-nums">
                                কোড: {ci.productCode}
                                {ci.selectedSize && ` · সাইজ: ${ci.selectedSize}`}
                                {ci.selectedColor && ` · রঙ: ${ci.selectedColor}`}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-semibold text-[var(--theme-text-primary)] tabular-nums">
                        <span>
                          ফিক্সড কম্বো প্রাইস: {formatBDT(req.comboFixedPrice ?? req.adminFinalPrice)} · ডেলিভারি চার্জ: {formatBDT(req.deliveryCharge)}
                        </span>
                        <span className="text-xs font-extrabold text-[var(--theme-heading)]">সর্বমোট: {formatBDT(req.finalTotal)}</span>
                      </div>
                    </div>
                  )}

                  {/* Invoice & Payment Summary Notice (Once Confirmed or Generated) */}
                  {(invoiceNum || linkedOrder || req.orderType === 'direct') && (() => {
                    const cPayMethod = linkedOrder?.paymentMethod ?? req.paymentMethod ?? 'cod';
                    const cManualStatus = linkedOrder?.manualPaymentStatus ?? req.manualPaymentStatus ?? 'none';
                    const cManualName = linkedOrder?.manualPaymentMethodName ?? req.manualPaymentMethodName ?? '';
                    const cManualTrxId = linkedOrder?.manualPaymentTrxId ?? req.manualPaymentTrxId ?? '';
                    const cRejectReason = linkedOrder?.manualPaymentRejectReason ?? req.manualPaymentRejectReason ?? '';
                    const cIsManual = isManualMfsOrder({
                      manualPaymentStatus: cManualStatus,
                      paymentMethod: cPayMethod,
                    });
                    const cBrandKey: ManualPaymentBrandKey = resolveManualPaymentBrandKey(
                      cPayMethod,
                      linkedOrder?.manualPaymentMethodId ?? req.manualPaymentMethodId,
                      cManualName
                    );
                    return (
                    <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] px-3.5 py-2.5 text-xs text-[var(--theme-success)]">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 font-semibold flex-wrap">
                          <FileText className="w-4 h-4 shrink-0" />
                          <span>
                            {invoiceNum ? (
                              <>অফিসিয়াল ইনভয়েস: <strong className="font-mono-num">{invoiceNum}</strong></>
                            ) : (
                              <>অর্ডার ইনভয়েস প্রস্তুত ({orderNum})</>
                            )}
                          </span>
                          {cIsManual ? (
                            <span className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-md bg-white border border-[var(--theme-border)] text-[10.5px] font-bold text-[var(--theme-heading)]">
                              <PaymentBrandMark brandKey={cBrandKey} size="sm" />
                              <span>{cManualName || cPayMethod.toUpperCase()}</span>
                            </span>
                          ) : (
                            req.orderType === 'direct' && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-[var(--theme-success-border)] text-[10px] font-bold">
                                Cash on Delivery
                              </span>
                            )
                          )}
                          {cIsManual && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${
                                MANUAL_PAYMENT_STATUS_META[
                                  cManualStatus === 'none' ? 'pending_verification' : cManualStatus
                                ].badgeClass
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  MANUAL_PAYMENT_STATUS_META[
                                    cManualStatus === 'none' ? 'pending_verification' : cManualStatus
                                  ].dotColor
                                }`}
                              />
                              {MANUAL_PAYMENT_STATUS_META[
                                cManualStatus === 'none' ? 'pending_verification' : cManualStatus
                              ].labelBn}
                            </span>
                          )}
                          {(linkedOrder?.appliedCode ?? req.appliedCode) && (
                            <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-[10px] font-bold font-mono-num text-emerald-900">
                              {(linkedOrder?.appliedBenefitType ?? req.appliedBenefitType) === 'voucher' ? 'ভাউচার' : 'প্রোমো'}:{' '}
                              {linkedOrder?.appliedCode ?? req.appliedCode} (-৳{linkedOrder?.appliedDiscountAmount ?? req.appliedDiscountAmount ?? 0})
                            </span>
                          )}
                          {(linkedOrder?.paymentPlan ?? req.paymentPlan) === 'delivery_advance' && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-[10px] font-bold text-sky-900">
                              ডেলিভারি অগ্রিম ৳{linkedOrder?.advancePayAmount ?? req.advancePayAmount ?? 0}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                          <span>মোট: <strong>{formatBDT(linkedOrder?.finalTotal ?? req.finalTotal)}</strong></span>
                          <span>পরিশোধিত: <strong>{formatBDT(linkedOrder?.totalPaid ?? req.totalPaid ?? 0)}</strong></span>
                          <span>
                            বকেয়া:{' '}
                            <strong className={(linkedOrder?.dueAmount ?? req.dueAmount ?? (linkedOrder?.finalTotal ?? req.finalTotal)) > 0 ? 'text-amber-800' : 'text-emerald-800'}>
                              {formatBDT(
                                paymentStatus === 'cancelled'
                                  ? 0
                                  : (linkedOrder?.dueAmount ?? req.dueAmount ?? (linkedOrder?.finalTotal ?? req.finalTotal))
                              )}
                            </strong>
                          </span>
                          <span>স্ট্যাটাস: <strong>{paymentMeta.labelBn}</strong></span>
                          {cIsManual && cManualTrxId && (
                            <span>TrxID: <strong className="font-mono-num">{cManualTrxId}</strong></span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInvoiceTarget({ req, order: linkedOrder });
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>ইনভয়েস দেখুন</span>
                        </button>
                        {!isCancelled ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSoftDeleteTarget({
                                req,
                                order: linkedOrder,
                                invoiceNumber: invoiceNum || orderNum || req.requestId,
                                totalAmount: linkedOrder?.finalTotal ?? req.finalTotal ?? 0,
                              });
                            }}
                            title="Recycle Bin-এ পাঠান (৭ দিন পর্যন্ত রিকভারযোগ্য)"
                            aria-label="ইনভয়েস ডিলিট করুন"
                            className="min-h-[34px] min-w-[34px] rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 inline-flex items-center justify-center shrink-0 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSingleCancelDeleteId(req.id);
                              setBulkCancelError('');
                              setConfirmBulkCancelDeleteOpen(true);
                            }}
                            title="বাতিল ইনভয়েস স্থায়ীভাবে মুছুন"
                            aria-label="বাতিল ইনভয়েস ডিলিট করুন"
                            className="min-h-[34px] min-w-[34px] rounded-lg bg-white border border-[var(--theme-border)] hover:border-rose-300 hover:bg-rose-50 text-rose-700 inline-flex items-center justify-center shrink-0 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {cIsManual && cManualStatus === 'rejected' && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 leading-relaxed flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">
                            আপনার {cManualName || cPayMethod.toUpperCase()} পেমেন্ট যাচাইয়ে পাওয়া যায়নি (Rejected)
                          </div>
                          {cRejectReason ? (
                            <p className="mt-0.5">কারণ: {cRejectReason}</p>
                          ) : (
                            <p className="mt-0.5">অনুগ্রহ করে আমাদের সাথে যোগাযোগ করুন।</p>
                          )}
                        </div>
                      </div>
                    )}
                    </div>
                    );
                  })()}

                  {/* Locked Admin Final Price Breakdown (Final Order Review) */}
                  {breakdown && (
                    <div
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isAwaiting
                          ? 'bg-[var(--theme-bg)] border-blue-200'
                          : 'bg-[var(--theme-bg)] border-[var(--theme-border)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                          {isAwaiting
                            ? 'চূড়ান্ত অর্ডার পর্যালোচনা (দোকান থেকে নির্ধারিত মূল্য)'
                            : 'নির্ধারিত চূড়ান্ত মূল্য বিবরণী'}
                        </div>
                        {req.offerVersion > 1 && isAwaiting && (
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200">
                            সংশোধিত অফার (v{req.offerVersion})
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs sm:text-sm">
                        <div className="flex items-center justify-between text-[var(--theme-text-primary)]">
                          <span>পণ্যের চূড়ান্ত একক দাম</span>
                          <span className="font-mono-num font-semibold">{formatBDT(breakdown.unitPrice)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[var(--theme-text-primary)]">
                          <span>
                            পণ্যের মোট মূল্য ({breakdown.quantity} × {formatBDT(breakdown.unitPrice)})
                          </span>
                          <span className="font-mono-num font-semibold">{formatBDT(breakdown.productTotal)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[var(--theme-text-primary)]">
                          <span>ডেলিভারি চার্জ</span>
                          <span className="font-mono-num font-semibold">{formatBDT(breakdown.deliveryCharge)}</span>
                        </div>
                        {breakdown.discount > 0 && (
                          <div className="flex items-center justify-between text-[var(--theme-success)]">
                            <span>ডিসকাউন্ট (ছাড়)</span>
                            <span className="font-mono-num font-semibold">− {formatBDT(breakdown.discount)}</span>
                          </div>
                        )}
                        <div className="pt-2 border-t border-[var(--theme-border-strong)] flex items-center justify-between text-sm sm:text-base font-bold text-[var(--theme-heading)]">
                          <span>সর্বমোট প্রদেয় মূল্য</span>
                          <span className="font-mono-num">{formatBDT(breakdown.finalTotal)}</span>
                        </div>
                      </div>

                      {req.adminNote && (
                        <div className="rounded-xl bg-white border border-[var(--theme-border)] p-2.5 text-xs text-[var(--theme-text-primary)]">
                          <strong className="text-[var(--theme-heading)]">দোকানের নোট:</strong> {req.adminNote}
                        </div>
                      )}

                      {isAwaiting && req.offerExpiry && (
                        <div
                          className={`text-[11px] flex items-center gap-1.5 font-semibold ${
                            expired ? 'text-rose-700' : 'text-[var(--theme-text-secondary)]'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {expired
                              ? `এই অফারটির মেয়াদ শেষ হয়ে গেছে (${formatBanglaTimestamp(req.offerExpiry)})। নতুন দামের জন্য দোকানে যোগাযোগ করুন।`
                              : `অফারের মেয়াদ: ${formatBanglaTimestamp(req.offerExpiry)} পর্যন্ত`}
                          </span>
                        </div>
                      )}

                      {isAwaiting && (
                        <div className="pt-1 space-y-2.5">
                          <p className="text-[11px] text-[var(--theme-text-primary)]">
                            উপরের দাম, ডেলিভারি চার্জ ও ঠিকানা সঠিক থাকলে <strong>“অর্ডার কনফার্ম করুন”</strong> বাটনে ক্লিক করুন। আপনি দাম পরিবর্তন করতে পারবেন না — পরিবর্তন চাইলে দোকানে যোগাযোগ করুন।
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              disabled={isConfirmBusy || expired}
                              onClick={() => handleConfirmOrder(req)}
                              className="min-h-[46px] px-4 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>
                                {isConfirmBusy ? 'কনফার্ম হচ্ছে...' : 'অর্ডার কনফার্ম করুন'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={isConfirmBusy}
                              onClick={() => handleOpenCancelModal(req, linkedOrder)}
                              className="min-h-[46px] px-4 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-50"
                            >
                              <Ban className="w-4 h-4 shrink-0" />
                              <span>বাতিল করুন</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pending Admin Review Notice + Optional Customer Cancel */}
                  {isPending && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <p className="text-xs text-amber-950 leading-relaxed">
                        আপনার অর্ডার রিকোয়েস্ট গ্রহণ করা হয়েছে। দোকান থেকে চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করে পাঠানো হবে।
                      </p>
                      <button
                        type="button"
                        onClick={() => handleOpenCancelModal(req, linkedOrder)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>রিকোয়েস্ট বাতিল</span>
                      </button>
                    </div>
                  )}

                  {/* Stock Shortage Notice */}
                  {(req.stockShortage || linkedOrder?.stockShortage) && !isCancelled && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <strong>স্টক সংকট:</strong> এই মুহূর্তে পণ্যটির পর্যাপ্ত স্টক নেই। অনুগ্রহ করে দোকানে যোগাযোগ করুন।
                        {shopPhone && (
                          <span className="ml-1 font-mono-num font-bold">({shopPhone})</span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Inline Action Feedback */}
                  {errMsg && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                      {errMsg}
                    </div>
                  )}
                  {okMsg && (
                    <div className="rounded-xl bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] p-3 text-xs font-semibold text-[var(--theme-success)] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{okMsg}</span>
                    </div>
                  )}

                  {/* Customer Cancel Action for CONFIRMED / PROCESSING / READY_FOR_DELIVERY (until SHIPPED) */}
                  {linkedOrder && !isCancelled && effectiveStatus !== 'DELIVERED' && (
                    canCustomerCancelStatus(effectiveStatus) ? (
                      <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <p className="text-[11.5px] text-[var(--theme-text-secondary)]">
                          কুরিয়ারে পাঠানোর আগ পর্যন্ত যেকোনো সময় আপনি এই অর্ডারটি বাতিল করতে পারবেন।
                        </p>
                        <button
                          type="button"
                          onClick={() => handleOpenCancelModal(req, linkedOrder)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>অর্ডার বাতিল করুন</span>
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                        অর্ডারটি কুরিয়ারে পাঠানো হয়ে যাওয়ায় এখন সাধারণভাবে বাতিল করা যাবে না। জরুরি প্রয়োজনে দোকানে যোগাযোগ করুন।
                      </div>
                    )
                  )}

                  {/* Cancellation Banner (shows role + mandatory reason + time) */}
                  {isCancelled && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 space-y-1">
                      <div className="font-bold flex flex-wrap items-center gap-1.5">
                        <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{statusMeta.labelBn}</span>
                        {(linkedOrder?.cancelledByRole || req.cancelledByRole) && (
                          <span className="rounded bg-white border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                            {(linkedOrder?.cancelledByRole || req.cancelledByRole) === 'owner'
                              ? 'মালিক কর্তৃক বাতিল'
                              : (linkedOrder?.cancelledByRole || req.cancelledByRole) === 'staff'
                                ? 'স্টাফ কর্তৃক বাতিল'
                                : 'কাস্টমার কর্তৃক বাতিল'}
                          </span>
                        )}
                      </div>
                      {(linkedOrder?.cancelReason || req.cancelReason) && (
                        <p className="text-[11.5px] font-medium">
                          কারণ: {linkedOrder?.cancelReason || req.cancelReason}
                        </p>
                      )}
                      {(linkedOrder?.cancelledAt || req.cancelledAt) && (
                        <p className="text-[10.5px] text-rose-700">
                          সময়: {formatBanglaTimestamp(linkedOrder?.cancelledAt || req.cancelledAt || '')}
                        </p>
                      )}
                    </div>
                  )}

                  {/* 24-Hour Product Return Policy & Refund Status (DELIVERED orders) */}
                  {linkedOrder && effectiveStatus === 'DELIVERED' && (() => {
                    const retStatus = linkedOrder.returnStatus ?? 'NONE';
                    const retMeta = RETURN_STATUS_META[retStatus];
                    const refStatus = linkedOrder.refundStatus ?? 'none';
                    const refMeta = REFUND_STATUS_META[refStatus];
                    const remainingMs = getReturnWindowRemainingMs(
                      linkedOrder.deliveredAtServer,
                      linkedOrder.deliveredAt,
                      nowMs
                    );
                    const refundable = calculateRefundableProductAmount({
                      adminFinalPrice: linkedOrder.adminFinalPrice,
                      quantity: linkedOrder.quantity,
                      discount: linkedOrder.discount,
                    });

                    if (retStatus === 'NONE') {
                      return remainingMs > 0 ? (
                        <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-3.5 space-y-2.5 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                            <div className="space-y-0.5">
                              <div className="font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                                <RotateCcw className="w-4 h-4 shrink-0" />
                                <span>২৪ ঘণ্টা রিটার্ন পলিসি চালু আছে</span>
                              </div>
                              <p className="text-[11px] text-[var(--theme-text-primary)]">
                                অবশিষ্ট সময়:{' '}
                                <strong className="font-mono-num text-[var(--theme-heading)]">
                                  {formatRemainingDurationBn(remainingMs)}
                                </strong>
                                {' · '}ফেরতযোগ্য পণ্যের মূল্য: <strong>{formatBDT(refundable)}</strong> (মূল ডেলিভারি চার্জ অফেরতযোগ্য; রিটার্ন কুরিয়ার চার্জ Bapari Shop বহন করবে)।
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnTarget({ req, order: linkedOrder });
                                setReturnReason(RETURN_REASONS[0]);
                                setReturnNote('');
                                setReturnError('');
                              }}
                              className="min-h-[38px] px-3.5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>রিটার্ন রিকোয়েস্ট করুন</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-3.5 py-2.5 text-[11px] text-[var(--theme-text-secondary)]">
                          ডেলিভারি সম্পন্ন হওয়ার ২৪ ঘণ্টা সময়সীমা শেষ হয়ে যাওয়ায় সাধারণ রিটার্ন রিকোয়েস্ট বন্ধ আছে। বিশেষ প্রয়োজনে দোকানের সাথে যোগাযোগ করুন।
                        </div>
                      );
                    }

                    return (
                      <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-bg)] p-3.5 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                            <RotateCcw className="w-4 h-4 text-[var(--theme-heading)]" />
                            <span>রিটার্ন ও রিফান্ড তথ্য</span>
                            {linkedOrder.returnOverride24h && (
                              <span className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                স্পেশাল অনুমোদন
                              </span>
                            )}
                          </div>
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${retMeta.className}`}>
                            {retMeta.labelBn}
                          </span>
                        </div>
                        {linkedOrder.returnReason && (
                          <div className="text-[var(--theme-text-primary)]">
                            <strong>রিটার্নের কারণ:</strong> {linkedOrder.returnReason}
                            {linkedOrder.returnNote ? ` — ${linkedOrder.returnNote}` : ''}
                          </div>
                        )}
                        {retStatus === 'APPROVED' && linkedOrder.returnInstructions && (
                          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-[11.5px] text-emerald-950">
                            <strong>নির্দেশনা:</strong> {linkedOrder.returnInstructions}
                          </div>
                        )}
                        {linkedOrder.returnCourierNote && (
                          <div className="text-[11px] font-semibold text-[var(--theme-heading)]">
                            {linkedOrder.returnCourierNote}
                          </div>
                        )}
                        {retStatus === 'REJECTED' && linkedOrder.returnRejectReason && (
                          <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-[11.5px] text-rose-900">
                            <strong>প্রত্যাখ্যানের কারণ:</strong> {linkedOrder.returnRejectReason}
                          </div>
                        )}
                        <div className="pt-2 border-t border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2 tabular-nums">
                          <div className="text-[11px] text-[var(--theme-text-secondary)]">
                            ফেরতযোগ্য পণ্যের মূল্য:{' '}
                            <strong className="text-[var(--theme-heading)]">
                              {formatBDT(linkedOrder.refundAmount ?? refundable)}
                            </strong>
                            {' · '}মূল ডেলিভারি চার্জ ({formatBDT(linkedOrder.deliveryCharge)}) অফেরতযোগ্য
                          </div>
                          <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${refMeta.className}`}>
                            {refMeta.labelBn}
                          </span>
                        </div>
                        {linkedOrder.refundStatus === 'refunded' && (
                          <div className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                            রিফান্ড সম্পন্ন হয়েছে: <strong>{formatBDT(linkedOrder.refundAmount ?? refundable)}</strong>
                            {linkedOrder.refundMethod ? ` (${linkedOrder.refundMethod})` : ''}
                            {linkedOrder.refundReference ? ` · Ref: ${linkedOrder.refundReference}` : ''}
                            {linkedOrder.refundedAt ? ` · ${formatBanglaTimestamp(linkedOrder.refundedAt)}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Order Journey — 5-Stage Order Tracking UI */}
                  {!isCancelled && (
                    <div className="pt-2 border-t border-[var(--theme-bg-soft)]">
                      <OrderJourneyTracker
                        orderId={orderNum || req.requestId}
                        status={effectiveStatus}
                        updatedAtLabel={
                          linkedOrder?.deliveredAt ||
                          linkedOrder?.updatedAt ||
                          req.customerResponseAt ||
                          req.offerSentAt ||
                          req.requestedAt
                            ? formatBanglaTimestamp(
                                linkedOrder?.deliveredAt ||
                                  linkedOrder?.updatedAt ||
                                  req.customerResponseAt ||
                                  req.offerSentAt ||
                                  req.requestedAt
                              )
                            : undefined
                        }
                      />
                    </div>
                  )}

                  {/* Delivery Confirmation & Optional Product Review (directly below Order Journey) */}
                  {linkedOrder && effectiveStatus === 'DELIVERED' && (
                    <DeliveryConfirmationAndReview
                      order={
                        localConfirmedMap[linkedOrder.id] && !linkedOrder.customerConfirmedReceived
                          ? {
                              ...linkedOrder,
                              customerConfirmedReceived: true,
                              customerConfirmedReceivedAt: localConfirmedMap[linkedOrder.id],
                            }
                          : linkedOrder
                      }
                      customerPhone={customerPhone}
                      existingReviews={orderReviews}
                      onOrderConfirmed={(oid, confirmedAt) =>
                        setLocalConfirmedMap((prev) => ({ ...prev, [oid]: confirmedAt }))
                      }
                      onReviewSubmitted={(rev) =>
                        setOrderReviews((prev) => {
                          if (prev.some((x) => x.id === rev.id)) return prev;
                          return [rev, ...prev];
                        })
                      }
                    />
                  )}

                  {/* Collapsible Immutable History */}
                  <div className="pt-2 border-t border-[var(--theme-bg-soft)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleHistory(req.id)}
                        className="text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5 hover:underline"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>স্ট্যাটাস ইতিহাস</span>
                        {historyExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {shopPhone && formatCustomerHelpTelHref(shopPhone) && (
                        <a
                          href={formatCustomerHelpTelHref(shopPhone)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)] inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>সাহায্যের জন্য কল করুন</span>
                        </a>
                      )}
                    </div>

                    {historyExpanded && <OrderHistoryBlock requestDocId={req.id} />}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* In-App Cancel Confirmation Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !cancelling && setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold truncate">অর্ডার বাতিল নিশ্চিত করুন</h3>
                <p className="text-[11px] text-rose-100 font-mono-num">
                  {cancelTarget.order?.orderNumber || cancelTarget.req.requestId}
                </p>
              </div>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[var(--theme-text-primary)] leading-relaxed">
                আপনি কি নিশ্চিত যে <strong>{cancelTarget.req.productName}</strong> অর্ডারটি বাতিল করতে চান?
                {cancelTarget.order
                  ? ' কুরিয়ারে পাঠানোর আগেই বাতিল করা হচ্ছে — অর্ডারের স্টক স্বয়ংক্রিয়ভাবে দোকানে ফেরত যাবে।'
                  : ' কনফার্ম করার আগে বাতিল করলে কোনো ইনভয়েস তৈরি হবে না বা স্টক কাটা হবে না।'}
              </p>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[var(--theme-heading)]">বাতিলের কারণ (ঐচ্ছিক)</span>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="যেমন: ভুল সাইজ অর্ডার করেছি / আপাতত নিচ্ছি না"
                  className="w-full rounded-xl border border-[var(--theme-border-strong)] p-3 text-sm focus:outline-none focus:border-rose-600"
                />
              </label>

              {cancelError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {cancelError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setCancelTarget(null)}
                  className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold hover:bg-[var(--theme-border)]"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="min-h-[42px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-60"
                >
                  {cancelling ? 'বাতিল হচ্ছে...' : 'হ্যাঁ, বাতিল করুন'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 24-Hour Return Request Modal */}
      {returnTarget && (() => {
        const { order } = returnTarget;
        const refundable = calculateRefundableProductAmount({
          adminFinalPrice: order.adminFinalPrice,
          quantity: order.quantity,
          discount: order.discount,
        });
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            onClick={() => !submittingReturn && setReturnTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">রিটার্ন রিকোয়েস্ট জমা দিন</h3>
                  <p className="text-[11px] text-[var(--theme-on-dark-accent)] font-mono-num">{order.orderNumber}</p>
                </div>
                <button
                  type="button"
                  disabled={submittingReturn}
                  onClick={() => setReturnTarget(null)}
                  className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-amber-950 leading-relaxed">
                  <div className="font-bold">রিটার্ন ও রিফান্ড নীতিমালা:</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    <li>মূল ডেলিভারি চার্জ (<strong>{formatBDT(order.deliveryCharge)}</strong>) <strong>অফেরতযোগ্য</strong>।</li>
                    <li>রিটার্ন কুরিয়ার চার্জ সম্পূর্ণ <strong>Bapari Shop বহন করবে</strong> (আপনার খরচ ৳০)।</li>
                    <li>অনুমোদনের পর শুধুমাত্র পণ্যের মূল্য <strong>{formatBDT(refundable)}</strong> রিফান্ড করা হবে।</li>
                  </ul>
                </div>

                <label className="block space-y-1">
                  <span className="font-bold text-[var(--theme-heading)]">রিটার্নের কারণ *</span>
                  <select
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
                  >
                    {RETURN_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {reason}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-bold text-[var(--theme-heading)]">বিস্তারিত নোট (ঐচ্ছিক)</span>
                  <textarea
                    rows={3}
                    value={returnNote}
                    onChange={(e) => setReturnNote(e.target.value)}
                    placeholder="পণ্যের সমস্যা বা বিস্তারিত তথ্য লিখুন..."
                    className="w-full rounded-xl border border-[var(--theme-border-strong)] p-3 text-sm"
                  />
                </label>

                {returnError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                    {returnError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submittingReturn}
                    onClick={() => setReturnTarget(null)}
                    className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold"
                  >
                    বাতিল
                  </button>
                  <button
                    type="button"
                    disabled={submittingReturn}
                    onClick={handleSubmitReturn}
                    className="min-h-[42px] rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold disabled:opacity-60"
                  >
                    {submittingReturn ? 'জমা হচ্ছে...' : 'রিকোয়েস্ট পাঠান'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Read-Only Customer Invoice & Payment History Modal */}
      {invoiceTarget && (() => {
        const { req, order } = invoiceTarget;
        const unitPrice = order?.adminFinalPrice ?? req.adminFinalPrice;
        const deliveryCharge = order?.deliveryCharge ?? req.deliveryCharge;
        const otherCharges = Number(order?.otherCharges ?? req.otherCharges ?? 0);
        const discount = order?.discount ?? req.discount;
        const calc = calculateOrderTotal({
          unitPrice,
          quantity: req.quantity,
          deliveryCharge,
          otherCharges,
          discount,
        });
        const totalPaid = Number(order?.totalPaid ?? req.totalPaid ?? 0);
        const paymentStatus = order?.paymentStatus ?? req.paymentStatus;
        const dueAmount =
          paymentStatus === 'cancelled'
            ? 0
            : Math.max(0, Number(order?.dueAmount ?? req.dueAmount ?? (calc.finalTotal - totalPaid)));
        const payMeta = PAYMENT_STATUS_LABEL_BN[paymentStatus];
        const history = order?.paymentHistory ?? req.paymentHistory ?? [];
        const invNo = order?.invoiceNumber || req.invoiceNumber || order?.orderNumber || req.orderNumber || req.requestId;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setInvoiceTarget(null)}
          >
            <div
              className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] max-h-[90dvh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--theme-on-dark-accent)] font-bold">BAPARI SHOP · কাস্টমার ইনভয়েস</div>
                  <h3 className="text-sm sm:text-base font-bold font-mono-num truncate">{invNo}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInvoiceTarget(null)}
                  className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15 shrink-0"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--theme-border)]">
                  <div>
                    <div className="text-[11px] text-[var(--theme-text-secondary)]">কাস্টমার</div>
                    <div className="font-bold text-sm text-[var(--theme-heading)]">{req.customerName}</div>
                    <div className="font-mono-num text-[var(--theme-text-secondary)]">{req.customerPhone}</div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${payMeta.className}`}>
                    {payMeta.labelBn}
                  </span>
                </div>

                <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--theme-text-secondary)]">ডেলিভারি ঠিকানা</div>
                  <div className="text-[var(--theme-heading)]">{req.deliveryAddress}</div>
                </div>

                {/* Product & Financial Breakdown */}
                <div className="rounded-xl border border-[var(--theme-border)] overflow-hidden">
                  <div className="bg-[var(--theme-bg-soft)] px-3.5 py-2 font-bold text-[var(--theme-heading)]">পণ্যের বিবরণ</div>
                  <div className="p-3.5 space-y-2">
                    <div className="flex justify-between gap-2">
                      <div>
                        <div className="font-bold text-[var(--theme-heading)]">{req.productName}</div>
                        <div className="text-[11px] text-[var(--theme-text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>কোড: {req.productCode} · পরিমাণ: {req.quantity}টি</span>
                          {(order?.selectedSize || req.selectedSize) && (
                            <span className="font-bold text-[var(--theme-heading)]">
                              · সাইজ: {order?.selectedSize || req.selectedSize}
                            </span>
                          )}
                          {(order?.selectedColor || req.selectedColor) && (
                            <span className="font-bold text-[var(--theme-heading)]">
                              · রঙ: {order?.selectedColor || req.selectedColor}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-[var(--theme-heading)] shrink-0">
                        {formatBDT(calc.productTotal)}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-[var(--theme-bg-soft)] space-y-1.5 tabular-nums">
                      <div className="flex justify-between text-[var(--theme-text-secondary)]">
                        <span>পণ্যের মূল্য ({req.quantity} × {formatBDT(calc.unitPrice)})</span>
                        <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{formatBDT(calc.productTotal)}</span>
                      </div>
                      <div className="flex justify-between text-[var(--theme-text-secondary)]">
                        <span>ডেলিভারি চার্জ</span>
                        <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{formatBDT(calc.deliveryCharge)}</span>
                      </div>
                      {calc.otherCharges > 0 && (
                        <div className="flex justify-between text-[var(--theme-text-secondary)]">
                          <span>অন্যান্য চার্জ</span>
                          <span className="font-mono-num font-semibold text-[var(--theme-heading)]">{formatBDT(calc.otherCharges)}</span>
                        </div>
                      )}
                      {calc.discount > 0 && (
                        <div className="flex justify-between text-[var(--theme-success)]">
                          <span>ছাড় / ডিসকাউন্ট</span>
                          <span className="font-mono-num font-semibold">− {formatBDT(calc.discount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-[var(--theme-border-strong)] text-sm font-bold text-[var(--theme-heading)]">
                        <span>মোট বিল (Total Amount)</span>
                        <span className="font-mono-num">{formatBDT(calc.finalTotal)}</span>
                      </div>
                      <div className="flex justify-between text-[var(--theme-success)] font-bold">
                        <span>পরিশোধিত (Paid Amount)</span>
                        <span className="font-mono-num">{formatBDT(totalPaid)}</span>
                      </div>
                      <div className="flex justify-between text-[var(--theme-error)] font-bold text-sm">
                        <span>বকেয়া (Due Amount)</span>
                        <span className="font-mono-num">{formatBDT(dueAmount)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Read-Only Payment History */}
                <div className="rounded-xl border border-[var(--theme-border)] overflow-hidden">
                  <div className="bg-[var(--theme-bg-soft)] px-3.5 py-2 font-bold text-[var(--theme-heading)]">
                    পেমেন্ট হিস্ট্রি (Payment History)
                  </div>
                  {history.length === 0 ? (
                    <div className="p-3.5 text-[var(--theme-text-secondary)] text-center">
                      {(order?.manualPaymentStatus ?? req.manualPaymentStatus) === 'pending_verification'
                        ? `আপনার পাঠানো পেমেন্ট তথ্য${(order?.manualPaymentTrxId ?? req.manualPaymentTrxId) ? ` (TrxID: ${order?.manualPaymentTrxId ?? req.manualPaymentTrxId})` : ''} যাচাইয়ের অপেক্ষায় রয়েছে (Pending Verification)।`
                        : (order?.manualPaymentStatus ?? req.manualPaymentStatus) === 'paid'
                          ? `আপনার ম্যানুয়াল পেমেন্ট${(order?.manualPaymentTrxId ?? req.manualPaymentTrxId) ? ` (TrxID: ${order?.manualPaymentTrxId ?? req.manualPaymentTrxId})` : ''} অ্যাডমিন কর্তৃক যাচাই ও নিশ্চিত (Paid) করা হয়েছে।`
                          : (order?.manualPaymentStatus ?? req.manualPaymentStatus) === 'rejected'
                            ? `আপনার পেমেন্ট${(order?.manualPaymentTrxId ?? req.manualPaymentTrxId) ? ` (TrxID: ${order?.manualPaymentTrxId ?? req.manualPaymentTrxId})` : ''} যাচাইয়ে পাওয়া যায়নি।${(order?.manualPaymentRejectReason ?? req.manualPaymentRejectReason) ? ` কারণ: ${order?.manualPaymentRejectReason ?? req.manualPaymentRejectReason}` : ''}`
                            : 'এখনও কোনো পেমেন্ট রেকর্ড যুক্ত হয়নি। (Cash on Delivery হলে পণ্য হাতে পেয়ে পরিশোধ করবেন।)'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--theme-bg-soft)]">
                      {history.map((p) => (
                        <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[var(--theme-heading)]">
                              {PAYMENT_METHOD_META[p.method]?.labelBn ?? p.method}
                            </div>
                            <div className="text-[11px] text-[var(--theme-text-secondary)]">
                              {p.paymentDate}
                              {p.paymentTime ? ` · ${p.paymentTime}` : ''}
                              {p.reference ? ` · TrxID: ${p.reference}` : ''}
                            </div>
                            {p.note && (
                              <div className="text-[11px] text-[var(--theme-text-secondary)] truncate">{p.note}</div>
                            )}
                          </div>
                          <span className="font-mono-num font-bold text-[var(--theme-success)] shrink-0">
                            {formatBDT(p.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setInvoiceTarget(null)}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--theme-btn-primary)] text-white font-bold hover:bg-[var(--theme-btn-primary-hover)]"
                >
                  বন্ধ করুন
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirmed Invoice 7-Day Soft Delete Confirmation Modal */}
      {softDeleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !softDeleting && setSoftDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold truncate">
                  ইনভয়েস Recycle Bin-এ পাঠান
                </h3>
                <p className="text-[11px] text-[var(--theme-badge)] font-mono-num">
                  {softDeleteTarget.invoiceNumber}
                </p>
              </div>
              <button
                type="button"
                disabled={softDeleting}
                onClick={() => setSoftDeleteTarget(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-[var(--theme-text-primary)]">
              <p className="leading-relaxed">
                <strong>{softDeleteTarget.req.productName}</strong>-এর ইনভয়েসটি মুছে ফেললে এটি সরাসরি স্থায়ীভাবে ডিলিট হবে না — বরং <strong>Recycle Bin-এ ৭ দিনের জন্য</strong> সংরক্ষিত থাকবে।
              </p>
              <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-3 text-xs text-[var(--theme-heading)]">
                ৭ দিনের মধ্যে যেকোনো সময় এটি <strong>Recover</strong> করে ফিরে পেতে পারবেন। ৭ দিন পর এটি স্বয়ংক্রিয়ভাবে স্থায়ীভাবে মুছে যাবে।
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={softDeleting}
                  onClick={() => setSoftDeleteTarget(null)}
                  className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold hover:bg-[var(--theme-border)]"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={softDeleting}
                  onClick={handleConfirmSoftDelete}
                  className="min-h-[42px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{softDeleting ? 'পাঠানো হচ্ছে...' : 'Recycle Bin-এ পাঠান'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancelled Invoices Permanent Delete Confirmation Modal (Deep Emerald Green, White & Black Theme) */}
      {confirmBulkCancelDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => {
            if (bulkDeletingCancelled) return;
            setConfirmBulkCancelDeleteOpen(false);
            setSingleCancelDeleteId(null);
            setBulkCancelError('');
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[var(--theme-footer-bg)] text-white flex items-center justify-between gap-3 border-b border-[var(--theme-header-border)]">
              <div className="min-w-0 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold">
                    বাতিল ইনভয়েস স্থায়ীভাবে মুছুন
                  </h3>
                  <p className="text-[11px] text-[var(--theme-accent-soft)] font-mono-num">
                    নির্বাচিত: {singleCancelDeleteId ? 1 : validSelectedCancelIds.length}টি ইনভয়েস
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={bulkDeletingCancelled}
                onClick={() => {
                  setConfirmBulkCancelDeleteOpen(false);
                  setSingleCancelDeleteId(null);
                  setBulkCancelError('');
                }}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs sm:text-sm text-[var(--theme-heading)]">
              <p className="leading-relaxed text-[var(--theme-text-primary)]">
                আপনি কি নিশ্চিত যে আপনার নির্বাচিত{' '}
                <strong className="text-[var(--theme-heading)]">
                  {singleCancelDeleteId ? 1 : validSelectedCancelIds.length}টি বাতিল ইনভয়েস
                </strong>{' '}
                স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।
              </p>
              <div className="rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-3 text-xs text-[var(--theme-heading)]">
                <strong>নিরাপত্তা নিশ্চয়তা:</strong> এতে মূল অর্ডার রেকর্ড, স্টক, পেমেন্ট বা হিসাব কোনোভাবেই পরিবর্তন হবে না।
              </div>
              {bulkCancelError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{bulkCancelError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={bulkDeletingCancelled}
                  onClick={() => {
                    setConfirmBulkCancelDeleteOpen(false);
                    setSingleCancelDeleteId(null);
                    setBulkCancelError('');
                  }}
                  className="min-h-[44px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold hover:bg-[var(--theme-border)] transition"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={bulkDeletingCancelled}
                  onClick={handleConfirmBulkDeleteCancelled}
                  className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{bulkDeletingCancelled ? 'মুছে ফেলা হচ্ছে...' : 'হ্যাঁ, স্থায়ীভাবে মুছুন'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recycle Bin / Deleted Invoice History Modal */}
      {trashModalOpen && (
        <CustomerInvoiceTrashModal
          entries={trashEntries}
          nowMs={nowMs}
          onClose={() => setTrashModalOpen(false)}
          onRecover={async (entry) => {
            await recoverCustomerInvoiceFromTrash(entry.id);
          }}
          onPermanentDelete={async (entry) => {
            await permanentlyPurgeCustomerTrashEntry(entry.id);
          }}
        />
      )}
    </div>
  );
};
