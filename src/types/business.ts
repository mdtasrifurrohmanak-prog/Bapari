export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank' | 'rocket' | 'other';

export type ManualPaymentBrandKey = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'tap' | 'custom';

export type ManualPaymentStatus = 'none' | 'pending_verification' | 'paid' | 'rejected';

export interface ManualPaymentMethodConfig {
  id: string;
  label: string;
  labelBn: string;
  accountNumber: string;
  paymentType: string;
  brandKey: ManualPaymentBrandKey;
  accentColor: string;
  enabled: boolean;
  isCustom?: boolean;
}

export interface ManualPaymentSettings {
  codEnabled: boolean;
  methods: ManualPaymentMethodConfig[];
  updatedAt: string;
  updatedByUid: string;
}

export type DiscountValueType = 'fixed' | 'percent';

export type VoucherKind = 'promo' | 'reward_rule' | 'claimable';

export type VoucherTriggerType =
  | 'none'
  | 'first_order'
  | 'weekly_orders'
  | 'monthly_orders'
  | 'monthly_spend';

export type CustomerVoucherSource =
  | 'first_order'
  | 'weekly_reward'
  | 'monthly_reward'
  | 'admin_gift'
  | 'claimed';

export type CustomerVoucherStatus = 'active' | 'used' | 'expired';

export type OrderBenefitType = 'none' | 'voucher' | 'promo';

export type OrderPaymentPlan = 'cod' | 'delivery_advance' | 'full_advance';

export interface PaymentPricingSettings {
  codExtraCharge: number;
  deliveryAdvanceDiscountType: DiscountValueType;
  deliveryAdvanceDiscountValue: number;
  fullAdvanceDiscountType: DiscountValueType;
  fullAdvanceDiscountValue: number;
  rewardRulesEnabled: boolean;
  updatedAt: string;
  updatedByUid: string;
}

