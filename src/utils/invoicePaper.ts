import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import type { Invoice } from '../types/business';
import { formatBDT } from './money';
import { ensurePrintFontsLoaded, waitForImagesLoaded } from './typography';

export type InvoicePaperPresetId = 'a4' | 'a5' | 'thermal80' | 'thermal58' | 'custom';
export type InvoiceOrientation = 'portrait' | 'landscape';

export interface InvoicePaperConfig {
  presetId: InvoicePaperPresetId;
  widthMm: number;
  heightMm: number;
  orientation: InvoiceOrientation;
}

export interface InvoicePaperPreset {
  id: InvoicePaperPresetId;
  label: string;
  subLabel: string;
  widthMm: number;
  heightMm: number;
  isThermal: boolean;
  supportsOrientation: boolean;
}

export const INVOICE_PAPER_PRESETS: InvoicePaperPreset[] = [
  {
    id: 'a4',
    label: 'A4',
    subLabel: '210 × 297 mm',
    widthMm: 210,
    heightMm: 297,
    isThermal: false,
    supportsOrientation: true,
  },
  {
    id: 'a5',
    label: 'A5',
    subLabel: '148 × 210 mm',
    widthMm: 148,
    heightMm: 210,
    isThermal: false,
    supportsOrientation: true,
  },
  {
    id: 'thermal80',
    label: '80 mm',
    subLabel: 'Thermal Receipt',
    widthMm: 80,
    heightMm: 220,
    isThermal: true,
    supportsOrientation: false,
  },
  {
    id: 'thermal58',
    label: '58 mm',
    subLabel: 'Mini Thermal',
    widthMm: 58,
    heightMm: 200,
    isThermal: true,
    supportsOrientation: false,
  },
  {
    id: 'custom',
    label: 'Custom',
    subLabel: 'নিজের সাইজ',
    widthMm: 105,
    heightMm: 148,
    isThermal: false,
    supportsOrientation: true,
  },
];

export const DEFAULT_INVOICE_PAPER_CONFIG: InvoicePaperConfig = {
  presetId: 'a4',
  widthMm: 210,
  heightMm: 297,
  orientation: 'portrait',
};

export function isThermalPaperConfig(config: InvoicePaperConfig): boolean {
  if (config.presetId === 'thermal80' || config.presetId === 'thermal58') return true;
  if (config.presetId === 'custom' && config.widthMm <= 100) return true;
  return false;
}

export function getEffectiveInvoicePaperSize(config: InvoicePaperConfig): {
  wMm: number;
  hMm: number;
  isThermal: boolean;
  orientation: InvoiceOrientation;
} {
  const isThermal = isThermalPaperConfig(config);
  const rawW = Math.max(40, Math.min(420, Number(config.widthMm) || 210));
  const rawH = Math.max(60, Math.min(600, Number(config.heightMm) || 297));
  if (isThermal) {
    return { wMm: Math.min(rawW, 100), hMm: rawH, isThermal: true, orientation: 'portrait' };
  }
  if (config.orientation === 'landscape' && rawW < rawH) {
    return { wMm: rawH, hMm: rawW, isThermal: false, orientation: 'landscape' };
  }
  if (config.orientation === 'portrait' && rawW > rawH) {
    return { wMm: rawH, hMm: rawW, isThermal: false, orientation: 'portrait' };
  }
  return { wMm: rawW, hMm: rawH, isThermal: false, orientation: config.orientation };
}

export function getInvoicePdfFilename(invoiceNumber: string, config: InvoicePaperConfig): string {
  const cleanInv = (invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9\-_]/g, '-');
  const tag =
    config.presetId === 'a4'
      ? 'A4'
      : config.presetId === 'a5'
        ? 'A5'
        : config.presetId === 'thermal80'
          ? '80mm'
          : config.presetId === 'thermal58'
            ? '58mm'
            : `${Math.round(config.widthMm)}x${Math.round(config.heightMm)}mm`;
  return `${cleanInv}-${tag}.pdf`;
}

/**
 * Generates a PDF Blob sized precisely to A4, A5, 80mm roll, 58mm roll, or Custom W×H mm.
 * Uses html2canvas-pro so Bengali + English Unicode fonts always render identically.
 */
