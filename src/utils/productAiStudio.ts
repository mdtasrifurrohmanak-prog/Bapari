import { auth } from '../firebase/config';

export interface PhotoEditSettings {
  brightness: number; // -30..40
  contrast: number; // -20..40
  saturation: number; // -30..40
  warmth: number; // -25..25
  whiteLift: number; // 0..60 (brightens light neutral studio backgrounds)
  sharpen: number; // 0..50
  rotationDeg: 0 | 90 | 180 | 270;
  zoom: number; // 1.0..1.6
}

export const DEFAULT_PHOTO_EDIT: PhotoEditSettings = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  whiteLift: 0,
  sharpen: 0,
  rotationDeg: 0,
  zoom: 1,
};

export interface PhotoPreset {
  id: string;
  label: string;
  settings: Partial<PhotoEditSettings>;
}

export const PHOTO_PRESETS: PhotoPreset[] = [
  {
    id: 'original',
    label: 'আসল',
    settings: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      whiteLift: 0,
      sharpen: 0,
      zoom: 1,
    },
  },
  {
    id: 'ai_studio',
    label: 'AI স্টুডিও',
    settings: {
      brightness: 10,
      contrast: 14,
      saturation: 12,
      warmth: 3,
      whiteLift: 24,
      sharpen: 22,
    },
  },
  {
    id: 'white_bg',
    label: 'সাদা ব্যাকগ্রাউন্ড',
    settings: {
      brightness: 12,
      contrast: 16,
      saturation: 8,
      warmth: 0,
      whiteLift: 48,
      sharpen: 20,
    },
  },
  {
    id: 'showroom',
    label: 'উজ্জ্বল শোরুম',
    settings: {
      brightness: 18,
      contrast: 18,
      saturation: 18,
      warmth: 6,
      whiteLift: 18,
      sharpen: 26,
    },
  },
  {
    id: 'vivid',
    label: 'রঙ উজ্জ্বল',
    settings: {
      brightness: 6,
      contrast: 16,
      saturation: 28,
      warmth: 4,
      whiteLift: 12,
      sharpen: 24,
    },
  },
];

export interface AIProductAnalysisResult {
  name: string;
  category: string;
  color: string;
  size: string;
  codeSuffix: string;
  description: string;
  recommendedEdit: {
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
    whiteLift: number;
    sharpen: number;
    reasonBn: string;
  };
}

function clampByte(n: number): number {
  if (n < 0) return 0;
  if (n > 255) return 255;
  return n;
}

export function isDefaultPhotoEdit(s: PhotoEditSettings): boolean {
  return (
    s.brightness === 0 &&
    s.contrast === 0 &&
    s.saturation === 0 &&
    s.warmth === 0 &&
    s.whiteLift === 0 &&
    s.sharpen === 0 &&
    s.rotationDeg === 0 &&
    s.zoom <= 1.001
  );
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবি প্রসেস করার জন্য লোড করা যায়নি।'));
    img.src = src;
  });
}

