import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { CartItem } from '../types/business';
import {
  buildCartItemId,
  clearGuestCartItems,
  normalizeCartVariant,
  readGuestCartItems,
  writeGuestCartItems,
} from '../utils/cart';
import { sha256Hex } from '../utils/customerProfile';
import { normalizePhone } from '../utils/security';
import { db } from './config';

function itemsCollection(ownerHash: string) {
  return collection(db, 'customerCarts', ownerHash, 'items');
}

function itemDocRef(ownerHash: string, itemId: string) {
  return doc(db, 'customerCarts', ownerHash, 'items', itemId);
}

export async function getCartOwnerHash(customerPhone: string): Promise<string | null> {
  const normalized = normalizePhone(customerPhone);
  if (!normalized || normalized.length < 7) return null;
  return sha256Hex(normalized);
}

export function subscribeCustomerCart(
  ownerHash: string,
  onData: (items: CartItem[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(itemsCollection(ownerHash), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => d.data() as CartItem)
        .filter((row) => row && typeof row.id === 'string' && typeof row.productId === 'string');
      rows.sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
      onData(rows);
    },
    () => {
      onError?.('কার্টের তথ্য লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    }
  );
}

export async function addOrIncrementCartItem(params: {
  ownerHash: string | null;
  productId: string;
  selectedSize?: string;
  selectedColor?: string;
  quantity?: number;
}): Promise<{ item: CartItem; incremented: boolean }> {
  const selectedSize = normalizeCartVariant(params.selectedSize ?? '');
  const selectedColor = normalizeCartVariant(params.selectedColor ?? '');
  const delta = Math.max(1, Math.min(100, Math.floor(Number(params.quantity) || 1)));
  const itemId = await buildCartItemId(params.productId, selectedSize, selectedColor);
  const nowIso = new Date().toISOString();

  // Guest cart (localStorage only — zero unauthenticated Firestore writes)
  if (!params.ownerHash) {
    const existing = readGuestCartItems();
    const idx = existing.findIndex((i) => i.id === itemId);
    if (idx >= 0) {
      const nextQty = Math.min(100, existing[idx].quantity + delta);
      const updated: CartItem = {
        ...existing[idx],
        quantity: nextQty,
        selected: true,
        updatedAt: nowIso,
      };
      const nextList = [...existing];
      nextList[idx] = updated;
      writeGuestCartItems(nextList);
      return { item: updated, incremented: true };
    }
    const created: CartItem = {
      id: itemId,
      ownerHash: 'guest',
      productId: params.productId.trim(),
      selectedSize,
      selectedColor,
      quantity: delta,
      selected: true,
      addedAt: nowIso,
      updatedAt: nowIso,
    };
    writeGuestCartItems([created, ...existing]);
    return { item: created, incremented: false };
  }

  // Logged-in customer cart in isolated Firestore subcollection
  const ref = itemDocRef(params.ownerHash, itemId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const prev = snap.data() as CartItem;
    const nextQty = Math.min(100, Math.max(1, Math.floor(Number(prev.quantity) || 1)) + delta);
    const updated: CartItem = {
      ...prev,
      id: itemId,
      ownerHash: params.ownerHash,
      productId: params.productId.trim(),
      selectedSize,
      selectedColor,
      quantity: nextQty,
      selected: true,
      updatedAt: nowIso,
    };
    await updateDoc(ref, {
      quantity: nextQty,
      selected: true,
      updatedAt: nowIso,
    });
    return { item: updated, incremented: true };
  }

  const created: CartItem = {
    id: itemId,
    ownerHash: params.ownerHash,
    productId: params.productId.trim(),
    selectedSize,
    selectedColor,
    quantity: delta,
    selected: true,
    addedAt: nowIso,
    updatedAt: nowIso,
  };
  await setDoc(ref, created);
  return { item: created, incremented: false };
}

export async function updateCartItemQuantity(params: {
  ownerHash: string | null;
  itemId: string;
  quantity: number;
}): Promise<void> {
  const safeQty = Math.max(1, Math.min(100, Math.floor(Number(params.quantity) || 1)));
  const nowIso = new Date().toISOString();
  if (!params.ownerHash) {
    const list = readGuestCartItems().map((i) =>
      i.id === params.itemId ? { ...i, quantity: safeQty, updatedAt: nowIso } : i
    );
    writeGuestCartItems(list);
    return;
  }
  await updateDoc(itemDocRef(params.ownerHash, params.itemId), {
    quantity: safeQty,
    updatedAt: nowIso,
  });
}

export async function toggleCartItemSelected(params: {
  ownerHash: string | null;
  itemId: string;
  selected: boolean;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  if (!params.ownerHash) {
    const list = readGuestCartItems().map((i) =>
      i.id === params.itemId ? { ...i, selected: params.selected, updatedAt: nowIso } : i
    );
    writeGuestCartItems(list);
    return;
  }
  await updateDoc(itemDocRef(params.ownerHash, params.itemId), {
    selected: params.selected,
    updatedAt: nowIso,
  });
}

export async function setAllCartItemsSelected(params: {
  ownerHash: string | null;
  itemIds: string[];
  selected: boolean;
}): Promise<void> {
  if (params.itemIds.length === 0) return;
  const nowIso = new Date().toISOString();
  if (!params.ownerHash) {
    const idSet = new Set(params.itemIds);
    const list = readGuestCartItems().map((i) =>
      idSet.has(i.id) ? { ...i, selected: params.selected, updatedAt: nowIso } : i
    );
    writeGuestCartItems(list);
    return;
  }
  for (let i = 0; i < params.itemIds.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of params.itemIds.slice(i, i + 400)) {
      batch.update(itemDocRef(params.ownerHash, id), {
        selected: params.selected,
        updatedAt: nowIso,
      });
    }
    await batch.commit();
  }
}

export async function removeCartItem(params: {
  ownerHash: string | null;
  itemId: string;
}): Promise<void> {
  if (!params.ownerHash) {
    const list = readGuestCartItems().filter((i) => i.id !== params.itemId);
    writeGuestCartItems(list);
    return;
  }
  await deleteDoc(itemDocRef(params.ownerHash, params.itemId));
}

export async function removeCartItemsBatch(params: {
  ownerHash: string | null;
  itemIds: string[];
}): Promise<void> {
  if (params.itemIds.length === 0) return;
  if (!params.ownerHash) {
    const idSet = new Set(params.itemIds);
    const list = readGuestCartItems().filter((i) => !idSet.has(i.id));
    writeGuestCartItems(list);
    return;
  }
  for (let i = 0; i < params.itemIds.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of params.itemIds.slice(i, i + 400)) {
      batch.delete(itemDocRef(params.ownerHash, id));
    }
    await batch.commit();
  }
}

/**
 * Merges any guest localStorage cart items into the logged-in customer's
 * isolated Firestore cart (deduplicating identical product+size+color variants).
 */
export async function mergeGuestCartIntoCustomerCart(ownerHash: string): Promise<void> {
  const guestItems = readGuestCartItems();
  if (guestItems.length === 0) return;
  for (const gItem of guestItems) {
    try {
      await addOrIncrementCartItem({
        ownerHash,
        productId: gItem.productId,
        selectedSize: gItem.selectedSize,
        selectedColor: gItem.selectedColor,
        quantity: gItem.quantity,
      });
    } catch {
      // Skip any invalid/unavailable item so remaining items merge safely
    }
  }
  clearGuestCartItems();
}
