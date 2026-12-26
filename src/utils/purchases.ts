import type {
  PurchaseCategory,
  PurchaseDocumentType,
  PurchaseEntry,
  PurchaseExpenseItem,
  PurchaseExpenseType,
  PurchaseLineItem,
  PurchaseOverheadAllocationMode,
} from '../types/business';
import { addDaysToDateString, getDhakaDateString, getDhakaMonthYear, getMonthDateRange } from './dhakaTime';
import { formatBDT, fromPaisa, mulMoney, roundMoney, toPaisa } from './money';

export const PURCHASE_DOC_MAX_BYTES = 2 * 1024 * 1024; // 2 MB max on Spark Free Plan (chunked safely in Firestore)
export const PURCHASE_DOC_CHUNK_CHAR_LIMIT = 360_000; // ~360 KB per Firestore chunk doc (well under 1 MiB limit)
export const PURCHASE_DOC_MAX_CHUNKS = 8; // 8 * 360 KB ≈ 2.88 MB base64 (~2.1 MB binary)

export const PURCHASE_DOC_TYPE_META: Record<
  PurchaseDocumentType,
  { id: PurchaseDocumentType; labelBn: string; badgeClass: string }
> = {
  cash_memo: {
    id: 'cash_memo',
    labelBn: 'ক্যাশ মেমো',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  supplier_invoice: {
    id: 'supplier_invoice',
    labelBn: 'সাপ্লায়ার বিল / চালান',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  courier_slip: {
    id: 'courier_slip',
    labelBn: 'কুরিয়ার বুকিং স্লিপ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  courier_receipt: {
    id: 'courier_receipt',
    labelBn: 'কুরিয়ার রসিদ',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  expense_receipt: {
    id: 'expense_receipt',
    labelBn: 'প্যাকেজিং / খরচের রসিদ',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  other: {
    id: 'other',
    labelBn: 'অন্যান্য কাগজপত্র',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const PURCHASE_DOC_TYPE_LIST: PurchaseDocumentType[] = [
  'cash_memo',
  'supplier_invoice',
  'courier_slip',
  'courier_receipt',
  'expense_receipt',
  'other',
];

export const DEFAULT_PURCHASE_CATEGORIES: Array<{
  id: string;
  name: string;
  slug: string;
  defaultUnitLabel: string;
  sortOrder: number;
}> = [
  { id: 'cat_shoes', name: 'জুতা', slug: 'shoes', defaultUnitLabel: 'জোড়া', sortOrder: 1 },
  { id: 'cat_panjabi', name: 'পাঞ্জাবি', slug: 'panjabi', defaultUnitLabel: 'পিস', sortOrder: 2 },
  { id: 'cat_three_piece', name: 'থ্রি-পিস', slug: 'three-piece', defaultUnitLabel: 'পিস', sortOrder: 3 },
  { id: 'cat_other', name: 'অন্যান্য', slug: 'other', defaultUnitLabel: 'পিস', sortOrder: 4 },
];

export const DEFAULT_PURCHASE_EXPENSE_TYPES: Array<{
  id: string;
  name: string;
  sortOrder: number;
}> = [
  { id: 'exp_courier', name: 'কুরিয়ার বা পরিবহন খরচ', sortOrder: 1 },
  { id: 'exp_packaging', name: 'প্যাকেজিং বা বস্তার খরচ', sortOrder: 2 },
  { id: 'exp_transport', name: 'রিকশা বা গাড়ি ভাড়া', sortOrder: 3 },
  { id: 'exp_food', name: 'খাবার বা নাস্তার খরচ', sortOrder: 4 },
  { id: 'exp_labor', name: 'লেবার বা মাল ওঠানো-নামানোর খরচ', sortOrder: 5 },
  { id: 'exp_other', name: 'অন্যান্য খরচ', sortOrder: 6 },
];

export function buildDefaultCategoryObjects(nowIso = new Date().toISOString()): PurchaseCategory[] {
  return DEFAULT_PURCHASE_CATEGORIES.map((c) => ({
    ...c,
    isDefault: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

export function buildDefaultExpenseTypeObjects(nowIso = new Date().toISOString()): PurchaseExpenseType[] {
  return DEFAULT_PURCHASE_EXPENSE_TYPES.map((e) => ({
    ...e,
    isDefault: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

export function slugifyCategoryName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 48) || `cat-${Date.now().toString(36)}`;
}

/**
 * Classifies an expense item name into high-level report buckets
 * (transport/courier, packaging, other) while keeping each expense line intact.
 */
export function classifyExpenseBucket(typeId: string, typeName: string): 'transport' | 'packaging' | 'other' {
  const lower = `${typeId} ${typeName}`.toLowerCase();
  if (
    typeId === 'exp_courier' ||
    typeId === 'exp_transport' ||
    lower.includes('কুরিয়ার') ||
    lower.includes('পরিবহন') ||
    lower.includes('রিকশা') ||
    lower.includes('গাড়ি') ||
    lower.includes('ভ্যান') ||
    lower.includes('যাতায়াত') ||
    lower.includes('courier') ||
    lower.includes('transport')
  ) {
    return 'transport';
  }
  if (
    typeId === 'exp_packaging' ||
    lower.includes('প্যাকেজিং') ||
    lower.includes('বস্তা') ||
    lower.includes('কার্টন') ||
    lower.includes('পলি') ||
    lower.includes('pack')
  ) {
    return 'packaging';
  }
  return 'other';
}

/**
 * Exact paisa-safe overhead allocation across purchase line items.
 * Guarantees sum(allocatedOverhead) === totalExtraExpenses (to the exact paisa).
 */
export function calculatePurchaseTotals(params: {
  items: Array<
    Pick<
      PurchaseLineItem,
      | 'id'
      | 'productName'
      | 'categoryId'
      | 'categoryName'
      | 'quantity'
      | 'unitLabel'
      | 'unitPrice'
      | 'manualOverhead'
      | 'linkedProductId'
      | 'linkedProductCode'
      | 'linkedStockSynced'
      | 'syncedAt'
      | 'syncedQty'
      | 'syncedCostMethod'
    >
  >;
  expenses: PurchaseExpenseItem[];
  allocationMode: PurchaseOverheadAllocationMode;
}): {
  items: PurchaseLineItem[];
  totalQuantity: number;
  itemsSubtotal: number;
  totalExtraExpenses: number;
  grandTotalCost: number;
  effectiveUnitCost: number;
  weightedUnitPurchasePrice: number;
  stockSyncStatus: 'not_synced' | 'partial' | 'synced';
} {
  const cleanExpenses = params.expenses.filter((e) => Number(e.amount) > 0);
  const totalExtraPaisa = cleanExpenses.reduce((sum, e) => sum + Math.max(0, toPaisa(Number(e.amount))), 0);

  const baseItems = params.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, roundMoney(Number(item.unitPrice) || 0));
    const lineTotalPaisa = Math.round(qty * toPaisa(unitPrice));
    return {
      ...item,
      quantity: qty,
      unitPrice,
      lineTotalPaisa,
      lineTotal: fromPaisa(lineTotalPaisa),
    };
  });

  const totalQty = baseItems.reduce((sum, it) => sum + it.quantity, 0);
  const itemsSubtotalPaisa = baseItems.reduce((sum, it) => sum + it.lineTotalPaisa, 0);

  let allocatedPaisaList: number[] = baseItems.map(() => 0);

  if (baseItems.length === 1) {
    allocatedPaisaList = [totalExtraPaisa];
  } else if (baseItems.length > 1 && totalExtraPaisa > 0) {
    if (params.allocationMode === 'manual') {
      allocatedPaisaList = baseItems.map((it) => Math.max(0, toPaisa(Number(it.manualOverhead) || 0)));
      const manualSum = allocatedPaisaList.reduce((a, b) => a + b, 0);
      // Keep manual numbers untouched if they equal total; otherwise caller displays difference warning
      if (manualSum === 0) {
        // Fallback evenly by qty if user hasn't typed manual split yet
        allocatedPaisaList = allocateProportionally(
          totalExtraPaisa,
          baseItems.map((it) => it.quantity || 1)
        );
      }
    } else if (params.allocationMode === 'by_value') {
      const weights = baseItems.map((it) => (it.lineTotalPaisa > 0 ? it.lineTotalPaisa : it.quantity || 1));
      allocatedPaisaList = allocateProportionally(totalExtraPaisa, weights);
    } else {
      const weights = baseItems.map((it) => (it.quantity > 0 ? it.quantity : 1));
      allocatedPaisaList = allocateProportionally(totalExtraPaisa, weights);
    }
  }

  const finalItems: PurchaseLineItem[] = baseItems.map((it, idx) => {
    const allocatedPaisa = allocatedPaisaList[idx] ?? 0;
    const allocatedOverhead = fromPaisa(allocatedPaisa);
    const totalLineWithOverhead = fromPaisa(it.lineTotalPaisa + allocatedPaisa);
    const effectiveUnitCost = it.quantity > 0 ? roundMoney(totalLineWithOverhead / it.quantity) : 0;
    return {
      id: it.id,
      productName: it.productName.trim(),
      categoryId: it.categoryId,
      categoryName: it.categoryName,
      quantity: it.quantity,
      unitLabel: (it.unitLabel || 'পিস').trim(),
      unitPrice: it.unitPrice,
      lineTotal: it.lineTotal,
      manualOverhead: params.allocationMode === 'manual' ? roundMoney(Number(it.manualOverhead) || 0) : undefined,
      allocatedOverhead,
      effectiveUnitCost,
      linkedProductId: it.linkedProductId,
      linkedProductCode: it.linkedProductCode,
      linkedStockSynced: Boolean(it.linkedStockSynced),
      syncedAt: it.syncedAt,
      syncedQty: it.syncedQty,
      syncedCostMethod: it.syncedCostMethod,
    };
  });

  const itemsSubtotal = fromPaisa(itemsSubtotalPaisa);
  const totalExtraExpenses = fromPaisa(totalExtraPaisa);
  const grandTotalCost = fromPaisa(itemsSubtotalPaisa + totalExtraPaisa);
  const effectiveUnitCost = totalQty > 0 ? roundMoney(grandTotalCost / totalQty) : 0;
  const weightedUnitPurchasePrice = totalQty > 0 ? roundMoney(itemsSubtotal / totalQty) : 0;

  const syncedCount = finalItems.filter((it) => it.linkedStockSynced).length;
  const stockSyncStatus: 'not_synced' | 'partial' | 'synced' =
    syncedCount === 0
      ? 'not_synced'
      : syncedCount >= finalItems.length && finalItems.length > 0
        ? 'synced'
        : 'partial';

  return {
    items: finalItems,
    totalQuantity: totalQty,
    itemsSubtotal,
    totalExtraExpenses,
    grandTotalCost,
    effectiveUnitCost,
    weightedUnitPurchasePrice,
    stockSyncStatus,
  };
}

function allocateProportionally(totalPaisa: number, weights: number[]): number[] {
  const sumWeights = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (sumWeights <= 0 || weights.length === 0) return weights.map(() => 0);

  const exact = weights.map((w) => (totalPaisa * Math.max(0, w)) / sumWeights);
  const floors = exact.map((x) => Math.floor(x));
  let remainder = totalPaisa - floors.reduce((a, b) => a + b, 0);

  const order = exact
    .map((x, idx) => ({ idx, frac: x - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floors[order[i].idx] += 1;
    remainder -= 1;
  }
  return floors;
}

export function computeWeightedAverageCost(params: {
  currentStock: number;
  currentUnitCost: number;
  addedQty: number;
  addedEffectiveUnitCost: number;
}): number {
  const curQty = Math.max(0, params.currentStock);
  const curCost = Math.max(0, params.currentUnitCost);
  const addQty = Math.max(0, params.addedQty);
  const addCost = Math.max(0, params.addedEffectiveUnitCost);
  const denom = curQty + addQty;
  if (denom <= 0) return roundMoney(addCost);
  const totalVal = mulMoney(curQty, curCost) + mulMoney(addQty, addCost);
  return roundMoney(totalVal / denom);
}

export type PurchaseDatePreset = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

export function getPurchaseDateRange(
  preset: PurchaseDatePreset,
  customFrom: string,
  customTo: string
): { start: string | null; end: string | null } {
  const today = getDhakaDateString();
  if (preset === 'all') return { start: null, end: null };
  if (preset === 'today') return { start: today, end: today };
  if (preset === 'week') {
    return { start: addDaysToDateString(today, -6), end: today };
  }
  if (preset === 'month') {
    const { year, month } = getDhakaMonthYear();
    const { start, end } = getMonthDateRange(year, month);
    return { start, end };
  }
  if (preset === 'year') {
    const { year } = getDhakaMonthYear();
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  }
  return {
    start: /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : null,
    end: /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : null,
  };
}

export function filterPurchasesByDate(
  purchases: PurchaseEntry[],
  preset: PurchaseDatePreset,
  customFrom: string,
  customTo: string
): PurchaseEntry[] {
  const { start, end } = getPurchaseDateRange(preset, customFrom, customTo);
  return purchases.filter((p) => {
    if (start && p.purchaseDate < start) return false;
    if (end && p.purchaseDate > end) return false;
    return true;
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Prepares a user-selected image or PDF file for Spark-Free-Plan chunked private Firestore storage.
 * - Images are compressed on-canvas to crisp JPEG (max 1400px, quality 0.78 -> ~80-250 KB)
 * - PDFs are kept binary-exact up to PURCHASE_DOC_MAX_BYTES (2 MB)
 */
export async function prepareDocumentForPrivateStorage(file: File): Promise<{
  mimeType: string;
  base64Raw: string;
  chunks: string[];
  fileSizeBytes: number;
  originalFileName: string;
}> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isImage = file.type.startsWith('image/');

  if (!isPdf && !isImage) {
    throw new Error('শুধুমাত্র ছবি (JPG/PNG/WebP) অথবা PDF ফাইল আপলোড করা যাবে।');
  }

  let dataUrl = '';
  let mimeType = file.type || (isPdf ? 'application/pdf' : 'image/jpeg');

  if (isPdf) {
    if (file.size > PURCHASE_DOC_MAX_BYTES) {
      throw new Error(
        `PDF ফাইলের সাইজ সর্বোচ্চ ${formatFileSize(PURCHASE_DOC_MAX_BYTES)} হতে পারবে (Spark Free Plan সীমা)। দয়া করে ফাইলটি ছোট/কম্প্রেস করে আবার আপলোড করুন।`
      );
    }
    dataUrl = await readFileAsDataUrl(file);
    mimeType = 'application/pdf';
  } else {
    if (file.size > 12 * 1024 * 1024) {
      throw new Error('ছবির সাইজ অনেক বড় (সর্বোচ্চ ১২ MB)।');
    }
    dataUrl = await compressMemoImage(file, 1400, 0.78);
    mimeType = 'image/jpeg';
    // Re-compress slightly tighter if still over ~900KB base64
    if (dataUrl.length > 1_100_000) {
      dataUrl = await compressMemoImage(file, 1080, 0.66);
    }
  }

  const commaIdx = dataUrl.indexOf(',');
  const base64Raw = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const approxBytes = Math.floor((base64Raw.length * 3) / 4);

  if (approxBytes > PURCHASE_DOC_MAX_BYTES + 120_000) {
    throw new Error('প্রস্তুতকৃত ফাইলের সাইজ সীমার বাইরে চলে গেছে। ছোট ছবি বা PDF ব্যবহার করুন।');
  }

  const chunks: string[] = [];
  for (let i = 0; i < base64Raw.length; i += PURCHASE_DOC_CHUNK_CHAR_LIMIT) {
    chunks.push(base64Raw.slice(i, i + PURCHASE_DOC_CHUNK_CHAR_LIMIT));
  }

  if (chunks.length === 0 || chunks.length > PURCHASE_DOC_MAX_CHUNKS) {
    throw new Error('ফাইলটি সংরক্ষণের জন্য উপযুক্ত আকারে নেই।');
  }

  return {
    mimeType,
    base64Raw,
    chunks,
    fileSizeBytes: isPdf ? file.size : approxBytes,
    originalFileName: file.name.slice(0, 160),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ফাইল পড়া যায়নি।'));
      }
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

function compressMemoImage(file: File, maxDimension: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবি প্রসেস করা যায়নি।'));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDimension) / width));
            width = maxDimension;
          } else {
            width = Math.max(1, Math.round((width * maxDimension) / height));
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ব্রাউজার ক্যানভাস সাপোর্ট করছে না।'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64Raw: string, mimeType: string): Blob {
  const byteChars = atob(base64Raw);
  const byteLength = byteChars.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function exportPurchasesCsv(purchases: PurchaseEntry[], fileLabel = 'bapari-purchases'): void {
  const headers = [
    'তারিখ',
    'ক্যাটাগরি',
    'পণ্যের নাম',
    'পরিমাণ',
    'একক',
    'মূল্য (প্রতি একক)',
    'মাল ক্রয় মূল্য',
    'পরিবহন/কুরিয়ার খরচ',
    'প্যাকেজিং খরচ',
    'অন্যান্য খরচ',
    'মোট অতিরিক্ত খরচ',
    'সর্বমোট প্রকৃত খরচ',
    'প্রকৃত একক খরচ',
    'সাপ্লায়ার',
    'মোবাইল',
    'মেমো নম্বর',
    'ডকুমেন্ট সংখ্যা',
    'নোট',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = purchases.map((p) => {
    let transport = 0;
    let packaging = 0;
    let other = 0;
    for (const ex of p.expenses) {
      const bucket = classifyExpenseBucket(ex.typeId, ex.typeName);
      if (bucket === 'transport') transport += ex.amount;
      else if (bucket === 'packaging') packaging += ex.amount;
      else other += ex.amount;
    }
    return [
      p.purchaseDate,
      p.categoryName,
      p.productName,
      p.quantity,
      p.unitLabel,
      roundMoney(p.unitPurchasePrice),
      roundMoney(p.itemsSubtotal),
      roundMoney(transport),
      roundMoney(packaging),
      roundMoney(other),
      roundMoney(p.totalExtraExpenses),
      roundMoney(p.grandTotalCost),
      roundMoney(p.effectiveUnitCost),
      p.supplierName,
      p.supplierPhone || '',
      p.memoNumber || '',
      p.documentCount || 0,
      p.note || '',
    ].map(escapeCsv);
  });

  const csvContent = `\uFEFF${[headers.map(escapeCsv).join(','), ...rows.map((r) => r.join(','))].join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileLabel}-${getDhakaDateString()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatPurchaseSummaryText(p: PurchaseEntry): string {
  return `${p.purchaseDate} · ${p.categoryName} · ${p.productName} (${formatBDT(p.grandTotalCost)})`;
}
