import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { deleteAllProductGalleryImages } from './productGalleryStore';
import { revokeSharedInvoicesForInvoice } from './sharedInvoiceStore';
import { sanitizeBarcodeInput } from '../utils/barcode';
import { computeProductPricing } from '../utils/productPricing';
import {
  getAllCustomers as getLocalCustomers,
  getAllInvoices as getLocalInvoices,
  getDefaultSettings,
  getSettings as getLocalSettings,
} from '../db/database';
import type {
  AuditEntry,
  AuthorizedUserInvite,
  BackupPayload,
  BusinessSettings,
  Customer,
  CustomerProduct,
  Invoice,
  InvoiceItem,
  InvoiceType,
  MainCategory,
  PaymentEntry,
  PaymentMethod,
  Product,
  ProductCost,
  ProductDiscountType,
  ProductVariant,
  SalesProfitLedgerEntry,
  StockMovement,
  UserPermissions,
  UserRoleProfile,
  UserRoleType,
} from '../types/business';
import {
  DEFAULT_SHOP_NAME,
  DEFAULT_SHOP_SUBTITLE,
  inferMainCategory,
  isLegacyShoeBrandName,
} from '../utils/categories';
import { getDhakaDateString, getDhakaTimeString } from '../utils/dhakaTime';
import { computeInvoiceFinancials, mulMoney, parsePositivePrice, roundMoney, toPaisa } from '../utils/money';
import {
  generateId,
  hashEmailForAllowlist,
  normalizePhone,
  parseAuthorizedGmail,
} from '../utils/security';
import {
  computeTotalVariantStock,
  dedupeOrderedStrings,
  isProductInStock,
  restoreProductStock,
  sanitizeProductVariants,
  summarizeColorsForLegacyField,
  summarizeSizesForLegacyField,
} from '../utils/variants';
import { BOOTSTRAPPED_OWNER_EMAIL, db, handleFirestoreError, OperationType } from './config';

