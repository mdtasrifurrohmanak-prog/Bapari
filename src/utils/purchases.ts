import type { PurchaseDocType, PurchaseRecord } from '../types/business';
import { roundMoney, toPaisa, fromPaisa } from './money';

export const DEFAULT_PURCHASE_CATEGORIES = ['জুতা', 'পাঞ্জাবি', 'থ্রি পিস', 'অন্যান্য'] as const;

export const ALLOWED_PURCHASE_DOC_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedPurchaseDocMime = (typeof ALLOWED_PURCHASE_DOC_MIMES)[number];

export const PURCHASE_DOC_TYPE_META: Record<
  PurchaseDocType,
  { id: PurchaseDocType; labelBn: string; badgeClass: string }
> = {
  cash_memo: {
    id: 'cash_memo',
    labelBn: 'ক্যাশ মেমো',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  parcel_receipt: {
    id: 'parcel_receipt',
    labelBn: 'পার্সেল রসিদ',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  courier_receipt: {
    id: 'courier_receipt',
    labelBn: 'কুরিয়ার রসিদ',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  other: {
    id: 'other',
    labelBn: 'অন্যান্য ডকুমেন্ট',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const PURCHASE_DOC_TYPES_LIST: PurchaseDocType[] = [
  'cash_memo',
  'parcel_receipt',
  'courier_receipt',
  'other',
];

// Spark Free Plan safe chunking (Firestore doc limit is 1 MiB)
export const MAX_PURCHASE_PDF_BYTES = 3 * 1024 * 1024; // 3 MB
export const MAX_PURCHASE_IMAGE_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB raw before compression
export const BASE64_CHUNK_SIZE = 480_000; // < 550 KB UTF-8 bytes per Firestore doc
export const MAX_CHUNKS_PER_DOC = 10;

export function sliceUtf8Bytes(input: string, maxBytes: number): string {
  const safe = String(input ?? '');
  if (!safe || maxBytes <= 0) return '';
  const encoder = new TextEncoder();
  if (encoder.encode(safe).length <= maxBytes) return safe;
  let used = 0;
  let result = '';
  for (const ch of safe) {
    const len = encoder.encode(ch).length;
    if (used + len > maxBytes) break;
    result += ch;
    used += len;
  }
  return result;
}

export function sanitizePurchaseFileName(name: string): string {
  const trimmed = String(name || 'document').trim();
  const safe = trimmed.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  return sliceUtf8Bytes(safe || 'document', 180);
}

export function normalizeNonNegativeNumber(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return roundMoney(num);
}

export function computePurchaseTotals(input: {
  quantity: number;
  productCost: number;
  parcelCost: number;
  transportCost: number;
  foodCost: number;
  otherCost: number;
}): {
  quantity: number;
  productCost: number;
  parcelCost: number;
  transportCost: number;
  foodCost: number;
  otherCost: number;
  otherExpensesTotal: number;
  totalCost: number;
  costPerPiece: number;
} {
  const qtyRaw = Number(input.quantity);
  const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.floor(qtyRaw) : 0;

  const productCostPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(input.productCost)));
  const parcelCostPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(input.parcelCost)));
  const transportCostPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(input.transportCost)));
  const foodCostPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(input.foodCost)));
  const otherCostPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(input.otherCost)));

  const otherExpensesPaisa = parcelCostPaisa + transportCostPaisa + foodCostPaisa + otherCostPaisa;
  const totalCostPaisa = productCostPaisa + otherExpensesPaisa;

  const totalCost = fromPaisa(totalCostPaisa);
  const costPerPiece = quantity > 0 ? roundMoney(totalCost / quantity) : 0;

  return {
    quantity,
    productCost: fromPaisa(productCostPaisa),
    parcelCost: fromPaisa(parcelCostPaisa),
    transportCost: fromPaisa(transportCostPaisa),
    foodCost: fromPaisa(foodCostPaisa),
    otherCost: fromPaisa(otherCostPaisa),
    otherExpensesTotal: fromPaisa(otherExpensesPaisa),
    totalCost,
    costPerPiece,
  };
}

