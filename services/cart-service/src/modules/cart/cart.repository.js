const { randomUUID } = require('node:crypto');
const prisma = require('../../config/db');

const cartError = (status, message, appCode) => Object.assign(new Error(message), { status, appCode });
const missingItem = () => cartError(404, 'Không tìm thấy sản phẩm trong giỏ hàng');

async function ensureCart(userId) {
  const cart = await prisma.cart.findUnique({ where: { userId } });
  if (cart) return cart;
  await prisma.$executeRaw`
    INSERT INTO "Cart" ("id", "userId", "updatedAt") VALUES (${randomUUID()}, ${userId}, CURRENT_TIMESTAMP)
    ON CONFLICT ("userId") DO NOTHING
  `;
  return prisma.cart.findUniqueOrThrow({ where: { userId } });
}

const lockCart = async (tx, userId) => {
  const [cart] = await tx.$queryRaw`SELECT "id" FROM "Cart" WHERE "userId" = ${userId} FOR UPDATE`;
  return cart;
};

function assertEditable(item) {
  if (item.checkoutClaimId) {
    throw cartError(409, 'Món này đang được dùng trong một lượt đặt hàng.', 'CART_CHECKOUT_IN_PROGRESS');
  }
}

function publicItem({ checkoutClaimId, ...item }) {
  return item;
}

module.exports = { cartError, missingItem, ensureCart, lockCart, assertEditable, publicItem };
