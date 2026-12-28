export const INVOICE_TRASH_RETENTION_DAYS = 7;
export const INVOICE_TRASH_RETENTION_MS = INVOICE_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function extractTimestampMillis(value: unknown, fallbackIso?: string): number | null {
  if (!value) {
    if (!fallbackIso) return null;
    const parsed = Date.parse(fallbackIso);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    if (typeof maybe.seconds === 'number') {
      const ns = typeof maybe.nanoseconds === 'number' ? maybe.nanoseconds : 0;
      return maybe.seconds * 1000 + Math.floor(ns / 1_000_000);
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (fallbackIso) {
    const parsed = Date.parse(fallbackIso);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function getTrashExpiresAtMillis(entry: {
  expiresAt?: unknown;
  deletedAtServer?: unknown;
  deletedAt?: string;
}): number | null {
  const direct = extractTimestampMillis(entry.expiresAt);
  if (direct !== null) return direct;
  const deletedMs = extractTimestampMillis(entry.deletedAtServer, entry.deletedAt);
  if (deletedMs === null) return null;
  return deletedMs + INVOICE_TRASH_RETENTION_MS;
}

export function getTrashRemainingMs(
  entry: { expiresAt?: unknown; deletedAtServer?: unknown; deletedAt?: string },
  nowMs: number = Date.now()
): number {
  const expiresMs = getTrashExpiresAtMillis(entry);
  if (expiresMs === null) return 0;
  return Math.max(0, expiresMs - nowMs);
}

export function isTrashExpired(
  entry: { expiresAt?: unknown; deletedAtServer?: unknown; deletedAt?: string },
  nowMs: number = Date.now()
): boolean {
  const expiresMs = getTrashExpiresAtMillis(entry);
  if (expiresMs === null) return true;
  return nowMs >= expiresMs;
}

export function formatTrashRemainingBn(remainingMs: number): string {
  if (remainingMs <= 0) return 'সময়সীমা শেষ';
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days >= 1) {
    return hours > 0 ? `${days} দিন ${hours} ঘণ্টা বাকি` : `${days} দিন বাকি`;
  }
  if (hours >= 1) {
    return minutes > 0 ? `${hours} ঘণ্টা ${minutes} মিনিট বাকি` : `${hours} ঘণ্টা বাকি`;
  }
  return `${Math.max(1, minutes)} মিনিট বাকি`;
}

export function filterSelectableIds(ids: string[], allowedIds: Set<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (allowedIds.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