export interface MultiProductLineInput {
  productId?: string;
  quantity: number;
  unitCost: number;
}

export function computeMultiProductLineTotal(quantity: number, unitCost: number): number {
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  const unit = normalizeNonNegativeNumber(unitCost);
  return fromPaisa(Math.round(qty * toPaisa(unit)));
}

export function computeMultiProductBatchTotals(
  items: MultiProductLineInput[],
  expenses: {
    parcelCost?: number;
    transportCost?: number;
    foodCost?: number;
    otherCost?: number;
  }
): {
  productTypeCount: number;
  quantity: number;
  productCost: number;
  parcelCost: number;
  transportCost: number;
  foodCost: number;
  otherCost: number;
  otherExpensesTotal: number;
  totalCost: number;
  costPerPiece: number;
} {
  let totalQty = 0;
  let productCostPaisa = 0;
  let productTypeCount = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
    if (qty <= 0) continue;
    productTypeCount += 1;
    totalQty += qty;
    const unitPaisa = Math.max(0, toPaisa(normalizeNonNegativeNumber(item.unitCost)));
    productCostPaisa += qty * unitPaisa;
  }

  const base = computePurchaseTotals({
    quantity: totalQty,
    productCost: fromPaisa(productCostPaisa),
    parcelCost: expenses.parcelCost || 0,
    transportCost: expenses.transportCost || 0,
    foodCost: expenses.foodCost || 0,
    otherCost: expenses.otherCost || 0,
  });

  return {
    productTypeCount,
    ...base,
  };
}

export function aggregateStockDeltasByProductId(
  items: Array<{ productId?: string; quantity: number; productName?: string; productCode?: string; mainCategory?: string }>
): Array<{
  productId: string;
  quantityDelta: number;
  productName: string;
  productCode: string;
  mainCategory: string;
}> {
  const map = new Map<
    string,
    {
      productId: string;
      quantityDelta: number;
      productName: string;
      productCode: string;
      mainCategory: string;
    }
  >();

  for (const it of items) {
    const pid = (it.productId || '').trim();
    if (!pid) continue;
    const qty = Math.max(0, Math.floor(Number(it.quantity) || 0));
    if (qty <= 0) continue;
    const existing = map.get(pid);
    if (existing) {
      existing.quantityDelta += qty;
    } else {
      map.set(pid, {
        productId: pid,
        quantityDelta: qty,
        productName: (it.productName || '').trim(),
        productCode: (it.productCode || '').trim(),
        mainCategory: (it.mainCategory || '').trim(),
      });
    }
  }

  return Array.from(map.values());
}

export function computePurchaseSummary(
  purchases: PurchaseRecord[],
  todayDateStr: string
): {
  todayTotal: number;
  monthTotal: number;
  grandTotal: number;
  totalPieces: number;
  count: number;
} {
  const monthPrefix = todayDateStr.slice(0, 7);
  let todayPaisa = 0;
  let monthPaisa = 0;
  let grandPaisa = 0;
  let totalPieces = 0;

  for (const p of purchases) {
    const costPaisa = Math.max(0, toPaisa(Number(p.totalCost) || 0));
    grandPaisa += costPaisa;
    totalPieces += Math.max(0, Math.floor(Number(p.quantity) || 0));
    if (p.purchaseDate === todayDateStr) {
      todayPaisa += costPaisa;
    }
    if (typeof p.purchaseDate === 'string' && p.purchaseDate.startsWith(monthPrefix)) {
      monthPaisa += costPaisa;
    }
  }

  return {
    todayTotal: fromPaisa(todayPaisa),
    monthTotal: fromPaisa(monthPaisa),
    grandTotal: fromPaisa(grandPaisa),
    totalPieces,
    count: purchases.length,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectAllowedMimeType(file: File): AllowedPurchaseDocMime | null {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  if (mime === 'application/pdf') return 'application/pdf';

  // Fallback by file extension for mobile browsers that omit file.type
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'pdf') return 'application/pdf';
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
    img.src = src;
  });
}

