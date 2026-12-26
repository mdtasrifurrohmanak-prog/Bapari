export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank' | 'rocket' | 'other';

export type InvoiceType = 'simple' | 'itemized';

export type InvoiceStatus = 'paid' | 'partial' | 'unpaid' | 'cancelled';

export type UserRoleType = 'owner' | 'staff';

export type MainCategory = 'shoes' | 'panjabi' | 'three-piece';

export interface UserPermissions {
  viewPurchasePrice?: boolean;
}

export interface AuthorizedUserInvite {
  email: string;
  displayName: string;
  role: UserRoleType;
  active: boolean;
  permissions?: UserPermissions;
  invitedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserRoleProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRoleType;
  active: boolean;
  permissions?: UserPermissions;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  size: string;
  color: string;
  stock: number;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  mainCategory?: MainCategory;
  category: string;
  size: string;
  color: string;
  sizes?: string[];
  colors?: string[];
  variants?: ProductVariant[];
  sellingPrice?: number;
  stockQuantity: number;
  lowStockThreshold: number;
  supplierName: string;
  description: string;
  imageDataUrl: string;
  isFeatured?: boolean;
  active: boolean;
  lastStockOrderId?: string;
  scheduledDiscount?: ProductScheduledDiscount;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCost {
  productId: string;
  productCode: string;
  productName: string;
  purchaseCost: number;
  supplierName: string;
  updatedByUid: string;
  updatedAt: string;
}

export type StockMovementType =
  | 'initial'
  | 'restock'
  | 'adjustment'
  | 'sale_deduction'
  | 'cancel_restore'
  | 'return_restore';

export interface StockMovement {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  mainCategory?: MainCategory;
  type: StockMovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  invoiceNumber?: string;
  note: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
}

export interface InvoiceItem {
  id: string;
  productId?: string;
  productCode?: string;
  mainCategory?: MainCategory;
  description: string;
  selectedSize?: string;
  selectedColor?: string;
  quantity: number;
  unitPrice: number; // Final agreed unit selling price (negotiated per sale)
  lineTotal: number;
  returnedQuantity?: number;
}

export interface PaymentEntry {
  id: string;
  amount: number;
  method: PaymentMethod;
  paymentDate: string; // YYYY-MM-DD in Asia/Dhaka
  paymentTime?: string; // HH:mm in Asia/Dhaka
  reference?: string;
  note?: string;
  recordedByUid?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: 'created' | 'edited' | 'payment_added' | 'cancelled' | 'returned';
  actorUid?: string;
  actorName?: string;
  summary: string;
}

export type CourierProvider = 'manual' | 'steadfast' | 'pathao';

export interface CourierMeta {
  provider: CourierProvider;
  consignmentId?: string;
  trackingCode?: string;
  instructions?: string;
  updatedAt?: string;
}

export interface CustomerPaymentRecord {
  id: string;
  amount: number;
  method: PaymentMethod;
  paymentDate: string;
  paymentTime?: string;
  reference?: string;
  note?: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  customerId: string;
  customerName: string;
  customerPhone: string;
  invoiceDate: string; // YYYY-MM-DD in Asia/Dhaka
  invoiceTime: string; // HH:mm in Asia/Dhaka
  items: InvoiceItem[];
  simpleDescription?: string;
  subtotal: number;
  discount: number;
  otherCharges?: number;
  grandTotal: number;
  payments: PaymentEntry[];
  totalPaid: number;
  dueAmount: number;
  advanceAmount: number;
  status: InvoiceStatus;
  notes?: string;
  auditHistory: AuditEntry[];
  profitSynced?: boolean;
  createdByUid?: string;
  createdByName?: string;
  createdByRole?: UserRoleType;
  cancelledAt?: string;
  cancelledByUid?: string;
  cancelledByName?: string;
  cancelReason?: string;
  reversedPaidAmount?: number;
  orderId?: string;
  orderRequestId?: string;
  deliveryCharge?: number;
  deliveryOption?: string;
  deliveryAddress?: string;
  orderStatus?: OrderStatus | 'CUSTOMER_CANCELLED';
  courierMeta?: CourierMeta;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SalesProfitLedgerEntry {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  saleDate: string;
  saleTime: string;
  customerName: string;
  customerPhone: string;
  productId: string;
  productCode: string;
  productName: string;
  mainCategory?: MainCategory;
  quantity: number;
  purchaseCostPerUnit: number;
  finalSellingPricePerUnit: number;
  unitProfit?: number;
  totalPurchaseCost: number;
  totalSellingAmount: number;
  grossProfit: number;
  invoiceDiscount: number;
  status: 'active' | 'cancelled';
  soldByUid: string;
  soldByName: string;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerWithStats extends Customer {
  invoiceCount: number;
  totalPurchases: number;
  totalPaid: number;
  outstandingDue: number;
  lastInvoiceDate: string | null;
}

export interface BusinessSettings {
  id: 'business';
  shopName: string;
  shopSubtitle: string;
  ownerName: string;
  address: string;
  phone: string;
  logoDataUrl: string;
  invoiceFooter: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  pinEnabled: boolean;
  pinHash: string;
  lastBackupAt: string | null;
  updatedAt: string;
}

export interface BackupPayload {
  app: 'BAPARI_FASHION_MANAGER' | 'BAPARI_SHOES_MANAGER';
  schemaVersion: number;
  exportedAt: string;
  timezone: 'Asia/Dhaka';
  settings: BusinessSettings;
  customers: Customer[];
  invoices: Invoice[];
  products?: Product[];
  productCosts?: ProductCost[];
  stockMovements?: StockMovement[];
  salesProfitLedger?: SalesProfitLedgerEntry[];
  authorizedUsers?: AuthorizedUserInvite[];
}

export interface CustomerSession {
  phone: string;
  loggedInAt: string;
  isGuest?: boolean;
  uid?: string;
  email?: string;
  displayName?: string;
  authProvider?: 'phone' | 'guest' | 'email' | 'google';
}

export interface CustomerProduct {
  id: string;
  name: string;
  code: string;
  mainCategory?: MainCategory;
  category: string;
  size: string;
  color: string;
  sizes?: string[];
  colors?: string[];
  variants?: ProductVariant[];
  sellingPrice?: number;
  scheduledDiscount?: ProductScheduledDiscount;
  inStock: boolean;
  description: string;
  imageDataUrl: string;
  isFeatured?: boolean;
}

export type ReturnStatus = 'NONE' | 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'RECEIVED';

export type RefundStatus = 'none' | 'pending' | 'refunded';

export type OrderRequestStatus =
  | 'PENDING_ADMIN_REVIEW'
  | 'AWAITING_CUSTOMER_CONFIRMATION'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'READY_FOR_DELIVERY'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CUSTOMER_CANCELLED'
  | 'ADMIN_CANCELLED';

export type OrderStatus =
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'READY_FOR_DELIVERY'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'ADMIN_CANCELLED';

export interface OrderRequest {
  id: string;
  requestId: string;
  customerId: string;
  customerPhone: string;
  customerName: string;
  district: string;
  upazila: string;
  villageArea: string;
  deliveryAddress: string;
  productId: string;
  productCode: string;
  productName: string;
  productImageDataUrl: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  customerNote: string;
  requestedAt: string;
  status: OrderRequestStatus;
  adminFinalPrice: number;
  deliveryCharge: number;
  discount: number;
  finalTotal: number;
  adminNote: string;
  offerVersion: number;
  offerSentAt: string;
  offerExpiry: string;
  offerSentByUid: string;
  offerSentByName: string;
  confirmedOfferVersion: number;
  customerResponseAt: string;
  cancelReason: string;
  finalOrderId: string;
  orderNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  paymentStatus: InvoiceStatus;
  orderType?: 'direct' | 'request';
  paymentMethod?: 'cod' | 'negotiated' | 'bkash' | 'nagad' | 'manual';
  paymentVerificationStatus?: PaymentVerificationStatus;
  paymentTransactionId?: string;
  paymentSenderNumber?: string;
  paymentAdvanceMode?: 'full' | 'delivery_only';
  paymentAdvanceAmount?: number;
  paymentDiscount?: number;
  paymentAdditionalCharge?: number;
  scheduledDiscountAmount?: number;
  originalUnitPrice?: number;
  promoCode?: string;
  promoDiscount?: number;
  voucherId?: string;
  customerUid?: string;
  accountPhone?: string;
  deliveryOption?: string;
  otherCharges?: number;
  totalPaid?: number;
  dueAmount?: number;
  paymentHistory?: CustomerPaymentRecord[];
  stockDeducted: boolean;
  stockShortage: boolean;
  stockRestored?: boolean;
  deliveredAt?: string;
  cancelledByRole?: 'customer' | 'owner' | 'staff';
  cancelledByName?: string;
  cancelledAt?: string;
  returnStatus?: ReturnStatus;
  refundStatus?: RefundStatus;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByUid?: string;
  updatedAt: string;
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  requestDocId: string;
  requestId: string;
  customerId: string;
  customerPhone: string;
  customerName: string;
  district: string;
  upazila: string;
  villageArea: string;
  deliveryAddress: string;
  productId: string;
  productCode: string;
  productName: string;
  productImageDataUrl: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  customerNote: string;
  adminNote: string;
  adminFinalPrice: number;
  deliveryCharge: number;
  deliveryOption?: string;
  otherCharges?: number;
  discount: number;
  finalTotal: number;
  offerVersion: number;
  status: OrderStatus | 'CUSTOMER_CANCELLED';
  paymentStatus: InvoiceStatus;
  orderType?: 'direct' | 'request';
  paymentMethod?: 'cod' | 'negotiated' | 'bkash' | 'nagad' | 'manual';
  paymentVerificationStatus?: PaymentVerificationStatus;
  paymentTransactionId?: string;
  paymentSenderNumber?: string;
  paymentAdvanceMode?: 'full' | 'delivery_only';
  paymentAdvanceAmount?: number;
  paymentVerifiedAt?: string;
  paymentVerifiedByName?: string;
  paymentRejectReason?: string;
  paymentDiscount?: number;
  paymentAdditionalCharge?: number;
  scheduledDiscountAmount?: number;
  originalUnitPrice?: number;
  promoCode?: string;
  promoDiscount?: number;
  voucherId?: string;
  customerUid?: string;
  accountPhone?: string;
  totalPaid?: number;
  dueAmount?: number;
  paymentHistory?: CustomerPaymentRecord[];
  courierMeta?: CourierMeta;
  invoiceId: string;
  invoiceNumber: string;
  stockDeducted: boolean;
  stockShortage: boolean;
  stockRestored?: boolean;
  confirmedAt: string;
  deliveredAt?: string;
  deliveredAtServer?: unknown; // Firestore Timestamp written via serverTimestamp()
  cancelReason: string;
  cancelledByRole?: 'customer' | 'owner' | 'staff';
  cancelledByName?: string;
  cancelledAt?: string;
  returnStatus?: ReturnStatus;
  returnReason?: string;
  returnNote?: string;
  returnRequestedAt?: string;
  returnRequestedAtServer?: unknown; // Firestore Timestamp written via serverTimestamp()
  returnReviewedAt?: string;
  returnReviewedByName?: string;
  returnRejectReason?: string;
  returnInstructions?: string;
  returnCourierNote?: string;
  returnOverride24h?: boolean;
  returnStockRestored?: boolean;
  refundStatus?: RefundStatus;
  refundAmount?: number;
  refundMethod?: PaymentMethod | '';
  refundReference?: string;
  refundedAt?: string;
  refundNote?: string;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderStatusHistoryEntry {
  id: string;
  requestDocId: string;
  requestId: string;
  orderId: string;
  customerPhone: string;
  fromStatus: string;
  toStatus: string;
  actorType: 'customer' | 'admin' | 'staff' | 'system';
  actorName: string;
  note: string;
  createdAt: string;
}

export type NotificationEventType =
  | 'NEW_ORDER_REQUEST'
  | 'ORDER_REQUEST_SUBMITTED'
  | 'FINAL_PRICE_SET'
  | 'DELIVERY_CHARGE_SET'
  | 'READY_FOR_CONFIRMATION'
  | 'ORDER_CONFIRMED'
  | 'ORDER_PROCESSING'
  | 'ORDER_READY_FOR_DELIVERY'
  | 'ORDER_SHIPPED'
  | 'ORDER_DELIVERED'
  | 'ORDER_CANCELLED'
  | 'CUSTOMER_CANCELLED'
  | 'STOCK_SHORTAGE'
  | 'NEW_INQUIRY'
  | 'RETURN_REQUESTED'
  | 'RETURN_APPROVED'
  | 'RETURN_REJECTED'
  | 'RETURN_RECEIVED'
  | 'REFUND_UPDATED'
  | 'PAYMENT_SUBMITTED'
  | 'PAYMENT_APPROVED'
  | 'PAYMENT_REJECTED';

export interface AppNotification {
  id: string;
  recipientType: 'admin' | 'customer';
  customerPhone: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  requestDocId: string;
  requestId: string;
  orderId: string;
  invoiceNumber: string;
  read: boolean;
  createdAt: string;
}

export type AppSection =
  | 'dashboard'
  | 'orders'
  | 'order-archive'
  | 'new-invoice'
  | 'invoices'
  | 'inventory'
  | 'purchases'
  | 'scheduled-discounts'
  | 'reviews'
  | 'payment-settings'
  | 'vouchers'
  | 'profit-ledger'
  | 'daily-report'
  | 'monthly-report'
  | 'customers'
  | 'customer-accounts'
  | 'due-collection'
  | 'navigation-settings'
  | 'staff-management'
  | 'settings'
  | 'backup';

// ---------------------------------------------------------------------------
// New E-Commerce Enhancement Types (Spark Free Plan Compatible)
// ---------------------------------------------------------------------------

export type StorefrontPaymentMethod = 'cod' | 'bkash' | 'nagad' | 'manual';

export type PaymentVerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type DiscountValueType = 'fixed' | 'percent';

export type CustomerGroupTarget = 'all' | 'registered' | 'guest' | 'returning';

export interface ProductScheduledDiscount {
  enabled: boolean;
  discountType: DiscountValueType;
  discountValue: number;
  startDate: string; // YYYY-MM-DD (Asia/Dhaka)
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD (Asia/Dhaka)
  endTime: string; // HH:mm
  priority?: number;
}

export interface PaymentMethodConfig {
  enabled: boolean;
  labelBn: string;
  accountNumber: string;
  accountType?: string; // Personal / Merchant / Agent
  instructions: string;
  discountType: DiscountValueType;
  discountValue: number;
  additionalCharge: number;
  deliveryAdvanceDiscount?: number; // Discount when paying delivery charge only in advance
  minOrderAmount: number;
  customerGroup: CustomerGroupTarget;
}

export interface PaymentSettings {
  id: 'payments';
  cod: PaymentMethodConfig;
  bkash: PaymentMethodConfig;
  nagad: PaymentMethodConfig;
  manual: PaymentMethodConfig;
  discountPriority: 'scheduled_then_payment_then_voucher' | 'best_single' | 'all_stack_once';
  updatedAt: string;
  updatedByUid: string;
}

export interface PromoVoucher {
  id: string;
  name: string;
  code: string; // Uppercase promo code
  discountType: DiscountValueType;
  discountValue: number;
  minPurchaseAmount: number;
  maxDiscount: number; // 0 = no cap
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  totalUsageLimit: number; // 0 = unlimited
  totalUsedCount: number;
  perCustomerUsageLimit: number; // 0 = unlimited
  active: boolean;
  isAutoRuleReward?: boolean;
  assignedToPhone?: string;
  assignedToUid?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherRule {
  id: string;
  name: string;
  triggerType: 'first_order' | 'completed_orders_count' | 'total_spend';
  thresholdValue: number; // e.g., 1 for 1st completed order, 2 for 2nd, or 2000 BDT spend
  codePrefix: string;
  discountType: DiscountValueType;
  discountValue: number;
  minPurchaseAmount: number;
  maxDiscount: number;
  validDays: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherRedemption {
  id: string;
  voucherId: string;
  promoCode: string;
  orderId: string;
  orderNumber: string;
  customerPhone: string;
  customerUid?: string;
  discountApplied: number;
  redeemedAt: string;
}

export interface ProductReview {
  id: string; // Deterministic: rev_${orderId}_${productId}
  productId: string;
  productName: string;
  orderId: string;
  orderNumber: string;
  customerPhone: string;
  customerUid?: string;
  customerName: string;
  rating: number; // 1..5
  comment: string;
  photoDataUrl?: string; // Compressed <= 350KB
  verifiedPurchase: boolean;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSavedAddress {
  id: string;
  label: 'Home' | 'Office' | 'Other' | string;
  recipientName: string;
  contactPhone: string;
  division: string;
  district: string;
  upazila: string;
  villageArea: string;
  addressDetails: string;
  fullAddress: string;
  isDefault: boolean;
}

export interface CustomerAccountProfile {
  uid: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  division: string;
  district: string;
  upazila: string;
  villageArea: string;
  addressDetails: string;
  fullAddress: string;
  addresses: CustomerSavedAddress[];
  defaultAddressId: string;
  authProvider: 'email' | 'google';
  createdAt: string;
  updatedAt: string;
}

export interface NavigationSettings {
  id: 'navigation';
  showHome: boolean;
  showShoes: boolean;
  showSandals: boolean;
  showPanjabi: boolean;
  showThreePiece: boolean;
  showAllProducts: boolean;
  showOffers: boolean;
  showContact: boolean;
  showAbout: boolean;
  showBottomNav: boolean;
  contactMessage: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface AdminAuditLog {
  id: string;
  action:
    | 'archive_order'
    | 'restore_order'
    | 'delete_order_permanent'
    | 'archive_invoice'
    | 'restore_invoice'
    | 'delete_invoice_permanent'
    | 'archive_ledger'
    | 'restore_ledger'
    | 'delete_ledger_permanent'
    | 'bulk_archive'
    | 'bulk_delete_permanent'
    | 'clear_all_archive'
    | 'clear_all_permanent'
    | 'payment_approved'
    | 'payment_rejected'
    | 'review_hidden'
    | 'review_deleted'
    | 'purchase_deleted'
    | 'purchase_doc_deleted'
    | 'purchase_stock_synced';
  summary: string;
  count: number;
  actorUid: string;
  actorName: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Purchase & Procurement Management Types (Owner-Only, Spark Free Plan Safe)
// ---------------------------------------------------------------------------

export type PurchaseOverheadAllocationMode = 'by_quantity' | 'by_value' | 'manual';

export type PurchaseDocumentType =
  | 'cash_memo'
  | 'supplier_invoice'
  | 'courier_slip'
  | 'courier_receipt'
  | 'expense_receipt'
  | 'other';

export interface PurchaseCategory {
  id: string;
  name: string;
  slug: string;
  defaultUnitLabel: string; // e.g., 'জোড়া' | 'পিস'
  sortOrder: number;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseExpenseType {
  id: string;
  name: string;
  sortOrder: number;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseLineItem {
  id: string;
  productName: string;
  categoryId?: string;
  categoryName?: string;
  quantity: number;
  unitLabel: string;
  unitPrice: number;
  lineTotal: number;
  manualOverhead?: number; // Used when overheadAllocationMode === 'manual'
  allocatedOverhead: number;
  effectiveUnitCost: number;
  linkedProductId?: string;
  linkedProductCode?: string;
  linkedStockSynced?: boolean;
  syncedAt?: string;
  syncedQty?: number;
  syncedCostMethod?: 'latest_effective' | 'weighted_average' | 'keep_existing';
}

export interface PurchaseExpenseItem {
  id: string;
  typeId: string;
  typeName: string;
  amount: number;
  note?: string;
}

export interface PurchaseEntry {
  id: string;
  purchaseDate: string; // YYYY-MM-DD (Asia/Dhaka)
  categoryId: string;
  categoryName: string;
  productName: string; // Main product or multi-item lot summary
  quantity: number; // Total quantity across line items
  unitLabel: string;
  unitPurchasePrice: number; // Weighted/single base purchase price per unit
  itemsSubtotal: number;
  items: PurchaseLineItem[];
  expenses: PurchaseExpenseItem[];
  overheadAllocationMode: PurchaseOverheadAllocationMode;
  totalExtraExpenses: number;
  grandTotalCost: number;
  effectiveUnitCost: number;
  supplierName: string;
  supplierPhone?: string;
  memoNumber?: string;
  note?: string;
  documentCount: number;
  stockSyncStatus: 'not_synced' | 'partial' | 'synced';
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseDocumentMeta {
  id: string;
  purchaseId: string; // Empty string if parent purchase was deleted and document kept safely
  isOrphaned?: boolean;
  parentPurchaseSummary?: string;
  name: string;
  docType: PurchaseDocumentType;
  docNumber: string;
  mimeType: string; // 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'
  originalFileName: string;
  fileSizeBytes: number;
  chunkCount: number;
  uploadedAt: string;
  uploadedByUid: string;
  uploadedByName: string;
  updatedAt: string;
}

export interface PurchaseDocumentChunk {
  index: number;
  data: string; // Base64 slice <= 380000 chars
}