export interface DeliveryDestination {
  id: string;
  name: string;
  charge: number;
  description: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface DeliveryChargeSettings {
  othersEnabled: boolean;
  othersName: string;
  othersCharge: number;
  othersDescription: string;
  pickupEnabled: boolean;
  freeDeliveryEnabled: boolean;
  freeDeliveryMinAmount: number;
  updatedAt: string;
  updatedByUid: string;
}

export interface PromoBanner {
  id: string;
  imageDataUrl: string;
  linkUrl: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface VoucherDefinition {
  id: string;
  code: string;
  title: string;
  description: string;
  voucherKind: VoucherKind;
  triggerType: VoucherTriggerType;
  triggerThreshold: number;
  discountType: DiscountValueType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount: number; // 0 = no cap
  usageLimit: number; // 0 = unlimited
  usedCount: number;
  perCustomerLimit: number; // 0 = unlimited
  validityDays: number; // e.g. 30 days
  expiresAt: string; // '' = no expiry, ISO string or YYYY-MM-DD
  active: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerVoucher {
  id: string;
  voucherId: string;
  code: string;
  title: string;
  description: string;
  customerPhone: string;
  source: CustomerVoucherSource;
  periodKey: string;
  discountType: DiscountValueType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount: number;
  status: CustomerVoucherStatus;
  expiresAt: string;
  usedOrderId: string;
  usedOrderNumber: string;
  usedAt: string;
  grantedByUid: string;
  grantedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherUsageLog {
  id: string;
  orderId: string;
  orderNumber: string;
  customerPhone: string;
  customerName: string;
  benefitType: 'voucher' | 'promo';
  voucherId: string;
  code: string;
  discountAmount: number;
  paymentPlan: OrderPaymentPlan;
  paymentDiscountAmount: number;
  orderTotal: number;
  createdAt: string;
}

export type OrderPaymentMethodKey = 'cod' | 'negotiated' | 'bkash' | 'nagad' | 'rocket' | 'manual';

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
  colorHex?: string;
  stock: number;
}

export type ProductDiscountType = 'fixed' | 'percent';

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
  isFeatured?: boolean;
  active: boolean;
  lastStockOrderId?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductGalleryImage {
  id: string;
  productId: string;
  imageDataUrl: string;
  sortOrder: number;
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
  regularPrice?: number;
  discountEnabled?: boolean;
  discountType?: ProductDiscountType;
  discountAmount?: number;
  sellingPrice?: number;
  inStock: boolean;
  description: string;
  shortDescription?: string;
  longDescription?: string;
  imageDataUrl: string;
  additionalImageCount?: number;
  barcodeValue?: string;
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
  paymentMethod?: OrderPaymentMethodKey;
  manualPaymentMethodId?: string;
  manualPaymentMethodName?: string;
  manualPaymentAccountNumber?: string;
  manualPaymentTrxId?: string;
  manualPaymentAmount?: number;
  manualPaymentStatus?: ManualPaymentStatus;
  manualPaymentSubmittedAt?: string;
  manualPaymentVerifiedAt?: string;
  manualPaymentVerifiedByName?: string;
  manualPaymentRejectReason?: string;
  appliedBenefitType?: OrderBenefitType;
  appliedVoucherId?: string;
  appliedPromoId?: string;
  appliedCode?: string;
  appliedDiscountAmount?: number;
  paymentPlan?: OrderPaymentPlan;
  advancePayAmount?: number;
  paymentDiscountAmount?: number;
  codExtraCharge?: number;
  deliveryDestinationId?: string;
  deliveryOption?: string;
  otherCharges?: number;
  totalPaid?: number;
  dueAmount?: number;
  paymentHistory?: CustomerPaymentRecord[];
  stockDeducted: boolean;
  stockShortage: boolean;
  stockRestored?: boolean;
  deliveredAt?: string;
  customerConfirmedReceived?: boolean;
  customerConfirmedReceivedAt?: string;
  cancelledByRole?: 'customer' | 'owner' | 'staff';
  cancelledByName?: string;
  cancelledAt?: string;
  returnStatus?: ReturnStatus;
  refundStatus?: RefundStatus;
  isCartOrder?: boolean;
  cartItems?: CartOrderItem[];
  isComboOrder?: boolean;
  comboId?: string;
  comboName?: string;
  comboFixedPrice?: number;
  comboItems?: ComboOrderItem[];
  totalItemQuantity?: number;
  subtotal?: number;
  deliveryRuleLabel?: string;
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
  deliveryDestinationId?: string;
  deliveryOption?: string;
  otherCharges?: number;
  discount: number;
  finalTotal: number;
  offerVersion: number;
  status: OrderStatus | 'CUSTOMER_CANCELLED';
  paymentStatus: InvoiceStatus;
  orderType?: 'direct' | 'request';
  paymentMethod?: OrderPaymentMethodKey;
  manualPaymentMethodId?: string;
  manualPaymentMethodName?: string;
  manualPaymentAccountNumber?: string;
  manualPaymentTrxId?: string;
  manualPaymentAmount?: number;
  manualPaymentStatus?: ManualPaymentStatus;
  manualPaymentSubmittedAt?: string;
  manualPaymentVerifiedAt?: string;
  manualPaymentVerifiedByName?: string;
  manualPaymentRejectReason?: string;
  appliedBenefitType?: OrderBenefitType;
  appliedVoucherId?: string;
  appliedPromoId?: string;
  appliedCode?: string;
  appliedDiscountAmount?: number;
  paymentPlan?: OrderPaymentPlan;
  advancePayAmount?: number;
  paymentDiscountAmount?: number;
  codExtraCharge?: number;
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
  customerConfirmedReceived?: boolean;
  customerConfirmedReceivedAt?: string;
  customerConfirmedReceivedAtServer?: unknown; // Firestore Timestamp written via serverTimestamp()
  customerConfirmedReceivedByPhone?: string;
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
  isComboOrder?: boolean;
  comboId?: string;
  comboName?: string;
  comboFixedPrice?: number;
  comboItems?: ComboOrderItem[];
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
  | 'DELIVERY_CONFIRMED'
  | 'PRODUCT_REVIEW_SUBMITTED'
  | 'MANUAL_PAYMENT_SUBMITTED'
  | 'MANUAL_PAYMENT_VERIFIED'
  | 'MANUAL_PAYMENT_REJECTED'
  | 'VOUCHER_RECEIVED';

export interface ProductReview {
  id: string; // Deterministic `${orderId}__${productId}`
  orderId: string;
  orderNumber: string;
  productId: string;
  productCode: string;
  productName: string;
  customerName: string;
  rating: number; // 1..5 integer
  comment: string;
  verifiedPurchase: boolean;
  createdAt: string;
  createdAtServer?: unknown;
}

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

export type PurchaseDocType = 'cash_memo' | 'parcel_receipt' | 'courier_receipt' | 'other';

export interface PurchaseBatchItem {
  itemId: string;
  productId?: string;
  productCode?: string;
  productName: string;
  mainCategory?: MainCategory;
  category?: string;
  isCustom?: boolean;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  sellingPrice?: number;
  snapshotStock?: number;
  supplierName?: string;
  size?: string;
  color?: string;
  costSource?: 'product_cost' | 'last_purchase' | 'manual';
}

export interface PurchaseRecord {
  id: string;
  purchaseDate: string; // YYYY-MM-DD in Asia/Dhaka
  supplierName: string;
  category: string;
  mainCategory?: MainCategory;
  quantity: number;
  productCost: number;
  parcelCost: number;
  transportCost: number;
  foodCost: number;
  otherCost: number;
  otherExpensesTotal: number;
  totalCost: number;
  costPerPiece: number;
  extraCostNote: string;
  items?: PurchaseBatchItem[];
  documentCount: number;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseReturnType = 'courier_return' | 'customer_return';
export type PurchaseStockCondition = 'resellable' | 'damaged' | 'none';

export interface PurchaseReturnRecord {
  id: string;
  dedupeKey: string;
  sourceType: 'order' | 'invoice' | 'manual';
  orderId: string;
  orderNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  productId: string;
  productCode: string;
  productName: string;
  mainCategory: MainCategory;
  purchaseId: string;
  purchaseDate: string; // YYYY-MM-DD or ''
  returnDate: string; // YYYY-MM-DD in Asia/Dhaka
  returnType: PurchaseReturnType;
  returnQuantity: number;
  originalSaleAmount: number;
  refundAmount: number;
  refundStatus: RefundStatus;
  refundMethod: PaymentMethod | '';
  refundReference: string;
  courierCharge: number;
  returnCharge: number;
  otherLoss: number;
  totalReturnExpense: number;
  stockCondition: PurchaseStockCondition;
  stockAdjusted: boolean;
  reason: string;
  note: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseReturnFormInput {
  sourceType: 'order' | 'invoice' | 'manual';
  orderId?: string;
  orderNumber?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  productId?: string;
  productCode?: string;
  productName: string;
  mainCategory: MainCategory;
  purchaseId?: string;
  purchaseDate?: string;
  returnDate: string;
  returnType: PurchaseReturnType;
  returnQuantity: number;
  originalSaleAmount: number;
  refundAmount: number;
  refundStatus: RefundStatus;
  refundMethod: PaymentMethod | '';
  refundReference: string;
  courierCharge: number;
  returnCharge: number;
  otherLoss: number;
  stockCondition: PurchaseStockCondition;
  restoreSellableStock?: boolean;
  reason: string;
  note: string;
}

export interface PurchaseDocumentMeta {
  id: string;
  purchaseId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  docType: PurchaseDocType;
  fileSize: number;
  chunkCount: number;
  uploadedByUid: string;
  createdAt: string;
}

export interface PurchaseDocumentChunk {
  id: string;
  purchaseId: string;
  docId: string;
  chunkIndex: number;
  data: string; // Base64 substring chunk (no data URL prefix)
  createdAt: string;
}

export interface PurchaseFormInput {
  purchaseDate: string;
  supplierName: string;
  category: string;
  mainCategory?: MainCategory;
  quantity: number;
  productCost: number;
  parcelCost: number;
  transportCost: number;
  foodCost: number;
  otherCost: number;
  extraCostNote: string;
  items?: PurchaseBatchItem[];
}

export type AppSection =
  | 'dashboard'
  | 'orders'
  | 'vouchers'
  | 'combos'
  | 'new-invoice'
  | 'invoices'
  | 'inventory'
  | 'profit-ledger'
  | 'daily-report'
  | 'monthly-report'
  | 'customers'
  | 'due-collection'
  | 'staff-management'
  | 'settings'
  | 'backup'
  | 'purchases';

export type CustomerInvoiceTrashKind =
  | 'confirmed_trash'
  | 'cancelled_deleted'
  | 'expired_history';

export type CustomerInvoiceTrashStatus =
  | 'trashed'
  | 'recovered'
  | 'permanently_deleted';

export interface CustomerInvoiceTrashEntry {
  id: string; // 64-char SHA-256 hex
  customerPhoneHash: string; // 64-char SHA-256 hex
  requestDocId: string;
  orderId: string;
  invoiceNumber: string;
  productName: string;
  totalAmount: number;
  kind: CustomerInvoiceTrashKind;
  status: CustomerInvoiceTrashStatus;
  deletedAt: string;
  deletedAtServer?: unknown;
  expiresAt?: unknown;
  permanentlyDeletedAt?: string;
  updatedAt: string;
}

export interface CustomerProfile {
  id: string; // 64-char SHA-256(phone + passcode)
  phoneHash: string; // 64-char SHA-256(normalizedPhone)
  passcodeSalt: string;
  passcodeHash: string;
  name: string;
  phone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
  createdAt: string;
  updatedAt: string;
  updatedAtServer?: unknown;
}

export interface CustomerProfileDraft {
  name: string;
  phone: string;
  district: string;
  upazila: string;
  villageArea: string;
  fullAddress: string;
}

// ---------------------------------------------------------------------------
// Shopping Cart & Quantity-Based Dynamic Delivery Rules
// ---------------------------------------------------------------------------

export interface QuantityDeliveryRule {
  id: string;
  minQuantity: number;
  /** null means open-ended (e.g., 5+ items) */
  maxQuantity: number | null;
  charge: number;
  label: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface QuantityDeliveryConfig {
  enabled: boolean;
  defaultCharge: number;
  updatedAt: string;
  updatedByUid: string;
}

export interface CartItem {
  id: string;
  ownerHash: string;
  productId: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  selected: boolean;
  addedAt: string;
  updatedAt: string;
}

export interface CartOrderItem {
  productId: string;
  productCode: string;
  productName: string;
  productImageDataUrl: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

// ---------------------------------------------------------------------------
// Secure Shareable Customer Invoice Snapshot (Zero Purchase Cost / Admin Data)
// ---------------------------------------------------------------------------

export interface SharedInvoiceItem {
  id: string;
  productCode?: string;
  description: string;
  selectedSize?: string;
  selectedColor?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SharedInvoiceRecord {
  token: string; // 64-char crypto-random hex
  invoiceId: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  invoiceDate: string;
  invoiceTime: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryOption: string;
  items: SharedInvoiceItem[];
  simpleDescription: string;
  subtotal: number;
  discount: number;
  deliveryCharge: number;
  otherCharges: number;
  grandTotal: number;
  totalPaid: number;
  dueAmount: number;
  advanceAmount: number;
  status: InvoiceStatus;
  shopName: string;
  shopSubtitle: string;
  shopAddress: string;
  shopPhone: string;
  shopLogoDataUrl: string;
  invoiceFooter: string;
  revoked: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Dynamic Bilingual Storefront Categories (Admin Managed, Spark Free Plan)
// ---------------------------------------------------------------------------

export interface StoreCategory {
  id: string;
  slug: string;
  nameBn: string;
  nameEn: string;
  imageDataUrl: string;
  sortOrder: number;
  active: boolean;
  isBuiltIn?: boolean;
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

// ---------------------------------------------------------------------------
// Customizable Combo Offer System (Admin Managed, Fixed Combo Pricing)
// ---------------------------------------------------------------------------

export interface ComboCategorySlot {
  id: string;
  name: string;
  productIds: string[];
  selectCount: number;
  required: boolean;
  sortOrder: number;
}

export interface ComboOffer {
  id: string;
  name: string;
  description: string;
  coverImageDataUrl: string;
  fixedPrice: number;
  startDate: string; // '' or 'YYYY-MM-DD' (Asia/Dhaka)
  endDate: string; // '' or 'YYYY-MM-DD' (Asia/Dhaka)
  active: boolean;
  sortOrder: number;
  categories: ComboCategorySlot[];
  createdAt: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface ComboOrderItem {
  categoryId: string;
  categoryName: string;
  productId: string;
  productCode: string;
  productName: string;
  selectedSize: string;
  selectedColor: string;
  quantity: number;
}

// ---------------------------------------------------------------------------
// Welcome Popup Banner System (Admin Managed, Single Firestore Config Doc)
// ---------------------------------------------------------------------------

export type WelcomePopupDestinationType =
  | 'none'
  | 'combo'
  | 'product'
  | 'category'
  | 'custom_url';

export interface WelcomePopupSettings {
  enabled: boolean;
  imageDataUrl: string;
  widthPx: number;
  heightPx: number;
  destinationType: WelcomePopupDestinationType;
  destinationTargetId: string;
  customUrl: string;
  delaySeconds: number;
  repeatAfterDays: number;
  altText: string;
  revision: number;
  updatedAt: string;
  updatedByUid: string;
}
