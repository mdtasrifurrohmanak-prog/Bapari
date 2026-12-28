import {
  doc,
  onSnapshot,
  runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';

const DEVICE_SESSION_KEY = 'bapari_device_session_id';
export const SESSION_HEARTBEAT_INTERVAL_MS = 45_000;
export const SESSION_TIMEOUT_MS = 3 * 60 * 1000;

interface ActiveSessionDoc {
  uid: string;
  email: string;
  sessionId: string;
  lastSeenAtMs: number;
  createdAt: string;
  updatedAt: string;
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const rand = Math.random().toString(36).slice(2, 14);
  return `sess_${Date.now().toString(36)}_${rand}`;
}

let inMemorySessionId: string | null = null;

export function getOrCreateLocalSessionId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_SESSION_KEY);
    if (existing && existing.length >= 8 && existing.length <= 128) {
      inMemorySessionId = existing;
      return existing;
    }
    const created = inMemorySessionId || generateSessionId();
    inMemorySessionId = created;
    window.localStorage.setItem(DEVICE_SESSION_KEY, created);
    return created;
  } catch {
    if (!inMemorySessionId) {
      inMemorySessionId = generateSessionId();
    }
    return inMemorySessionId;
  }
}

export type AcquireSessionResult = 'acquired' | 'in_use';

/**
 * Transactionally enforces a single active browser/device session per authorized Gmail UID.
 * - Same browser refreshing/reopening keeps its session seamlessly.
 * - Another browser/device is blocked while the current session heartbeat is fresh (< 3 min).
 * - Stale sessions (closed tab / lost battery > 3 min) can be reclaimed automatically.
 */
export async function acquireActiveSessionLock(
  uid: string,
  email: string,
  options?: { forceTakeover?: boolean }
): Promise<AcquireSessionResult> {
  const localSessionId = getOrCreateLocalSessionId();
  const ref = doc(db, 'activeSessions', uid);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const forceTakeover = Boolean(options?.forceTakeover);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      const payload: ActiveSessionDoc = {
        uid,
        email: email.trim().toLowerCase().slice(0, 160),
        sessionId: localSessionId,
        lastSeenAtMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.set(ref, payload);
      return 'acquired';
    }

    const existing = snap.data() as Partial<ActiveSessionDoc>;
    const existingSessionId = typeof existing.sessionId === 'string' ? existing.sessionId : '';
    const lastSeen = typeof existing.lastSeenAtMs === 'number' ? existing.lastSeenAtMs : 0;
    const isFresh = nowMs - lastSeen < SESSION_TIMEOUT_MS;

    if (!forceTakeover && existingSessionId && existingSessionId !== localSessionId && isFresh) {
      return 'in_use';
    }

    const updated: ActiveSessionDoc = {
      uid,
      email: email.trim().toLowerCase().slice(0, 160),
      sessionId: localSessionId,
      lastSeenAtMs: nowMs,
      createdAt:
        typeof existing.createdAt === 'string' && existing.createdAt ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    };
    tx.set(ref, updated);
    return 'acquired';
  });
}

export async function refreshActiveSessionHeartbeat(uid: string): Promise<void> {
  const localSessionId = getOrCreateLocalSessionId();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const ref = doc(db, 'activeSessions', uid);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const existing = snap.data() as Partial<ActiveSessionDoc>;
    if (existing.sessionId !== localSessionId) return;
    tx.update(ref, {
      lastSeenAtMs: nowMs,
      updatedAt: nowIso,
    });
  }).catch(() => {
    // Ignore transient network errors; next heartbeat interval will retry safely.
  });
}

export async function releaseActiveSessionLock(uid: string): Promise<void> {
  const localSessionId = getOrCreateLocalSessionId();
  const ref = doc(db, 'activeSessions', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const existing = snap.data() as Partial<ActiveSessionDoc>;
      if (existing.sessionId === localSessionId) {
        tx.delete(ref);
      }
    });
  } catch {
    // Ignore errors if already deleted or offline during logout; stale lock auto-expires.
  }
}

export function subscribeActiveSessionLock(
  uid: string,
  onDisplaced: () => void
): Unsubscribe {
  const localSessionId = getOrCreateLocalSessionId();
  const ref = doc(db, 'activeSessions', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<ActiveSessionDoc>;
      if (typeof data.sessionId === 'string' && data.sessionId && data.sessionId !== localSessionId) {
        onDisplaced();
      }
    },
    () => {
      // Ignore listener network errors
    }
  );
}
