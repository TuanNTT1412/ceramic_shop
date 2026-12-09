const prisma = require('../../config/db');
const { lockCart, cartError, assertEditable } = require('./cart.repository');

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
  });
}

async function getClaim(id) {
  const claim = await prisma.checkoutClaim.findUnique({ where: { id }, include: { cart: { select: { userId: true } } } });
  if (!claim) throw missingClaim();
  return { ...serializeClaim(claim), customerId: claim.cart.userId };
}

async function resolveClaim(id, status, { customerId, orderId }) {
  await prisma.$transaction(async tx => {
    const initial = await tx.checkoutClaim.findUnique({ where: { id }, include: { cart: { select: { userId: true } } } });
    if (!initial || (customerId && customerId !== initial.cart.userId)) throw missingClaim();
    await lockCart(tx, initial.cart.userId);
    const claim = await tx.checkoutClaim.findUnique({ where: { id } });
    if (!claim) throw missingClaim();
    if (claim.status === status && (status === 'RELEASED' || claim.orderId === orderId)) return;
    if (claim.status !== 'OPEN') throw invalidClaim();

    const where = { cartId: claim.cartId, checkoutClaimId: claim.id };
    if (status === 'COMMITTED') await tx.cartItem.deleteMany({ where });
    else await tx.cartItem.updateMany({ where, data: { checkoutClaimId: null } });
    await tx.checkoutClaim.update({
      where: { id }, data: { status, orderId, resolvedAt: new Date() },
    });
  });
}

module.exports = { createClaim, getClaim, resolveClaim };
