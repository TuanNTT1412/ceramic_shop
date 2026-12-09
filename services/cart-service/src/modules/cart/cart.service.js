const prisma = require('../../config/db');
const { getVariants } = require('../../clients/cart-dependencies');
const { cartError, missingItem, ensureCart, lockCart, assertEditable, publicItem } = require('./cart.repository');

function unavailableReason(variant, quantity) {
  if (!variant?.product?.isActive) return 'INACTIVE';
  if (!variant.stockQuantity) return 'OUT_OF_STOCK';
  if (quantity > variant.stockQuantity) return 'EXCEEDS_STOCK';
  return null;
}

function assertAvailable(variant, quantity) {
  if (!variant) throw cartError(404, 'Không tìm thấy phân loại sản phẩm');
  if (!variant.product.isActive) throw cartError(400, 'Sản phẩm đã ngừng kinh doanh hoặc đang bị ẩn');
  if (quantity > variant.stockQuantity) {
    throw cartError(400, `Số lượng yêu cầu (${quantity}) vượt quá số lượng còn lại trong kho (${variant.stockQuantity})`);
  }
}

async function getMyCart(userId) {
  const cart = await ensureCart(userId);
  const rows = await prisma.cartItem.findMany({ where: { cartId: cart.id }, orderBy: { createdAt: 'desc' } });
  const variants = await getVariants(rows.map(item => item.variantId));
  let totalPrice = 0;
  let totalAvailableItems = 0;

  const items = rows.map(item => {
    const variant = variants.get(item.variantId);
    const product = variant?.product;
    const reason = unavailableReason(variant, item.quantity);
    const price = variant?.price ?? 0;
    const itemTotal = reason ? 0 : price * item.quantity;
    if (!reason) totalAvailableItems++;
    totalPrice += itemTotal;
    return {
      id: item.id, variantId: item.variantId, productId: product?.id ?? null,
      productName: product?.name || 'Sản phẩm không tồn tại',
      variantName: variant?.variantName || 'Phân loại mặc định',
      price, quantity: item.quantity, stockQuantity: variant?.stockQuantity ?? 0,
      primaryImage: variant?.images?.find(img => img.isPrimary)?.imageUrl ?? null,
      itemTotal, isAvailable: !reason, unavailableReason: reason,
      createdAt: item.createdAt, updatedAt: item.updatedAt,
    };
  });
  return { cartId: cart.id, items, totalItems: items.length, totalAvailableItems, totalPrice };
}

async function addToCart(userId, { variantId, quantity = 1 }) {
  const variant = (await getVariants([variantId])).get(variantId);
  assertAvailable(variant, quantity);
  await ensureCart(userId);

  const item = await prisma.$transaction(async tx => {
    const cart = await lockCart(tx, userId);
    const where = { cartId_variantId: { cartId: cart.id, variantId } };
    const existing = await tx.cartItem.findUnique({ where });
    if (existing) assertEditable(existing);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    assertAvailable(variant, nextQuantity);
    return tx.cartItem.upsert({
      where, update: { quantity: nextQuantity }, create: { cartId: cart.id, variantId, quantity },
    });
  });
  const { product, images, ...variantData } = variant;
  return {
    ...publicItem(item),
    variant: { ...variantData, product: { id: product.id, name: product.name, isActive: product.isActive } },
  };
}

async function withItemForUpdate(userId, itemId, checkVariantId, action) {
  return prisma.$transaction(async tx => {
    const cart = await lockCart(tx, userId);
    const item = cart && await tx.cartItem.findFirst({ where: { id: itemId, cartId: cart.id } });
    if (!item || (checkVariantId && checkVariantId !== item.variantId)) throw missingItem();
    assertEditable(item);
    return action(tx, item);
  });
}

async function updateCartItem(userId, itemId, { quantity }) {
  if (quantity === 0) {
    await withItemForUpdate(userId, itemId, null, (tx, item) =>
      tx.cartItem.delete({ where: { id: item.id } }));
    return { message: 'Đã xóa sản phẩm khỏi giỏ hàng', deleted: true };
  }
  const item = await prisma.cartItem.findFirst({ where: { id: itemId, cart: { userId } } });
  if (!item) throw missingItem();
  const variant = (await getVariants([item.variantId])).get(item.variantId);
  assertAvailable(variant, quantity);
  const updated = await withItemForUpdate(userId, itemId, item.variantId, (tx, row) =>
    tx.cartItem.update({ where: { id: row.id }, data: { quantity } }));
  return publicItem(updated);
}

async function removeCartItem(userId, itemId) {
  await withItemForUpdate(userId, itemId, null, (tx, item) =>
    tx.cartItem.delete({ where: { id: item.id } }));
  return { message: 'Đã xóa sản phẩm khỏi giỏ hàng thành công' };
}

async function clearUnavailableCartItems(userId) {
  const rows = await prisma.cartItem.findMany({ where: { cart: { userId } } });
  if (!rows.length) return { deletedCount: 0, message: 'Không có sản phẩm nào trong giỏ hàng' };
  const ids = rows.map(item => item.id);
  const variants = await getVariants(rows.map(item => item.variantId));

  const deletedCount = await prisma.$transaction(async tx => {
    const cart = await lockCart(tx, userId);
    if (!cart) return 0;
    const items = await tx.cartItem.findMany({
      where: { cartId: cart.id, id: { in: ids }, checkoutClaimId: null },
    });
    const unavailable = items.filter(item => unavailableReason(variants.get(item.variantId), item.quantity));
    const { count } = await tx.cartItem.deleteMany({
      where: { cartId: cart.id, id: { in: unavailable.map(item => item.id) } },
    });
    return count;
  });
  return { deletedCount, message: `Đã xóa ${deletedCount} sản phẩm không khả dụng khỏi giỏ hàng` };
}

async function clearCart(userId) {
  await prisma.$transaction(async tx => {
    const cart = await lockCart(tx, userId);
    if (!cart) return;
    const claimed = await tx.cartItem.findFirst({ where: { cartId: cart.id, checkoutClaimId: { not: null } } });
    if (claimed) assertEditable(claimed);
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
  });
  return { message: 'Đã làm trống giỏ hàng thành công' };
}

module.exports = { getMyCart, addToCart, updateCartItem, removeCartItem, clearUnavailableCartItems, clearCart };