function formatInvoiceNumber(prefix: string, seq: number): string {
  const cleanPrefix = (prefix || 'BS-').trim();
  return `${cleanPrefix}${String(seq).padStart(6, '0')}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export async function resolveOrClaimUserRole(user: User): Promise<UserRoleProfile | null> {
  const emailLower = (user.email || '').trim().toLowerCase();
  if (!emailLower || !user.emailVerified) {
    return null;
  }

  const isRootOwner = emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();
  const roleRef = doc(db, 'userRoles', user.uid);
  try {
    const existingSnap = await getDoc(roleRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as UserRoleProfile;
      if (!data.active && !isRootOwner) return null;
      return isRootOwner && (!data.active || data.role !== 'owner')
        ? {
            ...data,
            role: 'owner',
            active: true,
            permissions: { viewPurchasePrice: true },
          }
        : data;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `userRoles/${user.uid}`);
  }

  const nowIso = new Date().toISOString();

  let targetRole: UserRoleType | null = isRootOwner ? 'owner' : null;
  let invitedDisplayName = user.displayName || emailLower.split('@')[0];
  let invitedPermissions: UserPermissions | undefined = isRootOwner
    ? { viewPurchasePrice: true }
    : undefined;

  if (!targetRole) {
    try {
      const inviteSnap = await getDoc(doc(db, 'authorizedUsers', emailLower));
      if (inviteSnap.exists()) {
        const invite = inviteSnap.data() as AuthorizedUserInvite;
        if (invite.active) {
          targetRole = invite.role;
          invitedDisplayName = invite.displayName || invitedDisplayName;
          invitedPermissions = invite.permissions;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `authorizedUsers/${emailLower}`);
    }
  }

  if (!targetRole) {
    return null;
  }

  const profile: UserRoleProfile = stripUndefined({
    uid: user.uid,
    email: emailLower,
    displayName: invitedDisplayName.slice(0, 120),
    role: targetRole,
    active: true,
    permissions: invitedPermissions,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(roleRef, profile);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `userRoles/${user.uid}`);
  }

  // Non-blocking visibility/allowlist sync so transient secondary write failures never block Root Owner sign-in
  if (isRootOwner) {
    try {
      const inviteRef = doc(db, 'authorizedUsers', emailLower);
      const inviteSnap = await getDoc(inviteRef);
      if (!inviteSnap.exists()) {
        const selfInvite: AuthorizedUserInvite = {
          email: emailLower,
          displayName: profile.displayName,
          role: 'owner',
          active: true,
          permissions: { viewPurchasePrice: true },
          invitedByUid: user.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await setDoc(inviteRef, selfInvite);
      }
      const emailHash = await hashEmailForAllowlist(emailLower);
      await setDoc(doc(db, 'loginAllowlist', emailHash), {
        active: true,
        updatedAt: nowIso,
      });
    } catch (seedErr) {
      console.error('Non-blocking owner allowlist bootstrap failed:', seedErr);
    }
  }

  return profile;
}

export type EmailAllowlistStatus = 'active' | 'disabled' | 'unauthorized';

export async function checkEmailAllowlistStatus(rawEmail: string): Promise<EmailAllowlistStatus> {
  const emailLower = rawEmail.trim().toLowerCase();
  const isRootOwner = emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

  try {
    const emailHash = await hashEmailForAllowlist(emailLower);
    const snap = await getDoc(doc(db, 'loginAllowlist', emailHash));
    if (!snap.exists()) {
      return isRootOwner ? 'active' : 'unauthorized';
    }
    const data = snap.data() as { active?: boolean };
    if (data.active === true) return 'active';
    return isRootOwner ? 'active' : 'disabled';
  } catch (err) {
    // Allow root owner to proceed to real Magic Link verification even before rules/doc bootstrap
    if (isRootOwner) return 'active';
    throw err;
  }
}

export async function syncLoginAllowlistFromAuthorizedUsers(
  invites: AuthorizedUserInvite[],
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') return;
  const nowIso = new Date().toISOString();
  const entries = new Map<string, boolean>();
  entries.set(BOOTSTRAPPED_OWNER_EMAIL.toLowerCase(), true);
  for (const inv of invites) {
    const emailLower = inv.email.trim().toLowerCase();
    if (!emailLower) continue;
    entries.set(
      emailLower,
      emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase() ? true : Boolean(inv.active)
    );
  }

  const batch = writeBatch(db);
  for (const [emailLower, active] of entries.entries()) {
    const emailHash = await hashEmailForAllowlist(emailLower);
    batch.set(doc(db, 'loginAllowlist', emailHash), {
      active,
      updatedAt: nowIso,
    });
  }
  await batch.commit();
}

export async function ensureInitialBusinessSettings(actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') return;
  const pubRef = doc(db, 'businessSettings', 'public');
  const privRef = doc(db, 'businessSettings', 'private');
  const counterRef = doc(db, 'counters', 'invoiceSeq');
  const nowIso = new Date().toISOString();
  const defaults = getDefaultSettings();

  try {
    const [pubSnap, privSnap, counterSnap] = await Promise.all([
      getDoc(pubRef),
      getDoc(privRef),
      getDoc(counterRef),
    ]);

    if (!pubSnap.exists()) {
      await setDoc(pubRef, {
        shopName: defaults.shopName,
        shopSubtitle: defaults.shopSubtitle,
        ownerName: defaults.ownerName,
        address: defaults.address,
        phone: defaults.phone,
        logoDataUrl: defaults.logoDataUrl,
        invoiceFooter: defaults.invoiceFooter,
        invoicePrefix: defaults.invoicePrefix,
        updatedAt: nowIso,
        updatedByUid: actor.uid,
      });
    } else {
      const existingPub = pubSnap.data() as Partial<BusinessSettings>;
      if (isLegacyShoeBrandName(existingPub.shopName)) {
        await setDoc(pubRef, {
          shopName: DEFAULT_SHOP_NAME,
          shopSubtitle: DEFAULT_SHOP_SUBTITLE,
          ownerName: existingPub.ownerName || defaults.ownerName,
          address: existingPub.address || '',
          phone: existingPub.phone || '',
          logoDataUrl: existingPub.logoDataUrl || '',
          invoiceFooter: existingPub.invoiceFooter || defaults.invoiceFooter,
          invoicePrefix: existingPub.invoicePrefix || defaults.invoicePrefix,
          updatedAt: nowIso,
          updatedByUid: actor.uid,
        });
      }
    }

    if (!privSnap.exists()) {
      await setDoc(privRef, {
        lastBackupAt: null,
        pinEnabled: false,
        pinHash: '',
        updatedAt: nowIso,
      });
    }

    if (!counterSnap.exists()) {
      await setDoc(counterRef, {
        nextSeq: 1,
        updatedAt: nowIso,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings');
  }
}

export function subscribePublicSettings(
  onData: (data: Partial<BusinessSettings>) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const ref = doc(db, 'businessSettings', 'public');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as Partial<BusinessSettings>);
      }
    },
    (err) => {
      if (onError) {
        onError(err);
        return;
      }
      handleFirestoreError(err, OperationType.GET, 'businessSettings/public');
    }
  );
}

export function subscribePrivateSettings(
  onData: (data: { lastBackupAt: string | null; pinEnabled: boolean; pinHash: string }) => void
): Unsubscribe {
  const ref = doc(db, 'businessSettings', 'private');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as { lastBackupAt?: string | null; pinEnabled?: boolean; pinHash?: string };
        onData({
          lastBackupAt: d.lastBackupAt ?? null,
          pinEnabled: Boolean(d.pinEnabled),
          pinHash: d.pinHash ?? '',
        });
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, 'businessSettings/private')
  );
}

export function subscribeInvoiceCounter(onData: (nextSeq: number) => void): Unsubscribe {
  const ref = doc(db, 'counters', 'invoiceSeq');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as { nextSeq?: number };
        onData(typeof d.nextSeq === 'number' && d.nextSeq >= 1 ? d.nextSeq : 1);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, 'counters/invoiceSeq')
  );
}

export function subscribeProducts(onData: (products: Product[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'products'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Product);
      list.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'products')
  );
}

export function subscribeCustomerProducts(
  onData: (products: CustomerProduct[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  const q = query(collection(db, 'products'), where('active', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const list: CustomerProduct[] = snap.docs.map((d) => {
        const raw = d.data() as Product;
        const publicSellingPrice = parsePositivePrice(raw.sellingPrice);
        const safeVariants =
          Array.isArray(raw.variants) && raw.variants.length > 0
            ? sanitizeProductVariants(raw.variants)
            : undefined;
        const safeSizes =
          Array.isArray(raw.sizes) && raw.sizes.length > 0
            ? dedupeOrderedStrings(raw.sizes)
            : undefined;
        const safeColors =
          Array.isArray(raw.colors) && raw.colors.length > 0
            ? dedupeOrderedStrings(raw.colors)
            : undefined;
        const rawRegular = parsePositivePrice(raw.regularPrice);
        const computedPublicPricing =
          raw.discountEnabled === true && rawRegular !== undefined
            ? computeProductPricing({
                regularPrice: rawRegular,
                sellingPrice: publicSellingPrice,
                discountEnabled: true,
                discountType: raw.discountType,
                discountAmount: raw.discountAmount,
              })
            : undefined;
        const resolvedPublicSellingPrice =
          computedPublicPricing?.hasFixedPrice && computedPublicPricing.finalPrice !== undefined
            ? computedPublicPricing.finalPrice > 0
              ? computedPublicPricing.finalPrice
              : undefined
            : publicSellingPrice;
        return stripUndefined({
          id: raw.id,
          name: raw.name,
          code: raw.code,
          mainCategory: inferMainCategory(raw),
          category: raw.category,
          size: raw.size,
          color: raw.color,
          sizes: safeSizes,
          colors: safeColors,
          variants: safeVariants,
          regularPrice: rawRegular,
          discountEnabled: raw.discountEnabled === true ? true : undefined,
          discountType:
            raw.discountType === 'fixed' || raw.discountType === 'percent'
              ? raw.discountType
              : undefined,
          discountAmount:
            typeof raw.discountAmount === 'number' &&
            Number.isFinite(raw.discountAmount) &&
            raw.discountAmount > 0
              ? roundMoney(raw.discountAmount)
              : undefined,
          sellingPrice: resolvedPublicSellingPrice,
          inStock: isProductInStock({
            size: raw.size,
            color: raw.color,
            sizes: safeSizes,
            colors: safeColors,
            variants: safeVariants,
            stockQuantity: Number(raw.stockQuantity ?? 0),
          }),
          description: raw.description,
          shortDescription:
            typeof raw.shortDescription === 'string' && raw.shortDescription.trim()
              ? raw.shortDescription.trim()
              : undefined,
          longDescription:
            typeof raw.longDescription === 'string' && raw.longDescription.trim()
              ? raw.longDescription.trim()
              : undefined,
          imageDataUrl: raw.imageDataUrl,
          additionalImageCount:
            typeof raw.additionalImageCount === 'number' && raw.additionalImageCount > 0
              ? Math.min(6, Math.floor(raw.additionalImageCount))
              : undefined,
          barcodeValue:
            typeof raw.barcodeValue === 'string' && raw.barcodeValue.trim()
              ? raw.barcodeValue.trim()
              : undefined,
          isFeatured: raw.isFeatured === true,
        });
      });
      list.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(list);
    },
    () => {
      if (onError) {
        onError('পণ্যের তালিকা লোড করতে সমস্যা হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');
      }
    }
  );
}

export function subscribeProductCosts(onData: (costs: ProductCost[] | null) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'productCosts'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ProductCost);
      onData(list);
    },
    (err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        onData(null);
        return;
      }
      handleFirestoreError(err, OperationType.LIST, 'productCosts');
    }
  );
}

export function subscribeStockMovements(onData: (movements: StockMovement[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'stockMovements'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as StockMovement);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'stockMovements')
  );
}

export function subscribeCustomers(onData: (customers: Customer[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'customers'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Customer);
      list.sort((a, b) => a.name.localeCompare(b.name, 'bn'));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
  );
}

export function subscribeInvoices(onData: (invoices: Invoice[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'invoices'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as Invoice);
      list.sort((a, b) => {
        if (a.invoiceDate !== b.invoiceDate) {
          return b.invoiceDate.localeCompare(a.invoiceDate);
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
  );
}

export function subscribeSalesProfitLedger(onData: (entries: SalesProfitLedgerEntry[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'salesProfitLedger'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as SalesProfitLedgerEntry);
      list.sort((a, b) => {
        if (a.saleDate !== b.saleDate) return b.saleDate.localeCompare(a.saleDate);
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'salesProfitLedger')
  );
}

export function subscribeAuthorizedUsers(onData: (invites: AuthorizedUserInvite[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'authorizedUsers'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AuthorizedUserInvite);
      list.sort((a, b) => a.email.localeCompare(b.email));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'authorizedUsers')
  );
}

export function subscribeUserRoles(onData: (roles: UserRoleProfile[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'userRoles'),
    (snap) => {
      const list = snap.docs.map((d) => d.data() as UserRoleProfile);
      list.sort((a, b) => a.email.localeCompare(b.email));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'userRoles')
  );
}

export function subscribeCurrentUserRole(
  uid: string,
  onData: (profile: UserRoleProfile | null) => void
): Unsubscribe {
  const ref = doc(db, 'userRoles', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as UserRoleProfile;
      if (!data.active) {
        onData(null);
        return;
      }
      onData(data);
    },
    (err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        onData(null);
        return;
      }
      handleFirestoreError(err, OperationType.GET, `userRoles/${uid}`);
    }
  );
}

export async function saveCloudSettings(
  patch: Partial<BusinessSettings>,
  current: BusinessSettings,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('শুধুমাত্র অ্যাডমিন সেটিংস পরিবর্তন করতে পারবেন।');
  }
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);

  batch.set(doc(db, 'businessSettings', 'public'), {
    shopName: ((patch.shopName ?? current.shopName).trim() || DEFAULT_SHOP_NAME).slice(0, 120),
    shopSubtitle: ((patch.shopSubtitle ?? current.shopSubtitle).trim() || DEFAULT_SHOP_SUBTITLE).slice(0, 120),
    ownerName: ((patch.ownerName ?? current.ownerName).trim() || 'মোঃ হাফিজুর রহমান').slice(0, 120),
    address: (patch.address ?? current.address).trim().slice(0, 300),
    phone: (patch.phone ?? current.phone).trim().slice(0, 40),
    logoDataUrl: (patch.logoDataUrl ?? current.logoDataUrl).slice(0, 450000),
    invoiceFooter: (patch.invoiceFooter ?? current.invoiceFooter).trim().slice(0, 400),
    invoicePrefix: ((patch.invoicePrefix ?? current.invoicePrefix).trim() || 'BS-').slice(0, 20),
    updatedAt: nowIso,
    updatedByUid: actor.uid,
  });

  batch.set(doc(db, 'businessSettings', 'private'), {
    lastBackupAt: patch.lastBackupAt !== undefined ? patch.lastBackupAt : current.lastBackupAt,
    pinEnabled: patch.pinEnabled !== undefined ? patch.pinEnabled : current.pinEnabled,
    pinHash: patch.pinHash !== undefined ? patch.pinHash : current.pinHash,
    updatedAt: nowIso,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'businessSettings');
  }
}

export interface SaveProductInput {
  id?: string;
  name: string;
  code: string;
  mainCategory?: MainCategory;
  category: string;
  size: string;
  color: string;
  sizes?: string[];
  colors?: string[];
  variants?: ProductVariant[];
  purchaseCost: number;
  regularPrice?: number;
  discountEnabled?: boolean;
  discountType?: ProductDiscountType;
  discountAmount?: number;
  sellingPrice?: number;
  stockQuantity: number;
  lowStockThreshold: number;
  supplierName: string;
  description: string;
  shortDescription?: string;
  longDescription?: string;
  imageDataUrl: string;
  additionalImageCount?: number;
  barcodeValue?: string;
  active: boolean;
  stockNote?: string;
}

export async function saveCloudProduct(
  input: SaveProductInput,
  existingProduct: Product | undefined,
  existingProducts: Product[],
  actor: UserRoleProfile
): Promise<string> {
  if (actor.role !== 'owner') {
    throw new Error('পণ্য যোগ বা সম্পাদনার অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }

  const name = input.name.trim();
  const code = input.code.trim().toUpperCase();
  if (!name) throw new Error('পণ্যের নাম অবশ্যই লিখতে হবে।');
  if (!code) throw new Error('পণ্যের ইউনিক কোড অবশ্যই লিখতে হবে।');

  const duplicateCode = existingProducts.find(
    (p) => p.code.trim().toUpperCase() === code && p.id !== existingProduct?.id
  );
  if (duplicateCode) {
    throw new Error(`"${code}" কোডটি ইতিমধ্যেই "${duplicateCode.name}" পণ্যে ব্যবহৃত হয়েছে।`);
  }

  if (input.purchaseCost < 0 || !Number.isFinite(input.purchaseCost)) {
    throw new Error('ক্রয়মূল্য ০ বা তার বেশি হতে হবে।');
  }
  if (
    input.sellingPrice !== undefined &&
    (input.sellingPrice < 0 || !Number.isFinite(input.sellingPrice))
  ) {
    throw new Error('বিক্রয়মূল্য ০ বা তার বেশি হতে হবে।');
  }
  if (input.stockQuantity < 0 || !Number.isFinite(input.stockQuantity)) {
    throw new Error('স্টকের পরিমাণ ঋণাত্মক হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const productId = existingProduct?.id ?? generateId();
  const resolvedMainCategory = inferMainCategory({
    mainCategory: input.mainCategory ?? existingProduct?.mainCategory,
    category: input.category,
    code,
    name,
  });

  const rawRegularInput =
    input.regularPrice !== undefined
      ? input.regularPrice
      : input.sellingPrice;
  if (
    rawRegularInput !== undefined &&
    (rawRegularInput < 0 || !Number.isFinite(rawRegularInput))
  ) {
    throw new Error('বিক্রয়মূল্য ০ বা তার বেশি হতে হবে।');
  }
  const cleanRegularPrice =
    rawRegularInput !== undefined && Number.isFinite(rawRegularInput) && rawRegularInput > 0
      ? roundMoney(rawRegularInput)
      : undefined;

  const cleanDiscountType: ProductDiscountType =
    input.discountType === 'percent' ? 'percent' : 'fixed';
  const cleanDiscountEnabled = Boolean(cleanRegularPrice && input.discountEnabled === true);
  const rawDiscountAmount =
    typeof input.discountAmount === 'number' && Number.isFinite(input.discountAmount)
      ? Math.max(0, roundMoney(input.discountAmount))
      : 0;
  if (cleanDiscountEnabled && cleanDiscountType === 'percent' && rawDiscountAmount > 100) {
    throw new Error('শতাংশে ছাড় ০% থেকে ১০০%-এর মধ্যে হতে হবে।');
  }
  if (
    cleanDiscountEnabled &&
    cleanDiscountType === 'fixed' &&
    cleanRegularPrice !== undefined &&
    rawDiscountAmount > cleanRegularPrice
  ) {
    throw new Error('ছাড়ের পরিমাণ Regular Price-এর চেয়ে বেশি হতে পারবে না।');
  }

  const computedPricing = computeProductPricing({
    regularPrice: cleanRegularPrice,
    discountEnabled: cleanDiscountEnabled,
    discountType: cleanDiscountType,
    discountAmount: rawDiscountAmount,
  });

  if (cleanDiscountEnabled && computedPricing.hasFixedPrice && (computedPricing.finalPrice ?? 0) <= 0) {
    throw new Error('Discount Price শূন্য বা তার নিচে হতে পারবে না।');
  }

  const cleanSellingPrice = computedPricing.hasFixedPrice
    ? computedPricing.finalPrice !== undefined && computedPricing.finalPrice > 0
      ? roundMoney(computedPricing.finalPrice)
      : undefined
    : undefined;
  const persistDiscountEnabled = cleanRegularPrice !== undefined ? computedPricing.hasDiscount : undefined;
  const persistDiscountType =
    cleanRegularPrice !== undefined && computedPricing.hasDiscount
      ? computedPricing.discountType
      : undefined;
  const persistDiscountAmount =
    cleanRegularPrice !== undefined && computedPricing.hasDiscount
      ? computedPricing.discountAmount
      : undefined;

  const cleanSizes =
    Array.isArray(input.sizes) && input.sizes.length > 0
      ? dedupeOrderedStrings(input.sizes).slice(0, 50)
      : undefined;
  const cleanColors =
    Array.isArray(input.colors) && input.colors.length > 0
      ? dedupeOrderedStrings(input.colors).slice(0, 50)
      : undefined;
  const cleanVariants =
    Array.isArray(input.variants) && input.variants.length > 0
      ? sanitizeProductVariants(input.variants)
      : undefined;

  const hasVariantMatrix = Boolean(cleanVariants && cleanVariants.length > 0);
  const resolvedStock = hasVariantMatrix
    ? computeTotalVariantStock(cleanVariants)
    : Math.floor(input.stockQuantity);
  const legacySize = cleanSizes
    ? summarizeSizesForLegacyField(cleanSizes, input.size)
    : input.size.trim().slice(0, 32);
  const legacyColor = cleanColors
    ? summarizeColorsForLegacyField(cleanColors, input.color)
    : input.color.trim().slice(0, 48);

  const productDoc: Product = stripUndefined({
    id: productId,
    name: name.slice(0, 160),
    code: code.slice(0, 64),
    mainCategory: resolvedMainCategory,
    category: (input.category.trim() || 'Shoes').slice(0, 64),
    size: legacySize,
    color: legacyColor,
    sizes: cleanSizes,
    colors: cleanColors,
    variants: cleanVariants,
    regularPrice: cleanRegularPrice,
    discountEnabled: persistDiscountEnabled,
    discountType: persistDiscountType,
    discountAmount: persistDiscountAmount,
    sellingPrice: cleanSellingPrice,
    stockQuantity: resolvedStock,
    lowStockThreshold: Math.max(0, Math.floor(input.lowStockThreshold || 3)),
    supplierName: input.supplierName.trim().slice(0, 120),
    description: (input.shortDescription ?? input.description).trim().slice(0, 500),
    shortDescription:
      input.shortDescription !== undefined
        ? input.shortDescription.trim().slice(0, 500) || undefined
        : existingProduct?.shortDescription,
    longDescription:
      input.longDescription !== undefined
        ? input.longDescription.trim().slice(0, 5000) || undefined
        : existingProduct?.longDescription,
    imageDataUrl: input.imageDataUrl.slice(0, 450000),
    additionalImageCount:
      typeof input.additionalImageCount === 'number'
        ? Math.max(0, Math.min(6, Math.floor(input.additionalImageCount)))
        : existingProduct?.additionalImageCount,
    barcodeValue: (() => {
      const cleaned = sanitizeBarcodeInput(
        input.barcodeValue ?? existingProduct?.barcodeValue ?? code
      );
      return cleaned || undefined;
    })(),
    isFeatured: existingProduct?.isFeatured === true ? true : undefined,
    active: input.active,
    lastStockOrderId: existingProduct?.lastStockOrderId,
    createdByUid: existingProduct?.createdByUid ?? actor.uid,
    createdAt: existingProduct?.createdAt ?? nowIso,
    updatedAt: nowIso,
  });

  const costDoc: ProductCost = {
    productId,
    productCode: productDoc.code,
    productName: productDoc.name,
    purchaseCost: roundMoney(input.purchaseCost),
    supplierName: productDoc.supplierName,
    updatedByUid: actor.uid,
    updatedAt: nowIso,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'products', productId), productDoc);
  batch.set(doc(db, 'productCosts', productId), costDoc);

  const prevStock = existingProduct ? existingProduct.stockQuantity : 0;
  const newStock = productDoc.stockQuantity;
  if (!existingProduct || prevStock !== newStock) {
    const movId = generateId();
    const delta = newStock - prevStock;
    const movement: StockMovement = {
      id: movId,
      productId,
      productCode: productDoc.code,
      productName: productDoc.name,
      mainCategory: resolvedMainCategory,
      type: !existingProduct ? 'initial' : delta > 0 ? 'restock' : 'adjustment',
      quantityDelta: delta,
      previousStock: prevStock,
      newStock,
      note: (
        input.stockNote?.trim() ||
        (!existingProduct ? 'প্রারম্ভিক স্টক এন্ট্রি' : 'অ্যাডমিন কর্তৃক স্টক হালনাগাদ')
      ).slice(0, 300),
      createdByUid: actor.uid,
      createdByName: actor.displayName.slice(0, 120),
      createdAt: nowIso,
    };
    batch.set(doc(db, 'stockMovements', movId), movement);
  }

  try {
    await batch.commit();
    return productId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${productId}`);
    throw err;
  }
}

