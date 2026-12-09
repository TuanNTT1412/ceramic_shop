const prisma = require('../../config/db');
const { lockOrder, cancelAndRestoreStock } = require('./order.persistence');
const { settleLockedOrder, flagPaymentReview } = require('./order-payment');
const { getOrderPaymentAttempts } = require('../../clients/payment.client');

function confirmedNonpayment(attempt) {
  return ['FAILED', 'CANCELED', 'EXPIRED'].includes(attempt.status) &&
    attempt.providerTransactionStatus === '02' && /^\d{2}$/.test(attempt.providerResponseCode) &&
    !['00', '07'].includes(attempt.providerResponseCode);
}

async function expireVnpayOrder(orderId, cutoff) {
  return prisma.$transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    if (!order || order.paymentMethod !== 'VNPAY' || order.orderStatus !== 'PENDING' ||
        order.paymentStatus !== 'UNPAID' || !order.paymentExpiresAt || order.paymentExpiresAt > cutoff) {
      return false;
    }
    // Hold the same order lock used by IPN while Payment returns its serialized snapshot.
    const attempts = await getOrderPaymentAttempts(order);
    const succeeded = attempts.filter(attempt => attempt.status === 'SUCCEEDED');
    if (succeeded.length > 1) {
      await flagPaymentReview(tx, order);
      return 'skipped';
    }
    if (succeeded.length === 1) {
      const attempt = succeeded[0];
      const result = await settleLockedOrder(tx, order, {
        transactionReference: attempt.reference,
        paidAt: attempt.providerPaidAt ?? (attempt.orderSyncedAt ? null : attempt.updatedAt),
        attemptCreatedAt: attempt.createdAt,
        attemptExpiresAt: attempt.expiresAt,
      });
      return result.conflict ? 'skipped' : 'recovered';
    }
    if (order.paymentRequiresReview || !attempts.every(confirmedNonpayment)) return 'skipped';

    await cancelAndRestoreStock(tx, order, 'Đơn VNPay hết hạn thanh toán');
    return 'canceled';
  }, { timeout: 12_000 });
}

async function processExpiredOrders({ cursor, limit = 10 } = {}) {
  const cutoff = new Date();
  const orders = await prisma.order.findMany({
    where: {
      paymentMethod: 'VNPAY', paymentStatus: 'UNPAID', orderStatus: 'PENDING',
      paymentExpiresAt: { lte: cutoff },
      ...(cursor && { OR: [
        { paymentExpiresAt: { gt: cursor.paymentExpiresAt } },
        { paymentExpiresAt: cursor.paymentExpiresAt, id: { gt: cursor.id } },
      ] }),
    },
    select: { id: true, paymentExpiresAt: true },
    orderBy: [{ paymentExpiresAt: 'asc' }, { id: 'asc' }],
    take: limit,
  });
  const summary = { scanned: orders.length, canceled: 0, recovered: 0, skipped: 0, failed: 0 };
  for (const order of orders) {
    try {
      const outcome = await expireVnpayOrder(order.id, cutoff);
      summary[outcome || 'skipped']++;
    } catch {
      summary.failed++;
    }
  }
  return { ...summary, nextCursor: orders.length === limit ? orders.at(-1) : undefined };
}

module.exports = { processExpiredOrders };
