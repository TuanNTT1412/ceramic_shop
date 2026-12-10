const prisma = require('../../config/db');
const { lockCart, cartError, assertEditable } = require('./cart.repository');
const { serviceRequest } = require('../../clients/service-client');

const missingClaim = () => cartError(404, 'Không tìm thấy lượt chốt giỏ hàng');
const invalidClaim = () => cartError(409, 'Lượt chốt giỏ hàng đã được xử lý.', 'CART_CLAIM_RESOLVED');
const serializeClaim = claim => ({
  claimId: claim.id, items: claim.items, status: claim.status, orderId: claim.orderId,
});

async function createClaim({ customerId, cartItemIds, requestId }) {
  const selected = cartItemIds ? [...new Set(cartItemIds)].sort() : [];
  return prisma.$transaction(async tx => {
    const cart = await lockCart(tx, customerId);
    if (!cart) throw cartError(400, 'Giỏ hàng của bạn đang trống');
    if (requestId) {
      const prior = await tx.checkoutClaim.findUnique({ where: { cartId_requestId: { cartId: cart.id, requestId } } });
      if (prior) {
        if (prior.status === 'RELEASED' || JSON.stringify(prior.selection) !== JSON.stringify(selected)) {
          throw invalidClaim();
        }
        return serializeClaim(prior);
      }
    } else {
      const pending = await tx.checkoutClaim.findFirst({
        where: { cartId: cart.id, requestId: null, status: 'OPEN', selection: { equals: selected } },
      });
      if (pending) return serializeClaim(pending);
    }

    const rows = await tx.cartItem.findMany({
      where: { cartId: cart.id, ...(cartItemIds && { id: { in: selected } }) },
      orderBy: { id: 'asc' },
    });
    if (cartItemIds && rows.length !== selected.length) {
      throw cartError(400, 'Một số món đã chọn không còn trong giỏ hàng.');
    }
    if (!rows.length) throw cartError(400, 'Giỏ hàng của bạn đang trống');
    rows.forEach(assertEditable);
    const items = rows.map(({ id, variantId, quantity }) => ({ id, variantId, quantity }));
    const claim = await tx.checkoutClaim.create({ data: { cartId: cart.id, requestId, selection: selected, items } });
    await tx.cartItem.updateMany({
      where: { cartId: cart.id, id: { in: items.map(item => item.id) } },
      data: { checkoutClaimId: claim.id },
    });
    return serializeClaim(claim);
  }, { isolationLevel: 'ReadCommitted' });
}

async function getClaim(id) {
  const claim = await prisma.checkoutClaim.findUnique({ where: { id }, include: { cart: { select: { userId: true } } } });
  if (!claim) throw missingClaim();
  return { ...serializeClaim(claim), customerId: claim.cart.userId };
}

async function listStaleClaims(afterId) {
  const batchSize = 10;
  const claims = await prisma.checkoutClaim.findMany({
    where: {
      status: 'OPEN',
      createdAt: { lte: new Date(Date.now() - 60_000) },
      ...(afterId && { id: { gt: afterId } }),
    },
    orderBy: { id: 'asc' },
    take: batchSize,
    select: { id: true, cart: { select: { userId: true } } },
  });
  return {
    claims: claims.map(({ id, cart }) => ({ claimId: id, customerId: cart.userId })),
    nextCursor: claims.length === batchSize ? claims.at(-1).id : null,
  };
}

async function resolveClaim(id, status, { customerId, orderId }) {
  return prisma.$transaction(async tx => {
    const initial = await tx.checkoutClaim.findUnique({ where: { id }, include: { cart: { select: { userId: true } } } });
    if (!initial || (customerId && customerId !== initial.cart.userId)) throw missingClaim();
    await lockCart(tx, initial.cart.userId);
    const claim = await tx.checkoutClaim.findUnique({ where: { id } });
    if (!claim) throw missingClaim();
    if (claim.status !== 'OPEN' &&
        (status === 'RELEASED' || (claim.status === status && claim.orderId === orderId))) {
      return { status: claim.status, orderId: claim.orderId };
    }
    if (claim.status !== 'OPEN') throw invalidClaim();

    if (status === 'RELEASED') {
      // Hold the Cart row until resolution commits. A new checkout must acquire
      // this row before it can reuse the claim, even after Order's check returns.
      const base = process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006';
      const query = new URLSearchParams({ customerId: initial.cart.userId });
      const outcome = await serviceRequest(base, '/internal/orders/checkout-claims/' + encodeURIComponent(id) + '/outcome?' + query);
      if (outcome?.state === 'IN_PROGRESS') return { status: 'OPEN', orderId: null };
      if (outcome?.state === 'ORDER_CREATED' && typeof outcome.orderId === 'string' && outcome.orderId) {
        status = 'COMMITTED';
        orderId = outcome.orderId;
      } else if (outcome?.state !== 'NO_ORDER') {
        throw cartError(503, 'Chưa xác định được kết quả đặt hàng.', 'CHECKOUT_OUTCOME_UNKNOWN');
      }
    }

    const where = { cartId: claim.cartId, checkoutClaimId: claim.id };
    if (status === 'COMMITTED') await tx.cartItem.deleteMany({ where });
    else await tx.cartItem.updateMany({ where, data: { checkoutClaimId: null } });
    await tx.checkoutClaim.update({
      where: { id }, data: { status, orderId, resolvedAt: new Date() },
    });
    return { status, orderId: orderId ?? null };
  }, { timeout: 12_000, isolationLevel: 'ReadCommitted' });
}

module.exports = { createClaim, getClaim, listStaleClaims, resolveClaim };