export async function regenerateProductBarcode(
  productId: string,
  nextBarcodeValue: string,
  existingProducts: Product[],
  actor: UserRoleProfile
): Promise<string> {
  if (actor.role !== 'owner') {
    throw new Error('বারকোড পরিবর্তনের অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }
  const clean = sanitizeBarcodeInput(nextBarcodeValue);
  if (!clean) {
    throw new Error('সঠিক বারকোড কোড লিখুন (ইংরেজি অক্ষর, সংখ্যা, - বা _ )।');
  }
  const conflict = existingProducts.find(
    (p) =>
      p.id !== productId &&
      (sanitizeBarcodeInput(p.barcodeValue || '') === clean ||
        sanitizeBarcodeInput(p.code) === clean)
  );
  if (conflict) {
    throw new Error(`"${clean}" বারকোডটি ইতিমধ্যেই "${conflict.name}" পণ্যে ব্যবহৃত হয়েছে।`);
  }
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'products', productId), {
      barcodeValue: clean,
      updatedAt: nowIso,
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
    throw err;
  }
}

export async function toggleCloudProductFeatured(
  productId: string,
  isFeatured: boolean,
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('শুধুমাত্র মালিক (Owner) Featured স্টার পরিবর্তন করতে পারবেন।');
  }
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'products', productId), {
      isFeatured,
      updatedAt: nowIso,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteCloudProduct(productId: string, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('পণ্য মুছে ফেলার অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }
  // Delete any additional gallery images first while parent doc still exists for security rules
  await deleteAllProductGalleryImages(productId);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'products', productId));
  batch.delete(doc(db, 'productCosts', productId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function deleteCloudProductsBulk(productIds: string[], actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('পণ্য মুছে ফেলার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  for (const productId of uniqueIds) {
    await deleteAllProductGalleryImages(productId);
  }

  try {
    // Each product removes 2 docs (products + productCosts), so chunk by 200 products (400 writes)
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const batch = writeBatch(db);
      for (const productId of uniqueIds.slice(i, i + 200)) {
        batch.delete(doc(db, 'products', productId));
        batch.delete(doc(db, 'productCosts', productId));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'products/bulk');
  }
}

export async function deleteCloudCustomers(customerIds: string[], actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('কাস্টমার মুছে ফেলার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const uniqueIds = Array.from(new Set(customerIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  try {
    for (let i = 0; i < uniqueIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const customerId of uniqueIds.slice(i, i + 400)) {
        batch.delete(doc(db, 'customers', customerId));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'customers/bulk');
  }
}

export interface CreateCloudInvoiceInput {
  invoiceType: InvoiceType;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  invoiceDate?: string;
  invoiceTime?: string;
  simpleTotalAmount?: number;
  simpleDescription?: string;
  items?: Array<{
    productId?: string;
    productCode?: string;
    mainCategory?: MainCategory;
    description: string;
    quantity: number;
    unitPrice: number; // Final negotiated selling price
  }>;
  discount?: number;
  initialPayments?: Array<{
    amount: number;
    method: PaymentMethod;
    paymentDate?: string;
    reference?: string;
    note?: string;
  }>;
  allowAdvance?: boolean;
  notes?: string;
}

async function allocateNextInvoiceNumber(
  prefix: string,
  existingInvoices: Invoice[],
  fallbackNextSeq: number
): Promise<{ invoiceNumber: string; nextSeqWritten: number }> {
  const used = new Set(existingInvoices.map((i) => i.invoiceNumber));
  const counterRef = doc(db, 'counters', 'invoiceSeq');

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const allocatedSeq = await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        let seq = snap.exists() ? Number((snap.data() as { nextSeq?: number }).nextSeq ?? 1) : fallbackNextSeq;
        if (!Number.isFinite(seq) || seq < 1) seq = 1;
        while (used.has(formatInvoiceNumber(prefix, seq))) {
          seq += 1;
        }
        tx.set(counterRef, { nextSeq: seq + 1, updatedAt: new Date().toISOString() });
        return seq;
      });
      return { invoiceNumber: formatInvoiceNumber(prefix, allocatedSeq), nextSeqWritten: allocatedSeq + 1 };
    } catch {
      // Fallback safely if connection drops mid-transaction
    }
  }

  let seq = Math.max(1, fallbackNextSeq);
  while (used.has(formatInvoiceNumber(prefix, seq))) {
    seq += 1;
  }
  return { invoiceNumber: formatInvoiceNumber(prefix, seq), nextSeqWritten: seq + 1 };
}

