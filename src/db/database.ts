import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AuditEntry,
  BackupPayload,
  BusinessSettings,
  Customer,
  CustomerWithStats,
  Invoice,
  InvoiceItem,
  InvoiceType,
  PaymentEntry,
  PaymentMethod,
} from '../types/business';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import { computeInvoiceFinancials, mulMoney, roundMoney, toPaisa } from '../utils/money';
import { generateId, normalizePhone } from '../utils/security';

const DB_NAME = 'bapari_shoes_db';
const DB_VERSION = 1;

interface BapariDB extends DBSchema {
  settings: {
    key: string;
    value: BusinessSettings;
  };
  customers: {
    key: string;
    value: Customer;
    indexes: {
      'by-phone': string;
      'by-name': string;
    };
  };
  invoices: {
    key: string;
    value: Invoice;
    indexes: {
      'by-invoiceNumber': string;
      'by-date': string;
      'by-customerId': string;
      'by-status': string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<BapariDB>> | null = null;

export function getDefaultSettings(): BusinessSettings {
  return {
    id: 'business',
    shopName: 'ব্যাপারী শপ',
    shopSubtitle: 'জুতা · পাঞ্জাবি · থ্রি পিস',
    ownerName: 'মোঃ হাফিজুর রহমান',
    address: '',
    phone: '',
    logoDataUrl: '',
    invoiceFooter: 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।',
    invoicePrefix: 'BS-',
    nextInvoiceSeq: 1,
    pinEnabled: false,
    pinHash: '',
    lastBackupAt: null,
    updatedAt: new Date().toISOString(),
  };
}

async function getDB(): Promise<IDBPDatabase<BapariDB>> {
  if (!dbPromise) {
    dbPromise = openDB<BapariDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customers')) {
          const customerStore = db.createObjectStore('customers', { keyPath: 'id' });
          customerStore.createIndex('by-phone', 'phone', { unique: false });
          customerStore.createIndex('by-name', 'name', { unique: false });
        }
        if (!db.objectStoreNames.contains('invoices')) {
          const invoiceStore = db.createObjectStore('invoices', { keyPath: 'id' });
          invoiceStore.createIndex('by-invoiceNumber', 'invoiceNumber', { unique: true });
          invoiceStore.createIndex('by-date', 'invoiceDate', { unique: false });
          invoiceStore.createIndex('by-customerId', 'customerId', { unique: false });
          invoiceStore.createIndex('by-status', 'status', { unique: false });
        }
      },
    });
  }
  return dbPromise;
}

export async function getSettings(): Promise<BusinessSettings> {
  const db = await getDB();
  const existing = await db.get('settings', 'business');
  if (existing) return existing;
  const defaults = getDefaultSettings();
  await db.put('settings', defaults);
  return defaults;
}

export async function saveSettings(partial: Partial<BusinessSettings>): Promise<BusinessSettings> {
  const db = await getDB();
  const tx = db.transaction('settings', 'readwrite');
  const current = (await tx.store.get('business')) ?? getDefaultSettings();
  const updated: BusinessSettings = {
    ...current,
    ...partial,
    id: 'business',
    shopName: (partial.shopName ?? current.shopName).trim() || 'ব্যাপারী শপ',
    ownerName: (partial.ownerName ?? current.ownerName).trim() || 'মোঃ হাফিজুর রহমান',
    invoicePrefix: (partial.invoicePrefix ?? current.invoicePrefix).trim() || 'BS-',
    updatedAt: new Date().toISOString(),
  };
  await tx.store.put(updated);
  await tx.done;
  return updated;
}

export function formatInvoiceNumber(prefix: string, seq: number): string {
  const cleanPrefix = (prefix || 'BS-').trim();
  return `${cleanPrefix}${String(seq).padStart(6, '0')}`;
}

export async function getNextInvoiceNumberPreview(): Promise<string> {
  const settings = await getSettings();
  const invoices = await getAllInvoices();
  const used = new Set(invoices.map((inv) => inv.invoiceNumber));
  let seq = settings.nextInvoiceSeq;
  while (used.has(formatInvoiceNumber(settings.invoicePrefix, seq))) {
    seq += 1;
  }
  return formatInvoiceNumber(settings.invoicePrefix, seq);
}