async function compressReceiptImage(file: File): Promise<{
  base64: string;
  mimeType: 'image/jpeg';
  fileSize: number;
}> {
  if (file.size > MAX_PURCHASE_IMAGE_INPUT_BYTES) {
    throw new Error('ছবির সাইজ অনেক বড় (সর্বোচ্চ ১২ MB গ্রহণযোগ্য)।');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const maxDimension = 1800;
    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ছবি প্রসেস করা সম্ভব হয়নি।');

    // Fill white background so transparent PNG memos stay clearly readable
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Step down quality until comfortably small for Spark Firestore quota
    const qualities = [0.84, 0.72, 0.6];
    let bestDataUrl = '';
    for (const q of qualities) {
      bestDataUrl = canvas.toDataURL('image/jpeg', q);
      const base64Part = bestDataUrl.split(',')[1] || '';
      const approxBytes = Math.floor((base64Part.length * 3) / 4);
      if (approxBytes <= 900_000) {
        return {
          base64: base64Part,
          mimeType: 'image/jpeg',
          fileSize: approxBytes,
        };
      }
    }

    const base64Part = bestDataUrl.split(',')[1] || '';
    const approxBytes = Math.floor((base64Part.length * 3) / 4);
    if (base64Part.length > BASE64_CHUNK_SIZE * MAX_CHUNKS_PER_DOC) {
      throw new Error('ছবিটি কমপ্রেস করার পরও অনেক বড়। অনুগ্রহ করে ছোট ছবি দিন।');
    }
    return {
      base64: base64Part,
      mimeType: 'image/jpeg',
      fileSize: approxBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function preparePurchaseDocumentFile(file: File): Promise<{
  safeFileName: string;
  mimeType: AllowedPurchaseDocMime;
  fileSize: number;
  chunks: string[];
}> {
  const mimeType = detectAllowedMimeType(file);
  if (!mimeType) {
    throw new Error('শুধুমাত্র JPEG, PNG, WebP ছবি অথবা PDF ফাইল আপলোড করা যাবে।');
  }

  let base64 = '';
  let finalMime: AllowedPurchaseDocMime = mimeType;
  let finalSize = file.size;

  if (mimeType === 'application/pdf') {
    if (file.size <= 0) {
      throw new Error('ফাইলটি খালি।');
    }
    if (file.size > MAX_PURCHASE_PDF_BYTES) {
      throw new Error('PDF ফাইলের সাইজ সর্বোচ্চ ৩ MB হতে পারবে (ফ্রি প্ল্যানের সীমার মধ্যে)।');
    }
    const buffer = await file.arrayBuffer();
    base64 = arrayBufferToBase64(buffer);
    finalSize = file.size;
  } else {
    const compressed = await compressReceiptImage(file);
    base64 = compressed.base64;
    finalMime = compressed.mimeType;
    finalSize = compressed.fileSize;
  }

  if (!base64) {
    throw new Error('ফাইলটি প্রস্তুত করা যায়নি।');
  }

  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += BASE64_CHUNK_SIZE) {
    chunks.push(base64.slice(i, i + BASE64_CHUNK_SIZE));
  }

  if (chunks.length === 0 || chunks.length > MAX_CHUNKS_PER_DOC) {
    throw new Error('ফাইলটি নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছোট ফাইল আপলোড করুন।');
  }

  return {
    safeFileName: sanitizePurchaseFileName(file.name),
    mimeType: finalMime,
    fileSize: finalSize,
    chunks,
  };
}

export function reassembleChunksToBlob(chunks: string[], mimeType: string): Blob {
  const combined = chunks.join('');
  const bytes = base64ToUint8Array(combined);
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mimeType || 'application/octet-stream',
  });
}
