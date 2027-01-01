export const DHAKA_TIMEZONE = 'Asia/Dhaka';

export const BENGALI_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function getDhakaDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getDhakaTimeString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function getDhakaMonthYear(date: Date = new Date()): { year: number; month: number } {
  const dateStr = getDhakaDateString(date);
  const [y, m] = dateStr.split('-').map(Number);
  return { year: y, month: m };
}

export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatBanglaDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const monthName = BENGALI_MONTHS[m - 1] ?? '';
  return `${toBengaliDigits(d)} ${monthName} ${toBengaliDigits(y)}`;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatEnglishDate(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const monthName = ENGLISH_MONTHS[m - 1] ?? '';
  return `${d} ${monthName} ${y}`;
}

export function formatTime12h(time24: string): string {
  if (!time24 || !/^\d{2}:\d{2}$/.test(time24)) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${period}`;
}

export function formatDhakaTimeLocalized(date: Date, lang: 'bn' | 'en'): string {
  const time24 = getDhakaTimeString(date);
  if (!time24 || !/^\d{2}:\d{2}$/.test(time24)) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const h12 = String(h % 12 === 0 ? 12 : h % 12).padStart(2, '0');
  if (lang === 'en') {
    const period = h >= 12 ? 'PM' : 'AM';
    return `${h12}:${mStr} ${period}`;
  }
  const periodBn = h >= 12 ? 'অপরাহ্ণ' : 'পূর্বাহ্ণ';
  return `${toBengaliDigits(h12)}:${toBengaliDigits(mStr)} ${periodBn}`;
}

export function formatBanglaTimestamp(isoString: string): string {
  if (!isoString) return '';
  try {
    const dt = new Date(isoString);
    const dateStr = getDhakaDateString(dt);
    const timeStr = getDhakaTimeString(dt);
    return `${formatBanglaDate(dateStr)}, ${formatTime12h(timeStr)}`;
  } catch {
    return isoString;
  }
}

export function getMonthDateRange(year: number, month: number): { start: string; end: string; daysInMonth: number } {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}
