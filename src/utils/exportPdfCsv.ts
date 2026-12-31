import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import type { CustomerWithStats, Invoice } from '../types/business';
import { PAYMENT_METHOD_META } from './money';
import { getDhakaDateString } from './dhakaTime';
import { ensurePrintFontsLoaded } from './typography';

export async function generateElementPdfBlob(element: HTMLElement): Promise<Blob> {
  await ensurePrintFontsLoaded();

  const canvas = await html2canvas(element, {
    scale: 2.2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: '#ffffff',
    logging: false,
    windowWidth: element.scrollWidth || 794,
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const marginMm = 6;
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const usableHeightMm = pageHeightMm - marginMm * 2;

  const imgWidthPx = canvas.width;
  const imgHeightPx = canvas.height;
  const pxPerMm = imgWidthPx / usableWidthMm;
  const pageHeightPx = Math.floor(usableHeightMm * pxPerMm);

  if (imgHeightPx <= pageHeightPx) {
    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const renderedHeightMm = imgHeightPx / pxPerMm;
    pdf.addImage(imgData, 'JPEG', marginMm, marginMm, usableWidthMm, renderedHeightMm, undefined, 'FAST');
  } else {
    let offsetY = 0;
    let pageIndex = 0;
    while (offsetY < imgHeightPx) {
      const sliceHeight = Math.min(pageHeightPx, imgHeightPx - offsetY);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = imgWidthPx;
      sliceCanvas.height = sliceHeight;
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(canvas, 0, offsetY, imgWidthPx, sliceHeight, 0, 0, imgWidthPx, sliceHeight);
      }
      const sliceData = sliceCanvas.toDataURL('image/jpeg', 0.95);
      if (pageIndex > 0) pdf.addPage();
      pdf.addImage(sliceData, 'JPEG', marginMm, marginMm, usableWidthMm, sliceHeight / pxPerMm, undefined, 'FAST');
      offsetY += sliceHeight;
      pageIndex += 1;
    }
  }

  return pdf.output('blob');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Delayed revoke for iOS Safari compatibility
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

export async function sharePdfBlob(
  blob: Blob,
  filename: string,
  title: string,
  text: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = new File([blob], filename, { type: 'application/pdf' });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
      share?: (data?: ShareData) => Promise<void>;
    };

    if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      await nav.share({
        files: [file],
        title,
        text,
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    // Fall back to download on share failure
  }

  downloadBlob(blob, filename);
  return 'downloaded';
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(rows: Array<Array<string | number | undefined | null>>, filename: string): void {
  const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename);
}

export function exportInvoicesCsv(invoices: Invoice[], filenamePrefix = 'bapari-shoes-invoices'): void {
  const header = [
    'ইনভয়েস নম্বর',
    'তারিখ',
    'সময়',
    'ধরন',
    'কাস্টমারের নাম',
    'মোবাইল',
    'মোট (Subtotal)',
    'ডিসকাউন্ট',
    'সর্বমোট (Grand Total)',
    'পরিশোধিত',
    'বকেয়া',
    'স্ট্যাটাস',
    'পেমেন্ট মাধ্যমসমূহ',
  ];

  const rows = invoices.map((inv) => {
    const methodsSummary = inv.payments
      .map((p) => `${PAYMENT_METHOD_META[p.method].shortLabel}: ৳${p.amount} (${p.paymentDate})`)
      .join(' | ');
    const statusBn =
      inv.status === 'paid'
        ? 'PAID'
        : inv.status === 'partial'
        ? 'PARTIAL PAID'
        : inv.status === 'unpaid'
        ? 'UNPAID'
        : 'CANCELLED';
    return [
      inv.invoiceNumber,
      inv.invoiceDate,
      inv.invoiceTime,
      inv.invoiceType === 'simple' ? 'সাধারণ' : 'পণ্যভিত্তিক',
      inv.customerName,
      inv.customerPhone,
      inv.subtotal,
      inv.discount,
      inv.grandTotal,
      inv.totalPaid,
      inv.dueAmount,
      statusBn,
      methodsSummary,
    ];
  });

  downloadCsvFile([header, ...rows], `${filenamePrefix}-${getDhakaDateString()}.csv`);
}

export function exportCustomersCsv(customers: CustomerWithStats[]): void {
  const header = ['কাস্টমারের নাম', 'মোবাইল নম্বর', 'মোট ইনভয়েস', 'মোট ক্রয় (৳)', 'মোট পরিশোধ (৳)', 'বকেয়া (৳)', 'সর্বশেষ কেনাকাটা'];
  const rows = customers.map((c) => [
    c.name,
    c.phone,
    c.invoiceCount,
    c.totalPurchases,
    c.totalPaid,
    c.outstandingDue,
    c.lastInvoiceDate ?? '',
  ]);
  downloadCsvFile([header, ...rows], `bapari-shoes-customers-${getDhakaDateString()}.csv`);
}

export function exportProfitLedgerCsv(
  entries: import('../types/business').SalesProfitLedgerEntry[],
  filenamePrefix = 'bapari-shoes-profit-ledger'
): void {
  const header = [
    'তারিখ',
    'সময়',
    'ইনভয়েস নম্বর',
    'কাস্টমারের নাম',
    'মোবাইল',
    'পণ্য কোড',
    'পণ্যের নাম',
    'পরিমাণ',
    'একক ক্রয়মূল্য (৳)',
    'চূড়ান্ত একক বিক্রয়মূল্য (৳)',
    'একক লাভ/ক্ষতি (৳)',
    'মোট ক্রয়মূল্য (৳)',
    'মোট বিক্রয় (৳)',
    'মোট লাভ/লোকসান (৳)',
    'ডিসকাউন্ট (৳)',
    'বিক্রয়কারী',
    'স্ট্যাটাস',
  ];
  const rows = entries.map((e) => {
    const unitProfit =
      e.unitProfit !== undefined
        ? e.unitProfit
        : Number((e.finalSellingPricePerUnit - e.purchaseCostPerUnit).toFixed(2));
    return [
      e.saleDate,
      e.saleTime,
      e.invoiceNumber,
      e.customerName,
      e.customerPhone,
      e.productCode,
      e.productName,
      e.quantity,
      e.purchaseCostPerUnit,
      e.finalSellingPricePerUnit,
      unitProfit,
      e.totalPurchaseCost,
      e.totalSellingAmount,
      e.grossProfit,
      e.invoiceDiscount,
      e.soldByName,
      e.status === 'active' ? 'সক্রিয়' : 'বাতিল',
    ];
  });
  downloadCsvFile([header, ...rows], `${filenamePrefix}-${getDhakaDateString()}.csv`);
}

