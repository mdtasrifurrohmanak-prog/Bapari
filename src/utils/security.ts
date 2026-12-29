export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function hashPin(pin: string): Promise<string> {
  const normalized = pin.trim();
  const data = new TextEncoder().encode(`bapari_shoes_pin_v1:${normalized}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export async function verifyPin(pin: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return true;
  const computed = await hashPin(pin);
  return computed === expectedHash;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, '').trim();
}

const BANGLA_DIGITS: Record<string, string> = {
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

export function normalizeBanglaDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => BANGLA_DIGITS[ch] ?? ch);
}

export function parseCustomerMobileNumber(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const ascii = normalizeBanglaDigits(raw).replace(/[\s\-()]/g, '').trim();
  if (!ascii) {
    return { valid: false, normalized: '', error: 'অনুগ্রহ করে আপনার মোবাইল নম্বর লিখুন।' };
  }

  let candidate = ascii;
  if (candidate.startsWith('+880')) {
    candidate = `0${candidate.slice(4)}`;
  } else if (candidate.startsWith('880') && candidate.length === 13) {
    candidate = `0${candidate.slice(3)}`;
  }

  if (/^01[3-9]\d{8}$/.test(candidate)) {
    return { valid: true, normalized: candidate };
  }

  if (/^\+\d{10,15}$/.test(ascii)) {
    return { valid: true, normalized: ascii };
  }

  return {
    valid: false,
    normalized: candidate,
    error: 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)।',
  };
}

export function parseAuthorizedGmail(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'অনুগ্রহ করে আপনার Gmail ঠিকানা লিখুন।' };
  }
  const emailPattern = /^[a-z0-9._+-]+@(gmail\.com|googlemail\.com)$/;
  if (
    normalized.length > 160 ||
    normalized.includes('..') ||
    normalized.startsWith('.') ||
    !emailPattern.test(normalized)
  ) {
    return {
      valid: false,
      normalized,
      error: 'সঠিক Gmail ঠিকানা লিখুন (যেমন: example@gmail.com)।',
    };
  }
  return { valid: true, normalized };
}

export async function hashEmailForAllowlist(email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const data = new TextEncoder().encode(`bapari_allowlist_v1:${normalized}`);
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('নিরাপদ যাচাইয়ের জন্য আধুনিক ব্রাউজার (HTTPS) ব্যবহার করুন।');
  }
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = Array.from(new Uint8Array(hashBuffer));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function compressLogoImage(file: File): Promise<string> {
  return compressImageFile(file, 420, 'image/png');
}

export async function compressProductImage(file: File): Promise<string> {
  return compressImageFile(file, 480, 'image/jpeg', 0.8);
}

const MAX_BANNER_DATA_URL_LENGTH = 430_000;

export async function compressBannerImage(file: File): Promise<string> {
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1200, quality: 0.82 },
    { maxDim: 1024, quality: 0.76 },
    { maxDim: 900, quality: 0.68 },
    { maxDim: 760, quality: 0.6 },
    { maxDim: 640, quality: 0.52 },
  ];
  let lastResult = '';
  for (const attempt of attempts) {
    lastResult = await compressImageFile(file, attempt.maxDim, 'image/jpeg', attempt.quality);
    if (lastResult.length <= MAX_BANNER_DATA_URL_LENGTH) {
      return lastResult;
    }
  }
  throw new Error('ব্যানার ছবির সাইজ অনেক বড়। অনুগ্রহ করে আরও ছোট একটি ছবি নির্বাচন করুন।');
}

async function compressImageFile(
  file: File,
  maxDim: number,
  mimeType: 'image/png' | 'image/jpeg',
  quality = 0.85
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('দয়া করে একটি সঠিক ছবির ফাইল (PNG, JPG, WebP) নির্বাচন করুন।'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া সম্ভব হয়নি।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি।'));
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ক্যানভাস তৈরি করা যায়নি।'));
          return;
        }
        if (mimeType === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        } else {
          ctx.clearRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL(mimeType, quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
