import React, { useMemo, useRef, useState } from 'react';
import { Barcode, CheckCircle2, Plus, Trash2, UserCheck, Volume2, VolumeX } from 'lucide-react';
import { InvoiceStamp } from '../components/InvoiceStamp';
import { ProductSelectorDropdown } from '../components/ProductSelectorDropdown';
import { createCloudInvoice } from '../firebase/cloudStore';
import { matchProductByBarcodeOrSku, playScanBeep } from '../utils/barcode';
import type {
  BusinessSettings,
  Customer,
  Invoice,
  InvoiceType,
  MainCategory,
  PaymentMethod,
  Product,
  ProductCost,
  UserRoleProfile,
} from '../types/business';
import { inferMainCategory } from '../utils/categories';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import {
  computeInvoiceFinancials,
  formatBDT,
  mulMoney,
  PAYMENT_METHOD_META,
  PAYMENT_METHODS_LIST,
  roundMoney,
} from '../utils/money';
import { canViewPurchasePrice } from '../utils/permissions';
import { generateId } from '../utils/security';

interface ItemDraft {
  id: string;
  productId?: string;
  productCode?: string;
  mainCategory?: MainCategory;
  maxStock?: number;
  description: string;
  quantity: string;
  unitPrice: string;
}

interface PaymentDraft {
  id: string;
  method: PaymentMethod;
  amount: string;
  reference: string;
}

interface NewInvoiceViewProps {
  products: Product[];
  productCosts: ProductCost[] | null;
  customers: Customer[];
  existingInvoices: Invoice[];
  settings: BusinessSettings;
  nextSeqPreview: number;
  actor: UserRoleProfile;
  onCreated: (invoice: Invoice) => void;
}

