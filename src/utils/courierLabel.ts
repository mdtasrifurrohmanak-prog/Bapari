import type { CourierProvider, CustomerOrder, Invoice } from '../types/business';

export interface CourierLabelData {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  logoUrl: string;
  customerName: string;
  customerPhone: string;
  fullAddress: string;
  district: string;
  upazila: string;
  villageArea: string;
  orderId: string;
  orderNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  itemsSummary: string;
  totalQuantity: number;
  deliveryCharge: number;
  grandTotal: number;
  totalPaid: number;
  codAmount: number;
  instructions: string;
  provider: CourierProvider;
  consignmentId?: string;
  trackingCode?: string;
  dateStr: string;
}

export const COURIER_PROVIDER_LABELS: Record<CourierProvider, string> = {
  manual: 'Manual Courier',
  steadfast: 'Steadfast Courier',
  pathao: 'Pathao Courier',
};

export const OFFICIAL_LABEL_LOGO = '/assets/aistudio/AK.BD_b07fe4ff.png';

export function buildLabelDataFromOrder(params: {
  order: CustomerOrder;
  invoice?: Invoice | null;
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  logoUrl?: string;
}): CourierLabelData {
  const { order, invoice, shopName, shopPhone, shopAddress, logoUrl } = params;
  const totalPaid = invoice ? invoice.totalPaid : Number(order.totalPaid ?? 0);
  const grandTotal = invoice ? invoice.grandTotal : order.finalTotal;
  const codAmount = Math.max(
    0,
    invoice
      ? invoice.status === 'cancelled'
        ? 0
        : invoice.dueAmount
      : order.status === 'ADMIN_CANCELLED' || order.status === 'CUSTOMER_CANCELLED'
        ? 0
        : Number(order.dueAmount ?? order.finalTotal)
  );
  const variant = [
    order.selectedSize ? `Size: ${order.selectedSize}` : '',
    order.selectedColor ? `Color: ${order.selectedColor}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return {
    shopName: shopName || 'Bapari Shop',
    shopPhone,
    shopAddress,
    logoUrl: logoUrl || OFFICIAL_LABEL_LOGO,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    fullAddress: order.deliveryAddress,
    district: order.district,
    upazila: order.upazila,
    villageArea: order.villageArea,
    orderId: order.id,
    orderNumber: order.orderNumber,
    invoiceId: invoice?.id || order.invoiceId || '',
    invoiceNumber: invoice?.invoiceNumber || order.invoiceNumber || 'PENDING',
    itemsSummary: `${order.productName}${variant ? ` (${variant})` : ''} × ${order.quantity}`,
    totalQuantity: order.quantity,
    deliveryCharge: Number(invoice?.deliveryCharge ?? order.deliveryCharge ?? 0),
    grandTotal,
    totalPaid,
    codAmount,
    instructions:
      invoice?.courierMeta?.instructions ||
      order.courierMeta?.instructions ||
      order.customerNote ||
      'ডেলিভারির আগে কাস্টমারকে কল করুন।',
    provider: invoice?.courierMeta?.provider || order.courierMeta?.provider || 'manual',
    consignmentId: invoice?.courierMeta?.consignmentId || order.courierMeta?.consignmentId,
    trackingCode: invoice?.courierMeta?.trackingCode || order.courierMeta?.trackingCode,
    dateStr: invoice?.invoiceDate || (order.createdAt ? order.createdAt.slice(0, 10) : ''),
  };
}

export function buildLabelDataFromInvoice(params: {
  invoice: Invoice;
  order?: CustomerOrder | null;
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  logoUrl?: string;
}): CourierLabelData {
  const { invoice, order, shopName, shopPhone, shopAddress, logoUrl } = params;
  if (order) {
    return buildLabelDataFromOrder({ order, invoice, shopName, shopPhone, shopAddress, logoUrl });
  }

  const totalQty =
    invoice.invoiceType === 'itemized' && invoice.items.length > 0
      ? invoice.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
      : 1;
  const itemsSummary =
    invoice.invoiceType === 'itemized' && invoice.items.length > 0
      ? invoice.items
          .map((item) => {
            const extras = [
              item.selectedSize && !item.description.includes(item.selectedSize)
                ? `Size: ${item.selectedSize}`
                : '',
              item.selectedColor && !item.description.includes(item.selectedColor)
                ? `Color: ${item.selectedColor}`
                : '',
            ]
              .filter(Boolean)
              .join(', ');
            return `${item.description}${extras ? ` (${extras})` : ''} × ${item.quantity}`;
          })
          .join(', ')
      : invoice.simpleDescription || 'Bapari Shop Order';

  return {
    shopName: shopName || 'Bapari Shop',
    shopPhone,
    shopAddress,
    logoUrl: logoUrl || OFFICIAL_LABEL_LOGO,
    customerName: invoice.customerName,
    customerPhone: invoice.customerPhone,
    fullAddress: invoice.deliveryAddress || 'ঠিকানা যুক্ত করা হয়নি',
    district: '',
    upazila: '',
    villageArea: '',
    orderId: invoice.orderId || '',
    orderNumber: invoice.orderRequestId || invoice.invoiceNumber,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    itemsSummary,
    totalQuantity: totalQty,
    deliveryCharge: Number(invoice.deliveryCharge ?? 0),
    grandTotal: invoice.grandTotal,
    totalPaid: invoice.totalPaid,
    codAmount: invoice.status === 'cancelled' ? 0 : Math.max(0, invoice.dueAmount),
    instructions: invoice.courierMeta?.instructions || invoice.notes || 'ডেলিভারির আগে কাস্টমারকে কল করুন।',
    provider: invoice.courierMeta?.provider || 'manual',
    consignmentId: invoice.courierMeta?.consignmentId,
    trackingCode: invoice.courierMeta?.trackingCode,
    dateStr: invoice.invoiceDate,
  };
}
