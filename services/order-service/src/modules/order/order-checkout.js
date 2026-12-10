const prisma = require('../../config/db');
const logger = require('../../config/logger');
const { listStaleClaims, updateClaim } = require('../../clients/order-dependencies');
const { orderError } = require('./order.persistence');

const checkoutLockKey = customerId => 'checkout:' + customerId;

async function lockCheckout(tx, customerId) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${checkoutLockKey(customerId)}, 0))`;
}

async function getCheckoutOutcome(claimId, customerId) {
  return prisma.$transaction(async tx => {
    // Cart holds its row lock while checking. A blocking Order lock would
    // deadlock with a checkout waiting for that same Cart row.
    const [lock] = await tx.$queryRaw`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${checkoutLockKey(customerId)}, 0)) AS acquired
    `;
    if (!lock.acquired) return { state: 'IN_PROGRESS' };
    const order = await tx.order.findUnique({
      where: { checkoutClaimId: claimId },
      select: { id: true, customerId: true },
    });
    if (!order) return { state: 'NO_ORDER' };
    if (order.customerId !== customerId) throw orderError(409, 'Chủ sở hữu claim không khớp với đơn hàng.');
    return { state: 'ORDER_CREATED', orderId: order.id };
  }, { isolationLevel: 'ReadCommitted' });
}

async function recoverStaleCheckoutClaims(cursor) {
  const { claims, nextCursor } = await listStaleClaims(cursor);
  await Promise.all(claims.map(async ({ claimId, customerId }) => {
    try {
      await updateClaim(claimId, 'release', { customerId });
    } catch {
      logger.warn('Checkout claim recovery will retry for claim ' + claimId);
    }
  }));
  return nextCursor;
}

module.exports = { lockCheckout, getCheckoutOutcome, recoverStaleCheckoutClaims };
