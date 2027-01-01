import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FilePlus2,
  FileText,
  Footprints,
  Gift,
  History,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  Star,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { CourierLabelModal } from '../components/CourierLabelModal';
import { OrderJourneyTracker } from '../components/OrderJourneyTracker';
import { PaymentBrandMark } from '../components/PaymentBrandMark';
import { PaymentModal, type PaymentSubmitEntry } from '../components/PaymentModal';
import { cancelCloudInvoice, saveCourierMeta } from '../firebase/cloudStore';
import {
  finalizeConfirmedOrderWithInvoice,
  reviewReturnRequestByOwner,
  sendAdminFinalOrderOffer,
  subscribeOrderHistory,
  updateAdminOrderStatus,
  updateOrderRefundByOwner,
  verifyManualOrderPayment,
} from '../firebase/orderStore';
import {
  cancelComboOrderByAdmin,
  confirmComboOrderByAdmin,
} from '../firebase/comboStore';
import type {
  BusinessSettings,
  Customer,
  CustomerOrder,
  Invoice,
  OrderRequest,
  OrderStatus,
  OrderStatusHistoryEntry,
  PaymentMethod,
  Product,
  ProductCost,
  ProductReview,
  SalesProfitLedgerEntry,
  UserRoleProfile,
} from '../types/business';
import { fetchReviewsByOrderIds } from '../firebase/reviewStore';
import { formatBanglaTimestamp } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';
import { buildLabelDataFromOrder } from '../utils/courierLabel';
import {
  calculateOrderTotal,
  calculateRefundableProductAmount,
  formatRemainingDurationBn,
  getReturnWindowRemainingMs,
  isOfferExpired,
  ORDER_STATUS_META,
  PAYMENT_STATUS_LABEL_BN,
  REFUND_STATUS_META,
  RETURN_STATUS_META,
} from '../utils/orders';
import {
  getBrandPalette,
  isManualMfsOrder,
  MANUAL_PAYMENT_STATUS_META,
  resolveManualPaymentBrandKey,
} from '../utils/paymentSettings';
import type { ManualPaymentBrandKey } from '../types/business';

interface AdminOrdersViewProps {
  orderRequests: OrderRequest[];
  orders: CustomerOrder[];
  products: Product[];
  productCosts: ProductCost[] | null;
  customers: Customer[];
  invoices: Invoice[];
  salesProfitLedger: SalesProfitLedgerEntry[] | null;
  settings: BusinessSettings;
  actor: UserRoleProfile;
  onOpenInvoice: (invoiceId: string) => void;
  onAddPayments?: (
    invoiceId: string,
    entries: PaymentSubmitEntry[],
    allowAdvance: boolean
  ) => Promise<void>;
}

type AdminOrderTab = 'pending' | 'payment_verify' | 'awaiting' | 'confirmed' | 'delivered' | 'returns' | 'cancelled' | 'all';

function formatTelLink(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) return `tel:+88${digits}`;
  if (digits.startsWith('880')) return `tel:+${digits}`;
  return `tel:${digits}`;
}

const AdminOrderHistoryBlock: React.FC<{ requestDocId: string }> = ({ requestDocId }) => {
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
    return <div className="text-[11px] text-[var(--theme-text-secondary)] py-2">ইতিহাস লোড হচ্ছে...</div>;
  }
  if (entries.length === 0) {
    return <div className="text-[11px] text-[var(--theme-text-secondary)] py-2">কোনো স্ট্যাটাস ইতিহাস নেই।</div>;
  }

  return (
    <div className="space-y-1.5 pt-2">
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="flex items-start gap-2 text-[11px] bg-[var(--theme-bg)] border border-[var(--theme-bg-soft)] rounded-xl px-3 py-2"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-btn-primary)] mt-1.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="font-semibold text-[var(--theme-heading)] leading-snug">{entry.note}</div>
            <div className="text-[10.5px] text-[var(--theme-text-secondary)] flex flex-wrap gap-x-2">
              <span>{formatBanglaTimestamp(entry.createdAt)}</span>
              <span>· {entry.actorName} ({entry.actorType})</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

interface PricingDraft {
  unitPrice: string;
  deliveryCharge: string;
  discount: string;
  expiryHours: string;
  adminNote: string;
}

