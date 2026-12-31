import JsBarcode from 'jsbarcode';
import type { BusinessSettings, Product } from '../types/business';
import { formatBDT, parsePositivePrice } from './money';
import {
  ensurePrintFontsLoaded,
  FONT_FAMILY_DISPLAY,
  FONT_FAMILY_MONO,
  FONT_FAMILY_SANS,
  waitForImagesLoaded,
} from './typography';

export type BarcodeLabelPresetId = '40x20' | '50x30' | '60x40' | 'custom';
export type BarcodeOrientation = 'landscape' | 'portrait';

export interface BarcodePrintConfig {
  presetId: BarcodeLabelPresetId;
  widthMm: number;
  heightMm: number;
  orientation: BarcodeOrientation;
  marginMm: number;
  showLogo: boolean;
  showShopName: boolean;
  showProductName: boolean;
  showSellingPrice: boolean;
  showSkuText: boolean;
}

export interface BarcodeLabelPreset {
  id: BarcodeLabelPresetId;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const BARCODE_LABEL_PRESETS: BarcodeLabelPreset[] = [
  { id: '40x20', label: '40 × 20 mm', widthMm: 40, heightMm: 20 },
  { id: '50x30', label: '50 × 30 mm', widthMm: 50, heightMm: 30 },
  { id: '60x40', label: '60 × 40 mm', widthMm: 60, heightMm: 40 },
  { id: 'custom', label: 'কাস্টম সাইজ', widthMm: 50, heightMm: 30 },
];

export const DEFAULT_BARCODE_PRINT_CONFIG: BarcodePrintConfig = {
  presetId: '50x30',
  widthMm: 50,
  heightMm: 30,
  orientation: 'landscape',
  marginMm: 1.5,
  showLogo: true,
  showShopName: true,
  showProductName: true,
  showSellingPrice: true,
  showSkuText: true,
};

/** Resolve effective width/height in mm considering orientation */
export function getEffectiveLabelSize(config: BarcodePrintConfig): { wMm: number; hMm: number } {
  const rawW = Math.max(20, Math.min(200, Number(config.widthMm) || 50));
  const rawH = Math.max(15, Math.min(200, Number(config.heightMm) || 30));
  if (config.orientation === 'portrait' && rawW > rawH) {
    return { wMm: rawH, hMm: rawW };
  }
  if (config.orientation === 'landscape' && rawH > rawW) {
    return { wMm: rawH, hMm: rawW };
  }
  return { wMm: rawW, hMm: rawH };
}

/** Sanitize barcode payload to safe printable ASCII for Code 128 */
export function sanitizeBarcodeInput(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-_/.]/g, '')
    .slice(0, 64);
}

/**
 * Returns the canonical Code 128 barcode value for a product.
 * CRITICAL: Barcode ONLY encodes Unique SKU / ID — NEVER encodes product price!
 */
export function getProductBarcodeValue(product: Pick<Product, 'code' | 'barcodeValue'>): string {
  const custom = typeof product.barcodeValue === 'string' ? sanitizeBarcodeInput(product.barcodeValue) : '';
  if (custom) return custom;
  const fromCode = sanitizeBarcodeInput(product.code || '');
  return fromCode || 'BAPARI-000';
}

/**
 * Generates a fresh unique Code 128 barcode value tied to the product SKU prefix.
 * Guaranteed unique among `existingProducts`.
 */
export function generateUniqueBarcodeValue(
  product: Pick<Product, 'id' | 'code' | 'barcodeValue'>,
  existingProducts: Array<Pick<Product, 'id' | 'code' | 'barcodeValue'>>
): string {
  const used = new Set<string>();
  for (const p of existingProducts) {
    if (p.id === product.id) continue;
    used.add(sanitizeBarcodeInput(p.code));
    if (p.barcodeValue) used.add(sanitizeBarcodeInput(p.barcodeValue));
  }
  const base = sanitizeBarcodeInput(product.code || 'BAP').slice(0, 20) || 'BAP';
  for (let i = 0; i < 40; i++) {
    const suffix = String(Math.floor(100 + Math.random() * 900));
    const candidate = `${base}-${suffix}`.slice(0, 64);
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36).toUpperCase().slice(-5)}`.slice(0, 64);
}

/**
 * Matches a barcode scanner input (USB/Bluetooth HID or manual entry) against live Firestore products.
 * Matches `barcodeValue` first, then `code` (SKU), case-insensitively.
 */
export function matchProductByBarcodeOrSku(
  products: Product[],
  rawScanned: string
): Product | undefined {
  const cleaned = rawScanned.trim().toUpperCase();
  if (!cleaned) return undefined;
  const sanitized = sanitizeBarcodeInput(cleaned);

  // 1. Exact barcodeValue match
  const byBarcode = products.find(
    (p) =>
      p.active &&
      p.barcodeValue &&
      (p.barcodeValue.trim().toUpperCase() === cleaned ||
        sanitizeBarcodeInput(p.barcodeValue) === sanitized)
  );
  if (byBarcode) return byBarcode;

  // 2. Exact SKU/code match
  const byCode = products.find(
    (p) =>
      p.active &&
      (p.code.trim().toUpperCase() === cleaned ||
        sanitizeBarcodeInput(p.code) === sanitized)
  );
  if (byCode) return byCode;

  // 3. Fallback: match inactive products only if explicitly desired — here return undefined
  return undefined;
}

/** Generate a crisp Code 128 SVG markup string (pure black bars on white quiet zone). */
export function generateCode128SvgString(
  barcodeValue: string,
  options?: { height?: number; lineColor?: string; width?: number; margin?: number }
): string {
  const value = sanitizeBarcodeInput(barcodeValue) || 'BAPARI-000';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, value, {
    format: 'CODE128',
    displayValue: false,
    lineColor: options?.lineColor ?? '#000000',
    background: '#FFFFFF',
    width: options?.width ?? 2,
    height: options?.height ?? 56,
    margin: options?.margin ?? 6,
  });
  return new XMLSerializer().serializeToString(svg);
}

/** Download pure Code 128 SVG file */
export function downloadBarcodeSvg(product: Product): void {
  const codeVal = getProductBarcodeValue(product);
  const svgStr = generateCode128SvgString(codeVal, { height: 70, width: 2.2, margin: 10 });
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `barcode-${codeVal}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Renders a thermal-printer-ready high-DPI PNG label canvas.
 * STRICT DESIGN RULES:
 * - Logo & Shop Name sit ABOVE the barcode (NEVER overlapping the black bars).
 * - Purchase Price / Cost Price is NEVER rendered anywhere on the label.
 */
