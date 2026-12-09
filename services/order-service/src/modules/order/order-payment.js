const prisma = require('../../config/db');
const { lockOrder, orderError } = require('./order.persistence');

const paymentContext = {
  id: true,
  customerId: true,
  totalAmount: true,
  paymentMethod: true,
  orderStatus: true,
  paymentStatus: true,
  paymentExpiresAt: true,
  paidAt: true,
  paidTransactionId: true,
  paymentRequiresReview: true,
};

function paymentView(order) {
  const data = Object.fromEntries(Object.keys(paymentContext).map(key => [key, order[key]]));
  return { ...data, requiresReview: order.paymentRequiresReview };
}

async function getPaymentContext(id) {
  const order = await prisma.order.findUnique({ where: { id }, select: paymentContext });
  if (!order) throw orderError(404, 'Không tìm thấy đơn hàng');
  return paymentView(order);
}

function withinPaymentWindow(order, { paidAt, attemptCreatedAt, attemptExpiresAt }) {
  const paid = new Date(paidAt).getTime();
  const created = new Date(attemptCreatedAt).getTime();
  const expires = new Date(attemptExpiresAt).getTime();
  // VNPay reports payment times with second precision.
  const earliest = Math.floor(Math.max(created, order.createdAt.getTime()) / 1000) * 1000;
  return Boolean(paidAt && order.paymentExpiresAt && expires > created &&
    paid >= earliest && paid <= expires && paid <= order.paymentExpiresAt.getTime());
}

async function flagPaymentReview(tx, order) {
  if (order.paymentRequiresReview) return order;
  return tx.order.update({ where: { id: order.id }, data: { paymentRequiresReview: true } });
}

async function settleLockedOrder(tx, order, payment) {
  const { transactionReference, paidAt } = payment;
  if (order.paymentStatus === 'PAID' &&
      (!order.paidTransactionId || order.paidTransactionId === transactionReference)) {
    return { conflict: false, order };
  }

  if (order.orderStatus !== 'PENDING' || order.paymentStatus !== 'UNPAID' ||
      !withinPaymentWindow(order, payment)) {
    return { conflict: true, order: await flagPaymentReview(tx, order) };
  }

  const updated = await tx.order.update({
    where: { id: order.id },
    data: { paymentStatus: 'PAID', paidAt: new Date(paidAt), paidTransactionId: transactionReference },
  });
  return { conflict: false, order: updated };
}

async function syncOrderPayment(orderId, payment) {
  return prisma.$transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    if (!order || order.paymentMethod !== 'VNPAY') throw orderError(404, 'Không tìm thấy đơn VNPay');
    const result = await settleLockedOrder(tx, order, payment);
    return { conflict: result.conflict, data: paymentView(result.order) };
  });
}

module.exports = { getPaymentContext, syncOrderPayment, settleLockedOrder, flagPaymentReview };