function formatAdminError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('{')) return trimmed;
  const lower = trimmed.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} (অনুমতি যাচাইয়ে সমস্যা — permission-denied)। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।`;
  }
  return fallback;
}

export const AdminOrdersView: React.FC<AdminOrdersViewProps> = ({
  orderRequests,
  orders,
  products,
  productCosts,
  customers,
  invoices,
  salesProfitLedger,
  settings,
  actor,
  onOpenInvoice,
  onAddPayments,
}) => {
  const isOwner = actor.role === 'owner';
  const [tab, setTab] = useState<AdminOrderTab>('pending');
  const [orderKindFilter, setOrderKindFilter] = useState<'all' | 'regular' | 'combo'>('all');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, PricingDraft>>({});
  const [revisingIds, setRevisingIds] = useState<Record<string, boolean>>({});
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, { type: 'ok' | 'err'; msg: string }>>({});

  // Payment update & courier shipping label modal state
  const [paymentTargetInvoice, setPaymentTargetInvoice] = useState<Invoice | null>(null);
  const [labelTargetOrder, setLabelTargetOrder] = useState<CustomerOrder | null>(null);

  // Owner & Staff cancel modal state
  const [cancelOrderTarget, setCancelOrderTarget] = useState<CustomerOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelError, setCancelError] = useState('');

  // Owner Return Review / Override modal state
  const [returnModal, setReturnModal] = useState<{
    order: CustomerOrder;
    mode: 'approve' | 'reject' | 'receive';
    specialOverride24h?: boolean;
  } | null>(null);
  const [retInstructions, setRetInstructions] = useState('');
  const [retCourierNote, setRetCourierNote] = useState('');
  const [retRejectReason, setRetRejectReason] = useState('');
  const [retRestoreStock, setRetRestoreStock] = useState(true);
  const [retBusy, setRetBusy] = useState(false);
  const [retError, setRetError] = useState('');

  // Owner Refund Update modal state
  const [refundTarget, setRefundTarget] = useState<CustomerOrder | null>(null);
  const [refundStatus, setRefundStatus] = useState<'pending' | 'refunded'>('refunded');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod | ''>('bkash');
  const [refundRef, setRefundRef] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState('');

  // Owner Manual Payment Rejection modal state
  const [rejectPayTarget, setRejectPayTarget] = useState<CustomerOrder | null>(null);
  const [rejectPayReason, setRejectPayReason] = useState('');
  const [rejectPayBusy, setRejectPayBusy] = useState(false);
  const [rejectPayError, setRejectPayError] = useState('');
  const [copiedTrxOrderId, setCopiedTrxOrderId] = useState<string | null>(null);

  const handleCopyTrxId = async (orderKey: string, trx: string) => {
    try {
      await navigator.clipboard.writeText(trx);
      setCopiedTrxOrderId(orderKey);
      setTimeout(() => {
        setCopiedTrxOrderId((cur) => (cur === orderKey ? null : cur));
      }, 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const ordersByReqDocId = useMemo(() => {
    const map = new Map<string, CustomerOrder>();
    for (const o of orders) map.set(o.requestDocId, o);
    return map;
  }, [orders]);

  // Customer delivery confirmation & verified product reviews (one-time bounded fetch for delivered orders)
  const [reviewsByOrderId, setReviewsByOrderId] = useState<Map<string, ProductReview[]>>(
    () => new Map()
  );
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
        if (!active) return;
        const map = new Map<string, ProductReview[]>();
        for (const r of list) {
          const arr = map.get(r.orderId) || [];
          arr.push(r);
          map.set(r.orderId, arr);
        }
        setReviewsByOrderId(map);
      })
      .catch(() => {
        // Non-blocking review fetch
      });
    return () => {
      active = false;
    };
  }, [deliveredOrderIdsKey]);

  const counts = useMemo(() => {
    const c = { pending: 0, paymentVerify: 0, awaiting: 0, confirmed: 0, delivered: 0, returns: 0, cancelled: 0, all: 0, shortage: 0, combo: 0 };
    for (const r of orderRequests) {
      const o = ordersByReqDocId.get(r.id);
      const eff = o?.status ?? r.status;
      c.all += 1;
      if (r.isComboOrder || o?.isComboOrder) c.combo += 1;
      if (eff === 'PENDING_ADMIN_REVIEW') c.pending += 1;
      else if (eff === 'AWAITING_CUSTOMER_CONFIRMATION') c.awaiting += 1;
      else if (eff === 'CONFIRMED' || eff === 'PROCESSING' || eff === 'READY_FOR_DELIVERY' || eff === 'SHIPPED') {
        c.confirmed += 1;
      } else if (eff === 'DELIVERED') c.delivered += 1;
      else c.cancelled += 1;

      if ((o?.manualPaymentStatus ?? r.manualPaymentStatus) === 'pending_verification') {
        c.paymentVerify += 1;
      }

      if (o?.returnStatus && o.returnStatus !== 'NONE') {
        c.returns += 1;
      }

      if ((r.stockShortage || o?.stockShortage) && eff !== 'CUSTOMER_CANCELLED' && eff !== 'ADMIN_CANCELLED') {
        c.shortage += 1;
      }
    }
    return c;
  }, [orderRequests, ordersByReqDocId]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderRequests.filter((r) => {
      const o = ordersByReqDocId.get(r.id);
      const eff = o?.status ?? r.status;

      const tabMatch =
        tab === 'all'
          ? true
          : tab === 'pending'
            ? eff === 'PENDING_ADMIN_REVIEW'
            : tab === 'payment_verify'
              ? (o?.manualPaymentStatus ?? r.manualPaymentStatus) === 'pending_verification'
              : tab === 'awaiting'
                ? eff === 'AWAITING_CUSTOMER_CONFIRMATION'
                : tab === 'confirmed'
                  ? eff === 'CONFIRMED' || eff === 'PROCESSING' || eff === 'READY_FOR_DELIVERY' || eff === 'SHIPPED'
                  : tab === 'delivered'
                    ? eff === 'DELIVERED'
                    : tab === 'returns'
                      ? Boolean(o?.returnStatus && o.returnStatus !== 'NONE')
                      : eff === 'CUSTOMER_CANCELLED' || eff === 'ADMIN_CANCELLED';

      if (!tabMatch) return false;
      const isCombo = Boolean(r.isComboOrder || o?.isComboOrder);
      if (orderKindFilter === 'combo' && !isCombo) return false;
      if (orderKindFilter === 'regular' && isCombo) return false;
      if (!q) return true;
      return (
        r.requestId.toLowerCase().includes(q) ||
        (o?.orderNumber || '').toLowerCase().includes(q) ||
        (o?.invoiceNumber || '').toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.productCode.toLowerCase().includes(q) ||
        (r.comboName || '').toLowerCase().includes(q) ||
        (r.comboId || '').toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        (o?.manualPaymentTrxId || r.manualPaymentTrxId || '').toLowerCase().includes(q)
      );
    });
  }, [orderRequests, ordersByReqDocId, tab, orderKindFilter, search]);

  const getDraft = (req: OrderRequest): PricingDraft => {
    if (drafts[req.id]) return drafts[req.id];
    const prod = productsById.get(req.productId);
    const defaultUnit =
      req.adminFinalPrice > 0
        ? String(req.adminFinalPrice)
        : prod?.sellingPrice && prod.sellingPrice > 0
          ? String(prod.sellingPrice)
          : '';
    return {
      unitPrice: defaultUnit,
      deliveryCharge: req.deliveryCharge > 0 ? String(req.deliveryCharge) : '0',
      discount: req.discount > 0 ? String(req.discount) : '0',
      expiryHours: '48',
      adminNote: req.adminNote || '',
    };
  };

  const updateDraft = (req: OrderRequest, patch: Partial<PricingDraft>) => {
    const current = getDraft(req);
    setDrafts((prev) => ({
      ...prev,
      [req.id]: { ...current, ...patch },
    }));
  };

  const handleSendOffer = async (req: OrderRequest) => {
    if (busyIds[req.id]) return;
    const draft = getDraft(req);
    const unitPrice = Number(draft.unitPrice);
    const deliveryCharge = Number(draft.deliveryCharge || 0);
    const discount = Number(draft.discount || 0);
    const expiryHours = Number(draft.expiryHours || 48);

    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      setFeedback((prev) => ({
        ...prev,
        [req.id]: { type: 'err', msg: 'সঠিক চূড়ান্ত একক দাম (০ টাকার বেশি) লিখুন।' },
      }));
      return;
    }

    setBusyIds((prev) => ({ ...prev, [req.id]: true }));
    setFeedback((prev) => ({ ...prev, [req.id]: { type: 'ok', msg: '' } }));
    try {
      await sendAdminFinalOrderOffer({
        request: req,
        unitPrice,
        deliveryCharge,
        discount,
        adminNote: draft.adminNote,
        expiryHours,
        actor,
      });
      setRevisingIds((prev) => ({ ...prev, [req.id]: false }));
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'ok',
          msg: 'চূড়ান্ত দাম ও ডেলিভারি চার্জ কাস্টমারের কাছে পাঠানো হয়েছে। এখন কাস্টমার কনফার্ম করলে অর্ডার নিশ্চিত হবে।',
        },
      }));
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'err',
          msg: err instanceof Error ? err.message : 'অফার পাঠানো যায়নি।',
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [req.id]: false }));
    }
  };

  const handleManualInvoiceFinalize = async (req: OrderRequest, order: CustomerOrder) => {
    if (busyIds[req.id]) return;
    setBusyIds((prev) => ({ ...prev, [req.id]: true }));
    try {
      const res = await finalizeConfirmedOrderWithInvoice({
        order,
        settings,
        customers,
        productCosts,
        actor,
      });
      if (res.shortage) {
        setFeedback((prev) => ({
          ...prev,
          [req.id]: {
            type: 'err',
            msg: 'স্টক সংকটের কারণে ইনভয়েস তৈরি হয়নি। প্রথমে ইনভেন্টরিতে স্টক বাড়িয়ে আবার চেষ্টা করুন।',
          },
        }));
      } else {
        setFeedback((prev) => ({
          ...prev,
          [req.id]: {
            type: 'ok',
            msg: res.created
              ? `অফিসিয়াল ইনভয়েস ${res.invoiceNumber} তৈরি হয়েছে এবং স্টক হালনাগাদ হয়েছে।`
              : `এই অর্ডারের ইনভয়েস (${res.invoiceNumber}) আগেই তৈরি আছে।`,
          },
        }));
      }
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'err',
          msg: formatAdminError(err, 'ইনভয়েস তৈরি করা যায়নি।'),
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [req.id]: false }));
    }
  };

  const handleStatusChange = async (req: OrderRequest, order: CustomerOrder, nextStatus: OrderStatus) => {
    if (busyIds[req.id]) return;
    setBusyIds((prev) => ({ ...prev, [req.id]: true }));
    try {
      await updateAdminOrderStatus({
        order,
        nextStatus,
        invoices,
        products,
        salesProfitLedger: salesProfitLedger ?? [],
        actor,
      });
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'ok',
          msg: `স্ট্যাটাস হালনাগাদ হয়েছে: ${ORDER_STATUS_META[nextStatus].labelBn}`,
        },
      }));
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'err',
          msg: formatAdminError(err, 'স্ট্যাটাস পরিবর্তন করা যায়নি।'),
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [req.id]: false }));
    }
  };

  const handleOwnerCancelOrder = async () => {
    if (!cancelOrderTarget || cancellingOrder) return;
    if (!cancelReason.trim()) {
      setCancelError('অর্ডার বাতিলের কারণ লিখুন।');
      return;
    }
    setCancellingOrder(true);
    setCancelError('');
    try {
      if (cancelOrderTarget.isComboOrder) {
        await cancelComboOrderByAdmin({
          order: cancelOrderTarget,
          reason: cancelReason.trim(),
          actor,
        });
      } else {
        await updateAdminOrderStatus({
          order: cancelOrderTarget,
          nextStatus: 'ADMIN_CANCELLED',
          reason: cancelReason.trim(),
          invoices,
          products,
          salesProfitLedger: salesProfitLedger ?? [],
          actor,
        });
      }
      setFeedback((prev) => ({
        ...prev,
        [cancelOrderTarget.requestDocId]: {
          type: 'ok',
          msg: cancelOrderTarget.isComboOrder
            ? 'কম্বো অর্ডারটি বাতিল করা হয়েছে এবং নির্বাচিত সব পণ্যের স্টক ফেরত যুক্ত হয়েছে।'
            : isOwner
              ? 'অর্ডারটি বাতিল করা হয়েছে। ইনভয়েস (থাকলে) VOID ও স্টক পুনরায় যুক্ত হয়েছে।'
              : 'অর্ডারটি বাতিল করা হয়েছে, কাস্টমারকে নোটিফিকেশন পাঠানো হয়েছে ও স্টক ফেরত যুক্ত হয়েছে।',
        },
      }));
      setCancelOrderTarget(null);
      setCancelReason('');
    } catch (err) {
      setCancelError(formatAdminError(err, 'অর্ডার বাতিল করা যায়নি।'));
    } finally {
      setCancellingOrder(false);
    }
  };

  const handleConfirmComboOrder = async (req: OrderRequest) => {
    if (busyIds[req.id]) return;
    setBusyIds((prev) => ({ ...prev, [req.id]: true }));
    setFeedback((prev) => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });
    try {
      await confirmComboOrderByAdmin({ request: req, actor });
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'ok',
          msg: 'কম্বো অর্ডার কনফার্ম হয়েছে এবং নির্বাচিত প্রতিটি পণ্যের (সাইজ ও রঙ অনুযায়ী) স্টক কাটা হয়েছে।',
        },
      }));
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [req.id]: {
          type: 'err',
          msg: formatAdminError(err, 'কম্বো অর্ডার কনফার্ম করা যায়নি।'),
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [req.id]: false }));
    }
  };

  const handleVoidLinkedInvoice = async (order: CustomerOrder, inv: Invoice) => {
    if (!isOwner || busyIds[order.requestDocId]) return;
    setBusyIds((prev) => ({ ...prev, [order.requestDocId]: true }));
    try {
      await cancelCloudInvoice({
        invoice: inv,
        reason: `কাস্টমার বাতিলকৃত অর্ডার ${order.orderNumber} (${order.cancelReason || 'বাতিল'})`,
        products,
        ledgerEntries: salesProfitLedger ?? [],
        actor,
        skipStockRestore: Boolean(order.stockRestored || !order.stockDeducted),
      });
      setFeedback((prev) => ({
        ...prev,
        [order.requestDocId]: {
          type: 'ok',
          msg: `ইনভয়েস ${inv.invoiceNumber} সফলভাবে VOID করা হয়েছে।`,
        },
      }));
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [order.requestDocId]: {
          type: 'err',
          msg: err instanceof Error ? err.message : 'ইনভয়েস VOID করা যায়নি।',
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [order.requestDocId]: false }));
    }
  };

  const handleSubmitReturnDecision = async () => {
    if (!returnModal || retBusy) return;
    if (returnModal.mode === 'reject' && !retRejectReason.trim()) {
      setRetError('রিটার্ন প্রত্যাখ্যানের কারণ লিখুন।');
      return;
    }
    setRetBusy(true);
    setRetError('');
    try {
      const res = await reviewReturnRequestByOwner({
        order: returnModal.order,
        decision: returnModal.mode,
        specialOverride24h: returnModal.specialOverride24h,
        instructions: retInstructions,
        courierNote: retCourierNote,
        rejectReason: retRejectReason,
        restoreStock: returnModal.mode === 'receive' ? retRestoreStock : false,
        actor,
      });
      setFeedback((prev) => ({
        ...prev,
        [returnModal.order.requestDocId]: {
          type: 'ok',
          msg:
            returnModal.mode === 'approve'
              ? 'রিটার্ন রিকোয়েস্ট অনুমোদিত হয়েছে ও কাস্টমারকে জানানো হয়েছে।'
              : returnModal.mode === 'reject'
                ? 'রিটার্ন রিকোয়েস্ট প্রত্যাখ্যান করা হয়েছে।'
                : `রিটার্ন পণ্য গ্রহণ করা হয়েছে${res.stockRestoredNow ? ' এবং স্টক পুনরায় যুক্ত হয়েছে।' : '।'}`,
        },
      }));
      setReturnModal(null);
    } catch (err) {
      setRetError(err instanceof Error ? err.message : 'রিটার্ন আপডেট করা যায়নি।');
    } finally {
      setRetBusy(false);
    }
  };

  const handleSubmitRefund = async () => {
    if (!refundTarget || refundBusy) return;
    setRefundBusy(true);
    setRefundError('');
    try {
      await updateOrderRefundByOwner({
        order: refundTarget,
        refundStatus,
        refundAmount: Number(refundAmount) || 0,
        refundMethod,
        refundReference: refundRef,
        refundNote,
        actor,
      });
      setFeedback((prev) => ({
        ...prev,
        [refundTarget.requestDocId]: {
          type: 'ok',
          msg:
            refundStatus === 'refunded'
              ? `রিফান্ড সম্পন্ন (৳${Number(refundAmount) || 0}) হিসেবে সংরক্ষণ করা হয়েছে ও কাস্টমারকে জানানো হয়েছে।`
              : 'রিফান্ড স্ট্যাটাস "প্রক্রিয়াধীন" হিসেবে সংরক্ষণ করা হয়েছে।',
        },
      }));
      setRefundTarget(null);
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : 'রিফান্ড আপডেট করা যায়নি।');
    } finally {
      setRefundBusy(false);
    }
  };

  const handleVerifyManualPaid = async (order: CustomerOrder) => {
    if (!isOwner || busyIds[order.requestDocId]) return;
    setBusyIds((prev) => ({ ...prev, [order.requestDocId]: true }));
    setFeedback((prev) => {
      const next = { ...prev };
      delete next[order.requestDocId];
      return next;
    });
    try {
      await verifyManualOrderPayment({ order, action: 'paid', actor });
      setFeedback((prev) => ({
        ...prev,
        [order.requestDocId]: {
          type: 'ok',
          msg: 'পেমেন্ট সফলভাবে Paid (যাচাই সম্পন্ন) হিসেবে আপডেট হয়েছে এবং কাস্টমারকে জানানো হয়েছে।',
        },
      }));
    } catch (err) {
      setFeedback((prev) => ({
        ...prev,
        [order.requestDocId]: {
          type: 'err',
          msg: err instanceof Error ? err.message : 'পেমেন্ট যাচাই আপডেট করা যায়নি।',
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [order.requestDocId]: false }));
    }
  };

  const handleConfirmRejectManualPayment = async () => {
    if (!rejectPayTarget || !isOwner) return;
    setRejectPayBusy(true);
    setRejectPayError('');
    try {
      await verifyManualOrderPayment({
        order: rejectPayTarget,
        action: 'rejected',
        reason: rejectPayReason,
        actor,
      });
      setFeedback((prev) => ({
        ...prev,
        [rejectPayTarget.requestDocId]: {
          type: 'ok',
          msg: 'পেমেন্ট Rejected (প্রত্যাখ্যাত) হিসেবে চিহ্নিত হয়েছে এবং কাস্টমারকে জানানো হয়েছে।',
        },
      }));
      setRejectPayTarget(null);
      setRejectPayReason('');
    } catch (err) {
      setRejectPayError(err instanceof Error ? err.message : 'পেমেন্ট প্রত্যাখ্যান করা যায়নি।');
    } finally {
      setRejectPayBusy(false);
    }
  };

  const tabItems: Array<{ key: AdminOrderTab; label: string; count: number; alert?: boolean }> = [
    { key: 'pending', label: 'নতুন রিকোয়েস্ট', count: counts.pending, alert: counts.pending > 0 },
    { key: 'payment_verify', label: 'পেমেন্ট যাচাই', count: counts.paymentVerify, alert: counts.paymentVerify > 0 },
    { key: 'awaiting', label: 'অফার পাঠানো', count: counts.awaiting },
    { key: 'confirmed', label: 'কনফার্মড / চলমান', count: counts.confirmed },
    { key: 'delivered', label: 'সম্পন্ন', count: counts.delivered },
    { key: 'returns', label: 'রিটার্ন রিকোয়েস্ট', count: counts.returns, alert: counts.returns > 0 },
    { key: 'cancelled', label: 'বাতিল', count: counts.cancelled },
    { key: 'all', label: 'সব', count: counts.all },
  ];

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[var(--theme-heading)]" />
            <h1 className="text-lg font-bold text-[var(--theme-heading)]">অর্ডার রিকোয়েস্ট ও চূড়ান্ত মূল্য নির্ধারণ</h1>
          </div>
          <p className="text-xs text-[var(--theme-text-secondary)]">
            WhatsApp-এ আলোচনা হওয়া চূড়ান্ত দাম ও ডেলিভারি চার্জ পাঠান। কাস্টমার কনফার্ম করলে স্বয়ংক্রিয়ভাবে একটি অফিসিয়াল ইনভয়েস ও স্টক আপডেট তৈরি হবে।
          </p>
        </div>
      </div>

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className="text-left rounded-2xl bg-amber-50 border border-amber-200 p-3.5 hover:border-amber-400 transition"
        >
          <div className="text-[11px] font-bold text-amber-800">নতুন রিকোয়েস্ট</div>
          <div className="text-xl font-bold font-mono-num text-amber-950 mt-0.5">{counts.pending}</div>
        </button>
        <button
          type="button"
          onClick={() => setTab('awaiting')}
          className="text-left rounded-2xl bg-blue-50 border border-blue-200 p-3.5 hover:border-blue-400 transition"
        >
          <div className="text-[11px] font-bold text-blue-800">কনফার্মের অপেক্ষায়</div>
          <div className="text-xl font-bold font-mono-num text-blue-950 mt-0.5">{counts.awaiting}</div>
        </button>
        <button
          type="button"
          onClick={() => setTab('confirmed')}
          className="text-left rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 hover:border-emerald-400 transition"
        >
          <div className="text-[11px] font-bold text-emerald-800">কনফার্মড / চলমান</div>
          <div className="text-xl font-bold font-mono-num text-emerald-950 mt-0.5">{counts.confirmed}</div>
        </button>
        <div
          className={`rounded-2xl border p-3.5 ${
            counts.shortage > 0
              ? 'bg-rose-50 border-rose-200'
              : 'bg-white border-[var(--theme-border)]'
          }`}
        >
          <div className={`text-[11px] font-bold ${counts.shortage > 0 ? 'text-rose-800' : 'text-[var(--theme-text-secondary)]'}`}>
            স্টক সংকট অ্যালার্ট
          </div>
          <div className={`text-xl font-bold font-mono-num mt-0.5 ${counts.shortage > 0 ? 'text-rose-900' : 'text-[var(--theme-heading)]'}`}>
            {counts.shortage}
          </div>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-3.5 space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {tabItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 transition ${
                tab === item.key
                  ? 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                  : item.alert
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-[var(--theme-bg)] text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:text-[var(--theme-heading)]'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-md ${
                  tab === item.key ? 'bg-white/20 text-white' : 'bg-white text-[var(--theme-heading)]'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'all', label: 'সব ধরন', count: counts.all },
            { id: 'regular', label: 'সাধারণ অর্ডার', count: counts.all - counts.combo },
            { id: 'combo', label: 'কম্বো অফার', count: counts.combo },
          ] as const).map((kind) => (
            <button
              key={kind.id}
              type="button"
              onClick={() => setOrderKindFilter(kind.id)}
              className={`min-h-[32px] px-3 rounded-lg text-[11.5px] font-bold border inline-flex items-center gap-1.5 transition ${
                orderKindFilter === kind.id
                  ? kind.id === 'combo'
                    ? 'bg-[var(--theme-btn-secondary)] text-white border-[var(--theme-btn-secondary)]'
                    : 'bg-[var(--theme-btn-primary)] text-white border-[var(--theme-btn-secondary)]'
                  : 'bg-white text-[var(--theme-text-secondary)] border-[var(--theme-border)] hover:border-[var(--theme-btn-secondary)]/50'
              }`}
            >
              {kind.id === 'combo' && <Gift className="w-3 h-3" />}
              <span>{kind.label}</span>
              <span className="font-mono-num text-[10.5px] opacity-85">{kind.count}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[var(--theme-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="রিকোয়েস্ট আইডি, অর্ডার নং, ইনভয়েস, কম্বো নাম, কাস্টমার নাম, ফোন বা পণ্য কোড দিয়ে খুঁজুন..."
            className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] pl-10 pr-4 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
          />
        </div>
      </div>

      {/* Orders List */}
      {filteredList.length === 0 ? (
        <div className="bg-[var(--theme-input-bg)] rounded-2xl border border-[var(--theme-border)] p-10 text-center space-y-2">
          <ShoppingBag className="w-8 h-8 text-[var(--theme-text-muted)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--theme-heading)]">কোনো অর্ডার রিকোয়েস্ট পাওয়া যায়নি</p>
          <p className="text-xs text-[var(--theme-text-secondary)]">
            কাস্টমার নতুন অর্ডার রিকোয়েস্ট পাঠালে তা সাথে সাথে এখানে দেখা যাবে।
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredList.map((req) => {
            const linkedOrder = ordersByReqDocId.get(req.id);
            const effStatus = linkedOrder?.status ?? req.status;
            const statusMeta = ORDER_STATUS_META[effStatus];
            const liveProd = productsById.get(req.productId);
            const liveStock = liveProd ? liveProd.stockQuantity : 0;
            const isLowStockForReq = !liveProd || liveProd.active === false || liveStock < req.quantity;
            const isPending = effStatus === 'PENDING_ADMIN_REVIEW';
            const isAwaiting = effStatus === 'AWAITING_CUSTOMER_CONFIRMATION';
            const isConfirmedOrActive =
              effStatus === 'CONFIRMED' ||
              effStatus === 'PROCESSING' ||
              effStatus === 'READY_FOR_DELIVERY' ||
              effStatus === 'SHIPPED' ||
              effStatus === 'DELIVERED';
            const isCancelled =
              effStatus === 'CUSTOMER_CANCELLED' || effStatus === 'ADMIN_CANCELLED';
            const isBusy = Boolean(busyIds[req.id]);
            const fb = feedback[req.id];
            const isRevising = Boolean(revisingIds[req.id]);
            const isComboReq = Boolean(req.isComboOrder || linkedOrder?.isComboOrder);
            const showPriceEditor = !isComboReq && (isPending || (isAwaiting && isRevising));
            const draft = getDraft(req);
            const previewCalc = calculateOrderTotal({
              unitPrice: Number(draft.unitPrice) || 0,
              quantity: req.quantity,
              deliveryCharge: Number(draft.deliveryCharge) || 0,
              discount: Number(draft.discount) || 0,
            });
            const paymentStatus = linkedOrder?.paymentStatus ?? req.paymentStatus;
            const paymentMeta = PAYMENT_STATUS_LABEL_BN[paymentStatus];
            const effPaymentMethod = linkedOrder?.paymentMethod ?? req.paymentMethod ?? 'cod';
            const effManualStatus = linkedOrder?.manualPaymentStatus ?? req.manualPaymentStatus ?? 'none';
            const effManualMethodName = linkedOrder?.manualPaymentMethodName ?? req.manualPaymentMethodName ?? '';
            const effManualAccount = linkedOrder?.manualPaymentAccountNumber ?? req.manualPaymentAccountNumber ?? '';
            const effManualTrxId = linkedOrder?.manualPaymentTrxId ?? req.manualPaymentTrxId ?? '';
            const effManualAmount = linkedOrder?.manualPaymentAmount ?? req.manualPaymentAmount ?? (linkedOrder?.finalTotal ?? req.finalTotal);
            const effManualRejectReason = linkedOrder?.manualPaymentRejectReason ?? req.manualPaymentRejectReason ?? '';
            const effManualVerifiedBy = linkedOrder?.manualPaymentVerifiedByName ?? req.manualPaymentVerifiedByName ?? '';
            const effManualVerifiedAt = linkedOrder?.manualPaymentVerifiedAt ?? req.manualPaymentVerifiedAt ?? '';
            const isManualMfs = isManualMfsOrder({
              manualPaymentStatus: effManualStatus,
              paymentMethod: effPaymentMethod,
            });
            const manualBrandKey: ManualPaymentBrandKey = resolveManualPaymentBrandKey(
              effPaymentMethod,
              linkedOrder?.manualPaymentMethodId ?? req.manualPaymentMethodId,
              effManualMethodName
            );
            const expired = isAwaiting && isOfferExpired(req.offerExpiry);
            const historyOpen = Boolean(expandedHistoryIds[req.id]);
            const telHref = formatTelLink(req.customerPhone);

            return (
              <article
                key={req.id}
                className="bg-white rounded-2xl border border-[var(--theme-border)] overflow-hidden shadow-xs"
              >
                {/* Header Row */}
                <div className="px-4 py-3 bg-[var(--theme-bg)] border-b border-[var(--theme-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <span className="font-mono-num font-bold text-[var(--theme-heading)]">{req.requestId}</span>
                    {isComboReq && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--theme-btn-secondary)] bg-[var(--theme-accent-soft)] text-[var(--theme-accent-soft-text)] text-[10.5px] font-bold">
                        <Gift className="w-3 h-3" />
                        কম্বো অফার
                      </span>
                    )}
                    {req.orderType === 'direct' && !isComboReq && (
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${
                          isManualMfs
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-emerald-100 border-emerald-200 text-emerald-900'
                        }`}
                      >
                        {isManualMfs
                          ? `${effManualMethodName || effPaymentMethod.toUpperCase()} ম্যানুয়াল পেমেন্ট`
                          : 'ডাইরেক্ট COD অর্ডার'}
                      </span>
                    )}
                    {(linkedOrder?.paymentPlan ?? req.paymentPlan) === 'delivery_advance' && (
                      <span className="px-2 py-0.5 rounded-md border border-sky-200 bg-sky-50 text-sky-900 text-[10.5px] font-bold">
                        ডেলিভারি অগ্রিম ৳{linkedOrder?.advancePayAmount ?? req.advancePayAmount ?? 0}
                      </span>
                    )}
                    {(linkedOrder?.appliedCode ?? req.appliedCode) && (
                      <span className="px-2 py-0.5 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-900 text-[10.5px] font-bold font-mono-num">
                        {(linkedOrder?.appliedBenefitType ?? req.appliedBenefitType) === 'voucher' ? 'ভাউচার' : 'প্রোমো'}:{' '}
                        {linkedOrder?.appliedCode ?? req.appliedCode} (-৳{linkedOrder?.appliedDiscountAmount ?? req.appliedDiscountAmount ?? 0})
                      </span>
                    )}
                    {linkedOrder?.orderNumber && (
                      <span className="font-mono-num font-bold bg-white border border-[var(--theme-border)] px-2 py-0.5 rounded-md text-[11px] text-[var(--theme-heading)]">
                        অর্ডার: {linkedOrder.orderNumber}
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--theme-text-secondary)] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatBanglaTimestamp(req.requestedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(req.stockShortage || linkedOrder?.stockShortage) && !isCancelled && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-bold">
                        <AlertTriangle className="w-3 h-3" />
                        স্টক সংকট
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${statusMeta.badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                      {statusMeta.labelBn}
                    </span>
                    {isManualMfs && effManualStatus !== 'none' ? (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-bold ${
                          MANUAL_PAYMENT_STATUS_META[effManualStatus].badgeClass
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            MANUAL_PAYMENT_STATUS_META[effManualStatus].dotColor
                          }`}
                        />
                        {MANUAL_PAYMENT_STATUS_META[effManualStatus].labelBn}
                      </span>
                    ) : (
                      linkedOrder && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${paymentMeta.className}`}
                        >
                          <CreditCard className="w-3 h-3" />
                          পেমেন্ট: {paymentMeta.labelBn}
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Manual MFS Payment Verification Banner (bKash / Nagad / Rocket / Custom) */}
                {isManualMfs && (() => {
                  const palette = getBrandPalette(manualBrandKey);
                  return (
                    <div
                      className="mx-4 mt-4 rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                      style={{
                        backgroundColor: palette.softBg,
                        borderColor: palette.softBorder,
                      }}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <PaymentBrandMark brandKey={manualBrandKey} size="md" />
                        <div className="min-w-0 space-y-0.5 text-xs">
                          <div className="font-bold flex flex-wrap items-center gap-2" style={{ color: palette.text }}>
                            <span>
                              {effManualMethodName || effPaymentMethod.toUpperCase()} —{' '}
                              {MANUAL_PAYMENT_STATUS_META[
                                effManualStatus === 'none' ? 'pending_verification' : effManualStatus
                              ].labelBn}
                            </span>
                          </div>
                          <div className="text-[var(--theme-text-primary)] flex flex-wrap items-center gap-x-3 gap-y-1">
                            {effManualAccount && (
                              <span>
                                নম্বর: <strong className="font-mono-num">{effManualAccount}</strong>
                              </span>
                            )}
                            <span>
                              পরিমাণ: <strong className="font-mono-num">{formatBDT(effManualAmount)}</strong>
                            </span>
                          </div>
                          {effManualTrxId && (
                            <div className="pt-1 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-black/15 px-2.5 py-1 text-xs font-mono-num font-bold text-[var(--theme-heading)]">
                                <span className="text-[10px] font-sans font-semibold text-[var(--theme-text-secondary)]">TrxID:</span>
                                <span>{effManualTrxId}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyTrxId(req.id, effManualTrxId)}
                                className="min-h-[28px] px-2.5 rounded-lg bg-white border border-black/15 hover:bg-black/5 text-[11px] font-bold text-[var(--theme-heading)] inline-flex items-center gap-1 transition"
                              >
                                {copiedTrxOrderId === req.id ? (
                                  <Check className="w-3 h-3 text-[#059669]" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedTrxOrderId === req.id ? 'কপি হয়েছে' : 'কপি'}</span>
                              </button>
                            </div>
                          )}
                          {effManualStatus === 'paid' && effManualVerifiedBy && (
                            <div className="text-[11px] text-[var(--theme-success)] font-medium">
                              যাচাইকারী: {effManualVerifiedBy}
                              {effManualVerifiedAt ? ` · ${formatBanglaTimestamp(effManualVerifiedAt)}` : ''}
                            </div>
                          )}
                          {effManualStatus === 'rejected' && effManualRejectReason && (
                            <div className="text-[11px] text-rose-800 font-semibold">
                              প্রত্যাখ্যানের কারণ: {effManualRejectReason}
                            </div>
                          )}
                        </div>
                      </div>

                      {isOwner && linkedOrder && effManualStatus === 'pending_verification' && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(busyIds[req.id])}
                            onClick={() => handleVerifyManualPaid(linkedOrder)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--theme-badge)]" />
                            <span>Paid (যাচাই সম্পন্ন)</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyIds[req.id])}
                            onClick={() => {
                              setRejectPayTarget(linkedOrder);
                              setRejectPayReason('');
                              setRejectPayError('');
                            }}
                            className="min-h-[38px] px-3.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Rejected</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="p-4 sm:p-5 space-y-4">
                  {/* Product & Customer Summary */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="flex items-start gap-3">
                      <div className="w-16 h-16 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] overflow-hidden flex items-center justify-center shrink-0">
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
                      <div className="min-w-0 space-y-1 text-xs">
                        <h3 className="text-sm font-bold text-[var(--theme-heading)] leading-snug">{req.productName}</h3>
                        <div className="text-[var(--theme-text-secondary)] flex flex-wrap gap-x-2">
                          <span>কোড: <strong className="font-mono-num text-[var(--theme-heading)]">{req.productCode}</strong></span>
                          <span>· পরিমাণ: <strong className="text-[var(--theme-heading)]">{req.quantity}টি</strong></span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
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
                        <div>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                              !isConfirmedOrActive && isLowStockForReq
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-[var(--theme-bg-soft)] text-[var(--theme-success)] border-[var(--theme-border-strong)]'
                            }`}
                          >
                            {liveProd
                              ? `বর্তমান স্টক: ${liveStock}টি${liveProd.active === false ? ' (নিষ্ক্রিয়)' : ''}`
                              : 'পণ্যটি ইনভেন্টরিতে পাওয়া যায়নি'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {req.isCartOrder && Array.isArray(req.cartItems) && req.cartItems.length > 0 && (
                      <div className="rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg-soft)] p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2 font-bold text-[var(--theme-heading)]">
                          <span>কার্ট অর্ডারের তালিকা ({req.cartItems.length}টি আইটেম · মোট {req.totalItemQuantity ?? req.quantity}টি পিস)</span>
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
                              <div className="text-right shrink-0 tabular-nums font-bold text-[var(--theme-heading)]">
                                {ci.unitPrice > 0 ? formatBDT(ci.lineTotal) : 'আলোচনা সাপেক্ষে'}
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-semibold text-[var(--theme-text-primary)] tabular-nums">
                          <span>পণ্যের মোট: {formatBDT(req.subtotal ?? req.adminFinalPrice)} · ডেলিভারি: {formatBDT(req.deliveryCharge)}</span>
                          <span className="text-xs font-extrabold text-[var(--theme-heading)]">সর্বমোট: {formatBDT(req.finalTotal)}</span>
                        </div>
                      </div>
                    )}

                    {isComboReq && Array.isArray(req.comboItems) && req.comboItems.length > 0 && (
                      <div className="rounded-xl border border-[var(--theme-btn-secondary)] bg-[var(--theme-accent-soft)] p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--theme-accent-soft-text)]">
                          <span className="inline-flex items-center gap-1.5">
                            <Gift className="w-3.5 h-3.5" />
                            <span>
                              কম্বো: {req.comboName || req.productName} ({req.comboItems.length}টি পণ্য)
                            </span>
                          </span>
                          {req.comboId && (
                            <span className="text-[10px] font-mono-num text-[var(--theme-accent-soft-text)]/80">
                              ID: {req.comboId}
                            </span>
                          )}
                        </div>
                        <div className="divide-y divide-[var(--theme-accent-soft)] bg-white rounded-lg border border-[var(--theme-accent-soft)] px-2.5">
                          {req.comboItems.map((ci, ciIdx) => {
                            const p = productsById.get(ci.productId);
                            const vStock = (() => {
                              if (!p) return 0;
                              const variants = Array.isArray(p.variants) ? p.variants : [];
                              if (variants.length === 0) return Number(p.stockQuantity ?? 0);
                              const matched = variants.find(
                                (v) =>
                                  (v.size || '').trim() === (ci.selectedSize || '').trim() &&
                                  (v.color || '').trim() === (ci.selectedColor || '').trim()
                              );
                              return matched ? Number(matched.stock ?? 0) : 0;
                            })();
                            return (
                              <div key={`${ci.categoryId}_${ci.productId}_${ciIdx}`} className="py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[10px] font-bold text-[var(--theme-accent-soft-text)]">
                                    {ci.categoryName}
                                  </div>
                                  <p className="font-bold text-[var(--theme-heading)] truncate">
                                    {ci.productName}
                                  </p>
                                  <p className="text-[10.5px] text-[var(--theme-text-secondary)] tabular-nums">
                                    কোড: {ci.productCode}
                                    {ci.selectedSize && ` · সাইজ: ${ci.selectedSize}`}
                                    {ci.selectedColor && ` · রঙ: ${ci.selectedColor}`}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 px-2 py-0.5 rounded-md border text-[10.5px] font-bold font-mono-num ${
                                    isConfirmedOrActive
                                      ? 'bg-[var(--theme-bg-soft)] text-[var(--theme-success)] border-[var(--theme-border-strong)]'
                                      : vStock > 0
                                        ? 'bg-[var(--theme-bg-soft)] text-[var(--theme-success)] border-[var(--theme-border-strong)]'
                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}
                                >
                                  {isConfirmedOrActive ? 'নির্বাচিত' : `স্টক: ${vStock}`}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-semibold text-[var(--theme-text-primary)] tabular-nums">
                          <span>
                            ফিক্সড কম্বো প্রাইস: <strong className="text-[var(--theme-heading)]">{formatBDT(req.comboFixedPrice ?? req.adminFinalPrice)}</strong>
                            {' · '}ডেলিভারি: <strong className="text-[var(--theme-heading)]">{formatBDT(req.deliveryCharge)}</strong>
                          </span>
                          <span className="text-xs font-extrabold text-[var(--theme-heading)]">
                            সর্বমোট: {formatBDT(req.finalTotal)}
                          </span>
                        </div>
                        {isPending && !linkedOrder && (
                          <div className="pt-2 border-t border-[var(--theme-accent-soft)] flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-[var(--theme-accent-soft-text)]">
                              ফিক্সড প্রাইস লক করা আছে। কনফার্ম করলে প্রতিটি পণ্যের exact (সাইজ/রঙ) স্টক একসাথে কাটা হবে।
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleConfirmComboOrder(req)}
                              className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 transition"
                            >
                              <CheckCircle2 className="w-4 h-4 text-[var(--theme-badge)]" />
                              <span>{isBusy ? 'কনফার্ম হচ্ছে...' : 'কম্বো কনফার্ম ও স্টক কাটুন'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[var(--theme-heading)]">{req.customerName}</span>
                        {telHref && (
                          <a
                            href={telHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono-num font-bold text-[var(--theme-heading)] hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{req.customerPhone}</span>
                          </a>
                        )}
                      </div>
                      <div className="text-[var(--theme-text-primary)] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--theme-heading)] shrink-0 mt-0.5" />
                        <span>
                          {req.deliveryAddress}
                          <span className="block text-[11px] text-[var(--theme-text-secondary)]">
                            ({req.villageArea}, {req.upazila}, {req.district})
                          </span>
                        </span>
                      </div>
                      {req.customerNote && (
                        <div className="text-[11px] text-[var(--theme-text-secondary)] bg-white border border-[var(--theme-bg-soft)] rounded-lg px-2.5 py-1.5">
                          <strong>কাস্টমার নোট:</strong> {req.customerNote}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Sent Offer Summary (when Awaiting Confirmation & Not Revising) */}
                  {isAwaiting && !isRevising && (
                    <div className="rounded-2xl bg-blue-50/70 border border-blue-200 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs sm:text-sm font-bold text-blue-950">
                          পাঠানো চূড়ান্ত অফার (v{req.offerVersion}) — কাস্টমার কনফার্মেশনের অপেক্ষায়
                        </div>
                        <button
                          type="button"
                          onClick={() => setRevisingIds((prev) => ({ ...prev, [req.id]: true }))}
                          className="min-h-[34px] px-3 rounded-lg bg-white border border-blue-300 text-blue-800 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-blue-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>দাম সংশোধন করুন</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="bg-[var(--theme-card)] rounded-xl border border-blue-100 p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">একক দাম</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(req.adminFinalPrice)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-blue-100 p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(req.deliveryCharge)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-blue-100 p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">ডিসকাউন্ট</div>
                          <div className="font-mono-num font-bold text-[var(--theme-success)]">{formatBDT(req.discount)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-blue-200 p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">সর্বমোট</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(req.finalTotal)}</div>
                        </div>
                      </div>
                      {req.adminNote && (
                        <div className="text-xs text-blue-950">
                          <strong>অ্যাডমিন নোট:</strong> {req.adminNote}
                        </div>
                      )}
                      {req.offerExpiry && (
                        <div className={`text-[11px] font-semibold ${expired ? 'text-rose-700' : 'text-blue-800'}`}>
                          {expired
                            ? `অফারটির মেয়াদ শেষ (${formatBanglaTimestamp(req.offerExpiry)}) — প্রয়োজনে দাম সংশোধন করে নতুন করে পাঠান।`
                            : `মেয়াদ: ${formatBanglaTimestamp(req.offerExpiry)} পর্যন্ত`}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Editable Final Price Panel (for Pending or Revising Awaiting) */}
                  {showPriceEditor && (
                    <div className="rounded-2xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs sm:text-sm font-bold text-[var(--theme-heading)]">
                            {isRevising
                              ? `অফার সংশোধন করুন (নতুন সংস্করণ v${(req.offerVersion || 0) + 1})`
                              : 'চূড়ান্ত দাম ও ডেলিভারি চার্জ নির্ধারণ করুন'}
                          </h4>
                          {isRevising && (
                            <p className="text-[11px] text-amber-800 font-semibold mt-0.5">
                              সতর্কতা: দাম সংশোধন করে পাঠালে কাস্টমারকে নতুন করে কনফার্ম করতে হবে।
                            </p>
                          )}
                        </div>
                        {isRevising && (
                          <button
                            type="button"
                            onClick={() => setRevisingIds((prev) => ({ ...prev, [req.id]: false }))}
                            className="text-xs font-bold text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]"
                          >
                            বাতিল
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <label className="space-y-1">
                          <span className="font-bold text-[var(--theme-heading)]">চূড়ান্ত একক দাম (৳) *</span>
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={draft.unitPrice}
                            onChange={(e) => updateDraft(req, { unitPrice: e.target.value })}
                            placeholder="যেমন: 1200"
                            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-bold text-[var(--theme-heading)]">ডেলিভারি চার্জ (৳)</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={draft.deliveryCharge}
                            onChange={(e) => updateDraft(req, { deliveryCharge: e.target.value })}
                            placeholder="যেমন: 100"
                            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-bold text-[var(--theme-heading)]">ডিসকাউন্ট (৳)</span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={draft.discount}
                            onChange={(e) => updateDraft(req, { discount: e.target.value })}
                            placeholder="0"
                            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-mono-num focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-bold text-[var(--theme-heading)]">অফার মেয়াদ</span>
                          <select
                            value={draft.expiryHours}
                            onChange={(e) => updateDraft(req, { expiryHours: e.target.value })}
                            className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-xs font-semibold focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                          >
                            <option value="12">১২ ঘণ্টা</option>
                            <option value="24">২৪ ঘণ্টা</option>
                            <option value="48">৪৮ ঘণ্টা</option>
                            <option value="72">৭২ ঘণ্টা</option>
                          </select>
                        </label>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="font-bold text-[var(--theme-heading)]">অ্যাডমিন নোট (ঐচ্ছিক)</span>
                        <input
                          type="text"
                          value={draft.adminNote}
                          onChange={(e) => updateDraft(req, { adminNote: e.target.value })}
                          placeholder="যেমন: WhatsApp-এ আলোচিত দাম অনুযায়ী / কুরিয়ারে ২-৩ দিন সময় লাগবে"
                          className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                        />
                      </label>

                      {/* Live Calculation Breakdown */}
                      <div className="rounded-xl bg-white border border-[var(--theme-border)] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                        <div className="text-[var(--theme-text-secondary)] flex flex-wrap gap-x-2">
                          <span>
                            পণ্য: <strong className="font-mono-num text-[var(--theme-heading)]">{formatBDT(previewCalc.productTotal)}</strong>{' '}
                            ({previewCalc.quantity} × {formatBDT(previewCalc.unitPrice)})
                          </span>
                          <span>+ ডেলিভারি: <strong className="font-mono-num text-[var(--theme-heading)]">{formatBDT(previewCalc.deliveryCharge)}</strong></span>
                          {previewCalc.discount > 0 && (
                            <span className="text-[var(--theme-success)]">
                              − ছাড়: <strong className="font-mono-num">{formatBDT(previewCalc.discount)}</strong>
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[var(--theme-heading)] font-mono-num shrink-0">
                          মোট: {formatBDT(previewCalc.finalTotal)}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSendOffer(req)}
                        className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {isBusy
                            ? 'পাঠানো হচ্ছে...'
                            : isRevising
                              ? 'সংশোধিত চূড়ান্ত অর্ডার পাঠান'
                              : 'SEND FINAL ORDER TO CUSTOMER'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Order Journey for pre-confirmation non-cancelled requests */}
                  {!linkedOrder && req.status !== 'ADMIN_CANCELLED' && req.status !== 'CUSTOMER_CANCELLED' && (
                    <div className="pt-2 border-t border-[var(--theme-border)]">
                      <OrderJourneyTracker
                        orderId={req.requestId}
                        status={req.status}
                        updatedAtLabel={
                          req.offerSentAt || req.requestedAt
                            ? formatBanglaTimestamp(req.offerSentAt || req.requestedAt)
                            : undefined
                        }
                      />
                    </div>
                  )}

                  {/* Confirmed Order Summary, Invoice & Status Actions */}
                  {linkedOrder && (() => {
                    const linkedInvoice = linkedOrder.invoiceId
                      ? invoices.find((inv) => inv.id === linkedOrder.invoiceId)
                      : undefined;
                    const effectivePaid = linkedInvoice
                      ? linkedInvoice.totalPaid
                      : Number(linkedOrder.totalPaid ?? 0);
                    const effectiveDue = linkedInvoice
                      ? linkedInvoice.dueAmount
                      : Number(linkedOrder.dueAmount ?? linkedOrder.finalTotal);
                    return (
                    <div className="rounded-2xl bg-[var(--theme-bg)] border border-[var(--theme-border)] p-4 space-y-3.5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="bg-[var(--theme-card)] rounded-xl border border-[var(--theme-border)] p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">চূড়ান্ত একক দাম</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(linkedOrder.adminFinalPrice)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-[var(--theme-border)] p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">ডেলিভারি চার্জ</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(linkedOrder.deliveryCharge)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-[var(--theme-border)] p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">সর্বমোট বিল</div>
                          <div className="font-mono-num font-bold text-[var(--theme-heading)]">{formatBDT(linkedOrder.finalTotal)}</div>
                        </div>
                        <div className="bg-[var(--theme-card)] rounded-xl border border-[var(--theme-border)] p-2.5">
                          <div className="text-[10.5px] text-[var(--theme-text-secondary)]">স্টক আপডেট</div>
                          <div className={`font-bold ${linkedOrder.stockDeducted ? 'text-[var(--theme-success)]' : 'text-amber-700'}`}>
                            {linkedOrder.stockDeducted ? 'স্টক কাটা হয়েছে' : 'স্টক বাকি'}
                          </div>
                        </div>
                      </div>

                      {linkedOrder.status !== 'ADMIN_CANCELLED' && linkedOrder.status !== 'CUSTOMER_CANCELLED' && (
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-[var(--theme-success-bg)] rounded-xl border border-[var(--theme-success-border)] px-3 py-2 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[var(--theme-success)]">পরিশোধিত (Paid)</span>
                            <span className="font-mono-num font-bold text-[var(--theme-success)]">{formatBDT(effectivePaid)}</span>
                          </div>
                          <div
                            className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                              effectiveDue > 0
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : 'bg-white border-[var(--theme-border)] text-[var(--theme-text-secondary)]'
                            }`}
                          >
                            <span className="text-[11px] font-semibold">বকেয়া / COD</span>
                            <span className="font-mono-num font-bold">{formatBDT(Math.max(0, effectiveDue))}</span>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {linkedOrder.invoiceId ? (
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(linkedOrder.invoiceId)}
                            className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <FileText className="w-4 h-4" />
                            <span>ইনভয়েস দেখুন ({linkedOrder.invoiceNumber})</span>
                          </button>
                        ) : (
                          !linkedOrder.isComboOrder &&
                          linkedOrder.status !== 'ADMIN_CANCELLED' &&
                          linkedOrder.status !== 'CUSTOMER_CANCELLED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleManualInvoiceFinalize(req, linkedOrder)}
                              className="min-h-[40px] px-4 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              <FilePlus2 className="w-4 h-4" />
                              <span>{isBusy ? 'তৈরি হচ্ছে...' : 'ইনভয়েস তৈরি করুন ও স্টক কাটুন'}</span>
                            </button>
                          )
                        )}

                        {isOwner &&
                          linkedOrder.status === 'CUSTOMER_CANCELLED' &&
                          linkedInvoice &&
                          linkedInvoice.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleVoidLinkedInvoice(linkedOrder, linkedInvoice)}
                              className="min-h-[40px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>ইনভয়েস VOID করুন ({linkedInvoice.invoiceNumber})</span>
                            </button>
                          )}

                        {linkedOrder.status !== 'ADMIN_CANCELLED' && linkedOrder.status !== 'CUSTOMER_CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => setLabelTargetOrder(linkedOrder)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] border border-[var(--theme-btn-secondary)]/30 text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            <Truck className="w-4 h-4" />
                            <span>Print Label</span>
                          </button>
                        )}

                        {isOwner &&
                          linkedOrder.status !== 'CUSTOMER_CANCELLED' &&
                          linkedInvoice &&
                          linkedInvoice.status !== 'cancelled' &&
                          linkedInvoice.dueAmount > 0 &&
                          onAddPayments && (
                            <button
                              type="button"
                              onClick={() => setPaymentTargetInvoice(linkedInvoice)}
                              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--theme-success)] hover:bg-[var(--theme-success)] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Wallet className="w-4 h-4" />
                              <span>Payment Update</span>
                            </button>
                          )}

                        {(isOwner || actor.role === 'staff') &&
                          linkedOrder.status !== 'ADMIN_CANCELLED' &&
                          linkedOrder.status !== 'CUSTOMER_CANCELLED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setCancelOrderTarget(linkedOrder);
                                setCancelReason('');
                                setCancelError('');
                              }}
                              className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>অর্ডার বাতিল করুন</span>
                            </button>
                          )}
                      </div>

                      {/* Order Journey — Same Interactive 5-Stage Tracker as Customer Panel (Live Synced) */}
                      {linkedOrder.status !== 'ADMIN_CANCELLED' && linkedOrder.status !== 'CUSTOMER_CANCELLED' && (
                        <div className="pt-2 border-t border-[var(--theme-border)]">
                          <OrderJourneyTracker
                            orderId={linkedOrder.orderNumber || req.requestId}
                            status={linkedOrder.status}
                            updatedAtLabel={
                              linkedOrder.deliveredAt || linkedOrder.updatedAt || req.customerResponseAt || req.requestedAt
                                ? formatBanglaTimestamp(
                                    linkedOrder.deliveredAt ||
                                      linkedOrder.updatedAt ||
                                      req.customerResponseAt ||
                                      req.requestedAt
                                  )
                                : undefined
                            }
                            onSelectStage={(nextStatus) => handleStatusChange(req, linkedOrder, nextStatus)}
                            disabled={isBusy}
                          />
                        </div>
                      )}

                      {/* Return & Refund Management Panel (for DELIVERED orders) */}
                      {linkedOrder.status === 'DELIVERED' && (() => {
                        const retStatus = linkedOrder.returnStatus ?? 'NONE';
                        const retMeta = RETURN_STATUS_META[retStatus];
                        const refStatus = linkedOrder.refundStatus ?? 'none';
                        const refMeta = REFUND_STATUS_META[refStatus];
                        const remainingMs = getReturnWindowRemainingMs(
                          linkedOrder.deliveredAtServer,
                          linkedOrder.deliveredAt
                        );
                        const refundable = calculateRefundableProductAmount({
                          adminFinalPrice: linkedOrder.adminFinalPrice,
                          quantity: linkedOrder.quantity,
                          discount: linkedOrder.discount,
                        });
                        return (
                          <div className="pt-3 border-t border-[var(--theme-border)] space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-[var(--theme-heading)] flex items-center gap-1.5">
                                <RotateCcw className="w-4 h-4 text-[var(--theme-heading)]" />
                                <span>রিটার্ন ও রিফান্ড ব্যবস্থাপনা</span>
                                {linkedOrder.returnOverride24h && (
                                  <span className="rounded bg-purple-50 border border-purple-200 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                                    ২৪ ঘণ্টা পর ওভাররাইড
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${retMeta.className}`}>
                                  {retMeta.labelBn}
                                </span>
                                {retStatus !== 'NONE' && retStatus !== 'REJECTED' && (
                                  <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${refMeta.className}`}>
                                    {refMeta.labelBn}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="text-[11px] text-[var(--theme-text-secondary)]">
                              {retStatus === 'NONE'
                                ? remainingMs > 0
                                  ? `রিটার্ন সময়সীমা চালু আছে: ${formatRemainingDurationBn(remainingMs)} বাকি`
                                  : 'সাধারণ ২৪ ঘণ্টা রিটার্ন সময়সীমা শেষ হয়ে গেছে।'
                                : `কারণ: ${linkedOrder.returnReason || '—'}${linkedOrder.returnNote ? ` (${linkedOrder.returnNote})` : ''}`}
                            </div>

                            {retStatus !== 'NONE' && (
                              <div className="text-[11px] text-[var(--theme-text-primary)] tabular-nums">
                                ফেরতযোগ্য পণ্যের মূল্য: <strong>{formatBDT(linkedOrder.refundAmount ?? refundable)}</strong>
                                {' · '}মূল ডেলিভারি চার্জ ({formatBDT(linkedOrder.deliveryCharge)}) অফেরতযোগ্য
                                {' · '}রিটার্ন কুরিয়ার: Bapari Shop বহন করবে (৳০)
                              </div>
                            )}

                            {isOwner && (
                              <div className="flex flex-wrap gap-2">
                                {retStatus === 'NONE' && remainingMs <= 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReturnModal({ order: linkedOrder, mode: 'approve', specialOverride24h: true });
                                      setRetInstructions('২৪ ঘণ্টা পর মালিকের বিশেষ অনুমোদনে রিটার্ন গ্রহণ করা হলো। আমাদের কুরিয়ার প্রতিনিধি পণ্য সংগ্রহ করবেন।');
                                      setRetCourierNote('রিটার্ন কুরিয়ার চার্জ: Bapari Shop বহন করবে (৳০)');
                                      setRetRejectReason('');
                                      setRetError('');
                                    }}
                                    className="min-h-[34px] px-3 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold"
                                  >
                                    স্পেশাল ওভাররাইড অনুমোদন (২৪ ঘণ্টা পর)
                                  </button>
                                )}
                                {retStatus === 'REQUESTED' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturnModal({ order: linkedOrder, mode: 'approve' });
                                        setRetInstructions('আমাদের কুরিয়ার প্রতিনিধি আপনার ঠিকানা থেকে পণ্য সংগ্রহ করবেন। রিটার্ন কুরিয়ার চার্জ Bapari Shop বহন করবে (আপনার খরচ ৳০)।');
                                        setRetCourierNote('রিটার্ন কুরিয়ার চার্জ: Bapari Shop বহন করবে (৳০)');
                                        setRetRejectReason('');
                                        setRetError('');
                                      }}
                                      className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white text-[11px] font-bold"
                                    >
                                      রিটার্ন অনুমোদন করুন
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturnModal({ order: linkedOrder, mode: 'reject' });
                                        setRetRejectReason('');
                                        setRetError('');
                                      }}
                                      className="min-h-[34px] px-3 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-bold"
                                    >
                                      প্রত্যাখ্যান করুন
                                    </button>
                                  </>
                                )}
                                {retStatus === 'APPROVED' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReturnModal({ order: linkedOrder, mode: 'receive' });
                                      setRetCourierNote(linkedOrder.returnCourierNote || 'রিটার্ন কুরিয়ার চার্জ: Bapari Shop বহন করেছে (৳০)');
                                      setRetRestoreStock(!linkedOrder.returnStockRestored);
                                      setRetError('');
                                    }}
                                    className="min-h-[34px] px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold"
                                  >
                                    পণ্য গ্রহণ সম্পন্ন করুন
                                  </button>
                                )}
                                {(retStatus === 'APPROVED' || retStatus === 'RECEIVED') &&
                                  linkedOrder.refundStatus !== 'refunded' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRefundTarget(linkedOrder);
                                        setRefundStatus('refunded');
                                        setRefundAmount(String(linkedOrder.refundAmount ?? refundable));
                                        setRefundMethod((linkedOrder.refundMethod as PaymentMethod) || 'bkash');
                                        setRefundRef(linkedOrder.refundReference || '');
                                        setRefundNote(linkedOrder.refundNote || '');
                                        setRefundError('');
                                      }}
                                      className="min-h-[34px] px-3 rounded-lg bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] text-white text-[11px] font-bold"
                                    >
                                      রিফান্ড আপডেট করুন
                                    </button>
                                  )}
                              </div>
                            )}

                            {linkedOrder.refundStatus === 'refunded' && (
                              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-900">
                                রিফান্ড সম্পন্ন: <strong>{formatBDT(linkedOrder.refundAmount ?? refundable)}</strong>
                                {linkedOrder.refundMethod ? ` (${linkedOrder.refundMethod})` : ''}
                                {linkedOrder.refundReference ? ` · Ref: ${linkedOrder.refundReference}` : ''}
                                {linkedOrder.refundedAt ? ` · ${formatBanglaTimestamp(linkedOrder.refundedAt)}` : ''}
                              </div>
                            )}

                            {/* Customer Delivery Confirmation Status & Product Review */}
                            <div className="pt-2.5 border-t border-[var(--theme-border)] space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[var(--theme-heading)] text-[11.5px]">
                                  কাস্টমার ডেলিভারি কনফার্মেশন ও রিভিউ
                                </span>
                                {linkedOrder.customerConfirmedReceived ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--theme-footer-bg)] text-[var(--theme-badge)] text-[10.5px] font-bold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Received by Customer</span>
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-semibold">
                                    অপেক্ষমাণ (এখনো কনফার্ম করেননি)
                                  </span>
                                )}
                              </div>

                              {linkedOrder.customerConfirmedReceivedAt && (
                                <div className="text-[11px] text-[var(--theme-text-primary)] tabular-nums">
                                  কনফার্মেশনের তারিখ:{' '}
                                  <strong>
                                    {formatBanglaTimestamp(linkedOrder.customerConfirmedReceivedAt)}
                                  </strong>
                                </div>
                              )}

                              {(() => {
                                const orderRevs = reviewsByOrderId.get(linkedOrder.id) || [];
                                if (orderRevs.length === 0) {
                                  return (
                                    <div className="text-[11px] text-[var(--theme-text-secondary)]">
                                      কাস্টমার এখনো কোনো রিভিউ জমা দেননি।
                                    </div>
                                  );
                                }
                                return (
                                  <div className="space-y-1.5">
                                    {orderRevs.map((rev) => (
                                      <div
                                        key={rev.id}
                                        className="rounded-lg bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] p-2.5 space-y-1"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex items-center gap-1">
                                            {[1, 2, 3, 4, 5].map((star) => (
                                              <Star
                                                key={star}
                                                className={`w-3.5 h-3.5 ${
                                                  star <= rev.rating
                                                    ? 'fill-[var(--theme-btn-secondary)] text-[var(--theme-badge)]'
                                                    : 'text-[var(--theme-border-strong)]'
                                                }`}
                                              />
                                            ))}
                                            <span className="ml-1 text-[11px] font-bold text-[var(--theme-heading)] font-mono-num">
                                              {rev.rating}/5
                                            </span>
                                            <span className="text-[11px] text-[var(--theme-text-primary)] ml-1">
                                              · {rev.productName}
                                            </span>
                                          </div>
                                          {rev.createdAt && (
                                            <span className="text-[10px] text-[var(--theme-text-secondary)] tabular-nums">
                                              {formatBanglaTimestamp(rev.createdAt)}
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11.5px] text-[var(--theme-heading)] leading-snug whitespace-pre-wrap break-words">
                                          {rev.comment}
                                        </p>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    );
                  })()}

                  {/* Cancellation Info */}
                  {isCancelled && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 space-y-0.5">
                      <div className="font-bold flex flex-wrap items-center gap-1.5">
                        <span>{statusMeta.labelBn}</span>
                        {(linkedOrder?.cancelledByRole || req.cancelledByRole) && (
                          <span className="rounded bg-white border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                            {(linkedOrder?.cancelledByRole || req.cancelledByRole) === 'owner'
                              ? 'মালিক'
                              : (linkedOrder?.cancelledByRole || req.cancelledByRole) === 'staff'
                                ? 'স্টাফ'
                                : 'কাস্টমার'}
                            {(linkedOrder?.cancelledByName || req.cancelledByName)
                              ? ` (${linkedOrder?.cancelledByName || req.cancelledByName})`
                              : ''}
                          </span>
                        )}
                      </div>
                      {(linkedOrder?.cancelReason || req.cancelReason) && (
                        <div>কারণ: {linkedOrder?.cancelReason || req.cancelReason}</div>
                      )}
                      {(linkedOrder?.cancelledAt || req.cancelledAt) && (
                        <div className="text-[10.5px] text-rose-700">
                          সময়: {formatBanglaTimestamp(linkedOrder?.cancelledAt || req.cancelledAt || '')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inline Feedback */}
                  {fb?.msg && (
                    <div
                      className={`rounded-xl border p-3 text-xs font-semibold flex items-center gap-2 ${
                        fb.type === 'ok'
                          ? 'bg-[var(--theme-success-bg)] border-[var(--theme-success-border)] text-[var(--theme-success)]'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {fb.type === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{fb.msg}</span>
                    </div>
                  )}

                  {/* Collapsible History */}
                  <div className="pt-2 border-t border-[var(--theme-bg-soft)]">
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryIds((prev) => ({ ...prev, [req.id]: !prev[req.id] }))}
                      className="text-xs font-bold text-[var(--theme-heading)] inline-flex items-center gap-1.5 hover:underline"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>স্ট্যাটাস ইতিহাস দেখুন</span>
                      {historyOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {historyOpen && <AdminOrderHistoryBlock requestDocId={req.id} />}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Owner Cancel Confirmed Order Modal */}
      {cancelOrderTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !cancellingOrder && setCancelOrderTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold truncate">
                  {isOwner ? 'অর্ডার বাতিল (Owner)' : 'অর্ডার বাতিল (Staff)'}
                </h3>
                <p className="text-[11px] text-rose-100 font-mono-num">{cancelOrderTarget.orderNumber}</p>
              </div>
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => setCancelOrderTarget(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[var(--theme-text-primary)] leading-relaxed">
                <strong>{cancelOrderTarget.productName}</strong> অর্ডারটি বাতিল করলে কাস্টমার নোটিফিকেশন ও কারণ দেখতে পাবেন এবং কাটা স্টক পুনরায় যুক্ত হবে।
                {isOwner && cancelOrderTarget.invoiceNumber
                  ? ` Linked ইনভয়েস (${cancelOrderTarget.invoiceNumber}) স্বয়ংক্রিয়ভাবে VOID হবে।`
                  : ''}
              </p>

              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[var(--theme-heading)]">বাতিলের কারণ *</span>
                <textarea
                  rows={2}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="যেমন: কাস্টমার ডেলিভারি নিতে অপারগ / স্টক ত্রুটি"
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
                  disabled={cancellingOrder}
                  onClick={() => setCancelOrderTarget(null)}
                  className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] text-xs font-bold hover:bg-[var(--theme-border)]"
                >
                  ফিরে যান
                </button>
                <button
                  type="button"
                  disabled={cancellingOrder}
                  onClick={handleOwnerCancelOrder}
                  className="min-h-[42px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-60"
                >
                  {cancellingOrder ? 'বাতিল হচ্ছে...' : 'অর্ডার বাতিল ও স্টক ফেরত'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Return Review / Override / Receive Modal */}
      {isOwner && returnModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !retBusy && setReturnModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold truncate">
                  {returnModal.mode === 'approve'
                    ? returnModal.specialOverride24h
                      ? 'স্পেশাল রিটার্ন ওভাররাইড অনুমোদন'
                      : 'রিটার্ন রিকোয়েস্ট অনুমোদন'
                    : returnModal.mode === 'reject'
                      ? 'রিটার্ন রিকোয়েস্ট প্রত্যাখ্যান'
                      : 'রিটার্ন পণ্য গ্রহণ সম্পন্ন'}
                </h3>
                <p className="text-[11px] text-[var(--theme-on-dark-accent)] font-mono-num">{returnModal.order.orderNumber}</p>
              </div>
              <button
                type="button"
                disabled={retBusy}
                onClick={() => setReturnModal(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {returnModal.mode === 'approve' && (
                <>
                  <label className="block space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">কাস্টমারের জন্য রিটার্ন নির্দেশনা</span>
                    <textarea
                      rows={3}
                      value={retInstructions}
                      onChange={(e) => setRetInstructions(e.target.value)}
                      className="w-full rounded-xl border border-[var(--theme-border-strong)] p-2.5 text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">রিটার্ন কুরিয়ার নোট</span>
                    <input
                      type="text"
                      value={retCourierNote}
                      onChange={(e) => setRetCourierNote(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </label>
                </>
              )}
              {returnModal.mode === 'reject' && (
                <label className="block space-y-1">
                  <span className="font-bold text-[var(--theme-heading)]">প্রত্যাখ্যানের কারণ *</span>
                  <textarea
                    rows={3}
                    required
                    value={retRejectReason}
                    onChange={(e) => setRetRejectReason(e.target.value)}
                    placeholder="যেমন: পণ্য ব্যবহৃত বা ক্ষতিগ্রস্ত অবস্থায় রয়েছে"
                    className="w-full rounded-xl border border-[var(--theme-border-strong)] p-2.5 text-sm"
                  />
                </label>
              )}
              {returnModal.mode === 'receive' && (
                <>
                  <label className="block space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">কুরিয়ার নোট</span>
                    <input
                      type="text"
                      value={retCourierNote}
                      onChange={(e) => setRetCourierNote(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                    />
                  </label>
                  {!returnModal.order.returnStockRestored && (
                    <label className="flex items-center gap-2 p-3 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border-strong)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={retRestoreStock}
                        onChange={(e) => setRetRestoreStock(e.target.checked)}
                        className="w-4 h-4 accent-[var(--theme-btn-primary)]"
                      />
                      <span className="font-bold text-[var(--theme-heading)]">
                        ফেরত পাওয়া {returnModal.order.quantity}টি পণ্য পুনরায় ইনভেন্টরি স্টকে যুক্ত করুন
                      </span>
                    </label>
                  )}
                </>
              )}
              {retError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {retError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={retBusy}
                  onClick={() => setReturnModal(null)}
                  className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={retBusy}
                  onClick={handleSubmitReturnDecision}
                  className={`min-h-[42px] rounded-xl text-white font-bold disabled:opacity-60 ${
                    returnModal.mode === 'reject' ? 'bg-rose-700 hover:bg-rose-800' : 'bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)]'
                  }`}
                >
                  {retBusy ? 'সংরক্ষণ হচ্ছে...' : 'নিশ্চিত করুন'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Refund Update Modal */}
      {isOwner && refundTarget && (() => {
        const maxRef = calculateRefundableProductAmount({
          adminFinalPrice: refundTarget.adminFinalPrice,
          quantity: refundTarget.quantity,
          discount: refundTarget.discount,
        });
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            onClick={() => !refundBusy && setRefundTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] shadow-2xl border border-[var(--theme-border)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 bg-[var(--theme-btn-primary)] text-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">রিফান্ড আপডেট করুন</h3>
                  <p className="text-[11px] text-[var(--theme-on-dark-accent)] font-mono-num">{refundTarget.orderNumber}</p>
                </div>
                <button
                  type="button"
                  disabled={refundBusy}
                  onClick={() => setRefundTarget(null)}
                  className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center hover:bg-white/15"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-3.5 text-xs">
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-950">
                  সর্বোচ্চ রিফান্ডযোগ্য পণ্যের মূল্য: <strong>{formatBDT(maxRef)}</strong> (মূল ডেলিভারি চার্জ {formatBDT(refundTarget.deliveryCharge)} অফেরতযোগ্য)।
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">স্ট্যাটাস</span>
                    <select
                      value={refundStatus}
                      onChange={(e) => setRefundStatus(e.target.value as 'pending' | 'refunded')}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-sm"
                    >
                      <option value="pending">প্রক্রিয়াধীন (Pending)</option>
                      <option value="refunded">সম্পন্ন (Refunded)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">রিফান্ড টাকা (৳)</span>
                    <input
                      type="number"
                      min={0}
                      max={maxRef}
                      step="any"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-2.5 text-sm font-mono-num"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">মাধ্যম</span>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value as PaymentMethod | '')}
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-2.5 text-sm"
                    >
                      <option value="bkash">bKash</option>
                      <option value="nagad">Nagad</option>
                      <option value="cash">Cash</option>
                      <option value="bank">Bank</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[var(--theme-heading)]">রেফারেন্স / TrxID</span>
                    <input
                      type="text"
                      value={refundRef}
                      onChange={(e) => setRefundRef(e.target.value)}
                      placeholder="ঐচ্ছিক"
                      className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-2.5 text-sm font-mono-num"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="font-bold text-[var(--theme-heading)]">নোট (ঐচ্ছিক)</span>
                  <input
                    type="text"
                    value={refundNote}
                    onChange={(e) => setRefundNote(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-[var(--theme-border-strong)] px-3 text-sm"
                  />
                </label>
                {refundError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                    {refundError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={refundBusy}
                    onClick={() => setRefundTarget(null)}
                    className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] font-bold"
                  >
                    বাতিল
                  </button>
                  <button
                    type="button"
                    disabled={refundBusy}
                    onClick={handleSubmitRefund}
                    className="min-h-[42px] rounded-xl bg-[var(--theme-btn-primary)] hover:bg-[var(--theme-btn-primary-hover)] text-white font-bold disabled:opacity-60"
                  >
                    {refundBusy ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Owner-only Payment Update Modal */}
      {isOwner && paymentTargetInvoice && onAddPayments && (
        <PaymentModal
          invoice={paymentTargetInvoice}
          onClose={() => setPaymentTargetInvoice(null)}
          onSubmit={async (entries, allowAdvance) => {
            await onAddPayments(paymentTargetInvoice.id, entries, allowAdvance);
            setPaymentTargetInvoice(null);
          }}
        />
      )}

      {/* Courier Shipping Label Print Modal */}
      {labelTargetOrder && (
        <CourierLabelModal
          data={buildLabelDataFromOrder({
            order: labelTargetOrder,
            invoice: labelTargetOrder.invoiceId
              ? invoices.find((inv) => inv.id === labelTargetOrder.invoiceId) ?? null
              : null,
            shopName: settings.shopName,
            shopPhone: settings.phone,
            shopAddress: settings.address,
            logoUrl: settings.logoDataUrl,
          })}
          onClose={() => setLabelTargetOrder(null)}
          onSaveMeta={async (meta) => {
            await saveCourierMeta({
              invoiceId: labelTargetOrder.invoiceId || undefined,
              orderId: labelTargetOrder.id,
              provider: meta.provider,
              instructions: meta.instructions,
              consignmentId: meta.consignmentId,
              trackingCode: meta.trackingCode,
              actor,
            });
          }}
        />
      )}

      {/* Owner Manual Payment Rejection Reason Modal */}
      {isOwner && rejectPayTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => !rejectPayBusy && setRejectPayTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--theme-popup-bg)] border border-[var(--theme-border)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-rose-700 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                পেমেন্ট প্রত্যাখ্যান ({rejectPayTarget.orderNumber})
              </h3>
              <button
                type="button"
                disabled={rejectPayBusy}
                onClick={() => setRejectPayTarget(null)}
                className="p-1 rounded-lg hover:bg-white/15"
                aria-label="বন্ধ করুন"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[var(--theme-text-primary)] leading-relaxed">
                <strong>{rejectPayTarget.manualPaymentMethodName || rejectPayTarget.paymentMethod}</strong>{' '}
                পেমেন্ট (<strong className="font-mono-num">{formatBDT(rejectPayTarget.finalTotal)}</strong>) আপনার অ্যাকাউন্টে পাওয়া যায়নি বলে চিহ্নিত করা হবে এবং কাস্টমারকে নোটিফিকেশন পাঠানো হবে।
              </p>
              <label className="block space-y-1">
                <span className="font-bold text-[var(--theme-heading)]">প্রত্যাখ্যানের কারণ (ঐচ্ছিক)</span>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={rejectPayReason}
                  onChange={(e) => setRejectPayReason(e.target.value)}
                  placeholder="যেমন: অ্যাকাউন্টে টাকা আসেনি, অনুগ্রহ করে যাচাই করে যোগাযোগ করুন।"
                  className="w-full rounded-xl border border-[var(--theme-border-strong)] p-2.5 text-sm"
                />
              </label>
              {rejectPayError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {rejectPayError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={rejectPayBusy}
                  onClick={() => setRejectPayTarget(null)}
                  className="min-h-[42px] rounded-xl bg-[var(--theme-bg-soft)] text-[var(--theme-heading)] font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  disabled={rejectPayBusy}
                  onClick={handleConfirmRejectManualPayment}
                  className="min-h-[42px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold disabled:opacity-60"
                >
                  {rejectPayBusy ? 'আপডেট হচ্ছে...' : 'প্রত্যাখ্যান নিশ্চিত'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