export async function renderBarcodeLabelDataUrl(
  product: Product,
  settings: Pick<BusinessSettings, 'shopName' | 'logoDataUrl'>,
  config: BarcodePrintConfig,
  dpi = 300
): Promise<string> {
  const { wMm, hMm } = getEffectiveLabelSize(config);
  const pxPerMm = dpi / 25.4;
  const W = Math.round(wMm * pxPerMm);
  const H = Math.round(hMm * pxPerMm);
  const pad = Math.max(4, Math.round(config.marginMm * pxPerMm));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস তৈরি করা যায়নি।');

  // Wait for website fonts (Abril Fatface, Hind Siliguri, Noto Sans Bengali, Plus Jakarta Sans, JetBrains Mono)
  await ensurePrintFontsLoaded();

  // Crisp pure white label background for reliable scanning
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  const innerW = W - pad * 2;
  let y = pad;

  // 1. Header zone (Logo + Shop Name) — strictly ABOVE barcode
  const hasHeader = config.showLogo || config.showShopName;
  if (hasHeader) {
    const headerH = Math.round(H * 0.19);
    const shopLabel = (settings.shopName || 'BAPARI SHOP').trim();
    const fontSize = Math.max(12, Math.min(headerH * 0.68, Math.round(W * 0.068)));
    ctx.font = `400 ${fontSize}px ${FONT_FAMILY_DISPLAY}`;
    ctx.fillStyle = '#071A12';
    ctx.textBaseline = 'middle';

    let logoImg: HTMLImageElement | null = null;
    if (config.showLogo && settings.logoDataUrl) {
      try {
        logoImg = await loadImageElement(settings.logoDataUrl);
      } catch {
        logoImg = null;
      }
    }

    const logoSize = logoImg ? Math.round(headerH * 0.86) : 0;
    const gap = logoImg && config.showShopName ? Math.round(pxPerMm * 1.1) : 0;
    const textWidth = config.showShopName ? ctx.measureText(shopLabel).width : 0;
    const totalHeaderW = Math.min(innerW, logoSize + gap + textWidth);
    let x = Math.round((W - totalHeaderW) / 2);
    const midY = y + Math.round(headerH / 2);

    if (logoImg) {
      ctx.drawImage(logoImg, x, Math.round(midY - logoSize / 2), logoSize, logoSize);
      x += logoSize + gap;
    }
    if (config.showShopName) {
      ctx.textAlign = 'left';
      ctx.fillText(truncateText(ctx, shopLabel, innerW - logoSize - gap), x, midY);
    }
    y += headerH + Math.round(pxPerMm * 0.5);
  }

  // 2. Product Name + Selling Price (NEVER Purchase Price)
  const sellingPriceVal = parsePositivePrice(product.sellingPrice);
  const showPriceLine = config.showSellingPrice && sellingPriceVal !== undefined;
  if (config.showProductName) {
    const nameH = Math.round(H * 0.14);
    const fontSize = Math.max(10, Math.min(nameH * 0.72, Math.round(W * 0.052)));
    ctx.font = `600 ${fontSize}px ${FONT_FAMILY_SANS}`;
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, product.name, innerW), Math.round(W / 2), y + Math.round(nameH / 2));
    y += nameH;
  }

  // Reserve space for bottom SKU & Price row
  const skuH = config.showSkuText ? Math.round(H * 0.13) : 0;
  const priceH = showPriceLine ? Math.round(H * 0.13) : 0;
  const reservedBottom = skuH + priceH + Math.round(pxPerMm * 0.5);
  const barcodeZoneH = Math.max(Math.round(H * 0.34), H - y - pad - reservedBottom);

  // 3. Pure black-on-white Code 128 barcode (zero overlays!)
  const codeVal = getProductBarcodeValue(product);
  const bcCanvas = document.createElement('canvas');
  JsBarcode(bcCanvas, codeVal, {
    format: 'CODE128',
    displayValue: false,
    lineColor: '#000000',
    background: '#FFFFFF',
    width: Math.max(1.5, Math.min(4, innerW / 180)),
    height: Math.max(24, barcodeZoneH - 4),
    margin: 4,
  });

  // Fit barcode cleanly keeping crisp aspect ratio inside barcodeZoneH
  const drawW = Math.min(innerW, Math.round((bcCanvas.width / bcCanvas.height) * barcodeZoneH));
  const drawH = Math.round((bcCanvas.height / bcCanvas.width) * drawW);
  const finalW = drawH > barcodeZoneH ? Math.round((bcCanvas.width / bcCanvas.height) * barcodeZoneH) : drawW;
  const finalH = drawH > barcodeZoneH ? barcodeZoneH : drawH;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    bcCanvas,
    Math.round((W - finalW) / 2),
    y + Math.round((barcodeZoneH - finalH) / 2),
    finalW,
    finalH
  );
  ctx.imageSmoothingEnabled = true;
  y += barcodeZoneH;

  // 4. SKU text below barcode
  if (config.showSkuText) {
    const skuFontSize = Math.max(10, Math.min(skuH * 0.72, Math.round(W * 0.052)));
    ctx.font = `700 ${skuFontSize}px ${FONT_FAMILY_MONO}`;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, codeVal, innerW), Math.round(W / 2), y + Math.round(skuH / 2));
    y += skuH;
  }

  // 5. Selling Price only (NEVER Purchase Price)
  if (showPriceLine) {
    const priceFontSize = Math.max(11, Math.min(priceH * 0.78, Math.round(W * 0.06)));
    ctx.font = `700 ${priceFontSize}px ${FONT_FAMILY_SANS}`;
    ctx.fillStyle = '#071A12';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`MRP: ${formatBDT(sellingPriceVal!)}`, Math.round(W / 2), y + Math.round(priceH / 2));
  }

  return canvas.toDataURL('image/png');
}

