import {
  Archive,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Gift,
  History,
  Menu,
  Percent,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  archiveInvoicesByOwner,
  archiveLedgerEntriesByOwner,
  archiveOrdersByOwner,
  clearAllRecordsToArchiveByOwner,
  deleteProductReview,
  deletePromoVoucher,
  deleteVoucherRule,
  permanentlyDeleteInvoicesByOwner,
  permanentlyDeleteLedgerEntriesByOwner,
  permanentlyDeleteOrdersByOwner,
  restoreInvoicesByOwner,
  restoreLedgerEntriesByOwner,
  restoreOrdersByOwner,
  saveNavigationSettings,
  savePaymentSettings,
  savePromoVoucher,
  saveVoucherRule,
  toggleReviewVisibility,
} from '../firebase/commerceStore';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import type {
  AdminAuditLog,
  CustomerAccountProfile,
  CustomerGroupTarget,
  CustomerOrder,
  DiscountValueType,
  Invoice,
  NavigationSettings,
  OrderRequest,
  PaymentMethodConfig,
  PaymentSettings,
  Product,
  ProductReview,
  ProductScheduledDiscount,
  PromoVoucher,
  SalesProfitLedgerEntry,
  StorefrontPaymentMethod,
  UserRoleProfile,
  VoucherRule,
} from '../types/business';
import {
  evaluateScheduledDiscount,
  formatCountdownShortBn,
  triggerJsonBackupDownload,
} from '../utils/commerce';
import { getDhakaDateString } from '../utils/dhakaTime';
import { formatBDT } from '../utils/money';

// ---------------------------------------------------------------------------
// 1. Owner-Only Order, Invoice & Sales History Archive / Trash Management
// ---------------------------------------------------------------------------

interface OrderArchiveViewProps {
  orders: CustomerOrder[];
  orderRequests: OrderRequest[];
  invoices: Invoice[];
  salesProfitLedger: SalesProfitLedgerEntry[];
  auditLogs: AdminAuditLog[];
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type ArchiveFilter =
  | 'all'
  | 'cancelled'
  | 'delivered'
  | 'completed'
  | 'returned'
  | 'paid'
  | 'unpaid'
  | 'invoices'
  | 'sales';

export function OrderArchiveView({
  orders,
  orderRequests,
  invoices,
  salesProfitLedger,
  auditLogs,
  actor,
  onNotify,
}: OrderArchiveViewProps) {
  const [tab, setTab] = useState<'active' | 'trash' | 'audit'>('active');
  const [filter, setFilter] = useState<ArchiveFilter>('all');
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [selectedLedgerIds, setSelectedLedgerIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmPermanentOpen, setConfirmPermanentOpen] = useState<{
    mode: 'selected' | 'all_trash';
    label: string;
  } | null>(null);

  if (actor.role !== 'owner') {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800">
        অর্ডার ও ইনভয়েস ডিলিট/আর্কাইভ ব্যবস্থাপনা শুধুমাত্র মালিকের (Owner) জন্য সংরক্ষিত।
      </div>
    );
  }

  const activeOrders = useMemo(() => orders.filter((o) => !o.isArchived), [orders]);
  const trashedOrders = useMemo(() => orders.filter((o) => o.isArchived), [orders]);
  const activeInvoices = useMemo(() => invoices.filter((i) => !i.isArchived), [invoices]);
  const trashedInvoices = useMemo(() => invoices.filter((i) => i.isArchived), [invoices]);
  const activeLedger = useMemo(() => salesProfitLedger.filter((l) => !l.isArchived), [salesProfitLedger]);
  const trashedLedger = useMemo(() => salesProfitLedger.filter((l) => l.isArchived), [salesProfitLedger]);

  const filteredActiveOrders = useMemo(() => {
    switch (filter) {
      case 'cancelled':
        return activeOrders.filter(
          (o) => o.status === 'ADMIN_CANCELLED' || o.status === 'CUSTOMER_CANCELLED'
        );
      case 'delivered':
      case 'completed':
        return activeOrders.filter((o) => o.status === 'DELIVERED');
      case 'returned':
        return activeOrders.filter((o) => o.returnStatus && o.returnStatus !== 'NONE');
      case 'paid':
        return activeOrders.filter((o) => o.paymentStatus === 'paid');
      case 'unpaid':
        return activeOrders.filter((o) => o.paymentStatus === 'unpaid');
      case 'invoices':
      case 'sales':
        return [];
      default:
        return activeOrders;
    }
  }, [activeOrders, filter]);

  const filteredActiveInvoices = useMemo(() => {
    if (filter === 'cancelled') return activeInvoices.filter((i) => i.status === 'cancelled');
    if (filter === 'paid') return activeInvoices.filter((i) => i.status === 'paid');
    if (filter === 'unpaid') return activeInvoices.filter((i) => i.status === 'unpaid');
    if (filter === 'invoices' || filter === 'all') return activeInvoices;
    return [];
  }, [activeInvoices, filter]);