export async function generateSizedInvoicePdfBlob(
  element: HTMLElement,
  config: InvoicePaperConfig
): Promise<Blob> {
  await ensurePrintFontsLoaded();

  const { wMm, hMm, isThermal, orientation } = getEffectiveInvoicePaperSize(config);
  const captureWidth = element.scrollWidth || (isThermal ? (wMm <= 62 ? 290 : 380) : 794);
  const canvas = await html2canvas(element, {
    scale: isThermal ? 3 : 2.2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: '#ffffff',
    logging: false,
    windowWidth: captureWidth,
  });

  if (isThermal) {
    // Continuous roll receipt PDF height matches actual rendered content height
    const marginMm = 1.5;
    const usableW = Math.max(20, wMm - marginMm * 2);
    const pxPerMm = canvas.width / usableW;
    const totalHeightMm = Math.max(60, Math.ceil(canvas.height / pxPerMm + marginMm * 2));
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [wMm, totalHeightMm],
      compress: true,
    });
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', marginMm, marginMm, usableW, canvas.height / pxPerMm, undefined, 'FAST');
    return pdf.output('blob');
  }

  const marginMm = config.presetId === 'a5' ? 4 : 6;
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format:
      config.presetId === 'a4'
        ? 'a4'
        : config.presetId === 'a5'
          ? 'a5'
          : [wMm, hMm],
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const usableHeightMm = pageHeightMm - marginMm * 2;

  const imgWidthPx = canvas.width;
  const imgHeightPx = canvas.height;
  const pxPerMm = imgWidthPx / usableWidthMm;
  const pageHeightPx = Math.floor(usableHeightMm * pxPerMm);

  if (imgHeightPx <= pageHeightPx) {
    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    pdf.addImage(imgData, 'JPEG', marginMm, marginMm, usableWidthMm, imgHeightPx / pxPerMm, undefined, 'FAST');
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

/**
 * Prints the rendered invoice element sized precisely to A4, A5, 80mm, 58mm, or Custom size
 * using a hidden iframe (NO window.open). Rasterizes via html2canvas-pro so Bengali fonts
 * always print crisply even on thermal printers or OSes without local Bengali fonts.
 */
export async function printSizedInvoiceElement(
  element: HTMLElement,
  config: InvoicePaperConfig,
  title: string
): Promise<void> {
  await ensurePrintFontsLoaded();

  const { wMm, hMm, isThermal } = getEffectiveInvoicePaperSize(config);
  const captureWidth = element.scrollWidth || (isThermal ? (wMm <= 62 ? 290 : 380) : 794);
  const canvas = await html2canvas(element, {
    scale: isThermal ? 3 : 2.2,
    useCORS: true,
    allowTaint: false,
    backgroundColor: '#ffffff',
    logging: false,
    windowWidth: captureWidth,
  });

  const marginMm = isThermal ? 1.5 : config.presetId === 'a5' ? 4 : 6;
  const usableW = Math.max(20, wMm - marginMm * 2);
  const pxPerMm = canvas.width / usableW;
  const computedThermalH = Math.max(60, Math.ceil(canvas.height / pxPerMm + marginMm * 2));
  const pageH = isThermal ? computedThermalH : hMm;

  const imgSrc = canvas.toDataURL('image/png');
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, '&lt;')}</title>
  <style>
    @page {
      size: ${wMm}mm ${pageH}mm;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${wMm}mm;
      background: #ffffff;
    }
    .sheet {
      width: ${wMm}mm;
      padding: ${marginMm}mm;
    }
    .sheet img {
      width: 100%;
      height: auto;
      display: block;
    }
  </style>
</head>
<body>
  <div class="sheet"><img src="${imgSrc}" alt="Invoice" /></div>
</body>
</html>`;

  const existing = document.getElementById('bapari-smart-invoice-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'bapari-smart-invoice-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const docObj = iframe.contentDocument || iframe.contentWindow?.document;
  if (!docObj || !iframe.contentWindow) {
    iframe.remove();
    throw new Error('প্রিন্ট ডায়ালগ খোলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }
  docObj.open();
  docObj.write(html);
  docObj.close();

  await waitForImagesLoaded(docObj);

  await new Promise<void>((resolve) => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          iframe.remove();
          resolve();
        }, 1200);
      }
    }, 150);
  });
}

// ---------------------------------------------------------------------------
// WhatsApp & Messenger Official Share Helpers
// ---------------------------------------------------------------------------

const BN_TO_EN_DIGITS: Record<string, string> = {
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

/**
 * Formats Bangladeshi mobile numbers to E.164 digits without '+' (e.g. '8801712345678')
 * for official `wa.me` links. Returns null if phone is missing or invalid.
 * NOTE: Does NOT verify whether the number actually has a WhatsApp account.
 */
export function formatBangladeshWhatsAppPhone(rawPhone: string | undefined | null): string | null {
  if (!rawPhone) return null;
  const ascii = rawPhone.replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] ?? d);
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return null;

  if (/^8801[3-9]\d{8}$/.test(digits)) return digits;
  if (/^01[3-9]\d{8}$/.test(digits)) return `88${digits}`;
  if (/^1[3-9]\d{8}$/.test(digits)) return `880${digits}`;
  if (/^\d{10,15}$/.test(digits)) return digits; // Non-BD international fallback
  return null;
}

export function buildInvoiceShareMessage(
  invoice: Pick<Invoice, 'invoiceNumber' | 'customerName' | 'grandTotal' | 'dueAmount' | 'status'>,
  shopName: string,
  shareUrl?: string
): string {
  const lines = [
    `আসসালামু আলাইকুম ${invoice.customerName},`,
    `${shopName || 'BAPARI SHOP'} থেকে কেনাকাটার জন্য ধন্যবাদ!`,
    '',
    `ইনভয়েস নং: ${invoice.invoiceNumber}`,
    `মোট বিল: ${formatBDT(invoice.grandTotal)}`,
  ];
  if (invoice.status === 'cancelled') {
    lines.push('স্ট্যাটাস: বাতিলকৃত (CANCELLED)');
  } else if (invoice.dueAmount > 0) {
    lines.push(`বকেয়া: ${formatBDT(invoice.dueAmount)}`);
  } else {
    lines.push('স্ট্যাটাস: পরিশোধিত (PAID)');
  }
  if (shareUrl) {
    lines.push('', `অনলাইন ইনভয়েস লিংক: ${shareUrl}`);
  }
  return lines.join('\n');
}

export function buildWhatsAppInvoiceUrl(
  formattedPhone: string | null,
  message: string
): string {
  const encoded = encodeURIComponent(message);
  if (formattedPhone) {
    return `https://wa.me/${formattedPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function buildMessengerShareUrl(shareUrl: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
}