export async function createCloudInvoice(params: {
  input: CreateCloudInvoiceInput;
  products: Product[];
  productCosts: ProductCost[] | null;
  customers: Customer[];
  existingInvoices: Invoice[];
  settings: BusinessSettings;
  nextSeqPreview: number;
  actor: UserRoleProfile;
}): Promise<Invoice> {
  const { input, products, productCosts, customers, existingInvoices, settings, nextSeqPreview, actor } = params;

  const customerName = input.customerName.trim().slice(0, 160);
  if (!customerName) throw new Error('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
  const cleanPhone = normalizePhone(input.customerPhone ?? '').slice(0, 40);

  const productsById = new Map(products.map((p) => [p.id, p]));
  const costsById = new Map((productCosts ?? []).map((c) => [c.productId, c]));

  let items: InvoiceItem[] = [];
  let subtotal = 0;
  const stockDeductions = new Map<string, number>();

  if (input.invoiceType === 'simple') {
    const amount = roundMoney(Number(input.simpleTotalAmount ?? 0));
    if (amount <= 0) throw new Error('মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে।');
    subtotal = amount;
  } else {
    const rawItems = input.items ?? [];
    if (rawItems.length === 0) throw new Error('কমপক্ষে একটি পণ্য যোগ করুন।');

    items = rawItems.map((row) => {
      const qty = Number(row.quantity);
      const price = roundMoney(Number(row.unitPrice));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('পণ্যের পরিমাণ ০-এর বেশি হতে হবে।');
      }
      if (!Number.isFinite(price) || price <= 0) {
        throw new Error(`"${row.description || 'পণ্য'}"-এর চূড়ান্ত বিক্রয়মূল্য ০ টাকার বেশি হতে হবে।`);
      }

      let itemMainCategory: MainCategory | undefined = row.mainCategory;
      if (row.productId) {
        const prod = productsById.get(row.productId);
        if (!prod) throw new Error('নির্বাচিত পণ্যটি ইনভেন্টরিতে খুঁজে পাওয়া যায়নি।');
        const totalNeed = (stockDeductions.get(prod.id) ?? 0) + qty;
        if (totalNeed > prod.stockQuantity) {
          throw new Error(
            `"${prod.name}" (${prod.code}) পর্যাপ্ত স্টকে নেই! বর্তমান স্টক: ${prod.stockQuantity}টি।`
          );
        }
        stockDeductions.set(prod.id, totalNeed);
        itemMainCategory = inferMainCategory(prod);
      }

      const lineTotal = mulMoney(qty, price);
      return stripUndefined({
        id: generateId(),
        productId: row.productId || undefined,
        productCode: row.productCode?.trim() || undefined,
        mainCategory: itemMainCategory,
        description: (row.description.trim() || 'পণ্য').slice(0, 160),
        quantity: qty,
        unitPrice: price,
        lineTotal,
      });
    });

    subtotal = roundMoney(items.reduce((s, it) => s + it.lineTotal, 0));
    if (subtotal <= 0) throw new Error('ইনভয়েসের মোট মূল্য ০ টাকার বেশি হতে হবে।');
  }

  const discount = roundMoney(Math.max(0, Number(input.discount ?? 0)));
  if (toPaisa(discount) > toPaisa(subtotal)) {
    throw new Error('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const invoiceDate =
    input.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)
      ? input.invoiceDate
      : getDhakaDateString();
  const invoiceTime =
    input.invoiceTime && /^\d{2}:\d{2}$/.test(input.invoiceTime)
      ? input.invoiceTime
      : getDhakaTimeString();

  const payments: PaymentEntry[] = [];
  for (const p of input.initialPayments ?? []) {
    const amt = roundMoney(Number(p.amount));
    if (amt < 0 || !Number.isFinite(amt)) throw new Error('পেমেন্টের পরিমাণ সঠিক নয়।');
    if (amt > 0) {
      payments.push(
        stripUndefined({
          id: generateId(),
          amount: amt,
          method: p.method,
          paymentDate: p.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(p.paymentDate) ? p.paymentDate : invoiceDate,
          paymentTime: getDhakaTimeString(),
          reference: p.reference?.trim() || undefined,
          note: p.note?.trim() || undefined,
          recordedByUid: actor.uid,
          recordedByName: actor.displayName,
          createdAt: nowIso,
        })
      );
    }
  }

  const financials = computeInvoiceFinancials({
    subtotal,
    discount,
    payments,
    allowAdvance: Boolean(input.allowAdvance),
  });

  if (financials.isOverpaid && !input.allowAdvance) {
    throw new Error('পরিশোধিত টাকা মোট বিলের চেয়ে বেশি হতে পারবে না।');
  }

  const { invoiceNumber, nextSeqWritten } = await allocateNextInvoiceNumber(
    settings.invoicePrefix,
    existingInvoices,
    nextSeqPreview
  );

  // Match or create customer
  let matchedCustomer: Customer | undefined;
  if (input.customerId) {
    matchedCustomer = customers.find((c) => c.id === input.customerId);
  }
  if (!matchedCustomer && cleanPhone) {
    matchedCustomer = customers.find((c) => c.phone === cleanPhone);
  }
  if (!matchedCustomer && !cleanPhone) {
    matchedCustomer = customers.find((c) => c.name === customerName && !c.phone);
  }

  const customerDoc: Customer = matchedCustomer
    ? stripUndefined({
        ...matchedCustomer,
        name: customerName,
        phone: cleanPhone || matchedCustomer.phone,
        updatedAt: nowIso,
      })
    : {
        id: generateId(),
        name: customerName,
        phone: cleanPhone,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  const invoiceId = generateId();
  const auditEntry: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'created',
    actorUid: actor.uid,
    actorName: actor.displayName,
    summary: `ইনভয়েস তৈরি (${invoiceNumber}) — তৈরি করেছেন: ${actor.displayName} (${actor.role === 'owner' ? 'মালিক' : 'স্টাফ'}) · মোট ৳${financials.grandTotal}`,
  };

  const invoiceDoc: Invoice = stripUndefined({
    id: invoiceId,
    invoiceNumber,
    invoiceType: input.invoiceType,
    customerId: customerDoc.id,
    customerName: customerDoc.name,
    customerPhone: customerDoc.phone,
    invoiceDate,
    invoiceTime,
    items,
    simpleDescription: input.invoiceType === 'simple' ? input.simpleDescription?.trim().slice(0, 300) || undefined : undefined,
    subtotal: financials.subtotal,
    discount: financials.discount,
    grandTotal: financials.grandTotal,
    payments,
    totalPaid: financials.totalPaid,
    dueAmount: financials.dueAmount,
    advanceAmount: financials.advanceAmount,
    status: financials.status,
    notes: input.notes?.trim().slice(0, 500) || undefined,
    auditHistory: [auditEntry],
    profitSynced: actor.role === 'owner',
    createdByUid: actor.uid,
    createdByName: actor.displayName.slice(0, 120),
    createdByRole: actor.role,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'customers', customerDoc.id), customerDoc);
  batch.set(doc(db, 'invoices', invoiceId), invoiceDoc);

  // If offline fallback allocated seq, still queue counter update
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    batch.set(doc(db, 'counters', 'invoiceSeq'), { nextSeq: nextSeqWritten, updatedAt: nowIso });
  }

  // Deduct stock & log stock movements
  for (const [productId, deductedQty] of stockDeductions.entries()) {
    const prod = productsById.get(productId)!;
    const newStock = Math.max(0, prod.stockQuantity - deductedQty);
    batch.update(doc(db, 'products', productId), {
      stockQuantity: newStock,
      updatedAt: nowIso,
    });

    const movId = generateId();
    const mov: StockMovement = {
      id: movId,
      productId,
      productCode: prod.code,
      productName: prod.name,
      mainCategory: inferMainCategory(prod),
      type: 'sale_deduction',
      quantityDelta: -deductedQty,
      previousStock: prod.stockQuantity,
      newStock,
      invoiceNumber,
      note: `বিক্রয় ইনভয়েস ${invoiceNumber} (${customerDoc.name})`,
      createdByUid: actor.uid,
      createdByName: actor.displayName.slice(0, 120),
      createdAt: nowIso,
    };
    batch.set(doc(db, 'stockMovements', movId), mov);
  }

  // Owner writes private Sales & Profit Ledger entries atomically
  if (actor.role === 'owner') {
    const entries = buildProfitLedgerEntriesForInvoice(invoiceDoc, costsById);
    for (const entry of entries) {
      batch.set(doc(db, 'salesProfitLedger', entry.id), entry);
    }
  }

  try {
    await batch.commit();
    return invoiceDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invoices/${invoiceId}`);
  }
}

function buildProfitLedgerEntriesForInvoice(
  invoice: Invoice,
  costsById: Map<string, ProductCost>
): SalesProfitLedgerEntry[] {
  const status: 'active' | 'cancelled' = invoice.status === 'cancelled' ? 'cancelled' : 'active';
  const nowIso = new Date().toISOString();

  if (invoice.invoiceType === 'simple') {
    const entryId = `ledger_${invoice.id}_simple`;
    return [
      {
        id: entryId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        saleDate: invoice.invoiceDate,
        saleTime: invoice.invoiceTime,
        customerName: invoice.customerName,
        customerPhone: invoice.customerPhone,
        productId: 'simple_sale',
        productCode: 'SIMPLE',
        productName: (invoice.simpleDescription || 'সাধারণ বিক্রয়').slice(0, 160),
        quantity: 1,
        purchaseCostPerUnit: 0,
        finalSellingPricePerUnit: invoice.subtotal,
        unitProfit: invoice.subtotal,
        totalPurchaseCost: 0,
        totalSellingAmount: invoice.subtotal,
        grossProfit: invoice.subtotal,
        invoiceDiscount: invoice.discount,
        status,
        soldByUid: invoice.createdByUid || 'unknown',
        soldByName: (invoice.createdByName || DEFAULT_SHOP_NAME).slice(0, 120),
        createdAt: invoice.createdAt || nowIso,
        updatedAt: nowIso,
      },
    ];
  }

  return invoice.items.map((item, idx) => {
    const costRecord = item.productId ? costsById.get(item.productId) : undefined;
    const purchaseCostPerUnit = roundMoney(costRecord?.purchaseCost ?? 0);
    const finalSellingPricePerUnit = roundMoney(item.unitPrice);
    const qty = Math.max(1, item.quantity);
    const unitProfit = roundMoney(finalSellingPricePerUnit - purchaseCostPerUnit);
    const totalPurchaseCost = mulMoney(qty, purchaseCostPerUnit);
    const totalSellingAmount = mulMoney(qty, finalSellingPricePerUnit);
    const grossProfit = roundMoney(unitProfit * qty);
    const resolvedCategory = inferMainCategory({
      mainCategory: item.mainCategory,
      code: item.productCode,
      name: item.description,
    });

    return {
      id: `ledger_${invoice.id}_${idx}`,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      saleDate: invoice.invoiceDate,
      saleTime: invoice.invoiceTime,
      customerName: invoice.customerName,
      customerPhone: invoice.customerPhone,
      productId: item.productId || 'manual_item',
      productCode: item.productCode || 'CUSTOM',
      productName: item.description.slice(0, 160),
      mainCategory: resolvedCategory,
      quantity: qty,
      purchaseCostPerUnit,
      finalSellingPricePerUnit,
      unitProfit,
      totalPurchaseCost,
      totalSellingAmount,
      grossProfit,
      invoiceDiscount: idx === 0 ? invoice.discount : 0,
      status,
      soldByUid: invoice.createdByUid || 'unknown',
      soldByName: (invoice.createdByName || DEFAULT_SHOP_NAME).slice(0, 120),
      createdAt: invoice.createdAt || nowIso,
      updatedAt: nowIso,
    };
  });
}

export async function syncPendingStaffProfitLedger(
  invoices: Invoice[],
  productCosts: ProductCost[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') return 0;
  const unsynced = invoices.filter((inv) => inv.profitSynced === false);
  if (unsynced.length === 0) return 0;

  const costsById = new Map(productCosts.map((c) => [c.productId, c]));
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  for (const inv of unsynced) {
    const entries = buildProfitLedgerEntriesForInvoice(inv, costsById);
    for (const entry of entries) {
      batch.set(doc(db, 'salesProfitLedger', entry.id), entry);
    }
    batch.update(doc(db, 'invoices', inv.id), {
      profitSynced: true,
      updatedAt: nowIso,
    });
  }

  try {
    await batch.commit();
    return unsynced.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'salesProfitLedger');
  }
}

export async function addCloudPayments(params: {
  invoice: Invoice;
  entries: Array<{
    amount: number;
    method: PaymentMethod;
    paymentDate?: string;
    reference?: string;
    note?: string;
  }>;
  allowAdvance?: boolean;
  actor: UserRoleProfile;
}): Promise<void> {
  const { invoice, entries, allowAdvance, actor } = params;
  if (actor.role !== 'owner') {
    throw new Error('পেমেন্ট আপডেট করার অনুমতি শুধুমাত্র অ্যাডমিন/মালিকের রয়েছে।');
  }
  if (invoice.status === 'cancelled') {
    throw new Error('বাতিলকৃত ইনভয়েসে পেমেন্ট যোগ করা যাবে না।');
  }

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const defaultDate = getDhakaDateString();
  const defaultTime = getDhakaTimeString();

  const newEntries: PaymentEntry[] = [];
  for (const e of entries) {
    const amt = roundMoney(Number(e.amount));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const refStr = e.reference?.trim();
    if (refStr) {
      const dup = [...invoice.payments, ...newEntries].some(
        (existingPay) =>
          existingPay.reference &&
          existingPay.reference.toLowerCase() === refStr.toLowerCase() &&
          existingPay.method === e.method
      );
      if (dup) {
        throw new Error(`ট্রানজেকশন রেফারেন্স "${refStr}" ইতিমধ্যেই এই বিলে যুক্ত আছে।`);
      }
    }
    const rapidDup = invoice.payments.some((existingPay) => {
      if (existingPay.method !== e.method) return false;
      if (Math.abs(existingPay.amount - amt) > 0.001) return false;
      const existingMs = Date.parse(existingPay.createdAt || '');
      return Number.isFinite(existingMs) && Math.abs(nowMs - existingMs) < 15_000;
    });
    if (rapidDup && !refStr) {
      throw new Error('একই পরিমাণ পেমেন্ট মাত্রই জমা দেওয়া হয়েছে। অনুগ্রহ করে পেমেন্ট হিস্ট্রি যাচাই করুন।');
    }
    newEntries.push(
      stripUndefined({
        id: generateId(),
        amount: amt,
        method: e.method,
        paymentDate: e.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(e.paymentDate) ? e.paymentDate : defaultDate,
        paymentTime: defaultTime,
        reference: refStr || undefined,
        note: e.note?.trim() || undefined,
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
        createdAt: nowIso,
      })
    );
  }

  if (newEntries.length === 0) {
    throw new Error('পেমেন্টের সঠিক পরিমাণ লিখুন।');
  }

  const combinedPayments = [...invoice.payments, ...newEntries];
  const financials = computeInvoiceFinancials({
    subtotal: invoice.subtotal,
    discount: invoice.discount,
    payments: combinedPayments,
    allowAdvance: Boolean(allowAdvance),
  });

  if (financials.isOverpaid && !allowAdvance) {
    throw new Error(`বকেয়া ৳${invoice.dueAmount}-এর বেশি টাকা নেওয়া যাবে না।`);
  }

  const addedSum = roundMoney(newEntries.reduce((s, p) => s + p.amount, 0));
  const audit: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'payment_added',
    actorUid: actor.uid,
    actorName: actor.displayName,
    summary: `পেমেন্ট জমা ৳${addedSum} (${actor.displayName}) — বর্তমান বকেয়া ৳${financials.dueAmount}`,
  };

  const customerPaymentHistory = combinedPayments.slice(-50).map((p) =>
    stripUndefined({
      id: p.id,
      amount: p.amount,
      method: p.method,
      paymentDate: p.paymentDate,
      paymentTime: p.paymentTime,
      reference: p.reference,
      note: p.note,
      createdAt: p.createdAt,
    })
  );

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'invoices', invoice.id),
      stripUndefined({
        ...invoice,
        payments: combinedPayments,
        totalPaid: financials.totalPaid,
        dueAmount: financials.dueAmount,
        advanceAmount: financials.advanceAmount,
        status: financials.status,
        auditHistory: [...invoice.auditHistory, audit],
        updatedAt: nowIso,
      })
    );
    if (invoice.orderId && invoice.orderId.startsWith('ord_')) {
      const requestDocId = invoice.orderId.slice(4);
      batch.update(doc(db, 'orders', invoice.orderId), {
        paymentStatus: financials.status,
        totalPaid: financials.totalPaid,
        dueAmount: financials.dueAmount,
        paymentHistory: customerPaymentHistory,
        updatedAt: nowIso,
      });
      if (requestDocId) {
        batch.update(doc(db, 'orderRequests', requestDocId), {
          paymentStatus: financials.status,
          totalPaid: financials.totalPaid,
          dueAmount: financials.dueAmount,
          paymentHistory: customerPaymentHistory,
          updatedAt: nowIso,
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function saveCourierMeta(params: {
  invoiceId?: string;
  orderId?: string;
  provider: 'manual' | 'steadfast' | 'pathao';
  instructions?: string;
  consignmentId?: string;
  trackingCode?: string;
  actor: UserRoleProfile;
}): Promise<void> {
  if (params.actor.role !== 'owner' && params.actor.role !== 'staff') {
    throw new Error('কুরিয়ার তথ্য সংরক্ষণের অনুমতি নেই।');
  }
  const nowIso = new Date().toISOString();
  const meta = stripUndefined({
    provider: params.provider,
    instructions: (params.instructions ?? '').trim().slice(0, 300) || undefined,
    consignmentId: (params.consignmentId ?? '').trim().slice(0, 80) || undefined,
    trackingCode: (params.trackingCode ?? '').trim().slice(0, 80) || undefined,
    updatedAt: nowIso,
  });
  const batch = writeBatch(db);
  let hasWrite = false;
  if (params.invoiceId) {
    batch.update(doc(db, 'invoices', params.invoiceId), {
      courierMeta: meta,
      updatedAt: nowIso,
    });
    hasWrite = true;
  }
  if (params.orderId) {
    batch.update(doc(db, 'orders', params.orderId), {
      courierMeta: meta,
      updatedAt: nowIso,
    });
    hasWrite = true;
  }
  if (!hasWrite) return;
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, params.invoiceId ? `invoices/${params.invoiceId}` : `orders/${params.orderId}`);
  }
}

export async function updateCloudInvoiceDetails(params: {
  invoice: Invoice;
  customerName: string;
  customerPhone: string;
  invoiceDate: string;
  invoiceTime: string;
  simpleTotalAmount?: number;
  simpleDescription?: string;
  items?: Array<{
    id?: string;
    productId?: string;
    productCode?: string;
    mainCategory?: MainCategory;
    description: string;
    quantity: number;
    unitPrice: number;
  }>;
  discount: number;
  notes?: string;
  products: Product[];
  productCosts: ProductCost[];
  ledgerEntries?: SalesProfitLedgerEntry[];
  actor: UserRoleProfile;
}): Promise<void> {
  const { invoice, products, productCosts, ledgerEntries: existingLedger = [], actor } = params;
  if (actor.role !== 'owner') {
    throw new Error('ইনভয়েস সংশোধনের অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }
  if (invoice.status === 'cancelled') {
    throw new Error('বাতিলকৃত ইনভয়েস পরিবর্তন করা যাবে না।');
  }

  const customerName = params.customerName.trim().slice(0, 160);
  if (!customerName) throw new Error('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
  const cleanPhone = normalizePhone(params.customerPhone).slice(0, 40);

  let items: InvoiceItem[] = invoice.items;
  let subtotal = invoice.subtotal;

  if (invoice.invoiceType === 'simple') {
    subtotal = roundMoney(Number(params.simpleTotalAmount ?? invoice.subtotal));
    if (subtotal <= 0) throw new Error('মোট বিক্রয় মূল্য ০ টাকার বেশি হতে হবে।');
  } else {
    const rawItems = params.items ?? [];
    if (rawItems.length === 0) throw new Error('কমপক্ষে একটি পণ্য থাকতে হবে।');
    const prodMap = new Map(products.map((p) => [p.id, p]));
    items = rawItems.map((row) => {
      const qty = Number(row.quantity);
      const price = roundMoney(Number(row.unitPrice));
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('পণ্যের পরিমাণ ০-এর বেশি হতে হবে।');
      if (!Number.isFinite(price) || price < 0) throw new Error('পণ্যের বিক্রয় মূল্য সঠিক নয়।');
      const prod = row.productId ? prodMap.get(row.productId) : undefined;
      return stripUndefined({
        id: row.id || generateId(),
        productId: row.productId || undefined,
        productCode: row.productCode || undefined,
        mainCategory: prod ? inferMainCategory(prod) : row.mainCategory,
        description: (row.description.trim() || 'পণ্য').slice(0, 160),
        quantity: qty,
        unitPrice: price,
        lineTotal: mulMoney(qty, price),
      });
    });
    const preservedDelivery = Math.max(0, Number(invoice.deliveryCharge ?? 0));
    const preservedOther = Math.max(0, Number(invoice.otherCharges ?? 0));
    subtotal = roundMoney(
      items.reduce((s, it) => s + it.lineTotal, 0) + preservedDelivery + preservedOther
    );
  }

  const discount = roundMoney(Math.max(0, Number(params.discount ?? 0)));
  if (toPaisa(discount) > toPaisa(subtotal)) {
    throw new Error('ডিসকাউন্ট মোট মূল্যের চেয়ে বেশি হতে পারবে না।');
  }

  const financials = computeInvoiceFinancials({
    subtotal,
    discount,
    payments: invoice.payments,
    allowAdvance: invoice.advanceAmount > 0,
  });

  if (financials.isOverpaid && invoice.advanceAmount === 0) {
    throw new Error('নতুন গ্র্যান্ড টোটাল ইতিমধ্যেই পরিশোধিত টাকার চেয়ে কম হতে পারবে না।');
  }

  const nowIso = new Date().toISOString();
  const audit: AuditEntry = {
    id: generateId(),
    timestamp: nowIso,
    action: 'edited',
    actorUid: actor.uid,
    actorName: actor.displayName,
    summary: `সংশোধন করেছেন ${actor.displayName} — নতুন মোট ৳${financials.grandTotal}, বকেয়া ৳${financials.dueAmount}`,
  };

  const updatedInvoice: Invoice = stripUndefined({
    ...invoice,
    customerName,
    customerPhone: cleanPhone,
    invoiceDate: /^\d{4}-\d{2}-\d{2}$/.test(params.invoiceDate) ? params.invoiceDate : invoice.invoiceDate,
    invoiceTime: /^\d{2}:\d{2}$/.test(params.invoiceTime) ? params.invoiceTime : invoice.invoiceTime,
    items,
    simpleDescription: invoice.invoiceType === 'simple' ? params.simpleDescription?.trim().slice(0, 300) || undefined : undefined,
    subtotal: financials.subtotal,
    discount: financials.discount,
    grandTotal: financials.grandTotal,
    totalPaid: financials.totalPaid,
    dueAmount: financials.dueAmount,
    advanceAmount: financials.advanceAmount,
    status: financials.status,
    notes: params.notes?.trim().slice(0, 500) || undefined,
    auditHistory: [...invoice.auditHistory, audit],
    profitSynced: true,
    updatedAt: nowIso,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'invoices', invoice.id), updatedInvoice);
  if (invoice.orderId && invoice.orderId.startsWith('ord_')) {
    const requestDocId = invoice.orderId.slice(4);
    const syncPatch = {
      paymentStatus: financials.status,
      totalPaid: financials.totalPaid,
      dueAmount: financials.dueAmount,
      updatedAt: nowIso,
    };
    batch.update(doc(db, 'orders', invoice.orderId), syncPatch);
    if (requestDocId) {
      batch.update(doc(db, 'orderRequests', requestDocId), syncPatch);
    }
  }

  // Sync stock deltas if quantities changed on product-linked items
  const oldQtyByProduct = new Map<string, number>();
  for (const it of invoice.items) {
    if (it.productId) oldQtyByProduct.set(it.productId, (oldQtyByProduct.get(it.productId) ?? 0) + it.quantity);
  }
  const newQtyByProduct = new Map<string, number>();
  for (const it of items) {
    if (it.productId) newQtyByProduct.set(it.productId, (newQtyByProduct.get(it.productId) ?? 0) + it.quantity);
  }

  const productsById = new Map(products.map((p) => [p.id, p]));
  const allAffectedProductIds = new Set([...oldQtyByProduct.keys(), ...newQtyByProduct.keys()]);
  for (const pid of allAffectedProductIds) {
    const prod = productsById.get(pid);
    if (!prod) continue;
    const oldQ = oldQtyByProduct.get(pid) ?? 0;
    const newQ = newQtyByProduct.get(pid) ?? 0;
    const diffSold = newQ - oldQ; // positive means more sold => stock decreases
    if (diffSold !== 0) {
      const nextStock = prod.stockQuantity - diffSold;
      if (nextStock < 0) {
        throw new Error(`"${prod.name}"-এর পর্যাপ্ত স্টক নেই (বর্তমান স্টক: ${prod.stockQuantity})।`);
      }
      batch.update(doc(db, 'products', pid), { stockQuantity: nextStock, updatedAt: nowIso });
      const movId = generateId();
      batch.set(doc(db, 'stockMovements', movId), {
        id: movId,
        productId: pid,
        productCode: prod.code,
        productName: prod.name,
        mainCategory: inferMainCategory(prod),
        type: diffSold > 0 ? 'sale_deduction' : 'return_restore',
        quantityDelta: -diffSold,
        previousStock: prod.stockQuantity,
        newStock: nextStock,
        invoiceNumber: invoice.invoiceNumber,
        note: `ইনভয়েস ${invoice.invoiceNumber} সংশোধন`,
        createdByUid: actor.uid,
        createdByName: actor.displayName.slice(0, 120),
        createdAt: nowIso,
      });
    }
  }

  // Update salesProfitLedger entries & cancel removed rows
  const costsById = new Map(productCosts.map((c) => [c.productId, c]));
  const nextLedgerEntries = buildProfitLedgerEntriesForInvoice(updatedInvoice, costsById);
  const nextIds = new Set(nextLedgerEntries.map((e) => e.id));
  for (const prev of existingLedger) {
    if (prev.invoiceId === invoice.id && !nextIds.has(prev.id) && prev.status !== 'cancelled') {
      batch.update(doc(db, 'salesProfitLedger', prev.id), {
        status: 'cancelled',
        updatedAt: nowIso,
      });
    }
  }
  for (const entry of nextLedgerEntries) {
    batch.set(doc(db, 'salesProfitLedger', entry.id), entry);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function cancelCloudInvoice(params: {
  invoice: Invoice;
  reason: string;
  products: Product[];
  ledgerEntries: SalesProfitLedgerEntry[];
  actor: UserRoleProfile;
  skipStockRestore?: boolean;
}): Promise<void> {
  const { invoice, reason, ledgerEntries, actor, skipStockRestore = false } = params;
  if (actor.role !== 'owner') {
    throw new Error('ইনভয়েস বাতিল (VOID) করার অনুমতি শুধুমাত্র মালিকের (Owner) রয়েছে।');
  }

  const cleanReason = reason.trim().slice(0, 300);
  if (!cleanReason) {
    throw new Error('ইনভয়েস বাতিলের কারণ অবশ্যই লিখতে হবে।');
  }

  const invoiceRef = doc(db, 'invoices', invoice.id);

  // Collect candidate ledger IDs (both subscribed entries and deterministic IDs)
  const candidateLedgerIds = new Set<string>();
  for (const e of ledgerEntries) {
    if (e.invoiceId === invoice.id) {
      candidateLedgerIds.add(e.id);
    }
  }
  if (invoice.invoiceType === 'simple') {
    candidateLedgerIds.add(`ledger_${invoice.id}_simple`);
  } else {
    invoice.items.forEach((_, idx) => {
      candidateLedgerIds.add(`ledger_${invoice.id}_${idx}`);
    });
  }

  try {
    await runTransaction(db, async (tx) => {
      // Phase 1: All reads MUST occur before any writes inside a Firestore transaction
      const invSnap = await tx.get(invoiceRef);
      if (!invSnap.exists()) {
        throw new Error('ইনভয়েসটি ডাটাবেজে খুঁজে পাওয়া যায়নি।');
      }

      const freshInvoice = invSnap.data() as Invoice;
      if (freshInvoice.status === 'cancelled') {
        throw new Error('এই ইনভয়েসটি ইতিমধ্যেই বাতিল (VOID) করা হয়েছে।');
      }

      // Also include deterministic ledger IDs derived from freshInvoice
      if (freshInvoice.invoiceType === 'simple') {
        candidateLedgerIds.add(`ledger_${freshInvoice.id}_simple`);
      } else {
        freshInvoice.items.forEach((_, idx) => {
          candidateLedgerIds.add(`ledger_${freshInvoice.id}_${idx}`);
        });
      }

      const restoreByProduct = new Map<string, number>();
      for (const it of freshInvoice.items) {
        if (it.productId && it.quantity > 0) {
          restoreByProduct.set(it.productId, (restoreByProduct.get(it.productId) ?? 0) + it.quantity);
        }
      }

      const productSnapshots: Array<{
        pid: string;
        restoreQty: number;
        prod: Product;
      }> = [];

      for (const [pid, restoreQty] of restoreByProduct.entries()) {
        const prodSnap = await tx.get(doc(db, 'products', pid));
        if (prodSnap.exists()) {
          productSnapshots.push({
            pid,
            restoreQty,
            prod: prodSnap.data() as Product,
          });
        }
      }

      const ledgerRefsToCancel: Array<{ ref: ReturnType<typeof doc>; currentStatus: string }> = [];
      for (const entryId of candidateLedgerIds) {
        const ref = doc(db, 'salesProfitLedger', entryId);
        const snap = await tx.get(ref);
        if (snap.exists()) {
          const data = snap.data() as SalesProfitLedgerEntry;
          if (data.status !== 'cancelled') {
            ledgerRefsToCancel.push({ ref, currentStatus: data.status });
          }
        }
      }

      // Phase 2: Atomic writes — void invoice, reverse payment/due, restore stock, cancel ledger
      const nowIso = new Date().toISOString();
      const reversedPaid = roundMoney(freshInvoice.totalPaid || 0);
      const prevDue = roundMoney(freshInvoice.dueAmount || 0);
      const actorName = actor.displayName.trim().slice(0, 120) || 'Owner';

      const summaryParts = [`বাতিল (VOID) করেছেন ${actorName}`, `কারণ: ${cleanReason}`];
      if (reversedPaid > 0) {
        summaryParts.push(`পরিশোধিত ৳${reversedPaid} রিভার্স হয়েছে`);
      }
      if (prevDue > 0) {
        summaryParts.push(`বকেয়া ৳${prevDue} সমন্বয় হয়েছে`);
      }

      const audit: AuditEntry = {
        id: generateId(),
        timestamp: nowIso,
        action: 'cancelled',
        actorUid: actor.uid,
        actorName,
        summary: summaryParts.join(' — '),
      };

      const cancelledInvoice: Invoice = stripUndefined({
        ...freshInvoice,
        status: 'cancelled' as const,
        totalPaid: 0,
        dueAmount: 0,
        advanceAmount: 0,
        reversedPaidAmount: reversedPaid,
        cancelledAt: nowIso,
        cancelledByUid: actor.uid,
        cancelledByName: actorName,
        cancelReason: cleanReason,
        auditHistory: [...freshInvoice.auditHistory, audit],
        updatedAt: nowIso,
      });

      tx.set(invoiceRef, cancelledInvoice);

      if (!skipStockRestore) {
        for (const { pid, restoreQty, prod } of productSnapshots) {
          const matchingItems = freshInvoice.items.filter(
            (it) => it.productId === pid && it.quantity > 0
          );
          let workingProd: Product = prod;
          const previousStock = Number(prod.stockQuantity) || 0;
          let finalNewStock = previousStock;
          let updatedVariants: ProductVariant[] | undefined = prod.variants;

          if (matchingItems.length > 0 && Array.isArray(prod.variants) && prod.variants.length > 0) {
            for (const it of matchingItems) {
              const res = restoreProductStock(
                workingProd,
                it.selectedSize || '',
                it.selectedColor || '',
                it.quantity
              );
              finalNewStock = res.newStock;
              updatedVariants = res.nextVariants;
              workingProd = {
                ...workingProd,
                stockQuantity: res.newStock,
                variants: res.nextVariants,
              };
            }
          } else {
            finalNewStock = previousStock + restoreQty;
          }

          const prodUpdate: Record<string, unknown> = {
            stockQuantity: finalNewStock,
            updatedAt: nowIso,
          };
          if (updatedVariants && updatedVariants.length > 0) {
            prodUpdate.variants = updatedVariants;
          }
          tx.update(doc(db, 'products', pid), prodUpdate);

          const movId = generateId();
          tx.set(doc(db, 'stockMovements', movId), {
            id: movId,
            productId: pid,
            productCode: prod.code,
            productName: prod.name,
            mainCategory: inferMainCategory(prod),
            type: 'cancel_restore',
            quantityDelta: restoreQty,
            previousStock,
            newStock: finalNewStock,
            invoiceNumber: freshInvoice.invoiceNumber,
            note: `ইনভয়েস ${freshInvoice.invoiceNumber} বাতিল — স্টক ফেরত (${cleanReason.slice(0, 120)})`,
            createdByUid: actor.uid,
            createdByName: actorName,
            createdAt: nowIso,
          });
        }
      }

      for (const item of ledgerRefsToCancel) {
        tx.update(item.ref, {
          status: 'cancelled',
          updatedAt: nowIso,
        });
      }
    });
    // Revoke any active public share links for this cancelled invoice
    void revokeSharedInvoicesForInvoice(invoice.id);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ইতিমধ্যেই বাতিল') ||
        err.message.includes('খুঁজে পাওয়া যায়নি') ||
        err.message.includes('বাতিলের কারণ'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function inviteOrUpdateAuthorizedUser(params: {
  email: string;
  displayName: string;
  role: UserRoleType;
  active: boolean;
  permissions?: UserPermissions;
  existingRoles: UserRoleProfile[];
  actor: UserRoleProfile;
}): Promise<void> {
  if (params.actor.role !== 'owner') {
    throw new Error('স্টাফ বা ইউজার পরিচালনার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }
  const parsedGmail = parseAuthorizedGmail(params.email);
  if (!parsedGmail.valid) {
    throw new Error(parsedGmail.error || 'সঠিক Gmail ঠিকানা লিখুন।');
  }
  const emailLower = parsedGmail.normalized;
  const rootEmailLower = BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();
  const actorIsRoot = params.actor.email.trim().toLowerCase() === rootEmailLower;

  if (emailLower === rootEmailLower && (!params.active || params.role !== 'owner')) {
    throw new Error('প্রধান মালিকের অ্যাকাউন্ট নিষ্ক্রিয় বা পরিবর্তন করা যাবে না।');
  }

  const nowIso = new Date().toISOString();
  const inviteRef = doc(db, 'authorizedUsers', emailLower);
  const existingSnap = await getDoc(inviteRef);
  const existingInvite = existingSnap.exists()
    ? (existingSnap.data() as AuthorizedUserInvite)
    : undefined;

  if (
    existingInvite?.role === 'owner' &&
    !actorIsRoot &&
    (!params.active || params.role !== 'owner')
  ) {
    throw new Error('অন্য মালিকের (Owner) অ্যাক্সেস শুধুমাত্র প্রধান মালিক পরিবর্তন করতে পারবেন।');
  }

  const cleanPermissions: UserPermissions =
    params.role === 'owner'
      ? { viewPurchasePrice: true }
      : {
          viewPurchasePrice: Boolean(
            params.permissions !== undefined
              ? params.permissions.viewPurchasePrice
              : existingInvite?.permissions?.viewPurchasePrice
          ),
        };

  const inviteDoc: AuthorizedUserInvite = {
    email: emailLower,
    displayName: (params.displayName.trim() || emailLower.split('@')[0]).slice(0, 120),
    role: params.role,
    active: params.active,
    permissions: cleanPermissions,
    invitedByUid: params.actor.uid,
    createdAt: existingInvite ? existingInvite.createdAt : nowIso,
    updatedAt: nowIso,
  };

  const emailHash = await hashEmailForAllowlist(emailLower);
  const batch = writeBatch(db);
  batch.set(inviteRef, inviteDoc);
  batch.set(doc(db, 'loginAllowlist', emailHash), {
    active: inviteDoc.active,
    updatedAt: nowIso,
  });

  // Sync existing claimed userRoles profile immediately so permission/revocation/role changes are instant
  const matchingRoleProfile = params.existingRoles.find((r) => r.email.toLowerCase() === emailLower);
  if (matchingRoleProfile) {
    batch.update(doc(db, 'userRoles', matchingRoleProfile.uid), {
      displayName: inviteDoc.displayName,
      role: inviteDoc.role,
      active: inviteDoc.active,
      permissions: cleanPermissions,
      updatedAt: nowIso,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `authorizedUsers/${emailLower}`);
  }
}

export async function changeAuthorizedUserEmail(params: {
  oldEmail: string;
  newEmail: string;
  displayName: string;
  role: UserRoleType;
  active: boolean;
  permissions?: UserPermissions;
  existingRoles: UserRoleProfile[];
  actor: UserRoleProfile;
}): Promise<void> {
  if (params.actor.role !== 'owner') {
    throw new Error('অনুমোদিত Gmail পরিবর্তনের ক্ষমতা শুধুমাত্র মালিকের রয়েছে।');
  }
  const oldLower = params.oldEmail.trim().toLowerCase();
  const parsedNew = parseAuthorizedGmail(params.newEmail);
  if (!parsedNew.valid) {
    throw new Error(parsedNew.error || 'সঠিক নতুন Gmail ঠিকানা লিখুন।');
  }
  const newLower = parsedNew.normalized;
  if (oldLower === newLower) {
    await inviteOrUpdateAuthorizedUser({
      email: newLower,
      displayName: params.displayName,
      role: params.role,
      active: params.active,
      permissions: params.permissions,
      existingRoles: params.existingRoles,
      actor: params.actor,
    });
    return;
  }

  const rootEmailLower = BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();
  const actorIsRoot = params.actor.email.trim().toLowerCase() === rootEmailLower;
  if (oldLower === rootEmailLower) {
    throw new Error('প্রধান মালিকের Gmail ঠিকানা পরিবর্তন করা যাবে না।');
  }

  const oldInviteRef = doc(db, 'authorizedUsers', oldLower);
  const oldSnap = await getDoc(oldInviteRef);
  if (oldSnap.exists()) {
    const oldData = oldSnap.data() as AuthorizedUserInvite;
    if (oldData.role === 'owner' && !actorIsRoot) {
      throw new Error('অন্য মালিকের (Owner) Gmail শুধুমাত্র প্রধান মালিক পরিবর্তন করতে পারবেন।');
    }
  }

  const newInviteRef = doc(db, 'authorizedUsers', newLower);
  const newSnap = await getDoc(newInviteRef);
  if (newSnap.exists()) {
    throw new Error('এই নতুন Gmail ঠিকানাটি ইতিমধ্যেই তালিকায় যুক্ত আছে।');
  }

  const nowIso = new Date().toISOString();
  const cleanPermissions: UserPermissions =
    params.role === 'owner'
      ? { viewPurchasePrice: true }
      : { viewPurchasePrice: Boolean(params.permissions?.viewPurchasePrice) };

  const newInviteDoc: AuthorizedUserInvite = {
    email: newLower,
    displayName: (params.displayName.trim() || newLower.split('@')[0]).slice(0, 120),
    role: params.role,
    active: params.active,
    permissions: cleanPermissions,
    invitedByUid: params.actor.uid,
    createdAt: oldSnap.exists() ? (oldSnap.data() as AuthorizedUserInvite).createdAt : nowIso,
    updatedAt: nowIso,
  };

  const [oldHash, newHash] = await Promise.all([
    hashEmailForAllowlist(oldLower),
    hashEmailForAllowlist(newLower),
  ]);

  const batch = writeBatch(db);
  batch.set(newInviteRef, newInviteDoc);
  batch.set(doc(db, 'loginAllowlist', newHash), {
    active: newInviteDoc.active,
    updatedAt: nowIso,
  });
  batch.delete(oldInviteRef);
  batch.delete(doc(db, 'loginAllowlist', oldHash));

  const oldRoleProfile = params.existingRoles.find((r) => r.email.toLowerCase() === oldLower);
  if (oldRoleProfile) {
    batch.update(doc(db, 'userRoles', oldRoleProfile.uid), {
      active: false,
      updatedAt: nowIso,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `authorizedUsers/${newLower}`);
  }
}

export async function removeAuthorizedInvite(
  email: string,
  existingRoles: UserRoleProfile[],
  actor: UserRoleProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('অনুমতি বাতিল করার ক্ষমতা শুধুমাত্র মালিকের রয়েছে।');
  }
  const emailLower = email.trim().toLowerCase();
  const rootEmailLower = BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();
  const actorIsRoot = actor.email.trim().toLowerCase() === rootEmailLower;

  if (emailLower === rootEmailLower) {
    throw new Error('প্রধান মালিকের অ্যাকাউন্ট মুছে ফেলা যাবে না।');
  }
  const inviteRef = doc(db, 'authorizedUsers', emailLower);
  const inviteSnap = await getDoc(inviteRef);
  if (inviteSnap.exists()) {
    const existingInvite = inviteSnap.data() as AuthorizedUserInvite;
    if (existingInvite.role === 'owner' && !actorIsRoot) {
      throw new Error('অন্য মালিকের (Owner) অ্যাকাউন্ট শুধুমাত্র প্রধান মালিক মুছে ফেলতে পারবেন।');
    }
  }

  const matchingRole = existingRoles.find((r) => r.email.toLowerCase() === emailLower);
  const emailHash = await hashEmailForAllowlist(emailLower);
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);
  batch.delete(inviteRef);
  batch.delete(doc(db, 'loginAllowlist', emailHash));
  if (matchingRole) {
    batch.update(doc(db, 'userRoles', matchingRole.uid), {
      active: false,
      updatedAt: nowIso,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `authorizedUsers/${emailLower}`);
  }
}

export async function checkLocalMigrationCandidate(existingCloudInvoices: Invoice[]): Promise<{
  hasLocalData: boolean;
  localInvoiceCount: number;
  localCustomerCount: number;
}> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return { hasLocalData: false, localInvoiceCount: 0, localCustomerCount: 0 };
  }
  if (localStorage.getItem('bapari_cloud_migrated_v1') === 'true') {
    return { hasLocalData: false, localInvoiceCount: 0, localCustomerCount: 0 };
  }
  try {
    const [localInvoices, localCustomers] = await Promise.all([getLocalInvoices(), getLocalCustomers()]);
    const cloudNums = new Set(existingCloudInvoices.map((i) => i.invoiceNumber));
    const unmigratedInvoices = localInvoices.filter((i) => !cloudNums.has(i.invoiceNumber));
    return {
      hasLocalData: unmigratedInvoices.length > 0 || localCustomers.length > 0,
      localInvoiceCount: unmigratedInvoices.length,
      localCustomerCount: localCustomers.length,
    };
  } catch {
    return { hasLocalData: false, localInvoiceCount: 0, localCustomerCount: 0 };
  }
}

export async function migrateLocalDataToCloud(
  existingCloudInvoices: Invoice[],
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') return 0;
  const [localSettings, localCustomers, localInvoices] = await Promise.all([
    getLocalSettings(),
    getLocalCustomers(),
    getLocalInvoices(),
  ]);

  const cloudNums = new Set(existingCloudInvoices.map((i) => i.invoiceNumber));
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  let migratedCount = 0;

  if (localSettings.address || localSettings.phone || localSettings.logoDataUrl) {
    batch.set(doc(db, 'businessSettings', 'public'), {
      shopName: isLegacyShoeBrandName(localSettings.shopName) ? DEFAULT_SHOP_NAME : localSettings.shopName || DEFAULT_SHOP_NAME,
      shopSubtitle: localSettings.shopSubtitle || DEFAULT_SHOP_SUBTITLE,
      ownerName: localSettings.ownerName || 'মোঃ হাফিজুর রহমান',
      address: localSettings.address || '',
      phone: localSettings.phone || '',
      logoDataUrl: localSettings.logoDataUrl || '',
      invoiceFooter: localSettings.invoiceFooter || 'ধন্যবাদ! আপনার আবার আসার আমন্ত্রণ রইল।',
      invoicePrefix: localSettings.invoicePrefix || 'BS-',
      updatedAt: nowIso,
      updatedByUid: actor.uid,
    });
  }

  for (const c of localCustomers) {
    batch.set(doc(db, 'customers', c.id), stripUndefined({ ...c }));
  }

  let maxSeq = localSettings.nextInvoiceSeq || 1;
  for (const inv of localInvoices) {
    if (cloudNums.has(inv.invoiceNumber)) continue;
    const migratedInv: Invoice = stripUndefined({
      ...inv,
      profitSynced: true,
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      createdByRole: 'owner' as UserRoleType,
    });
    batch.set(doc(db, 'invoices', migratedInv.id), migratedInv);
    const numMatch = inv.invoiceNumber.match(/(\d+)$/);
    if (numMatch) {
      maxSeq = Math.max(maxSeq, Number(numMatch[1]) + 1);
    }
    const entries = buildProfitLedgerEntriesForInvoice(migratedInv, new Map());
    for (const entry of entries) {
      batch.set(doc(db, 'salesProfitLedger', entry.id), entry);
    }
    migratedCount += 1;
  }

  batch.set(doc(db, 'counters', 'invoiceSeq'), {
    nextSeq: maxSeq,
    updatedAt: nowIso,
  });

  try {
    await batch.commit();
    localStorage.setItem('bapari_cloud_migrated_v1', 'true');
    return migratedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'migration');
  }
}

export async function exportFullCloudBackup(params: {
  settings: BusinessSettings;
  customers: Customer[];
  invoices: Invoice[];
  products: Product[];
  productCosts: ProductCost[];
  stockMovements: StockMovement[];
  salesProfitLedger: SalesProfitLedgerEntry[];
  authorizedUsers: AuthorizedUserInvite[];
  actor: UserRoleProfile;
}): Promise<BackupPayload> {
  const nowIso = new Date().toISOString();
  if (params.actor.role === 'owner') {
    await setDoc(doc(db, 'businessSettings', 'private'), {
      lastBackupAt: nowIso,
      pinEnabled: params.settings.pinEnabled,
      pinHash: params.settings.pinHash,
      updatedAt: nowIso,
    });
  }

  return {
    app: 'BAPARI_FASHION_MANAGER',
    schemaVersion: 3,
    exportedAt: nowIso,
    timezone: 'Asia/Dhaka',
    settings: { ...params.settings, lastBackupAt: nowIso },
    customers: params.customers,
    invoices: params.invoices,
    products: params.products,
    productCosts: params.productCosts,
    stockMovements: params.stockMovements,
    salesProfitLedger: params.salesProfitLedger,
    authorizedUsers: params.authorizedUsers,
  };
}

export async function restoreCloudBackup(payload: BackupPayload, actor: UserRoleProfile): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('ব্যাকআপ রিস্টোর করার অনুমতি শুধুমাত্র অ্যাডমিনের রয়েছে।');
  }
  const nowIso = new Date().toISOString();

  // Commit in chunks of 400 writes (Firestore batch limit is 500)
  const ops: Array<{ path: string; id: string; data: unknown }> = [];
  ops.push({
    path: 'businessSettings',
    id: 'public',
    data: {
      shopName: isLegacyShoeBrandName(payload.settings.shopName) ? DEFAULT_SHOP_NAME : payload.settings.shopName || DEFAULT_SHOP_NAME,
      shopSubtitle: payload.settings.shopSubtitle || DEFAULT_SHOP_SUBTITLE,
      ownerName: payload.settings.ownerName || 'মোঃ হাফিজুর রহমান',
      address: payload.settings.address || '',
      phone: payload.settings.phone || '',
      logoDataUrl: payload.settings.logoDataUrl || '',
      invoiceFooter: payload.settings.invoiceFooter || '',
      invoicePrefix: payload.settings.invoicePrefix || 'BS-',
      updatedAt: nowIso,
      updatedByUid: actor.uid,
    },
  });
  ops.push({
    path: 'counters',
    id: 'invoiceSeq',
    data: {
      nextSeq: Math.max(1, payload.settings.nextInvoiceSeq || payload.invoices.length + 1),
      updatedAt: nowIso,
    },
  });

  for (const c of payload.customers) ops.push({ path: 'customers', id: c.id, data: stripUndefined({ ...c }) });
  for (const inv of payload.invoices) {
    ops.push({
      path: 'invoices',
      id: inv.id,
      data: stripUndefined({
        ...inv,
        profitSynced: inv.profitSynced ?? true,
        createdByUid: inv.createdByUid ?? actor.uid,
        createdByName: inv.createdByName ?? actor.displayName,
        createdByRole: inv.createdByRole ?? 'owner',
      }),
    });
  }
  for (const p of payload.products ?? []) ops.push({ path: 'products', id: p.id, data: stripUndefined({ ...p }) });
  for (const pc of payload.productCosts ?? []) ops.push({ path: 'productCosts', id: pc.productId, data: stripUndefined({ ...pc }) });
  for (const sm of payload.stockMovements ?? []) ops.push({ path: 'stockMovements', id: sm.id, data: stripUndefined({ ...sm }) });
  for (const sp of payload.salesProfitLedger ?? []) ops.push({ path: 'salesProfitLedger', id: sp.id, data: stripUndefined({ ...sp }) });

  try {
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        batch.set(doc(db, op.path, op.id), op.data);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'restoreBackup');
  }
}

export interface SelectiveClearTargets {
  products?: boolean;
  stockMovements?: boolean;
  customers?: boolean;
  salesProfitLedger?: boolean;
}

export async function clearCloudDataSelective(
  targets: SelectiveClearTargets,
  actor: UserRoleProfile
): Promise<number> {
  if (actor.role !== 'owner') {
    throw new Error('তথ্য রিসেট করার অনুমতি শুধুমাত্র মালিকের রয়েছে।');
  }

  const collectionsToClear: string[] = [];
  if (targets.products) {
    collectionsToClear.push('products', 'productCosts');
  }
  if (targets.stockMovements) {
    collectionsToClear.push('stockMovements');
  }
  if (targets.customers) {
    collectionsToClear.push('customers');
  }
  if (targets.salesProfitLedger) {
    collectionsToClear.push('salesProfitLedger');
  }

  if (collectionsToClear.length === 0) {
    throw new Error('পরিষ্কার করার জন্য অন্তত একটি অংশ নির্বাচন করুন।');
  }

  let deletedCount = 0;
  try {
    for (const colName of collectionsToClear) {
      const snap = await getDocs(collection(db, colName));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const chunk = snap.docs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const d of chunk) {
          batch.delete(d.ref);
        }
        await batch.commit();
        deletedCount += chunk.length;
      }
    }
    return deletedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'clearData');
  }
}

export async function clearCloudTestData(actor: UserRoleProfile): Promise<void> {
  await clearCloudDataSelective(
    {
      products: true,
      stockMovements: true,
      customers: true,
      salesProfitLedger: true,
    },
    actor
  );
}

/**
 * Permanently deletes selected CANCELLED invoices from Firestore.
 * Strictly Owner-only and strictly isolated: NEVER modifies products, stock,
 * orders, orderRequests, payments, or salesProfitLedger.
 */
export async function bulkDeleteCancelledInvoices(
  invoiceIds: string[],
  actor: UserRoleProfile
): Promise<{ deletedCount: number; skippedCount: number }> {
  if (actor.role !== 'owner' || !actor.active) {
    throw new Error('শুধুমাত্র মালিক (Owner) বাতিলকৃত ইনভয়েস স্থায়ীভাবে মুছতে পারবেন।');
  }
  const uniqueIds = Array.from(new Set(invoiceIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { deletedCount: 0, skippedCount: 0 };
  }

  let deletedCount = 0;
  let skippedCount = 0;

  try {
    const deletableRefs = [];
    for (const id of uniqueIds) {
      const ref = doc(db, 'invoices', id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        skippedCount += 1;
        continue;
      }
      const data = snap.data() as Partial<Invoice>;
      if (data.status !== 'cancelled') {
        skippedCount += 1;
        continue;
      }
      deletableRefs.push(ref);
    }

    for (let i = 0; i < deletableRefs.length; i += 400) {
      const chunk = deletableRefs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
      deletedCount += chunk.length;
    }

    return { deletedCount, skippedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'invoices/bulkDeleteCancelled');
  }
}