export async function getAllInvoices(): Promise<Invoice[]> {
  const db = await getDB();
  const list = await db.getAll('invoices');
  return list.sort((a, b) => {
    if (a.invoiceDate !== b.invoiceDate) {
      return b.invoiceDate.localeCompare(a.invoiceDate);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function getInvoiceById(id: string): Promise<Invoice | undefined> {
  const db = await getDB();
  return db.get('invoices', id);
}

export async function getAllCustomers(): Promise<Customer[]> {
  const db = await getDB();
  const list = await db.getAll('customers');
  return list.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
}

export function computeCustomersWithStats(customers: Customer[], invoices: Invoice[]): CustomerWithStats[] {
  const map = new Map<string, CustomerWithStats>();
  for (const c of customers) {
    map.set(c.id, {
      ...c,
      invoiceCount: 0,
      totalPurchases: 0,
      totalPaid: 0,
      outstandingDue: 0,
      lastInvoiceDate: null,
    });
  }

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;
    const entry = map.get(inv.customerId);
    if (!entry) continue;
    entry.invoiceCount += 1;
    entry.totalPurchases = roundMoney(entry.totalPurchases + inv.grandTotal);
    entry.totalPaid = roundMoney(entry.totalPaid + inv.totalPaid);
    entry.outstandingDue = roundMoney(entry.outstandingDue + inv.dueAmount);
    if (!entry.lastInvoiceDate || inv.invoiceDate > entry.lastInvoiceDate) {
      entry.lastInvoiceDate = inv.invoiceDate;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.outstandingDue !== a.outstandingDue) return b.outstandingDue - a.outstandingDue;
    return (b.lastInvoiceDate ?? '').localeCompare(a.lastInvoiceDate ?? '');
  });
}

export interface CreateInvoiceInput {
  invoiceType: InvoiceType;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  invoiceDate?: string;
  invoiceTime?: string;
  simpleTotalAmount?: number;
  simpleDescription?: string;
  items?: Array<{ description: string; quantity: number; unitPrice: number }>;
  discount?: number;
  initialPayments?: Array<{
    amount: number;
    method: PaymentMethod;
    paymentDate?: string;
    reference?: string;
    note?: string;
  }>;
  allowAdvance?: boolean;
  notes?: string;
}

export async function createInvoice(input: CreateInvoiceInput): Promise<Invoice> {
  const customerName = input.customerName.trim();
  if (!customerName) {
    throw new Error('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
  }
  const cleanPhone = normalizePhone(input.customerPhone ?? '');

  // Prepare items & subtotal
  let items: InvoiceItem[] = [];
  let subtotal = 0;

  if (input.invoiceType === 'simple') {
    const amount = roundMoney(Number(input.simpleTotalAmount ?? 0));
    if (amount <= 0) {
      throw new Error('মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে।');
    }
    subtotal = amount;
  } else {
    const rawItems = input.items ?? [];
    if (rawItems.length === 0) {
      throw new Error('কমপক্ষে একটি পণ্য যোগ করুন।');
    }
    items = rawItems.map((row) => {
      const qty = Number(row.quantity);
      const price = roundMoney(Number(row.unitPrice));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('পণ্যের পরিমাণ ০-এর বেশি হতে হবে।');
      }
      if (!Number.isFinite(price) || price < 0) {
        throw new Error('পণ্যের একক মূল্য সঠিক নয়।');
      }
      const lineTotal = mulMoney(qty, price);
      return {
        id: generateId(),
        description: row.description.trim() || 'জুতা / পণ্য',
        quantity: qty,
        unitPrice: price,
        lineTotal,
      };
    });
    subtotal = roundMoney(items.reduce((sum, item) => sum + item.lineTotal, 0));
    if (subtotal <= 0) {
      throw new Error('ইনভয়েসের মোট মূল্য ০ টাকার বেশি হতে হবে।');
    }
  }

  const discount = roundMoney(Math.max(0, Number(input.discount ?? 0)));
  if (toPaisa(discount) > toPaisa(subtotal)) {
    throw new Error('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const invoiceDate = input.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)
    ? input.invoiceDate
    : getDhakaDateString();
  const invoiceTime = input.invoiceTime && /^\d{2}:\d{2}$/.test(input.invoiceTime)
    ? input.invoiceTime
    : getDhakaTimeString();

  const payments: PaymentEntry[] = [];
  for (const p of input.initialPayments ?? []) {
    const amt = roundMoney(Number(p.amount));
    if (amt < 0 || !Number.isFinite(amt)) {
      throw new Error('পেমেন্টের পরিমাণ সঠিক নয়।');
    }
    if (amt > 0) {
      payments.push({
        id: generateId(),
        amount: amt,
        method: p.method,
        paymentDate: p.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(p.paymentDate) ? p.paymentDate : invoiceDate,
        paymentTime: getDhakaTimeString(),
        reference: p.reference?.trim() || undefined,
        note: p.note?.trim() || undefined,
        createdAt: nowIso,
      });
    }
  }

  const financials = computeInvoiceFinancials({
    subtotal,
    discount,
    payments,
    allowAdvance: Boolean(input.allowAdvance),
  });

  if (financials.isOverpaid && !input.allowAdvance) {
    throw new Error('পরিশোধিত টাকা মোট বিলের চেয়ে বেশি হতে পারবে না (অগ্রিম অপশন চালু না থাকলে)।');
  }

  const db = await getDB();
  const tx = db.transaction(['settings', 'customers', 'invoices'], 'readwrite');
  const settingsStore = tx.objectStore('settings');
  const customerStore = tx.objectStore('customers');
  const invoiceStore = tx.objectStore('invoices');

  const settings = (await settingsStore.get('business')) ?? getDefaultSettings();

  // Guarantee unique sequential invoice number
  let seq = settings.nextInvoiceSeq || 1;
  let invoiceNumber = formatInvoiceNumber(settings.invoicePrefix, seq);
  const numIndex = invoiceStore.index('by-invoiceNumber');
  while (await numIndex.get(invoiceNumber)) {
    seq += 1;
    invoiceNumber = formatInvoiceNumber(settings.invoicePrefix, seq);
  }

  // Match or create customer
  let customer: Customer | undefined;
  if (input.customerId) {
    customer = await customerStore.get(input.customerId);
  }
  if (!customer && cleanPhone) {
    const byPhone = await customerStore.index('by-phone').getAll(cleanPhone);
    if (byPhone.length > 0) {
      customer = byPhone[0];
    }
  }
  if (!customer) {
    const allNamed = await customerStore.index('by-name').getAll(customerName);
    const exactNoPhone = allNamed.find((c) => !c.phone && !cleanPhone);
    if (exactNoPhone) {
      customer = exactNoPhone;
    }
  }

  if (!customer) {
    customer = {
      id: generateId(),
      name: customerName,
      phone: cleanPhone,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await customerStore.put(customer);
  } else {
    const updatedCustomer: Customer = {
      ...customer,
      name: customerName,
      phone: cleanPhone || customer.phone,
      updatedAt: nowIso,
    };
    await customerStore.put(updatedCustomer);
    customer = updatedCustomer;
  }

  const auditEntry: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'created',
    summary: `ইনভয়েস তৈরি হয়েছে (${invoiceNumber}) — মোট ৳${financials.grandTotal}, জমা ৳${financials.totalPaid}`,
  };

  const invoice: Invoice = {
    id: generateId(),
    invoiceNumber,
    invoiceType: input.invoiceType,
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
    invoiceDate,
    invoiceTime,
    items,
    simpleDescription: input.invoiceType === 'simple' ? input.simpleDescription?.trim() || undefined : undefined,
    subtotal: financials.subtotal,
    discount: financials.discount,
    grandTotal: financials.grandTotal,
    payments,
    totalPaid: financials.totalPaid,
    dueAmount: financials.dueAmount,
    advanceAmount: financials.advanceAmount,
    status: financials.status,
    notes: input.notes?.trim() || undefined,
    auditHistory: [auditEntry],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await invoiceStore.put(invoice);
  await settingsStore.put({
    ...settings,
    nextInvoiceSeq: seq + 1,
    updatedAt: nowIso,
  });

  await tx.done;
  return invoice;
}

export async function addPaymentsToInvoice(params: {
  invoiceId: string;
  entries: Array<{
    amount: number;
    method: PaymentMethod;
    paymentDate?: string;
    reference?: string;
    note?: string;
  }>;
  allowAdvance?: boolean;
}): Promise<Invoice> {
  const db = await getDB();
  const tx = db.transaction('invoices', 'readwrite');
  const existing = await tx.store.get(params.invoiceId);
  if (!existing) {
    throw new Error('ইনভয়েস খুঁজে পাওয়া যায়নি।');
  }
  if (existing.status === 'cancelled') {
    throw new Error('বাতিলকৃত ইনভয়েসে পেমেন্ট যোগ করা যাবে না।');
  }

  const nowIso = new Date().toISOString();
  const defaultDate = getDhakaDateString();
  const defaultTime = getDhakaTimeString();

  const newEntries: PaymentEntry[] = [];
  for (const e of params.entries) {
    const amt = roundMoney(Number(e.amount));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    newEntries.push({
      id: generateId(),
      amount: amt,
      method: e.method,
      paymentDate: e.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(e.paymentDate) ? e.paymentDate : defaultDate,
      paymentTime: defaultTime,
      reference: e.reference?.trim() || undefined,
      note: e.note?.trim() || undefined,
      createdAt: nowIso,
    });
  }

  if (newEntries.length === 0) {
    throw new Error('পেমেন্টের সঠিক পরিমাণ লিখুন (০ টাকার বেশি)।');
  }

  const combinedPayments = [...existing.payments, ...newEntries];
  const financials = computeInvoiceFinancials({
    subtotal: existing.subtotal,
    discount: existing.discount,
    payments: combinedPayments,
    allowAdvance: Boolean(params.allowAdvance),
  });

  if (financials.isOverpaid && !params.allowAdvance) {
    throw new Error(`বকেয়া ৳${existing.dueAmount} এর চেয়ে বেশি টাকা নেওয়া যাবে না (অগ্রিম অপশন চালু না থাকলে)।`);
  }

  const addedSum = roundMoney(newEntries.reduce((s, p) => s + p.amount, 0));
  const audit: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'payment_added',
    summary: `নতুন পেমেন্ট যোগ হয়েছে ৳${addedSum} — বর্তমান বকেয়া ৳${financials.dueAmount}`,
  };

  const updated: Invoice = {
    ...existing,
    payments: combinedPayments,
    totalPaid: financials.totalPaid,
    dueAmount: financials.dueAmount,
    advanceAmount: financials.advanceAmount,
    status: financials.status,
    auditHistory: [...existing.auditHistory, audit],
    updatedAt: nowIso,
  };

  await tx.store.put(updated);
  await tx.done;
  return updated;
}

export interface UpdateInvoiceDetailsInput {
  invoiceId: string;
  customerName: string;
  customerPhone: string;
  invoiceDate: string;
  invoiceTime?: string;
  simpleTotalAmount?: number;
  simpleDescription?: string;
  items?: Array<{ id?: string; description: string; quantity: number; unitPrice: number }>;
  discount: number;
  notes?: string;
  allowAdvance?: boolean;
}

export async function updateInvoiceDetails(input: UpdateInvoiceDetailsInput): Promise<Invoice> {
  const db = await getDB();
  const tx = db.transaction(['invoices', 'customers'], 'readwrite');
  const invoiceStore = tx.objectStore('invoices');
  const customerStore = tx.objectStore('customers');

  const existing = await invoiceStore.get(input.invoiceId);
  if (!existing) throw new Error('ইনভয়েস পাওয়া যায়নি।');
  if (existing.status === 'cancelled') throw new Error('বাতিলকৃত ইনভয়েস পরিবর্তন করা যাবে না।');

  const customerName = input.customerName.trim();
  if (!customerName) throw new Error('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
  const cleanPhone = normalizePhone(input.customerPhone);

  let items: InvoiceItem[] = existing.items;
  let subtotal = existing.subtotal;

  if (existing.invoiceType === 'simple') {
    subtotal = roundMoney(Number(input.simpleTotalAmount ?? existing.subtotal));
    if (subtotal <= 0) throw new Error('মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে।');
  } else {
    const rawItems = input.items ?? [];
    if (rawItems.length === 0) throw new Error('কমপক্ষে একটি পণ্য থাকতে হবে।');
    items = rawItems.map((row) => {
      const qty = Number(row.quantity);
      const price = roundMoney(Number(row.unitPrice));
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('পণ্যের পরিমাণ ০-এর বেশি হতে হবে।');
      if (!Number.isFinite(price) || price < 0) throw new Error('পণ্যের মূল্য সঠিক নয়।');
      return {
        id: row.id || generateId(),
        description: row.description.trim() || 'জুতা / পণ্য',
        quantity: qty,
        unitPrice: price,
        lineTotal: mulMoney(qty, price),
      };
    });
    subtotal = roundMoney(items.reduce((s, it) => s + it.lineTotal, 0));
    if (subtotal <= 0) throw new Error('মোট মূল্য ০ টাকার বেশি হতে হবে।');
  }

  const discount = roundMoney(Math.max(0, Number(input.discount ?? 0)));
  if (toPaisa(discount) > toPaisa(subtotal)) {
    throw new Error('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না।');
  }

  const financials = computeInvoiceFinancials({
    subtotal,
    discount,
    payments: existing.payments,
    allowAdvance: Boolean(input.allowAdvance) || existing.advanceAmount > 0,
  });

  if (financials.isOverpaid && !input.allowAdvance && existing.advanceAmount === 0) {
    throw new Error('নতুন গ্র্যান্ড টোটাল ইতিমধ্যেই পরিশোধিত টাকার চেয়ে কম হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const cust = await customerStore.get(existing.customerId);
  if (cust) {
    await customerStore.put({
      ...cust,
      name: customerName,
      phone: cleanPhone || cust.phone,
      updatedAt: nowIso,
    });
  }

  const audit: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'edited',
    summary: `ইনভয়েস সংশোধন করা হয়েছে — নতুন মোট ৳${financials.grandTotal}, বকেয়া ৳${financials.dueAmount}`,
  };

  const updated: Invoice = {
    ...existing,
    customerName,
    customerPhone: cleanPhone,
    invoiceDate: /^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate) ? input.invoiceDate : existing.invoiceDate,
    invoiceTime: input.invoiceTime && /^\d{2}:\d{2}$/.test(input.invoiceTime) ? input.invoiceTime : existing.invoiceTime,
    items,
    simpleDescription: existing.invoiceType === 'simple' ? input.simpleDescription?.trim() || undefined : undefined,
    subtotal: financials.subtotal,
    discount: financials.discount,
    grandTotal: financials.grandTotal,
    totalPaid: financials.totalPaid,
    dueAmount: financials.dueAmount,
    advanceAmount: financials.advanceAmount,
    status: financials.status,
    notes: input.notes?.trim() || undefined,
    auditHistory: [...existing.auditHistory, audit],
    updatedAt: nowIso,
  };

  await invoiceStore.put(updated);
  await tx.done;
  return updated;
}

export async function cancelInvoice(invoiceId: string, reason: string): Promise<Invoice> {
  const db = await getDB();
  const tx = db.transaction('invoices', 'readwrite');
  const existing = await tx.store.get(invoiceId);
  if (!existing) throw new Error('ইনভয়েস পাওয়া যায়নি।');
  if (existing.status === 'cancelled') return existing;

  const nowIso = new Date().toISOString();
  const cleanReason = reason.trim() || 'মালিক কর্তৃক বাতিলকৃত';
  const audit: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'cancelled',
    summary: `ইনভয়েস বাতিল (VOID) করা হয়েছে — কারণ: ${cleanReason}`,
  };

  const updated: Invoice = {
    ...existing,
    status: 'cancelled',
    cancelledAt: nowIso,
    cancelReason: cleanReason,
    auditHistory: [...existing.auditHistory, audit],
    updatedAt: nowIso,
  };

  await tx.store.put(updated);
  await tx.done;
  return updated;
}

export async function exportBackupPayload(): Promise<BackupPayload> {
  const settings = await getSettings();
  const customers = await getAllCustomers();
  const invoices = await getAllInvoices();
  const nowIso = new Date().toISOString();

  await saveSettings({ lastBackupAt: nowIso });

  return {
    app: 'BAPARI_FASHION_MANAGER',
    schemaVersion: 3,
    exportedAt: nowIso,
    timezone: 'Asia/Dhaka',
    settings: { ...settings, lastBackupAt: nowIso },
    customers,
    invoices,
  };
}

export function validateBackupJson(rawText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ফাইলটি সঠিক JSON ফরম্যাটে নেই।');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('ব্যাকআপ ফাইলের গঠন সঠিক নয়।');
  }

  const data = parsed as Partial<BackupPayload>;
  if (
    (data.app !== 'BAPARI_FASHION_MANAGER' && data.app !== 'BAPARI_SHOES_MANAGER') ||
    typeof data.schemaVersion !== 'number'
  ) {
    throw new Error('এটি ব্যাপারী শপ-এর বৈধ ব্যাকআপ ফাইল নয়।');
  }

  if (!data.settings || typeof data.settings !== 'object') {
    throw new Error('ব্যাকআপে ব্যবসার সেটিংস তথ্য পাওয়া যায়নি।');
  }
  if (!Array.isArray(data.customers) || !Array.isArray(data.invoices)) {
    throw new Error('ব্যাকআপে কাস্টমার বা ইনভয়েস তালিকা সঠিক নয়।');
  }

  const seenInvoiceNumbers = new Set<string>();
  for (const inv of data.invoices) {
    if (!inv || typeof inv !== 'object') {
      throw new Error('ইনভয়েস ডেটা ক্ষতিগ্রস্ত।');
    }
    if (!inv.id || !inv.invoiceNumber || !inv.customerName || !inv.invoiceDate) {
      throw new Error(`অসম্পূর্ণ ইনভয়েস রেকর্ড পাওয়া গেছে (${inv.invoiceNumber ?? 'অজানা'})।`);
    }
    if (seenInvoiceNumbers.has(inv.invoiceNumber)) {
      throw new Error(`ডুপ্লিকেট ইনভয়েস নম্বর পাওয়া গেছে: ${inv.invoiceNumber}`);
    }
    seenInvoiceNumbers.add(inv.invoiceNumber);

    if (
      typeof inv.subtotal !== 'number' ||
      typeof inv.discount !== 'number' ||
      typeof inv.grandTotal !== 'number' ||
      inv.subtotal < 0 ||
      inv.discount < 0 ||
      inv.grandTotal < 0
    ) {
      throw new Error(`ইনভয়েস ${inv.invoiceNumber}-এ অবৈধ টাকার অঙ্ক রয়েছে।`);
    }
    if (!Array.isArray(inv.payments)) {
      throw new Error(`ইনভয়েস ${inv.invoiceNumber}-এর পেমেন্ট তথ্য সঠিক নয়।`);
    }
  }

  for (const c of data.customers) {
    if (!c || !c.id || !c.name) {
      throw new Error('অসম্পূর্ণ কাস্টমার রেকর্ড পাওয়া গেছে।');
    }
  }

  if (data.products !== undefined && !Array.isArray(data.products)) {
    throw new Error('ব্যাকআপে পণ্য তালিকা সঠিক নয়।');
  }

  return data as BackupPayload;
}

export async function restoreFromBackup(payload: BackupPayload): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'customers', 'invoices'], 'readwrite');

  await tx.objectStore('settings').clear();
  await tx.objectStore('customers').clear();
  await tx.objectStore('invoices').clear();

  const mergedSettings: BusinessSettings = {
    ...getDefaultSettings(),
    ...payload.settings,
    id: 'business',
    updatedAt: new Date().toISOString(),
  };
  await tx.objectStore('settings').put(mergedSettings);

  for (const c of payload.customers) {
    await tx.objectStore('customers').put(c);
  }
  for (const inv of payload.invoices) {
    await tx.objectStore('invoices').put(inv);
  }

  await tx.done;
}

export async function clearAllDatabaseData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['settings', 'customers', 'invoices'], 'readwrite');
  await tx.objectStore('settings').clear();
  await tx.objectStore('customers').clear();
  await tx.objectStore('invoices').clear();
  await tx.objectStore('settings').put(getDefaultSettings());
  await tx.done;
}