export async function downloadBarcodeLabelPng(
  product: Product,
  settings: Pick<BusinessSettings, 'shopName' | 'logoDataUrl'>,
  config: BarcodePrintConfig
): Promise<void> {
  const dataUrl = await renderBarcodeLabelDataUrl(product, settings, config, 300);
  const codeVal = getProductBarcodeValue(product);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `label-${codeVal}-${config.widthMm}x${config.heightMm}mm.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Thermal & standard printer compatible printing via hidden iframe (NO window.open!).
 * Renders each label as a high-DPI PNG sized precisely to `wMm × hMm` with exact `@page`.
 */
export async function printBarcodeLabels(
  queue: Array<{ product: Product; quantity: number }>,
  settings: Pick<BusinessSettings, 'shopName' | 'logoDataUrl'>,
  config: BarcodePrintConfig
): Promise<void> {
  const validItems = queue.filter((q) => q.quantity > 0);
  if (validItems.length === 0) {
    throw new Error('প্রিন্ট করার জন্য কমপক্ষে একটি লেবেল নির্বাচন করুন।');
  }

  const { wMm, hMm } = getEffectiveLabelSize(config);
  const renderedImages: string[] = [];
  for (const item of validItems) {
    const labelUrl = await renderBarcodeLabelDataUrl(item.product, settings, config, 300);
    const qty = Math.min(200, Math.max(1, Math.floor(item.quantity)));
    for (let i = 0; i < qty; i++) {
      renderedImages.push(labelUrl);
    }
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Barcode Labels - ${wMm}x${hMm}mm</title>
  <style>
    @page {
      size: ${wMm}mm ${hMm}mm;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: #fff; }
    .label-page {
      width: ${wMm}mm;
      height: ${hMm}mm;
      display: flex;
      align-items: center;
      justify-content: center;
      page-break-after: always;
      break-after: page;
      overflow: hidden;
    }
    .label-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .label-page img {
      width: ${wMm}mm;
      height: ${hMm}mm;
      object-fit: contain;
      display: block;
    }
  </style>
</head>
<body>
  ${renderedImages.map((src) => `<div class="label-page"><img src="${src}" alt="Barcode Label" /></div>`).join('')}
</body>
</html>`;

  const existingFrame = document.getElementById('bapari-barcode-print-frame');
  if (existingFrame) existingFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'bapari-barcode-print-frame';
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

/** Optional crisp short beep sound on successful barcode scan (zero external files) */
export function playScanBeep(type: 'success' | 'error' = 'success'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type === 'success' ? 'sine' : 'square';
    osc.frequency.value = type === 'success' ? 1040 : 240;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (type === 'success' ? 0.09 : 0.22));
    window.setTimeout(() => {
      void ctx.close();
    }, 350);
  } catch {
    // Audio playback optional
  }
}
