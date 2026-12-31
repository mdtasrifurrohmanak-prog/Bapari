import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckSquare, Phone, Search, Square, Trash2, User } from 'lucide-react';
import { deleteCloudCustomers } from '../firebase/cloudStore';
import type { CustomerWithStats, Invoice, UserRoleProfile } from '../types/business';
import { formatBanglaDate } from '../utils/dhakaTime';
import { formatBDT, PAYMENT_METHOD_META } from '../utils/money';

interface CustomersViewProps {
  customers: CustomerWithStats[];
  invoices: Invoice[];
  actor: UserRoleProfile;
  onSelectInvoice: (invoice: Invoice) => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  invoices,
  actor,
  onSelectInvoice,
}) => {
  const isOwner = actor.role === 'owner';
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone && c.phone.toLowerCase().includes(q))
    );
  }, [customers, search]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  const customerInvoices = useMemo(() => {
    if (!selectedCustomer) return [];
    return invoices.filter((inv) => inv.customerId === selectedCustomer.id);
  }, [invoices, selectedCustomer]);

  const customerPayments = useMemo(() => {
    return customerInvoices
      .filter((inv) => inv.status !== 'cancelled')
      .flatMap((inv) =>
        inv.payments.map((p) => ({
          ...p,
          invoiceNumber: inv.invoiceNumber,
          invoice: inv,
        }))
      )
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [customerInvoices]);

  const toggleSelectCustomer = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((c) => c.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filtered.map((c) => c.id)])));
    }
  };

  const handleConfirmDeleteCustomers = async () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteCloudCustomers(deleteTargetIds, actor);
      if (selectedCustomerId && deleteTargetIds.includes(selectedCustomerId)) {
        setSelectedCustomerId(null);
      }
      setSelectedIds((prev) => prev.filter((id) => !deleteTargetIds.includes(id)));
      setDeleteTargetIds(null);
      setSelectionMode(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'কাস্টমার মুছে ফেলা যায়নি।');
    } finally {
      setDeleting(false);
    }
  };

  const deleteModal = isOwner && deleteTargetIds && deleteTargetIds.length > 0 && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-[#E2E8E4] space-y-4">
        <h3 className="text-base font-bold text-rose-700">কাস্টমার ডিলিট নিশ্চিত করুন</h3>
        <p className="text-xs text-[#52665C] leading-relaxed">
          আপনি কি নিশ্চিতভাবে{' '}
          <strong className="text-[#0F1F17]">
            {deleteTargetIds.length === 1
              ? customers.find((c) => c.id === deleteTargetIds[0])?.name || 'এই কাস্টমারকে'
              : `${deleteTargetIds.length} জন নির্বাচিত কাস্টমারকে`}
          </strong>{' '}
          কাস্টমার তালিকা থেকে স্থায়ীভাবে মুছে ফেলতে চান? (পূর্ববর্তী ইনভয়েসগুলো হিসাবের নিরাপত্তায় অক্ষত থাকবে।)
        </p>
        {deleteError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-800">
            {deleteError}
          </div>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            disabled={deleting}
            onClick={() => setDeleteTargetIds(null)}
            className="flex-1 min-h-[44px] rounded-xl border border-[#CBD5E1] text-sm font-semibold"
          >
            বাতিল
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirmDeleteCustomers}
            className="flex-1 min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? 'মুছে ফেলা হচ্ছে...' : 'ডিলিট করুন'}
          </button>
        </div>
      </div>
    </div>
  );

  if (selectedCustomer) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSelectedCustomerId(null)}
            className="min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E2E8E4] text-xs font-bold text-[#0F1F17] inline-flex items-center gap-1.5 hover:bg-[#F7F9F8]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>সব কাস্টমারে ফিরে যান</span>
          </button>

          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setDeleteError('');
                setDeleteTargetIds([selectedCustomer.id]);
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 inline-flex items-center gap-1.5 hover:bg-rose-100"
            >
              <Trash2 className="w-4 h-4" />
              <span>কাস্টমার মুছুন</span>
            </button>
          )}
        </div>

        {/* Customer Profile Card */}
        <div className="bg-white rounded-2xl border border-[#E2E8E4] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#0F1F17]">{selectedCustomer.name}</h2>
              <p className="text-xs text-[#52665C] mt-1 inline-flex items-center gap-1.5 font-mono-num">
                <Phone className="w-3.5 h-3.5" />
                <span>{selectedCustomer.phone || 'মোবাইল নম্বর দেওয়া হয়নি'}</span>
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs text-[#52665C]">মোট ইনভয়েস</div>
              <div className="text-base font-bold text-[#0D3B26] tabular-nums">
                {selectedCustomer.invoiceCount}টি
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-[#F1F5F3]">
            <div className="p-3 rounded-xl bg-[#F7F9F8]">
              <div className="text-[11px] text-[#52665C]">মোট কেনাকাটা</div>
              <div className="text-sm sm:text-base font-bold text-[#0F1F17] tabular-nums mt-0.5">
                {formatBDT(selectedCustomer.totalPurchases)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#ECFDF5]">
              <div className="text-[11px] text-[#065F46]">মোট পরিশোধ</div>
              <div className="text-sm sm:text-base font-bold text-[#15803D] tabular-nums mt-0.5">
                {formatBDT(selectedCustomer.totalPaid)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#FEF2F2]">
              <div className="text-[11px] text-[#991B1B]">মোট বকেয়া</div>
              <div className="text-sm sm:text-base font-bold text-[#B91C1C] tabular-nums mt-0.5">
                {formatBDT(selectedCustomer.outstandingDue)}
              </div>
            </div>
          </div>
        </div>

        {/* Invoice History */}
        <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8E4]">
            <h3 className="text-sm font-bold text-[#0F1F17]">
              ইনভয়েসের ইতিহাস ({customerInvoices.length})
            </h3>
          </div>
          {customerInvoices.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#52665C]">কোনো ইনভয়েস নেই।</div>
          ) : (
            <div className="divide-y divide-[#F1F5F3]">
              {customerInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="w-full px-4 py-3 text-left hover:bg-[#F7F9F8] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-mono-num text-sm font-bold text-[#0D3B26]">{inv.invoiceNumber}</div>
                    <div className="text-xs text-[#52665C] mt-0.5">
                      {formatBanglaDate(inv.invoiceDate)} · {inv.status.toUpperCase()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        inv.status === 'cancelled' ? 'text-slate-400 line-through' : ''
                      }`}
                    >
                      {formatBDT(inv.grandTotal)}
                    </div>
                    {inv.status === 'cancelled' ? (
                      <div className="text-[11px] font-semibold text-slate-500">বাতিল (VOID)</div>
                    ) : (
                      inv.dueAmount > 0 && (
                        <div className="text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                          বাকি {formatBDT(inv.dueAmount)}
                        </div>
                      )
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Payment History */}
        <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8E4]">
            <h3 className="text-sm font-bold text-[#0F1F17]">
              পেমেন্ট জমার ইতিহাস ({customerPayments.length})
            </h3>
          </div>
          {customerPayments.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#52665C]">এখনও কোনো পেমেন্ট জমা হয়নি।</div>
          ) : (
            <div className="divide-y divide-[#F1F5F3]">
              {customerPayments.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectInvoice(p.invoice)}
                  className="w-full px-4 py-3 text-left hover:bg-[#F7F9F8] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-[#0F1F17]">
                      {PAYMENT_METHOD_META[p.method].labelBn}
                    </div>
                    <div className="text-xs text-[#52665C] mt-0.5">
                      <span className="font-mono-num">{p.invoiceNumber}</span> · {formatBanglaDate(p.paymentDate)}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-[#15803D] tabular-nums">
                    +{formatBDT(p.amount)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {deleteModal}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E2E8E4] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-bold text-[#0F1F17]">কাস্টমার তালিকা ({filtered.length})</h2>
          {isOwner && customers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectionMode((v) => !v);
                setSelectedIds([]);
              }}
              className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 ${
                selectionMode
                  ? 'bg-rose-50 border-rose-300 text-rose-700'
                  : 'bg-white border-[#CBD5E1] text-[#0F1F17] hover:bg-[#F7F9F8]'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{selectionMode ? 'বাছাই বাতিল' : 'একাধিক / সব মুছুন'}</span>
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-[#52665C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="কাস্টমারের নাম বা মোবাইল নম্বর দিয়ে খুঁজুন..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAFBFB] pl-10 pr-4 text-sm text-[#0F1F17] focus:outline-none focus:border-[#0D3B26]"
          />
        </div>
      </div>

      {isOwner && selectionMode && filtered.length > 0 && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="min-h-[36px] px-3 rounded-lg bg-white border border-rose-200 text-xs font-bold text-[#0F1F17] inline-flex items-center gap-1.5"
            >
              {allFilteredSelected ? (
                <CheckSquare className="w-4 h-4 text-rose-600" />
              ) : (
                <Square className="w-4 h-4 text-[#52665C]" />
              )}
              <span>{allFilteredSelected ? 'সব বাছাই সরান' : `সব নির্বাচন (${filtered.length} জন)`}</span>
            </button>
            <span className="text-xs font-bold text-rose-900">
              নির্বাচিত: {selectedIds.length} জন
            </span>
          </div>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => {
              setDeleteError('');
              setDeleteTargetIds(selectedIds);
            }}
            className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-rose-700 disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
            <span>নির্বাচিত ({selectedIds.length}) ডিলিট করুন</span>
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E2E8E4] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#52665C]">
            কোনো কাস্টমার পাওয়া যায়নি। নতুন ইনভয়েস তৈরি করলে কাস্টমার স্বয়ংক্রিয়ভাবে যুক্ত হবে।
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F3]">
            {filtered.map((c) => {
              const isSelected = selectedIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition ${
                    isSelected ? 'bg-rose-50/50' : 'hover:bg-[#F7F9F8]'
                  }`}
                >
                  {isOwner && selectionMode && (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectCustomer(c.id)}
                      aria-label={`${c.name} নির্বাচন করুন`}
                      className="h-5 w-5 accent-rose-600 shrink-0"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isOwner && selectionMode) {
                        toggleSelectCustomer(c.id);
                      } else {
                        setSelectedCustomerId(c.id);
                      }
                    }}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#0D3B26]/10 text-[#0D3B26] flex items-center justify-center shrink-0">
                        <User className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0F1F17] truncate">{c.name}</div>
                        <div className="text-xs text-[#52665C] mt-0.5 truncate">
                          <span className="font-mono-num">{c.phone || 'মোবাইল নেই'}</span>
                          {' · '}
                          <span>বিল: {c.invoiceCount}টি</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-[#52665C] tabular-nums">ক্রয় {formatBDT(c.totalPurchases)}</div>
                      {c.outstandingDue > 0 ? (
                        <div className="text-sm font-bold text-[#B91C1C] tabular-nums">
                          বকেয়া {formatBDT(c.outstandingDue)}
                        </div>
                      ) : (
                        <div className="text-xs font-bold text-[#15803D]">পরিশোধিত</div>
                      )}
                    </div>
                  </button>
                  {isOwner && !selectionMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setDeleteTargetIds([c.id]);
                      }}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-rose-200 bg-rose-50 text-rose-700 flex items-center justify-center hover:bg-rose-100 shrink-0"
                      aria-label={`${c.name} মুছুন`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {deleteModal}
    </div>
  );
};
