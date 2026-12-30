import type { CartItem, CustomerProduct } from '../types/business';
import { parsePositivePrice, roundMoney, mulMoney } from './money';
import { sha256Hex } from './customerProfile';

const GUEST_CART_STORAGE_KEY = 'bapari_cart_v1:guest';

export interface ResolvedCartItem {
  item: CartItem;
  product: CustomerProduct | undefined;
  isAvailable: boolean;
  hasFixedPrice: boolean;
  unitPrice: number;
  lineTotal: number;
  displaySize: string;
  displayColor: string;
}

export interface CartSelectionSummary {
  totalCartQuantity: number;
  totalCartItems: number;
  selectedItems: ResolvedCartItem[];
  selectedCount: number;
  selectedQuantity: number;
  productSubtotal: number;
  hasNegotiableItem: boolean;
  allSelected: boolean;
  someSelected: boolean;
}

export function normalizeCartVariant(value: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

export async function buildCartItemId(
  productId: string,
  selectedSize: string,
  selectedColor: string
): Promise<string> {
  const normProd = productId.trim();
  const normSize = normalizeCartVariant(selectedSize).toLowerCase();
  const normColor = normalizeCartVariant(selectedColor).toLowerCase();
  const hash = await sha256Hex(`${normProd}||${normSize}||${normColor}`);
  return `ci_${hash.slice(0, 24)}`;
}

export function buildCartItemKeySync(
  productId: string,
  selectedSize: string,
  selectedColor: string
): string {
  return `${productId.trim()}||${normalizeCartVariant(selectedSize).toLowerCase()}||${normalizeCartVariant(selectedColor).toLowerCase()}`;
}

export function resolveCartItems(
  items: CartItem[],
  products: CustomerProduct[]
): ResolvedCartItem[] {
  const byId = new Map<string, CustomerProduct>();
  for (const p of products) {
    byId.set(p.id, p);
  }
  return items.map((item) => {
    const product = byId.get(item.productId);
    const fixed = product ? parsePositivePrice(product.sellingPrice) : undefined;
    const hasFixedPrice = fixed !== undefined;
    const unitPrice = hasFixedPrice ? roundMoney(fixed) : 0;
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const lineTotal = hasFixedPrice ? mulMoney(quantity, unitPrice) : 0;
    return {
      item,
      product,
      isAvailable: Boolean(product),
      hasFixedPrice,
      unitPrice,
      lineTotal,
      displaySize: normalizeCartVariant(item.selectedSize),
      displayColor: normalizeCartVariant(item.selectedColor),
    };
  });
}

export function computeCartSelectionSummary(
  resolvedItems: ResolvedCartItem[]
): CartSelectionSummary {
  let totalCartQuantity = 0;
  let selectedQuantity = 0;
  let productSubtotal = 0;
  let hasNegotiableItem = false;
  const selectedItems: ResolvedCartItem[] = [];

  for (const entry of resolvedItems) {
    const qty = Math.max(1, Math.floor(Number(entry.item.quantity) || 1));
    totalCartQuantity += qty;
    if (entry.item.selected && entry.isAvailable) {
      selectedItems.push(entry);
      selectedQuantity += qty;
      if (entry.hasFixedPrice) {
        productSubtotal = roundMoney(productSubtotal + entry.lineTotal);
      } else {
        hasNegotiableItem = true;
      }
    }
  }

  const availableCount = resolvedItems.filter((r) => r.isAvailable).length;
  const allSelected = availableCount > 0 && selectedItems.length === availableCount;
  const someSelected = selectedItems.length > 0 && selectedItems.length < availableCount;

  return {
    totalCartQuantity,
    totalCartItems: resolvedItems.length,
    selectedItems,
    selectedCount: selectedItems.length,
    selectedQuantity,
    productSubtotal,
    hasNegotiableItem,
    allSelected,
    someSelected,
  };
}

export function getGuestCartStorageKey(): string {
  return GUEST_CART_STORAGE_KEY;
}

export function readGuestCartItems(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is CartItem => {
        return (
          row &&
          typeof row === 'object' &&
          typeof row.id === 'string' &&
          typeof row.productId === 'string' &&
          row.productId.trim().length > 0
        );
      })
      .map((row) => ({
        id: row.id,
        ownerHash: 'guest',
        productId: row.productId.trim(),
        selectedSize: normalizeCartVariant(String(row.selectedSize ?? '')),
        selectedColor: normalizeCartVariant(String(row.selectedColor ?? '')),
        quantity: Math.max(1, Math.min(100, Math.floor(Number(row.quantity) || 1))),
        selected: row.selected !== false,
        addedAt: typeof row.addedAt === 'string' ? row.addedAt : new Date().toISOString(),
        updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function writeGuestCartItems(items: CartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(items.slice(0, 100)));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearGuestCartItems(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