  const filteredActiveLedger = useMemo(() => {
    if (filter === 'sales' || filter === 'all') return activeLedger;
    if (filter === 'cancelled') return activeLedger.filter((l) => l.status === 'cancelled');
    return [];
  }, [activeLedger, filter]);

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedOrderIds(new Set());
    setSelectedInvoiceIds(new Set());
    setSelectedLedgerIds(new Set());
  };

  const exportBackup = (scope: 'all' | 'trash') => {
    const payload = {
      exportedAt: new Date().toISOString(),
      scope,
      orders: scope === 'trash' ? trashedOrders : activeOrders,
      invoices: scope === 'trash' ? trashedInvoices : activeInvoices,
      salesProfitLedger: scope === 'trash' ? trashedLedger : activeLedger,
    };
    triggerJsonBackupDownload(
      `bapari-shop-${scope}-backup-${getDhakaDateString()}.json`,
      payload
    );
    onNotify('ব্যাকআপ JSON ফাইল ডাউনলোড হয়েছে।', 'success');
  };

  const handleBulkArchive = async () => {
    const oList = activeOrders.filter((o) => selectedOrderIds.has(o.id));
    const iList = activeInvoices.filter((i) => selectedInvoiceIds.has(i.id));
    const lList = activeLedger.filter((l) => selectedLedgerIds.has(l.id));
    const total = oList.length + iList.length + lList.length;
    if (!total) return;
    setBusy(true);
    try {
      if (oList.length) await archiveOrdersByOwner(oList, orderRequests, actor);
      if (iList.length) await archiveInvoicesByOwner(iList, actor);
      if (lList.length) await archiveLedgerEntriesByOwner(lList, actor);
      clearSelection();
      onNotify(`${total}টি রেকর্ড Trash/Archive-এ পাঠানো হয়েছে।`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'আর্কাইভ করা যায়নি।', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkRestore = async () => {
    const oList = trashedOrders.filter((o) => selectedOrderIds.has(o.id));
    const iList = trashedInvoices.filter((i) => selectedInvoiceIds.has(i.id));
    const lList = trashedLedger.filter((l) => selectedLedgerIds.has(l.id));
    const total = oList.length + iList.length + lList.length;
    if (!total) return;
    setBusy(true);
    try {
      if (oList.length) await restoreOrdersByOwner(oList, orderRequests, actor);
      if (iList.length) await restoreInvoicesByOwner(iList, actor);
      if (lList.length) await restoreLedgerEntriesByOwner(lList, actor);
      clearSelection();
      onNotify(`${total}টি রেকর্ড পুনরুদ্ধার (Restore) করা হয়েছে।`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'রিস্টোর করা যায়নি।', 'error');
    } finally {
      setBusy(false);
    }
  };

  const executePermanentDelete = async () => {
    if (!confirmPermanentOpen) return;
    const isAll = confirmPermanentOpen.mode === 'all_trash';
    const oList = isAll ? trashedOrders : trashedOrders.filter((o) => selectedOrderIds.has(o.id));
    const iList = isAll ? trashedInvoices : trashedInvoices.filter((i) => selectedInvoiceIds.has(i.id));
    const lList = isAll ? trashedLedger : trashedLedger.filter((l) => selectedLedgerIds.has(l.id));
    setBusy(true);
    try {
      if (oList.length) await permanentlyDeleteOrdersByOwner(oList, orderRequests, actor);
      if (iList.length) await permanentlyDeleteInvoicesByOwner(iList, actor);
      if (lList.length) await permanentlyDeleteLedgerEntriesByOwner(lList, actor);
      clearSelection();
      setConfirmPermanentOpen(null);
      onNotify(`${oList.length + iList.length + lList.length}টি রেকর্ড স্থায়ীভাবে ডিলিট করা হয়েছে।`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'স্থায়ীভাবে ডিলিট করা যায়নি।', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAllToArchive = async () => {
    setBusy(true);
    try {
      const count = await clearAllRecordsToArchiveByOwner({
        orders,
        orderRequests,
        invoices,
        ledgerEntries: salesProfitLedger,
        actor,
      });
      setConfirmClearOpen(false);
      clearSelection();
      onNotify(`মোট ${count}টি রেকর্ড Trash/Archive-এ পাঠানো হয়েছে।`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Clear All সম্পন্ন হয়নি।', 'error');
    } finally {
      setBusy(false);
    }
  };

  const selectedCount = selectedOrderIds.size + selectedInvoiceIds.size + selectedLedgerIds.size;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F2F24]">
              অর্ডার, ইনভয়েস ও সেলস হিস্ট্রি ডিলিট ম্যানেজমেন্ট
            </h2>
            <p className="mt-1 text-xs text-slate-700">
              সুরক্ষা নিশ্চয়তা: কোনো অর্ডার বা ইনভয়েস ডিলিট/আর্কাইভ করলে প্রোডাক্ট, স্টক/ইনভেন্টরি বা কাস্টমারের তথ্য কখনো পরিবর্তিত বা ডিলিট হবে না।
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportBackup(tab === 'trash' ? 'trash' : 'all')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F2F24]/25 bg-white px-3 py-2 text-xs font-semibold text-[#0F2F24] hover:bg-emerald-50"
            >
              <Download className="h-3.5 w-3.5" />
              ব্যাকআপ (JSON)
            </button>
            {tab === 'active' && (activeOrders.length > 0 || activeInvoices.length > 0 || activeLedger.length > 0) && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear All (Archive)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        {[
          { id: 'active', label: `সক্রিয় রেকর্ড (${activeOrders.length + activeInvoices.length})` },
          { id: 'trash', label: `Trash / Archive (${trashedOrders.length + trashedInvoices.length + trashedLedger.length})` },
          { id: 'audit', label: `অডিট হিস্ট্রি (${auditLogs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id as 'active' | 'trash' | 'audit');
              clearSelection();
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-[#0F2F24] text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Bulk Action Bar */}
      {selectedCount > 0 && tab !== 'audit' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
          <span className="font-semibold text-amber-900">{selectedCount}টি রেকর্ড নির্বাচিত</span>
          <div className="flex items-center gap-2">
            {tab === 'active' ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleBulkArchive}
                className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
              >
                <Archive className="h-3.5 w-3.5" /> Trash-এ পাঠান
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBulkRestore}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore করুন
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setConfirmPermanentOpen({
                      mode: 'selected',
                      label: `${selectedCount}টি নির্বাচিত রেকর্ড`,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> স্থায়ী ডিলিট
                </button>
              </>
            )}
            <button
              type="button"
              onClick={clearSelection}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700"
            >
              বাতিল
            </button>
          </div>
        </div>
      )}

      {tab === 'active' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'সব'],
                ['cancelled', 'Cancelled'],
                ['delivered', 'Delivered'],
                ['returned', 'Returned'],
                ['paid', 'Paid'],
                ['unpaid', 'Unpaid'],
                ['invoices', 'Invoices'],
                ['sales', 'Sales Records'],
              ] as Array<[ArchiveFilter, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  filter === k
                    ? 'bg-[#C99B3B] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Orders List */}
          {filteredActiveOrders.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                <span>অর্ডারসমূহ ({filteredActiveOrders.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedOrderIds(
                      selectedOrderIds.size === filteredActiveOrders.length
                        ? new Set()
                        : new Set(filteredActiveOrders.map((o) => o.id))
                    )
                  }
                  className="text-[#0F2F24] underline"
                >
                  {selectedOrderIds.size === filteredActiveOrders.length ? 'সব বাদ দিন' : 'সব সিলেক্ট'}
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredActiveOrders.slice(0, 100).map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedOrderIds.has(o.id)}
                        onChange={() => toggleSet(setSelectedOrderIds, o.id)}
                      />
                      <div>
                        <p className="font-semibold text-slate-900">
                          {o.orderNumber} · {o.customerName} ({o.customerPhone})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {o.productName} · {o.status} · পেমেন্ট: {o.paymentStatus} · ৳{o.finalTotal}
                        </p>
                      </div>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await archiveOrdersByOwner([o], orderRequests, actor);
                          onNotify(`অর্ডার ${o.orderNumber} Trash-এ পাঠানো হয়েছে।`, 'success');
                        } catch (e) {
                          onNotify(e instanceof Error ? e.message : 'ত্রুটি হয়েছে।', 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Invoices List */}
          {filteredActiveInvoices.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                <span>ইনভয়েসসমূহ ({filteredActiveInvoices.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedInvoiceIds(
                      selectedInvoiceIds.size === filteredActiveInvoices.length
                        ? new Set()
                        : new Set(filteredActiveInvoices.map((i) => i.id))
                    )
                  }
                  className="text-[#0F2F24] underline"
                >
                  {selectedInvoiceIds.size === filteredActiveInvoices.length ? 'সব বাদ দিন' : 'সব সিলেক্ট'}
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredActiveInvoices.slice(0, 100).map((inv) => (
                  <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedInvoiceIds.has(inv.id)}
                        onChange={() => toggleSet(setSelectedInvoiceIds, inv.id)}
                      />
                      <div>
                        <p className="font-semibold text-slate-900">
                          {inv.invoiceNumber} · {inv.customerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {inv.invoiceDate} · {inv.status} · মোট {formatBDT(inv.grandTotal)}
                        </p>
                      </div>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await archiveInvoicesByOwner([inv], actor);
                          onNotify(`ইনভয়েস ${inv.invoiceNumber} Trash-এ পাঠানো হয়েছে।`, 'success');
                        } catch (e) {
                          onNotify(e instanceof Error ? e.message : 'ত্রুটি হয়েছে।', 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sales Profit Ledger */}
          {filteredActiveLedger.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                <span>পুরোনো Sales Records ({filteredActiveLedger.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedLedgerIds(
                      selectedLedgerIds.size === filteredActiveLedger.length
                        ? new Set()
                        : new Set(filteredActiveLedger.map((l) => l.id))
                    )
                  }
                  className="text-[#0F2F24] underline"
                >
                  {selectedLedgerIds.size === filteredActiveLedger.length ? 'সব বাদ দিন' : 'সব সিলেক্ট'}
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredActiveLedger.slice(0, 100).map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedLedgerIds.has(l.id)}
                        onChange={() => toggleSet(setSelectedLedgerIds, l.id)}
                      />
                      <div>
                        <p className="font-semibold text-slate-900">
                          {l.invoiceNumber} · {l.productName} (×{l.quantity})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {l.saleDate} · বিক্রয় {formatBDT(l.totalSellingAmount)} · লাভ {formatBDT(l.grossProfit)}
                        </p>
                      </div>
                    </label>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await archiveLedgerEntriesByOwner([l], actor);
                          onNotify('সেলস রেকর্ড Trash-এ পাঠানো হয়েছে।', 'success');
                        } catch (e) {
                          onNotify(e instanceof Error ? e.message : 'ত্রুটি হয়েছে।', 'error');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredActiveOrders.length === 0 &&
            filteredActiveInvoices.length === 0 &&
            filteredActiveLedger.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                এই ফিল্টারে কোনো সক্রিয় রেকর্ড পাওয়া যায়নি।
              </div>
            )}
        </div>
      )}

      {tab === 'trash' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              Trash-এ থাকা রেকর্ডগুলো ড্যাশবোর্ড বা রিপোর্টে গণনা হয় না। চাইলে Restore করুন অথবা ব্যাকআপ নিয়ে স্থায়ীভাবে ডিলিট করুন।
            </p>
            {trashedOrders.length + trashedInvoices.length + trashedLedger.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setConfirmPermanentOpen({
                    mode: 'all_trash',
                    label: `Trash-এর সব ${trashedOrders.length + trashedInvoices.length + trashedLedger.length}টি রেকর্ড`,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                <Trash2 className="h-3.5 w-3.5" /> Trash খালি করুন (Permanent)
              </button>
            )}
          </div>

          {trashedOrders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs">
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedOrderIds.has(o.id)}
                  onChange={() => toggleSet(setSelectedOrderIds, o.id)}
                />
                <div>
                  <p className="font-semibold text-slate-800">অর্ডার {o.orderNumber} · {o.customerName}</p>
                  <p className="text-[11px] text-slate-500">{o.productName} · ৳{o.finalTotal}</p>
                </div>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await restoreOrdersByOwner([o], orderRequests, actor);
                    onNotify('অর্ডার পুনরুদ্ধার হয়েছে।', 'success');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
              >
                <RotateCcw className="h-3 w-3" /> Restore
              </button>
            </div>
          ))}

          {trashedInvoices.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs">
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedInvoiceIds.has(inv.id)}
                  onChange={() => toggleSet(setSelectedInvoiceIds, inv.id)}
                />
                <div>
                  <p className="font-semibold text-slate-800">ইনভয়েস {inv.invoiceNumber} · {inv.customerName}</p>
                  <p className="text-[11px] text-slate-500">{inv.invoiceDate} · {formatBDT(inv.grandTotal)}</p>
                </div>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await restoreInvoicesByOwner([inv], actor);
                    onNotify('ইনভয়েস পুনরুদ্ধার হয়েছে।', 'success');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
              >
                <RotateCcw className="h-3 w-3" /> Restore
              </button>
            </div>
          ))}

          {trashedLedger.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs">
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedLedgerIds.has(l.id)}
                  onChange={() => toggleSet(setSelectedLedgerIds, l.id)}
                />
                <div>
                  <p className="font-semibold text-slate-800">সেলস রেকর্ড {l.invoiceNumber} · {l.productName}</p>
                  <p className="text-[11px] text-slate-500">{l.saleDate} · {formatBDT(l.totalSellingAmount)}</p>
                </div>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await restoreLedgerEntriesByOwner([l], actor);
                    onNotify('সেলস রেকর্ড পুনরুদ্ধার হয়েছে।', 'success');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
              >
                <RotateCcw className="h-3 w-3" /> Restore
              </button>
            </div>
          ))}

          {trashedOrders.length + trashedInvoices.length + trashedLedger.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Trash বর্তমানে খালি রয়েছে।
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-2">
          {auditLogs.map((log) => (
            <div key={log.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-semibold text-[#0F2F24]">
                  <History className="h-3.5 w-3.5" /> {log.summary}
                </span>
                <span className="text-[11px] text-slate-500">
                  {new Date(log.createdAt).toLocaleString('bn-BD')}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">সম্পাদনকারী: {log.actorName}</p>
            </div>
          ))}
          {auditLogs.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              কোনো অডিট লগ এখনো নেই।
            </div>
          )}
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      {confirmClearOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-rose-700">সব রেকর্ড Trash/Archive-এ পাঠাবেন?</h3>
            <p className="text-xs text-slate-700">
              মোট <b>{activeOrders.length}</b>টি অর্ডার, <b>{activeInvoices.length}</b>টি ইনভয়েস ও{' '}
              <b>{activeLedger.length}</b>টি সেলস রেকর্ড Trash-এ সরানো হবে। প্রোডাক্ট, স্টক বা কাস্টমারের তথ্য নিরাপদ থাকবে এবং পরে Restore করতে পারবেন।
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => exportBackup('all')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> আগে ব্যাকআপ নিন
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleClearAllToArchive}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                হ্যাঁ, Archive করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Modal */}
      {confirmPermanentOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-rose-700">স্থায়ীভাবে ডিলিট নিশ্চিত করুন</h3>
            <p className="text-xs text-slate-700">
              <b>{confirmPermanentOpen.label}</b> স্থায়ীভাবে মুছে ফেলা হবে। এই কাজ আর ফেরত আনা যাবে না। ডিলিট করার আগে ব্যাকআপ ডাউনলোড করে নেওয়ার পরামর্শ দেওয়া হচ্ছে।
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => exportBackup('trash')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
              >
                <Download className="h-3.5 w-3.5" /> আগে ব্যাকআপ
              </button>
              <button
                type="button"
                onClick={() => setConfirmPermanentOpen(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={executePermanentDelete}
                className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                স্থায়ীভাবে ডিলিট করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Owner-Only Product Review Management View
// ---------------------------------------------------------------------------

export function ReviewManagementView({
  reviews,
  actor,
  onNotify,
}: {
  reviews: ProductReview[];
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [busyId, setBusyId] = useState('');

  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক রিভিউ পরিচালনা করতে পারবেন।</div>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
          <Star className="h-5 w-5 text-amber-500" />
          কাস্টমার রিভিউ ও রেটিং ব্যবস্থাপনা ({reviews.length})
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Verified Purchase রিভিউগুলো দেখুন, Hide/Unhide করুন অথবা অপ্রয়োজনীয় রিভিউ ডিলিট করুন।
        </p>
      </div>

      <div className="space-y-3">
        {reviews.map((r) => (
          <div
            key={r.id}
            className={`rounded-xl border p-4 bg-white ${r.hidden ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">{r.productName}</span>
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3 w-3" /> Verified Purchase
                  </span>
                  {r.hidden && (
                    <span className="rounded bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                      লুকানো
                    </span>
                  )}
                </div>
                <p className="text-xs text-amber-600 font-semibold">
                  {'★'.repeat(r.rating)}{'☆'.repeat(Math.max(0, 5 - r.rating))} ({r.rating}/5)
                </p>
                <p className="text-sm text-slate-700">{r.comment}</p>
                <p className="text-[11px] text-slate-500">
                  {r.customerName} ({r.customerPhone}) · অর্ডার {r.orderNumber}
                </p>
                {r.photoDataUrl && (
                  <img
                    src={r.photoDataUrl}
                    alt="review"
                    className="mt-2 h-20 w-20 rounded-lg object-cover border border-slate-200"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={async () => {
                    setBusyId(r.id);
                    try {
                      await toggleReviewVisibility(r, !r.hidden, actor);
                      onNotify(r.hidden ? 'রিভিউ দেখানো হয়েছে।' : 'রিভিউ লুকানো হয়েছে।', 'success');
                    } catch (e) {
                      onNotify(e instanceof Error ? e.message : 'ত্রুটি হয়েছে।', 'error');
                    } finally {
                      setBusyId('');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {r.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {r.hidden ? 'Unhide' : 'Hide'}
                </button>
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={async () => {
                    setBusyId(r.id);
                    try {
                      await deleteProductReview(r, actor);
                      onNotify('রিভিউ ডিলিট করা হয়েছে।', 'success');
                    } catch (e) {
                      onNotify(e instanceof Error ? e.message : 'ত্রুটি হয়েছে।', 'error');
                    } finally {
                      setBusyId('');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            </div>
          </div>
        ))}
        {reviews.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            এখনো কোনো কাস্টমার রিভিউ জমা হয়নি।
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Owner-Only Payment Method & Dynamic Discount Settings
// ---------------------------------------------------------------------------

export function PaymentSettingsView({
  paymentSettings,
  actor,
  onNotify,
}: {
  paymentSettings: PaymentSettings;
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [draft, setDraft] = useState<PaymentSettings>(paymentSettings);
  const [saving, setSaving] = useState(false);

  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক পেমেন্ট সেটিংস পরিবর্তন করতে পারবেন।</div>;
  }

  const updateMethod = (
    method: StorefrontPaymentMethod,
    patch: Partial<PaymentMethodConfig>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [method]: { ...prev[method], ...patch },
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await savePaymentSettings(draft, actor);
      onNotify('পেমেন্ট ও ডিসকাউন্ট সেটিংস সংরক্ষিত হয়েছে।', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  const methods: Array<{ key: StorefrontPaymentMethod; title: string }> = [
    { key: 'cod', title: 'Cash on Delivery (COD)' },
    { key: 'bkash', title: 'bKash Advance Payment' },
    { key: 'nagad', title: 'Nagad Advance Payment' },
    { key: 'manual', title: 'Manual Payment Verification' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-[#C99B3B]" />
            পেমেন্ট পদ্ধতি ও ডাইনামিক ডিসকাউন্ট সেটিংস
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            অগ্রিম পেমেন্ট কখনোই স্বয়ংক্রিয়ভাবে Paid হবে না—আপনি Admin Panel থেকে Approve করার পর Paid নিশ্চিত হবে।
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2F24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#174636] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" /> {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
        </button>
      </div>

      {/* Discount Priority */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
        <label className="text-xs font-bold text-slate-800">
          ডিসকাউন্ট অগ্রাধিকার (ডুপ্লিকেট ডিসকাউন্ট প্রতিরোধ)
        </label>
        <select
          value={draft.discountPriority}
          onChange={(e) =>
            setDraft((prev) => ({
              ...prev,
              discountPriority: e.target.value as PaymentSettings['discountPriority'],
            }))
          }
          className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-xs"
        >
          <option value="scheduled_then_payment_then_voucher">
            আগে প্রোডাক্ট ডিসকাউন্ট → পেমেন্ট ডিসকাউন্ট → ভাউচার (ক্যাপড)
          </option>
          <option value="best_single">সর্বোচ্চ একটি ডিসকাউন্ট প্রযোজ্য হবে (কোনো স্ট্যাকিং নয়)</option>
          <option value="all_stack_once">সবগুলো ডিসকাউন্ট একবার করে সমন্বয় হবে</option>
        </select>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {methods.map(({ key, title }) => {
          const cfg = draft[key];
          return (
            <div key={key} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F2F24]">{title}</h3>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) => updateMethod(key, { enabled: e.target.checked })}
                  />
                  {cfg.enabled ? 'চালু' : 'বন্ধ'}
                </label>
              </div>

              {key !== 'cod' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-slate-600">পেমেন্ট নম্বর</label>
                    <input
                      type="text"
                      value={cfg.accountNumber}
                      onChange={(e) => updateMethod(key, { accountNumber: e.target.value })}
                      placeholder="01XXXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-600">অ্যাকাউন্ট ধরন</label>
                    <input
                      type="text"
                      value={cfg.accountType || ''}
                      onChange={(e) => updateMethod(key, { accountType: e.target.value })}
                      placeholder="Personal / Merchant"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-[11px] font-medium text-slate-600">কাস্টমার নির্দেশনা</label>
                <textarea
                  rows={2}
                  value={cfg.instructions}
                  onChange={(e) => updateMethod(key, { instructions: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-600">ডিসকাউন্ট ধরন</label>
                  <select
                    value={cfg.discountType}
                    onChange={(e) =>
                      updateMethod(key, { discountType: e.target.value as DiscountValueType })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="fixed">Fixed (৳)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600">ডিসকাউন্ট মান</label>
                  <input
                    type="number"
                    min={0}
                    value={cfg.discountValue}
                    onChange={(e) => updateMethod(key, { discountValue: Number(e.target.value) || 0 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-600">অতিরিক্ত চার্জ (৳)</label>
                  <input
                    type="number"
                    min={0}
                    value={cfg.additionalCharge}
                    onChange={(e) => updateMethod(key, { additionalCharge: Number(e.target.value) || 0 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600">সর্বনিম্ন অর্ডার (৳)</label>
                  <input
                    type="number"
                    min={0}
                    value={cfg.minOrderAmount}
                    onChange={(e) => updateMethod(key, { minOrderAmount: Number(e.target.value) || 0 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {key !== 'cod' && (
                  <div>
                    <label className="text-[11px] font-medium text-slate-600">শুধু ডেলিভারি অগ্রিম ছাড় (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={cfg.deliveryAdvanceDiscount ?? 0}
                      onChange={(e) =>
                        updateMethod(key, { deliveryAdvanceDiscount: Number(e.target.value) || 0 })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
                <div className={key === 'cod' ? 'col-span-2' : ''}>
                  <label className="text-[11px] font-medium text-slate-600">কাস্টমার গ্রুপ</label>
                  <select
                    value={cfg.customerGroup}
                    onChange={(e) =>
                      updateMethod(key, { customerGroup: e.target.value as CustomerGroupTarget })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="all">সকল কাস্টমার</option>
                    <option value="registered">শুধু রেজিস্টার্ড কাস্টমার</option>
                    <option value="guest">শুধু গেস্ট কাস্টমার</option>
                    <option value="returning">পুরোনো (Returning) কাস্টমার</option>
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Owner-Only Promo Code & Auto-Reward Voucher Management
// ---------------------------------------------------------------------------

export function VoucherManagementView({
  vouchers,
  voucherRules,
  actor,
  onNotify,
}: {
  vouchers: PromoVoucher[];
  voucherRules: VoucherRule[];
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<DiscountValueType>('fixed');
  const [discountValue, setDiscountValue] = useState(50);
  const [minPurchaseAmount, setMinPurchaseAmount] = useState(0);
  const [maxDiscount, setMaxDiscount] = useState(0);
  const [startDate, setStartDate] = useState(getDhakaDateString());
  const [expiryDate, setExpiryDate] = useState('');
  const [totalUsageLimit, setTotalUsageLimit] = useState(0);
  const [perCustomerUsageLimit, setPerCustomerUsageLimit] = useState(1);

  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState<VoucherRule['triggerType']>('first_order');
  const [thresholdValue, setThresholdValue] = useState(1);
  const [codePrefix, setCodePrefix] = useState('WELCOME');
  const [ruleValue, setRuleValue] = useState(100);
  const [saving, setSaving] = useState(false);

  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক ভাউচার পরিচালনা করতে পারবেন।</div>;
  }

  const handleAddVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePromoVoucher(
        {
          id: '',
          name: name || code.toUpperCase(),
          code,
          discountType,
          discountValue,
          minPurchaseAmount,
          maxDiscount,
          startDate,
          expiryDate,
          totalUsageLimit,
          perCustomerUsageLimit,
          active: true,
        },
        actor
      );
      setName('');
      setCode('');
      onNotify('নতুন প্রোমো কোড সংরক্ষিত হয়েছে।', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ভাউচার সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveVoucherRule(
        {
          id: '',
          name: ruleName || 'Loyalty Reward',
          triggerType,
          thresholdValue,
          codePrefix,
          discountType: 'fixed',
          discountValue: ruleValue,
          minPurchaseAmount: 0,
          maxDiscount: 0,
          validDays: 30,
          active: true,
        },
        actor
      );
      setRuleName('');
      onNotify('অটো-রিওয়ার্ড রুল যুক্ত হয়েছে।', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'রুল যুক্ত করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
          <Gift className="h-5 w-5 text-[#C99B3B]" />
          ভাউচার ও প্রোমো কোড ব্যবস্থাপনা
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          ফিক্সড/পার্সেন্টেজ প্রোমো কোড তৈরি করুন এবং লয়াল্টি অটো-রিওয়ার্ড রুল নির্ধারণ করুন।
        </p>
      </div>

      {/* Add Promo Code Form */}
      <form onSubmit={handleAddVoucher} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-bold text-[#0F2F24] flex items-center gap-1.5">
          <Plus className="h-4 w-4" /> নতুন প্রোমো কোড তৈরি করুন
        </h3>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <input
            required
            placeholder="নাম (যেমন: ঈদ অফার)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            required
            placeholder="কোড (যেমন: EID100)"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
          />
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as DiscountValueType)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="fixed">Fixed (৳)</option>
            <option value="percent">Percent (%)</option>
          </select>
          <input
            type="number"
            min={1}
            placeholder="ছাড়ের পরিমাণ"
            value={discountValue}
            onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={0}
            placeholder="ন্যূনতম কেনাকাটা (৳)"
            value={minPurchaseAmount}
            onChange={(e) => setMinPurchaseAmount(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={0}
            placeholder="সর্বোচ্চ ছাড় (০ = সীমাহীন)"
            value={maxDiscount}
            onChange={(e) => setMaxDiscount(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={0}
            placeholder="মোট সীমা (০ = সীমাহীন)"
            value={totalUsageLimit}
            onChange={(e) => setTotalUsageLimit(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="number"
            min={0}
            placeholder="প্রতি কাস্টমার সীমা"
            value={perCustomerUsageLimit}
            onChange={(e) => setPerCustomerUsageLimit(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[#0F2F24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#174636]"
        >
          ভাউচার যুক্ত করুন
        </button>
      </form>

      {/* Active Vouchers */}
      <div className="grid gap-3 md:grid-cols-2">
        {vouchers.map((v) => (
          <div key={v.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-[#0F2F24] text-sm">{v.code}</span>
                <span className="ml-2 text-slate-600">{v.name}</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                  v.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {v.active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
              </span>
            </div>
            <p className="text-slate-600">
              ছাড়: {v.discountType === 'percent' ? `${v.discountValue}%` : `৳${v.discountValue}`}
              {v.minPurchaseAmount > 0 ? ` · ন্যূনতম ৳${v.minPurchaseAmount}` : ''}
              {v.expiryDate ? ` · মেয়াদ: ${v.expiryDate}` : ''}
            </p>
            <p className="text-[11px] text-slate-500">
              ব্যবহৃত: {v.totalUsedCount} / {v.totalUsageLimit || '∞'} · প্রতি কাস্টমার: {v.perCustomerUsageLimit || '∞'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => savePromoVoucher({ ...v, active: !v.active }, actor)}
                className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold"
              >
                {v.active ? 'নিষ্ক্রিয় করুন' : 'চালু করুন'}
              </button>
              <button
                type="button"
                onClick={() => deletePromoVoucher(v.id, actor)}
                className="rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
              >
                ডিলিট
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Auto-Reward Rules */}
      <form onSubmit={handleAddRule} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="text-sm font-bold text-[#0F2F24]">অটো-রিওয়ার্ড ভাউচার রুল</h3>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            required
            placeholder="রুলের নাম"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={triggerType}
            onChange={(e) => setTriggerType(e.target.value as VoucherRule['triggerType'])}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="first_order">প্রথম অর্ডারের পর</option>
            <option value="completed_orders_count">নির্দিষ্ট সংখ্যক অর্ডার</option>
            <option value="total_spend">মোট খরচের সীমা (৳)</option>
          </select>
          <input
            type="number"
            min={1}
            placeholder="লক্ষ্যমাত্রা (সংখ্যা / ৳)"
            value={thresholdValue}
            onChange={(e) => setThresholdValue(Number(e.target.value) || 1)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            placeholder="কোড প্রিফিক্স"
            value={codePrefix}
            onChange={(e) => setCodePrefix(e.target.value.toUpperCase())}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
          />
          <input
            type="number"
            min={1}
            placeholder="ছাড়ের টাকা (৳)"
            value={ruleValue}
            onChange={(e) => setRuleValue(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[#C99B3B] px-4 py-2 text-xs font-semibold text-white"
        >
          অটো-রুল যুক্ত করুন
        </button>

        <div className="space-y-2 pt-2">
          {voucherRules.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
              <div>
                <p className="font-semibold text-slate-800">{r.name} ({r.codePrefix})</p>
                <p className="text-[11px] text-slate-500">
                  {r.triggerType === 'first_order'
                    ? 'প্রথম অর্ডার'
                    : r.triggerType === 'completed_orders_count'
                      ? `${r.thresholdValue}টি সম্পন্ন অর্ডার`
                      : `৳${r.thresholdValue}+ কেনাকাটা`}{' '}
                  → ৳{r.discountValue} ছাড়
                </p>
              </div>
              <button
                type="button"
                onClick={() => deleteVoucherRule(r.id, actor)}
                className="text-xs font-semibold text-rose-600"
              >
                ডিলিট
              </button>
            </div>
          ))}
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Owner-Only Product-wise Scheduled Discounts Overview & Quick Edit
// ---------------------------------------------------------------------------

export function ScheduledDiscountsView({
  products,
  actor,
  onNotify,
}: {
  products: Product[];
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductScheduledDiscount>({
    enabled: false,
    discountType: 'percent',
    discountValue: 10,
    startDate: getDhakaDateString(),
    startTime: '00:00',
    endDate: getDhakaDateString(),
    endTime: '23:59',
    priority: 1,
  });
  const [saving, setSaving] = useState(false);

  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক শিডিউল ডিসকাউন্ট পরিবর্তন করতে পারবেন।</div>;
  }

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm(
      p.scheduledDiscount ?? {
        enabled: true,
        discountType: 'percent',
        discountValue: 10,
        startDate: getDhakaDateString(),
        startTime: '00:00',
        endDate: getDhakaDateString(),
        endTime: '23:59',
        priority: 1,
      }
    );
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, 'products', editing.id), {
        scheduledDiscount: form,
        updatedAt: new Date().toISOString(),
      });
      setEditing(null);
      onNotify(`"${editing.name}"-এর শিডিউল ডিসকাউন্ট সংরক্ষিত হয়েছে।`, 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
          <Percent className="h-5 w-5 text-[#C99B3B]" />
          প্রোডাক্ট ভিত্তিক শিডিউল ডিসকাউন্ট (Asia/Dhaka সময়)
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          নির্ধারিত সময় শুরু হলে ওয়েবসাইটে অটোমেটিক ডিসকাউন্ট, % ব্যাজ ও কাউন্টডাউন চালু হবে এবং সময় শেষে অটো বন্ধ হয়ে যাবে।
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {products.map((p) => {
          const evalSd = evaluateScheduledDiscount(p);
          return (
            <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">{p.name}</p>
                <p className="text-xs text-slate-500">
                  {p.code} · মূল্য: ৳{p.sellingPrice || 0}
                </p>
                {evalSd.active ? (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                    চালু: ৳{evalSd.discountedPrice} (-{evalSd.percentOff}%) · বাকি {formatCountdownShortBn(evalSd.remainingMs)}
                  </p>
                ) : p.scheduledDiscount?.enabled ? (
                  <p className="mt-1 text-[11px] text-amber-700">
                    নির্ধারিত: {p.scheduledDiscount.startDate} → {p.scheduledDiscount.endDate}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-400">কোনো শিডিউল ডিসকাউন্ট নেই</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="shrink-0 rounded-lg border border-[#0F2F24]/25 px-3 py-1.5 text-xs font-semibold text-[#0F2F24] hover:bg-emerald-50"
              >
                সেট করুন
              </button>
            </div>
          );
        })}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-bold text-[#0F2F24]">{editing.name} — শিডিউল ডিসকাউন্ট</h3>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
              />
              শিডিউল ডিসকাউন্ট চালু রাখুন
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.discountType}
                onChange={(e) =>
                  setForm((f) => ({ ...f, discountType: e.target.value as DiscountValueType }))
                }
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (৳)</option>
              </select>
              <input
                type="number"
                min={0}
                value={form.discountValue}
                onChange={(e) => setForm((f) => ({ ...f, discountValue: Number(e.target.value) || 0 }))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="rounded-lg bg-[#0F2F24] px-4 py-2 text-xs font-semibold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Owner-Only Customer Accounts & Saved Addresses View
// ---------------------------------------------------------------------------

export function CustomerAccountsView({
  accounts,
  orders,
  actor,
}: {
  accounts: CustomerAccountProfile[];
  orders: CustomerOrder[];
  actor: UserRoleProfile;
}) {
  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক কাস্টমার অ্যাকাউন্ট তালিকা দেখতে পারবেন।</div>;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
          <Users className="h-5 w-5 text-[#C99B3B]" />
          রেজিস্টার্ড কাস্টমার অ্যাকাউন্ট ও ঠিকানা ({accounts.length})
        </h2>
      </div>

      <div className="space-y-3">
        {accounts.map((acc) => {
          const ordCount = orders.filter(
            (o) => !o.isArchived && (o.customerUid === acc.uid || (acc.mobileNumber && o.customerPhone === acc.mobileNumber))
          ).length;
          return (
            <div key={acc.uid} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">{acc.fullName}</p>
                  <p className="text-slate-600">
                    {acc.mobileNumber || 'মোবাইল দেওয়া হয়নি'} · {acc.email || 'ইমেইল নেই'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase">
                    {acc.authProvider}
                  </span>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    মোট অর্ডার: {ordCount}
                  </span>
                </div>
              </div>
              <p className="text-slate-700">
                ডিফল্ট ঠিকানা: {acc.fullAddress || [acc.villageArea, acc.upazila, acc.district, acc.division].filter(Boolean).join(', ') || '—'}
              </p>
              {acc.addresses.length > 0 && (
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                  {acc.addresses.map((a) => (
                    <div key={a.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2">
                      <p className="font-semibold text-[#0F2F24]">
                        {a.label} {a.isDefault ? '(Default)' : ''}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {a.recipientName} · {a.contactPhone}
                      </p>
                      <p className="text-[11px] text-slate-500">{a.fullAddress}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {accounts.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            এখনো কোনো কাস্টমার অ্যাকাউন্ট তৈরি করেননি।
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Owner-Only Website Navigation Settings
// ---------------------------------------------------------------------------

export function NavigationSettingsView({
  navigationSettings,
  actor,
  onNotify,
}: {
  navigationSettings: NavigationSettings;
  actor: UserRoleProfile;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [draft, setDraft] = useState<NavigationSettings>(navigationSettings);
  const [saving, setSaving] = useState(false);

  if (actor.role !== 'owner') {
    return <div className="p-6 text-center text-sm text-rose-700">শুধুমাত্র মালিক নেভিগেশন সেটিংস পরিবর্তন করতে পারবেন।</div>;
  }

  const toggles: Array<[keyof NavigationSettings, string]> = [
    ['showHome', 'Home'],
    ['showShoes', 'Shoes'],
    ['showSandals', 'Sandals'],
    ['showPanjabi', 'Panjabi'],
    ['showThreePiece', 'Three Piece'],
    ['showAllProducts', 'All Products'],
    ['showOffers', 'Offers'],
    ['showContact', 'Contact Us'],
    ['showAbout', 'About Us'],
    ['showBottomNav', 'মোবাইল বটম নেভিগেশন বার'],
  ];

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveNavigationSettings(draft, actor);
      onNotify('ওয়েবসাইট নেভিগেশন সেটিংস সংরক্ষিত হয়েছে।', 'success');
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F2F24] flex items-center gap-2">
            <Menu className="h-5 w-5 text-[#C99B3B]" />
            ওয়েবসাইট নেভিগেশন ও মেনু সেটিংস
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            থ্রি-ডট মেনু ও মোবাইল বটম নেভিগেশন বারে কোন অপশনগুলো দেখাবে তা নিয়ন্ত্রণ করুন।
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2F24] px-4 py-2 text-xs font-semibold text-white"
        >
          <Save className="h-3.5 w-3.5" /> সংরক্ষণ করুন
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {toggles.map(([key, label]) => (
          <label
            key={key}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-800 cursor-pointer"
          >
            <span>{label}</span>
            <input
              type="checkbox"
              checked={Boolean(draft[key])}
              onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.checked }))}
            />
          </label>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
        <label className="text-xs font-bold text-slate-800">Contact Us বার্তা</label>
        <textarea
          rows={3}
          value={draft.contactMessage}
          onChange={(e) => setDraft((prev) => ({ ...prev, contactMessage: e.target.value }))}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
        />
      </div>
    </div>
  );
}