export const NewInvoiceView: React.FC<NewInvoiceViewProps> = ({
  products,
  productCosts,
  customers,
  existingInvoices,
  settings,
  nextSeqPreview,
  actor,
  onCreated,
}) => {
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(() =>
    products.length > 0 ? 'itemized' : 'simple'
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);

  const [invoiceDate, setInvoiceDate] = useState(() => getDhakaDateString());
  const [invoiceTime, setInvoiceTime] = useState(() => getDhakaTimeString());

  // Type A: Simple
  const [simpleAmount, setSimpleAmount] = useState('');
  const [simpleDescription, setSimpleDescription] = useState('');

  // Type B: Itemized
  const [items, setItems] = useState<ItemDraft[]>(() =>
    products.length > 0 ? [] : [{ id: generateId(), description: '', quantity: '1', unitPrice: '' }]
  );
  const [discount, setDiscount] = useState('');

  // Payments (supports multiple methods in a single invoice)
  const [payments, setPayments] = useState<PaymentDraft[]>([
    { id: generateId(), method: 'cash', amount: '', reference: '' },
  ]);
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [error, setError] = useState('');

  // Barcode Scanner POS state
  const [scanInput, setScanInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [scanSoundEnabled, setScanSoundEnabled] = useState(true);
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const isOwner = actor.role === 'owner';
  const showPurchasePrice = canViewPurchasePrice(actor);
  const costsById = useMemo(() => {
    const m = new Map<string, number>();
    if (showPurchasePrice && productCosts) {
      for (const c of productCosts) m.set(c.productId, c.purchaseCost);
    }
    return m;
  }, [showPurchasePrice, productCosts]);

  const nextInvoicePreview = useMemo(() => {
    const prefix = (settings.invoicePrefix || 'BS-').trim();
    const used = new Set(existingInvoices.map((i) => i.invoiceNumber));
    let seq = Math.max(1, nextSeqPreview);
    while (used.has(`${prefix}${String(seq).padStart(6, '0')}`)) {
      seq += 1;
    }
    return `${prefix}${String(seq).padStart(6, '0')}`;
  }, [settings.invoicePrefix, existingInvoices, nextSeqPreview]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Compute live totals
  const subtotal =
    invoiceType === 'simple'
      ? roundMoney(Math.max(0, parseFloat(simpleAmount) || 0))
      : roundMoney(
          items.reduce((sum, it) => {
            const q = parseFloat(it.quantity) || 0;
            const p = parseFloat(it.unitPrice) || 0;
            return sum + (q > 0 && p >= 0 ? mulMoney(q, p) : 0);
          }, 0)
        );

  const discountVal =
    invoiceType === 'itemized' ? roundMoney(Math.max(0, parseFloat(discount) || 0)) : 0;

  const parsedPayments = payments
    .map((p) => ({
      amount: roundMoney(Math.max(0, parseFloat(p.amount) || 0)),
      method: p.method,
      reference: p.reference.trim(),
    }))
    .filter((p) => p.amount > 0);

  const financials = computeInvoiceFinancials({
    subtotal,
    discount: discountVal,
    payments: parsedPayments,
    allowAdvance,
  });

  const matchingCustomers = customerName.trim()
    ? customers
        .filter(
          (c) =>
            c.name.toLowerCase().includes(customerName.trim().toLowerCase()) ||
            (c.phone && c.phone.includes(customerName.trim()))
        )
        .slice(0, 6)
    : [];

  const handleSelectExistingCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setShowCustomerSuggestions(false);
  };

  const handleSelectProduct = (prod: Product) => {
    setError('');
    if (prod.stockQuantity <= 0) {
      setError(`"${prod.name}" (${prod.code}) স্টকে নেই!`);
      return;
    }

    const existingRow = items.find((r) => r.productId === prod.id);
    if (existingRow) {
      const curQty = parseFloat(existingRow.quantity) || 0;
      if (curQty + 1 > prod.stockQuantity) {
        setError(`"${prod.name}"-এর সর্বোচ্চ স্টক ${prod.stockQuantity}টি।`);
        return;
      }
      setItems((prev) =>
        prev.map((r) => (r.id === existingRow.id ? { ...r, quantity: String(curQty + 1) } : r))
      );
      return;
    }

    const detailsParts = [prod.name];
    if (prod.size) detailsParts.push(`সাইজ ${prod.size}`);
    if (prod.color) detailsParts.push(prod.color);

    setItems((prev) => [
      ...prev,
      {
        id: generateId(),
        productId: prod.id,
        productCode: prod.code,
        mainCategory: inferMainCategory(prod),
        maxStock: prod.stockQuantity,
        description: `${detailsParts.join(' · ')} (${prod.code})`,
        quantity: '1',
        unitPrice: prod.sellingPrice && prod.sellingPrice > 0 ? String(prod.sellingPrice) : '',
      },
    ]);
  };

  const handleBarcodeScanSubmit = (rawValue?: string) => {
    const queryStr = (rawValue ?? scanInput).trim();
    if (!queryStr) return;

    setScanFeedback(null);
    setError('');

    const matched = matchProductByBarcodeOrSku(products, queryStr);
    if (!matched) {
      if (scanSoundEnabled) playScanBeep('error');
      setScanFeedback({
        type: 'error',
        text: `"${queryStr}" কোড/বারকোডের কোনো সক্রিয় পণ্য পাওয়া যায়নি।`,
      });
      setScanInput('');
      scanInputRef.current?.focus();
      return;
    }

    if (matched.stockQuantity <= 0) {
      if (scanSoundEnabled) playScanBeep('error');
      setScanFeedback({
        type: 'error',
        text: `"${matched.name}" (${matched.code}) এর স্টক শেষ (0টি)!`,
      });
      setScanInput('');
      scanInputRef.current?.focus();
      return;
    }

    const existingRow = items.find((r) => r.productId === matched.id);
    if (existingRow) {
      const curQty = parseFloat(existingRow.quantity) || 0;
      if (curQty + 1 > matched.stockQuantity) {
        if (scanSoundEnabled) playScanBeep('error');
        setScanFeedback({
          type: 'error',
          text: `"${matched.name}" এর সর্বোচ্চ স্টক ${matched.stockQuantity}টি। আর বাড়ানো যাবে না!`,
        });
        setScanInput('');
        scanInputRef.current?.focus();
        return;
      }
      // Refresh unitPrice from latest live Firestore sellingPrice if product has a fixed price
      const livePriceStr =
        matched.sellingPrice && matched.sellingPrice > 0
          ? String(matched.sellingPrice)
          : existingRow.unitPrice;
      setItems((prev) =>
        prev.map((r) =>
          r.id === existingRow.id
            ? { ...r, quantity: String(curQty + 1), maxStock: matched.stockQuantity, unitPrice: livePriceStr }
            : r
        )
      );
      if (scanSoundEnabled) playScanBeep('success');
      setScanFeedback({
        type: 'success',
        text: `"${matched.name}" পরিমাণ বেড়ে ${curQty + 1}টি হয়েছে${
          matched.sellingPrice && matched.sellingPrice > 0 ? ` · ${formatBDT(matched.sellingPrice)}` : ''
        }`,
      });
    } else {
      handleSelectProduct(matched);
      if (scanSoundEnabled) playScanBeep('success');
      setScanFeedback({
        type: 'success',
        text: `যুক্ত হয়েছে: "${matched.name}" (${matched.code})${
          matched.sellingPrice && matched.sellingPrice > 0 ? ` · ${formatBDT(matched.sellingPrice)}` : ''
        }`,
      });
    }
    setScanInput('');
    scanInputRef.current?.focus();
  };

  const handleAddManualItemRow = () => {
    setItems((prev) => [...prev, { id: generateId(), description: '', quantity: '1', unitPrice: '' }]);
  };

  const handleSetFullPaid = () => {
    if (financials.grandTotal <= 0) return;
    setPayments([
      {
        id: generateId(),
        method: payments[0]?.method ?? 'cash',
        amount: String(financials.grandTotal),
        reference: '',
      },
    ]);
  };

  const handleSetUnpaid = () => {
    setPayments([{ id: generateId(), method: 'cash', amount: '', reference: '' }]);
  };

  const handleAddPaymentRow = () => {
    setPayments((prev) => [...prev, { id: generateId(), method: 'bkash', amount: '', reference: '' }]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setError('');
    setSubmitting(true);

    try {
      const created = await createCloudInvoice({
        input: {
          invoiceType,
          customerId: selectedCustomerId || undefined,
          customerName,
          customerPhone,
          invoiceDate,
          invoiceTime,
          simpleTotalAmount: invoiceType === 'simple' ? parseFloat(simpleAmount) : undefined,
          simpleDescription: invoiceType === 'simple' ? simpleDescription : undefined,
          items:
            invoiceType === 'itemized'
              ? items.map((it) => ({
                  productId: it.productId,
                  productCode: it.productCode,
                  mainCategory: it.mainCategory,
                  description: it.description,
                  quantity: parseFloat(it.quantity) || 0,
                  unitPrice: parseFloat(it.unitPrice) || 0,
                }))
              : undefined,
          discount: discountVal,
          initialPayments: parsedPayments.map((p) => ({
            amount: p.amount,
            method: p.method,
            paymentDate: invoiceDate,
            reference: p.reference,
          })),
          allowAdvance,
          notes,
        },
        products,
        productCosts,
        customers,
        existingInvoices,
        settings,
        nextSeqPreview,
        actor,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ইনভয়েস তৈরি করা যায়নি।');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-4xl mx-auto">
      {/* Header + Invoice Type Switch */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--theme-heading)]">নতুন ইনভয়েস তৈরি করুন</h2>
            <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
              পরবর্তী ইনভয়েস নম্বর:{' '}
              <span className="font-mono-num font-bold text-[var(--theme-heading)]">{nextInvoicePreview}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--theme-bg-soft)] border border-[var(--theme-border)] shrink-0">
            <button
              type="button"
              onClick={() => setInvoiceType('simple')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                invoiceType === 'simple'
                  ? 'bg-[var(--theme-btn-primary)] text-white shadow-xs'
                  : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
              }`}
            >
              সাধারণ (Simple)
            </button>
            <button
              type="button"
              onClick={() => setInvoiceType('itemized')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                invoiceType === 'itemized'
                  ? 'bg-[var(--theme-btn-primary)] text-white shadow-xs'
                  : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-heading)]'
              }`}
            >
              পণ্যভিত্তিক (Itemized)
            </button>
          </div>
        </div>

        {/* Date & Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--theme-bg-soft)]">
          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">তারিখ (বাংলাদেশ সময়)</label>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm font-medium text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">সময়</label>
            <input
              type="time"
              value={invoiceTime}
              onChange={(e) => setInvoiceTime(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-bg)] px-3 text-sm font-medium text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
          </div>
        </div>
      </div>

      {/* Customer Info */}
      <div className="bg-[var(--theme-input-bg)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-3 relative">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--theme-heading)]">কাস্টমারের তথ্য</h3>
          {selectedCustomerId && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--theme-success)]">
              <UserCheck className="w-3.5 h-3.5" />
              <span>সংরক্ষিত কাস্টমার</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
              কাস্টমারের নাম <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="কাস্টমারের নাম লিখুন..."
              value={customerName}
              onFocus={() => setShowCustomerSuggestions(true)}
              onChange={(e) => {
                setSelectedCustomerId('');
                setCustomerName(e.target.value);
                setShowCustomerSuggestions(true);
              }}
              className="w-full min-h-[46px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-sm font-medium text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
            {showCustomerSuggestions && matchingCustomers.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-[var(--theme-card)] rounded-xl border border-[var(--theme-border-strong)] shadow-xl overflow-hidden">
                {matchingCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectExistingCustomer(c)}
                    className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-[var(--theme-bg)] flex items-center justify-between border-b border-[var(--theme-bg-soft)] last:border-0"
                  >
                    <span className="font-bold text-[var(--theme-heading)]">{c.name}</span>
                    <span className="font-mono-num text-[var(--theme-text-secondary)]">{c.phone || 'মোবাইল নেই'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">মোবাইল নম্বর (ঐচ্ছিক)</label>
            <input
              type="tel"
              inputMode="tel"
              placeholder="01XXXXXXXXX"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-sm font-mono-num text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
            />
          </div>
        </div>
      </div>

      {/* Invoice Body: Type A vs Type B */}
      {invoiceType === 'simple' ? (
        <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--theme-heading)]">সাধারণ বিক্রয়ের হিসাব</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                মোট বিক্রয় মূল্য (৳) <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                required
                placeholder="০"
                value={simpleAmount}
                onChange={(e) => setSimpleAmount(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-base font-bold text-[var(--theme-heading)] tabular-nums focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">বিবরণ / পণ্যের নাম (ঐচ্ছিক)</label>
              <input
                type="text"
                placeholder="যেমন: চামড়ার লোফার ১ জোড়া"
                value={simpleDescription}
                onChange={(e) => setSimpleDescription(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Barcode Scanner POS Input Bar */}
          {products.length > 0 && (
            <div className="bg-gradient-to-r from-[var(--theme-btn-primary)] to-[var(--theme-footer-bg)] rounded-2xl p-4 text-white space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[var(--theme-btn-primary-hover)] border border-[var(--theme-btn-secondary)]/40 flex items-center justify-center shrink-0">
                    <Barcode className="w-4 h-4 text-[var(--theme-badge)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">Barcode Scanner POS</div>
                    <div className="text-[10.5px] text-[var(--theme-sidebar-text-muted)] truncate">
                      বারকোড স্ক্যান করুন অথবা SKU লিখে Enter চাপুন — ডেটাবেস থেকে সর্বশেষ দাম লোড হবে
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setScanSoundEnabled((v) => !v)}
                  title={scanSoundEnabled ? 'স্ক্যান সাউন্ড বন্ধ করুন' : 'স্ক্যান সাউন্ড চালু করুন'}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                >
                  {scanSoundEnabled ? (
                    <Volume2 className="w-4 h-4 text-[var(--theme-badge)]" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-white/60" />
                  )}
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  ref={scanInputRef}
                  type="text"
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleBarcodeScanSubmit();
                    }
                  }}
                  placeholder="স্ক্যান করুন বা SKU লিখুন (যেমন: SH-001)..."
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl bg-[var(--theme-input-bg)] px-3.5 text-sm font-mono-num font-bold text-[var(--theme-heading)] placeholder:text-[var(--theme-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--theme-btn-secondary)]"
                />
                <button
                  type="button"
                  onClick={() => handleBarcodeScanSubmit()}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--theme-btn-secondary)] hover:bg-[var(--theme-btn-secondary-hover)] text-[#FFFFFF] text-xs font-extrabold whitespace-nowrap shrink-0 transition"
                >
                  যোগ করুন
                </button>
              </div>

              {scanFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                    scanFeedback.type === 'success'
                      ? 'bg-[var(--theme-btn-secondary)]/20 border border-[var(--theme-btn-secondary)]/40 text-[#D1FAE5]'
                      : 'bg-rose-500/25 border border-rose-400/50 text-rose-100'
                  }`}
                >
                  {scanFeedback.text}
                </div>
              )}
            </div>
          )}

          {/* Searchable Product Dropdown Selector */}
          {products.length > 0 && (
            <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-2.5">
              <ProductSelectorDropdown
                products={products}
                selectedItems={items}
                onSelectProduct={handleSelectProduct}
              />
              <p className="text-[11px] text-[var(--theme-text-secondary)]">
                তালিকা থেকে একাধিক জুতা/পণ্য যোগ করতে পারেন। পণ্য বাছাই করার পর নিচে ক্রেতার সাথে দরদাম করে চূড়ান্ত বিক্রয়মূল্য হাতে লিখুন।
              </p>
            </div>
          )}

          {/* Selected Invoice Items */}
          <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-[var(--theme-heading)]">
                নির্বাচিত পণ্যের তালিকা ({items.length}টি)
              </h3>
              <button
                type="button"
                onClick={handleAddManualItemRow}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--theme-btn-primary)]/10 text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[var(--theme-btn-secondary-hover)]/15"
              >
                <Plus className="w-4 h-4" />
                <span>ম্যানুয়াল / অন্যান্য পণ্য যোগ</span>
              </button>
            </div>

            {items.length === 0 ? (
              <div className="py-6 px-4 rounded-xl bg-[var(--theme-bg)] border border-dashed border-[var(--theme-border-strong)] text-center text-xs text-[var(--theme-text-secondary)]">
                উপরের স্টক তালিকা থেকে জুতা/পণ্য বাছাই করুন অথবা "+ ম্যানুয়াল / অন্যান্য পণ্য যোগ" বাটনে চাপুন।
              </div>
            ) : (
              <div className="space-y-3">
                {items.map((item, idx) => {
                  const qtyNum = parseFloat(item.quantity) || 0;
                  const priceNum = parseFloat(item.unitPrice) || 0;
                  const lineTotal = mulMoney(qtyNum, priceNum);
                  const liveProd = item.productId ? productsById.get(item.productId) : undefined;
                  const maxStock = liveProd?.stockQuantity ?? item.maxStock;
                  const exceedsStock = maxStock !== undefined && qtyNum > maxStock;
                  const hasEnteredPrice = item.unitPrice.trim() !== '' && priceNum > 0;
                  const purchasePrice =
                    showPurchasePrice && item.productId ? costsById.get(item.productId) : undefined;
                  const previewUnitProfit =
                    isOwner && purchasePrice !== undefined && hasEnteredPrice
                      ? roundMoney(priceNum - purchasePrice)
                      : undefined;
                  const previewTotalProfit =
                    previewUnitProfit !== undefined
                      ? roundMoney(previewUnitProfit * qtyNum)
                      : undefined;

                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {liveProd?.imageDataUrl && (
                            <img
                              src={liveProd.imageDataUrl}
                              alt={liveProd.name}
                              className="w-8 h-8 rounded-lg object-cover border border-[var(--theme-border-strong)] shrink-0"
                            />
                          )}
                          <span className="text-xs font-bold text-[var(--theme-heading)] truncate">
                            পণ্য #{idx + 1}
                            {item.productCode ? ` · ${item.productCode}` : ''}
                          </span>
                          {canViewPurchasePrice(actor) && purchasePrice !== undefined && (
                            <span className="text-[11px] font-semibold text-amber-900 bg-amber-100/80 px-2 py-0.5 rounded shrink-0 tabular-nums">
                              ক্রয়মূল্য: {formatBDT(purchasePrice)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((r) => r.id !== item.id))}
                          className="text-xs text-rose-600 font-semibold inline-flex items-center gap-1 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>বাদ দিন</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="পণ্যের নাম বা বিবরণ (যেমন: বাটা লোফার সাইজ ৪২)"
                        value={item.description}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r) =>
                              r.id === item.id ? { ...r, description: e.target.value } : r
                            )
                          )
                        }
                        className="w-full min-h-[42px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm text-[var(--theme-heading)] focus:outline-none focus:border-[var(--theme-btn-secondary)]"
                      />

                      <div className="grid grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label className="block text-[11px] font-medium text-[var(--theme-text-secondary)] mb-1">
                            পরিমাণ {maxStock !== undefined ? `(স্টক: ${maxStock})` : ''}
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            step="1"
                            min="1"
                            max={maxStock}
                            required
                            value={item.quantity}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((r) =>
                                  r.id === item.id ? { ...r, quantity: e.target.value } : r
                                )
                              )
                            }
                            className={`w-full min-h-[44px] rounded-xl border px-3 text-sm font-semibold text-center tabular-nums bg-white ${
                              exceedsStock ? 'border-rose-500 text-rose-700' : 'border-[var(--theme-border-strong)]'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--theme-heading)] mb-1">
                            চূড়ান্ত বিক্রয়মূল্য (৳) <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0.01"
                            required
                            placeholder="দরদাম শেষে মূল্য"
                            value={item.unitPrice}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((r) =>
                                  r.id === item.id ? { ...r, unitPrice: e.target.value } : r
                                )
                              )
                            }
                            className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-white px-3 text-sm font-bold text-[var(--theme-heading)] text-right tabular-nums"
                          />
                        </div>
                        <div className="min-h-[44px] rounded-xl bg-white border border-[var(--theme-border)] px-3 flex flex-col justify-center text-right">
                          <span className="text-[10px] text-[var(--theme-text-secondary)]">লাইন মোট</span>
                          <span className="text-sm font-bold text-[var(--theme-heading)] tabular-nums">
                            {formatBDT(lineTotal)}
                          </span>
                        </div>
                      </div>

                      {previewUnitProfit !== undefined && previewTotalProfit !== undefined && (
                        <div
                          className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 tabular-nums ${
                            previewUnitProfit >= 0
                              ? 'bg-[var(--theme-success-bg)] text-[var(--theme-success)]'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          <span>
                            {previewUnitProfit >= 0 ? 'একক লাভ:' : 'সতর্কতা (একক ক্ষতি):'}{' '}
                            {formatBDT(previewUnitProfit)}
                          </span>
                          <span>
                            {previewTotalProfit >= 0 ? 'মোট লাভ:' : 'মোট ক্ষতি:'}{' '}
                            {formatBDT(previewTotalProfit)}
                          </span>
                        </div>
                      )}

                      {exceedsStock && (
                        <div className="text-[11px] font-semibold text-rose-700">
                          সতর্কতা: স্টকে মাত্র {maxStock}টি আছে — তার বেশি বিক্রি করা যাবে না।
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--theme-bg-soft)]">
              <div>
                <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">ছাড় / ডিসকাউন্ট (৳)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="০"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-sm font-bold tabular-nums"
                />
              </div>
              <div className="rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--theme-text-secondary)]">সর্বমোট (Grand Total)</span>
                <span className="text-lg font-bold text-[var(--theme-heading)] tabular-nums">
                  {formatBDT(financials.grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Section (Supports Multiple Methods in One Invoice) */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--theme-heading)]">পেমেন্ট গ্রহণ (একাধিক মাধ্যম সমর্থিত)</h3>
            <p className="text-xs text-[var(--theme-text-secondary)]">ক্যাশ, বিকাশ, নগদ (Nagad), রকেট বা অন্যান্য মাধ্যমে জমা নিন</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleSetFullPaid}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--theme-success-bg)] border border-[var(--theme-success-border)] text-[var(--theme-success)] text-xs font-bold hover:bg-[#D1FAE5]"
            >
              সম্পূর্ণ পরিশোধ
            </button>
            <button
              type="button"
              onClick={handleSetUnpaid}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--theme-error-bg)] border border-[var(--theme-error-border)] text-[var(--theme-error)] text-xs font-bold hover:bg-[#FEE2E2]"
            >
              সম্পূর্ণ বাকি
            </button>
            <button
              type="button"
              onClick={handleAddPaymentRow}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--theme-btn-primary)]/10 text-[var(--theme-heading)] text-xs font-bold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>আরও মাধ্যম</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {payments.map((pay, idx) => (
            <div
              key={pay.id}
              className="p-3 rounded-xl bg-[var(--theme-bg)] border border-[var(--theme-border)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-[var(--theme-text-secondary)] mb-1">
                  পেমেন্ট মাধ্যম #{idx + 1}
                </label>
                <select
                  value={pay.method}
                  onChange={(e) =>
                    setPayments((prev) =>
                      prev.map((r) =>
                        r.id === pay.id ? { ...r, method: e.target.value as PaymentMethod } : r
                      )
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-medium text-[var(--theme-heading)]"
                >
                  {PAYMENT_METHODS_LIST.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_META[m].labelBn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[var(--theme-text-secondary)] mb-1">টাকার পরিমাণ (৳)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  placeholder="০"
                  value={pay.amount}
                  onChange={(e) =>
                    setPayments((prev) =>
                      prev.map((r) => (r.id === pay.id ? { ...r, amount: e.target.value } : r))
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm font-bold tabular-nums"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-[var(--theme-text-secondary)] mb-1">রেফারেন্স / TrxID (ঐচ্ছিক)</label>
                <input
                  type="text"
                  placeholder="যেমন: TrxID"
                  value={pay.reference}
                  onChange={(e) =>
                    setPayments((prev) =>
                      prev.map((r) => (r.id === pay.id ? { ...r, reference: e.target.value } : r))
                    )
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-1 flex justify-end">
                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPayments((prev) => prev.filter((r) => r.id !== pay.id))}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                    aria-label="বাদ দিন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {financials.isOverpaid && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
            <input
              type="checkbox"
              checked={allowAdvance}
              onChange={(e) => setAllowAdvance(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[var(--theme-btn-primary)]"
            />
            <span>
              <strong>অগ্রিম পেমেন্ট (Advance)</strong> হিসেবে অতিরিক্ত টাকা আলাদাভাবে সংরক্ষণ করতে চাই।
            </span>
          </label>
        )}

        <div>
          <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">অতিরিক্ত নোট (ঐচ্ছিক)</label>
          <input
            type="text"
            placeholder="যেমন: ক্রেতা পরের সপ্তাহে বাকি টাকা পরিশোধ করবেন"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-input-bg)] px-3.5 text-sm"
          />
        </div>
      </div>

      {/* Live Summary & Automatic Stamp Preview */}
      <div className="bg-[var(--theme-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
        <div className="space-y-1.5 text-sm flex-1">
          <div className="flex justify-between max-w-xs">
            <span className="text-[var(--theme-text-secondary)]">সর্বমোট বিল:</span>
            <strong className="text-[var(--theme-heading)] tabular-nums">{formatBDT(financials.grandTotal)}</strong>
          </div>
          <div className="flex justify-between max-w-xs">
            <span className="text-[var(--theme-success)]">মোট জমা:</span>
            <strong className="text-[var(--theme-success)] tabular-nums">{formatBDT(financials.totalPaid)}</strong>
          </div>
          <div className="flex justify-between max-w-xs">
            <span className="text-[var(--theme-error)]">বকেয়া (Due):</span>
            <strong className="text-[var(--theme-error)] tabular-nums">{formatBDT(financials.dueAmount)}</strong>
          </div>
        </div>

        <div className="flex flex-col items-center sm:items-end gap-1">
          <span className="text-[11px] font-medium text-[var(--theme-text-secondary)]">স্বয়ংক্রিয় স্ট্যাটাস সিল</span>
          <InvoiceStamp status={financials.status} compact />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-[52px] rounded-2xl bg-[var(--theme-btn-primary)] text-white text-base font-bold inline-flex items-center justify-center gap-2 hover:bg-[var(--theme-btn-primary-hover)] active:scale-[0.99] disabled:opacity-60 transition shadow-sm"
      >
        <CheckCircle2 className="w-5 h-5 text-[var(--theme-on-dark-accent)]" />
        <span>{submitting ? 'ইনভয়েস সেভ হচ্ছে...' : 'ইনভয়েস সেভ করুন ও প্রিভিউ দেখুন'}</span>
      </button>
    </form>
  );
};
