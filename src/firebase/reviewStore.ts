import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  AppNotification,
  CustomerOrder,
  OrderStatusHistoryEntry,
  ProductReview,
} from '../types/business';
import { generateId, parseCustomerMobileNumber } from '../utils/security';

export function buildProductReviewId(orderId: string, productId: string): string {
  const safeOrder = orderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  const safeProd = productId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
  return `${safeOrder}__${safeProd}`;
}

export async function confirmOrderReceivedByCustomer(params: {
  order: CustomerOrder;
  customerPhone: string;
}): Promise<{ confirmedAt: string; alreadyConfirmed: boolean }> {
  const { order, customerPhone } = params;
  const parsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = parsed.valid ? parsed.normalized : customerPhone.trim();

  if (!callerPhone || order.customerPhone !== callerPhone) {
    throw new Error('শুধুমাত্র এই অর্ডারের প্রকৃত কাস্টমারই পণ্য গ্রহণ নিশ্চিত করতে পারবেন।');
  }

  if (order.status !== 'DELIVERED') {
    throw new Error('শুধুমাত্র ডেলিভারি সম্পন্ন হওয়া অর্ডারই নিশ্চিত করা যাবে।');
  }

  if (order.customerConfirmedReceived) {
    return {
      confirmedAt: order.customerConfirmedReceivedAt || order.updatedAt || new Date().toISOString(),
      alreadyConfirmed: true,
    };
  }

  const orderRef = doc(db, 'orders', order.id);
  const nowIso = new Date().toISOString();

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const data = snap.data() as CustomerOrder;
      if (data.customerPhone !== callerPhone) {
        throw new Error('এই অর্ডারটি নিশ্চিত করার অনুমতি আপনার নেই।');
      }
      if (data.status !== 'DELIVERED') {
        throw new Error('ডেলিভারি সম্পন্ন হওয়ার পরই নিশ্চিত করতে পারবেন।');
      }
      if (data.customerConfirmedReceived) {
        return {
          data,
          confirmedAt: data.customerConfirmedReceivedAt || data.updatedAt || nowIso,
          alreadyConfirmed: true,
        };
      }

      tx.update(orderRef, {
        customerConfirmedReceived: true,
        customerConfirmedReceivedAt: nowIso,
        customerConfirmedReceivedAtServer: serverTimestamp(),
        customerConfirmedReceivedByPhone: callerPhone,
        updatedAt: nowIso,
      });

      return { data, confirmedAt: nowIso, alreadyConfirmed: false };
    });

    if (!result.alreadyConfirmed) {
      // Non-blocking mirror + immutable history + real-time admin notification
      const { data } = result;
      const secBatch = writeBatch(db);
      if (data.requestDocId) {
        secBatch.update(doc(db, 'orderRequests', data.requestDocId), {
          customerConfirmedReceived: true,
          customerConfirmedReceivedAt: nowIso,
          updatedAt: nowIso,
        });
      }
      const history: OrderStatusHistoryEntry = {
        id: `hist_${generateId()}`,
        requestDocId: data.requestDocId.slice(0, 128),
        requestId: data.requestId.slice(0, 64),
        orderId: data.id.slice(0, 128),
        customerPhone: data.customerPhone.slice(0, 40),
        fromStatus: 'DELIVERED',
        toStatus: 'DELIVERY_CONFIRMED',
        actorType: 'customer',
        actorName: (data.customerName || 'কাস্টমার').slice(0, 120),
        note: 'Received by Customer — কাস্টমার পণ্য বুঝে পাওয়া নিশ্চিত করেছেন।',
        createdAt: nowIso,
      };
      const adminNtf: AppNotification = {
        id: `ntf_${generateId()}`,
        recipientType: 'admin',
        customerPhone: '',
        eventType: 'DELIVERY_CONFIRMED',
        title: `পণ্য গ্রহণ নিশ্চিত (${data.orderNumber})`,
        message: `${data.customerName} "${data.productName}" অর্ডারটি বুঝে পাওয়া নিশ্চিত করেছেন (Received by Customer)।`,
        requestDocId: data.requestDocId.slice(0, 128),
        requestId: data.requestId.slice(0, 64),
        orderId: data.id.slice(0, 128),
        invoiceNumber: (data.invoiceNumber || '').slice(0, 64),
        read: false,
        createdAt: nowIso,
      };
      secBatch.set(doc(db, 'orderStatusHistory', history.id), history);
      secBatch.set(doc(db, 'notifications', adminNtf.id), adminNtf);
      await secBatch
        .commit()
        .catch((e) => console.error('Non-blocking delivery confirmation mirror failed:', e));
    }

    return {
      confirmedAt: result.confirmedAt,
      alreadyConfirmed: result.alreadyConfirmed,
    };
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('কাস্টমার') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('ডেলিভারি সম্পন্ন') ||
        err.message.includes('খুঁজে পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function submitProductReview(params: {
  order: CustomerOrder;
  productId: string;
  productCode: string;
  productName: string;
  rating: number;
  comment: string;
  customerPhone: string;
}): Promise<ProductReview> {
  const { order, productId, productCode, productName, customerPhone } = params;
  const parsed = parseCustomerMobileNumber(customerPhone);
  const callerPhone = parsed.valid ? parsed.normalized : customerPhone.trim();

  if (!callerPhone || order.customerPhone !== callerPhone) {
    throw new Error('শুধুমাত্র এই অর্ডারের প্রকৃত কাস্টমারই রিভিউ দিতে পারবেন।');
  }

  if (order.status !== 'DELIVERED') {
    throw new Error('ডেলিভারি সম্পন্ন হওয়ার পর রিভিউ দেওয়া যাবে।');
  }

  if (!order.customerConfirmedReceived) {
    throw new Error('রিভিউ দেওয়ার আগে অনুগ্রহ করে পণ্য বুঝে পাওয়ার বিষয়টি নিশ্চিত করুন।');
  }

  const cleanRating = Math.round(Number(params.rating));
  if (!Number.isInteger(cleanRating) || cleanRating < 1 || cleanRating > 5) {
    throw new Error('অনুগ্রহ করে ১ থেকে ৫ স্টার রেটিং নির্বাচন করুন।');
  }

  const cleanComment = params.comment.trim().slice(0, 1000);
  if (!cleanComment) {
    throw new Error('অনুগ্রহ করে আপনার মতামত লিখুন।');
  }

  const reviewId = buildProductReviewId(order.id, productId);
  const reviewRef = doc(db, 'productReviews', reviewId);
  const orderRef = doc(db, 'orders', order.id);
  const nowIso = new Date().toISOString();

  try {
    const saved = await runTransaction(db, async (tx) => {
      const [orderSnap, existingReview] = await Promise.all([
        tx.get(orderRef),
        tx.get(reviewRef),
      ]);

      if (!orderSnap.exists()) {
        throw new Error('অর্ডারটি খুঁজে পাওয়া যায়নি।');
      }
      const freshOrder = orderSnap.data() as CustomerOrder;
      if (freshOrder.customerPhone !== callerPhone) {
        throw new Error('এই অর্ডারে রিভিউ দেওয়ার অনুমতি আপনার নেই।');
      }
      if (freshOrder.status !== 'DELIVERED' || !freshOrder.customerConfirmedReceived) {
        throw new Error('পণ্য গ্রহণ নিশ্চিত করার পরই রিভিউ দেওয়া যাবে।');
      }
      if (existingReview.exists()) {
        throw new Error('এই অর্ডার থেকে এই পণ্যের জন্য ইতিমধ্যেই রিভিউ জমা দেওয়া হয়েছে।');
      }

      const payload: ProductReview = {
        id: reviewId,
        orderId: freshOrder.id,
        orderNumber: freshOrder.orderNumber.slice(0, 64),
        productId: productId.slice(0, 128),
        productCode: (productCode || freshOrder.productCode || '').slice(0, 64),
        productName: (productName || freshOrder.productName || 'পণ্য').slice(0, 160),
        customerName: (freshOrder.customerName || 'কাস্টমার').slice(0, 160),
        rating: cleanRating,
        comment: cleanComment,
        verifiedPurchase: true,
        createdAt: nowIso,
      };

      tx.set(reviewRef, {
        ...payload,
        createdAtServer: serverTimestamp(),
      });

      return { payload, freshOrder };
    });

    // Non-blocking admin notification + immutable history
    const { payload, freshOrder } = saved;
    const secBatch = writeBatch(db);
    const adminNtf: AppNotification = {
      id: `ntf_${generateId()}`,
      recipientType: 'admin',
      customerPhone: '',
      eventType: 'PRODUCT_REVIEW_SUBMITTED',
      title: `নতুন রিভিউ (${payload.rating}★) — ${freshOrder.orderNumber}`,
      message: `${payload.customerName}: "${payload.productName}" — ${payload.comment.slice(0, 180)}`,
      requestDocId: freshOrder.requestDocId.slice(0, 128),
      requestId: freshOrder.requestId.slice(0, 64),
      orderId: freshOrder.id.slice(0, 128),
      invoiceNumber: (freshOrder.invoiceNumber || '').slice(0, 64),
      read: false,
      createdAt: nowIso,
    };
    secBatch.set(doc(db, 'notifications', adminNtf.id), adminNtf);
    await secBatch
      .commit()
      .catch((e) => console.error('Non-blocking review notification failed:', e));

    return payload;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ইতিমধ্যেই') ||
        err.message.includes('অনুমতি') ||
        err.message.includes('নিশ্চিত') ||
        err.message.includes('রেটিং') ||
        err.message.includes('মতামত') ||
        err.message.includes('খুঁজে পাওয়া যায়নি'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `productReviews/${reviewId}`);
  }
}

export async function fetchReviewsByProductId(productId: string): Promise<ProductReview[]> {
  if (!productId) return [];
  const q = query(
    collection(db, 'productReviews'),
    where('productId', '==', productId),
    limit(50)
  );
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => d.data() as ProductReview);
  list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return list;
}

export async function fetchReviewsByOrderIds(orderIds: string[]): Promise<ProductReview[]> {
  const unique = Array.from(new Set(orderIds.filter(Boolean)));
  if (unique.length === 0) return [];

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

  const results: ProductReview[] = [];
  for (const chunk of chunks) {
    const q = query(
      collection(db, 'productReviews'),
      where('orderId', 'in', chunk),
      limit(100)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      results.push(d.data() as ProductReview);
    }
  }
  results.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return results;
}