export async function applyStudioPhotoEdits(
  sourceDataUrl: string,
  settings: PhotoEditSettings
): Promise<string> {
  if (!sourceDataUrl) return '';

  if (
    isDefaultPhotoEdit(settings) &&
    sourceDataUrl.startsWith('data:image/jpeg') &&
    sourceDataUrl.length <= 420000
  ) {
    return sourceDataUrl;
  }

  const img = await loadHtmlImage(sourceDataUrl);
  const rotatedSideways = settings.rotationDeg === 90 || settings.rotationDeg === 270;
  const rawW = rotatedSideways ? img.height : img.width;
  const rawH = rotatedSideways ? img.width : img.height;

  const maxDim = 480;
  let targetW = rawW;
  let targetH = rawH;
  if (targetW > maxDim || targetH > maxDim) {
    if (targetW > targetH) {
      targetH = Math.max(1, Math.round((targetH * maxDim) / targetW));
      targetW = maxDim;
    } else {
      targetW = Math.max(1, Math.round((targetW * maxDim) / targetH));
      targetH = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('স্টুডিও ক্যানভাস তৈরি করা যায়নি।');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  const zoom = Math.max(1, Math.min(1.6, settings.zoom));
  const drawW = rotatedSideways ? targetH : targetW;
  const drawH = rotatedSideways ? targetW : targetH;

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((settings.rotationDeg * Math.PI) / 180);
  ctx.scale(zoom, zoom);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const needsPixelPass =
    settings.brightness !== 0 ||
    settings.contrast !== 0 ||
    settings.saturation !== 0 ||
    settings.warmth !== 0 ||
    settings.whiteLift > 0 ||
    settings.sharpen > 0;

  if (needsPixelPass) {
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const data = imageData.data;

    const brightShift = settings.brightness * 2.1;
    const cVal = settings.contrast * 1.55;
    const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
    const satFactor = 1 + settings.saturation / 100;
    const warmthShift = settings.warmth * 1.25;
    const whiteStrength = Math.max(0, Math.min(1, settings.whiteLift / 60));

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      // Brightness + Contrast
      r = contrastFactor * (r + brightShift - 128) + 128;
      g = contrastFactor * (g + brightShift - 128) + 128;
      b = contrastFactor * (b + brightShift - 128) + 128;

      // Warmth
      if (warmthShift !== 0) {
        r += warmthShift;
        b -= warmthShift;
      }

      // Saturation
      if (satFactor !== 1) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = lum + (r - lum) * satFactor;
        g = lum + (g - lum) * satFactor;
        b = lum + (b - lum) * satFactor;
      }

      r = clampByte(r);
      g = clampByte(g);
      b = clampByte(b);

      // Studio White-Backdrop Lift (targets light neutral backdrop pixels)
      if (whiteStrength > 0) {
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        const chroma = maxC - minC;
        if (minC > 150 && chroma < 46) {
          const lightnessWeight = (minC - 150) / 105;
          const neutralityWeight = 1 - chroma / 46;
          const blend = Math.min(1, whiteStrength * lightnessWeight * neutralityWeight * 1.35);
          r = r + (255 - r) * blend;
          g = g + (255 - g) * blend;
          b = b + (255 - b) * blend;
        }
      }

      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
    }

    // Crisp unsharp convolution pass
    if (settings.sharpen > 0) {
      const copy = new Uint8ClampedArray(data);
      const amount = (settings.sharpen / 50) * 0.52;
      const rowStride = targetW * 4;

      for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
          const idx = y * rowStride + x * 4;
          for (let ch = 0; ch < 3; ch++) {
            const center = copy[idx + ch];
            const blur =
              (copy[idx - 4 + ch] +
                copy[idx + 4 + ch] +
                copy[idx - rowStride + ch] +
                copy[idx + rowStride + ch]) *
              0.25;
            data[idx + ch] = clampByte(center + (center - blur) * amount);
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }

  for (const quality of [0.82, 0.68, 0.55]) {
    const out = canvas.toDataURL('image/jpeg', quality);
    if (out.length <= 420000 || quality === 0.55) {
      return out;
    }
  }
  return canvas.toDataURL('image/jpeg', 0.68);
}

async function analyzeLocalStudioFallback(payload: {
  imageDataUrl?: string;
  hintText?: string;
  currentName?: string;
  currentCategory?: string;
  mainCategory?: string;
}): Promise<AIProductAnalysisResult> {
  const combined = `${payload.hintText || ''} ${payload.currentName || ''}`.toLowerCase();
  const mainCat = payload.mainCategory || 'shoes';

  let category =
    payload.currentCategory ||
    (mainCat === 'panjabi'
      ? 'Cotton Panjabi'
      : mainCat === 'three-piece'
        ? 'Cotton Three Piece'
        : 'Shoes');
  let codeSuffix = mainCat === 'panjabi' ? 'PJ' : mainCat === 'three-piece' ? 'TP' : 'SH';

  if (/কাবলি|kabli/.test(combined)) {
    category = 'Kabli Set';
    codeSuffix = 'PJ';
  } else if (/সিল্ক পাঞ্জাবি|silk panjabi/.test(combined)) {
    category = 'Silk Panjabi';
    codeSuffix = 'PJ';
  } else if (/সেমি.?লং|semi.?long/.test(combined)) {
    category = 'Semi-Long';
    codeSuffix = 'PJ';
  } else if (/পাঞ্জাবি|panjabi|punjabi/.test(combined)) {
    category = 'Cotton Panjabi';
    codeSuffix = 'PJ';
  } else if (/জর্জেট|georgette/.test(combined)) {
    category = 'Georgette';
    codeSuffix = 'TP';
  } else if (/লন|lawn/.test(combined)) {
    category = 'Lawn';
    codeSuffix = 'TP';
  } else if (/পার্টি|party/.test(combined) && mainCat === 'three-piece') {
    category = 'Party Wear';
    codeSuffix = 'TP';
  } else if (/থ্রি[\s-]?পিস|three[\s-]?piece|কামিজ|সালোয়ার/.test(combined)) {
    category = 'Cotton Three Piece';
    codeSuffix = 'TP';
  } else if (/লোফার|loafer/.test(combined)) {
    category = 'Loafers';
    codeSuffix = 'SH';
  } else if (/কেডস|স্নিকার|keds|sneaker|sport|runner/.test(combined)) {
    category = 'Keds';
    codeSuffix = 'SH';
  } else if (/স্যান্ডেল|sandal/.test(combined)) {
    category = 'Sandals';
    codeSuffix = 'SH';
  } else if (/স্লিপার|চপ্পল|slipper|flip/.test(combined)) {
    category = 'Slippers';
    codeSuffix = 'SH';
  } else if (/বুট|boot/.test(combined)) {
    category = 'Boots';
    codeSuffix = 'SH';
  } else if (/বাচ্চা|শিশু|kid|baby|junior/.test(combined)) {
    category = mainCat === 'panjabi' ? 'Kids Panjabi' : 'Kids';
  }

  let color = '';
  if (/কালো|black/.test(combined)) color = 'Black';
  else if (/সাদা|আইভরি|white|ivory/.test(combined)) color = 'White';
  else if (/বাদামি|খয়েরি|brown|tan|chocolate/.test(combined)) color = 'Brown';
  else if (/নীল|নেভি|blue|navy/.test(combined)) color = 'Navy Blue';
  else if (/সবুজ|পেস্ট|green|emerald|sage/.test(combined)) color = 'Emerald';
  else if (/লাল|মেরুন|red|maroon/.test(combined)) color = 'Maroon';

  const sizeMatch = /\b(3[0-9]|4[0-6])(?:\s*[-–]\s*(3[0-9]|4[0-6]))?\b/.exec(combined);
  const size = sizeMatch ? sizeMatch[0].replace(/\s+/g, '') : '';

  let brightness = 10;
  let contrast = 14;
  let whiteLift = 26;
  let saturation = 12;

  if (payload.imageDataUrl) {
    try {
      const img = await loadHtmlImage(payload.imageDataUrl);
      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = 48;
      sampleCanvas.height = 48;
      const ctx = sampleCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 48, 48);
        const pixels = ctx.getImageData(0, 0, 48, 48).data;
        let lumSum = 0;
        let brightNeutralCount = 0;
        const count = pixels.length / 4;
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
          const minC = Math.min(r, g, b);
          const maxC = Math.max(r, g, b);
          if (minC > 140 && maxC - minC < 45) brightNeutralCount++;
        }
        const avgLum = lumSum / count;
        brightness = avgLum < 105 ? 18 : avgLum > 195 ? 4 : 10;
        contrast = avgLum < 110 ? 18 : 14;
        whiteLift = brightNeutralCount / count > 0.22 ? 36 : 20;
        saturation = 14;
      }
    } catch {
      // Keep balanced defaults if image sampling fails
    }
  }

  const fallbackName =
    mainCat === 'panjabi'
      ? 'প্রিমিয়াম ডিজাইনার পাঞ্জাবি'
      : mainCat === 'three-piece'
        ? 'এলিগ্যান্ট থ্রি পিস কালেকশন'
        : 'স্টাইলিশ ফ্যাশন জুতা';
  const name = (payload.currentName || payload.hintText || fallbackName).trim().slice(0, 80);
  const description =
    mainCat === 'panjabi'
      ? `${name} — আরামদায়ক ফেব্রিক ও নিখুঁত ফিনিশিংয়ের প্রিমিয়াম পাঞ্জাবি, উৎসব ও নিয়মিত ব্যবহারের জন্য দারুণ উপযোগী।`
      : mainCat === 'three-piece'
        ? `${name} — কোমল কাপড় ও আকর্ষণীয় ডিজাইনের মানসম্মত থ্রি পিস, দৈনন্দিন ও অনুষ্ঠান উভয়ের জন্যই মানানসই।`
        : `${name} — আরামদায়ক সোল ও টেকসই ডিজাইনের মানসম্মত জুতা, দৈনন্দিন ও বিশেষ ব্যবহারের জন্য উপযোগী।`;

  return {
    name,
    category,
    color,
    size,
    codeSuffix,
    description,
    recommendedEdit: {
      brightness,
      contrast,
      saturation,
      warmth: 2,
      whiteLift,
      sharpen: 22,
      reasonBn: 'ফ্রি ব্রাউজার স্টুডিও মোডে ছবির আলো, কনট্রাস্ট ও ব্যাকগ্রাউন্ড স্বয়ংক্রিয়ভাবে সাজানো হয়েছে।',
    },
  };
}

export async function analyzeProductWithAI(payload: {
  imageDataUrl?: string;
  hintText?: string;
  currentName?: string;
  currentCategory?: string;
  mainCategory?: string;
}): Promise<AIProductAnalysisResult> {
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }

    const res = await fetch('/api/ai/analyze-product', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (
      !contentType.includes('application/json') ||
      res.status === 401 ||
      res.status === 404 ||
      res.status === 503
    ) {
      return analyzeLocalStudioFallback(payload);
    }

    const data = (await res.json()) as unknown;
    if (!res.ok) {
      if (res.status === 429) {
        return analyzeLocalStudioFallback(payload);
      }
      const errMsg =
        data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : 'AI পণ্য বিশ্লেষণ ব্যর্থ হয়েছে।';
      throw new Error(errMsg);
    }

    return data as AIProductAnalysisResult;
  } catch (err) {
    if (err instanceof TypeError) {
      return analyzeLocalStudioFallback(payload);
    }
    throw err;
  }
}
