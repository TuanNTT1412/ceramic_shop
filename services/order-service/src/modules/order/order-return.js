const prisma = require('../../config/db');
const { getVariants } = require('../../clients/order-dependencies');
const { orderError } = require('./order.persistence');

const orderSummary = {
  id: true, orderCode: true, orderStatus: true, createdAt: true, completedAt: true, updatedAt: true,
};

async function returnableDetails(details) {
  if (!details.length) return [];
  const variants = new Map((await getVariants(details.map(detail => detail.variantId)))
    .map(variant => [variant.id, variant]));
  return details.map(detail => {
    const variant = variants.get(detail.variantId);
    const product = variant?.product?.id === detail.productId ? variant.product : null;
    const isReturnable = product?.isReturnable === true;
    const productImage = product ? variant.images?.[0]?.imageUrl ?? null : null;
    return {
      ...detail, isReturnable, aiProductCode: product?.aiProductCode ?? null,
      image: productImage, thumbnail: productImage, productImage,
      product: { id: detail.productId, name: detail.productName, isReturnable },
    };
  });
}

async function getEligibleReturns(customerId, windowDays, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - windowDays);
  const orders = await prisma.order.findMany({
    where: {
      customerId, orderStatus: 'COMPLETED',
      OR: [{ completedAt: { gte: cutoff } }, { completedAt: null, updatedAt: { gte: cutoff } }],
    },
    select: { ...orderSummary, orderDetails: true },
    orderBy: { createdAt: 'desc' },
  });
  const details = await returnableDetails(orders.flatMap(order => order.orderDetails));
  const byOrder = new Map();
  for (const detail of details) {
    if (!detail.isReturnable) continue;
    const entries = byOrder.get(detail.orderId) ?? [];
    entries.push(detail);
    byOrder.set(detail.orderId, entries);
  }
  return orders.filter(order => byOrder.has(order.id)).map(order => ({
    ...order, orderDetails: byOrder.get(order.id),
  }));
}

async function getReturnContext(orderDetailId, customerId, windowDays, now = new Date()) {
  const record = await prisma.orderDetail.findFirst({
    where: { id: orderDetailId, order: { customerId } },
    include: { order: { select: { ...orderSummary, customerId: true, receiverName: true, receiverPhone: true } } },
  });
  if (!record) throw orderError(404, 'Không tìm thấy đơn hàng hoặc dòng hàng không thuộc về bạn');
  const { order, ...detail } = record;
  if (order.orderStatus !== 'COMPLETED') throw orderError(400, 'Chỉ đơn hàng đã giao thành công mới được yêu cầu đổi trả');
  const deadline = new Date(order.completedAt ?? order.updatedAt);
  deadline.setDate(deadline.getDate() + windowDays);
  if (now > deadline) throw orderError(400, 'Đơn hàng đã quá thời hạn yêu cầu đổi trả');

  const [snapshot] = await returnableDetails([detail]);
  if (!snapshot.isReturnable) throw orderError(400, 'Sản phẩm này không thuộc chính sách đổi trả');
  const { id: orderId, ...fields } = order;
  return { ...fields, ...snapshot, orderId };
}

async function getReturnOrderByCode(orderCode) {
  const order = await prisma.order.findFirst({
    where: { orderCode: { equals: orderCode, mode: 'insensitive' } },
    select: { ...orderSummary, orderDetails: true },
  });
  if (!order) throw orderError(404, 'Không tìm thấy đơn hàng');
  // Return exposes this lookup by code publicly. Omit customer and delivery contact data.
  return { ...order, orderDetails: await returnableDetails(order.orderDetails) };
}

module.exports = { getEligibleReturns, getReturnContext, getReturnOrderByCode };
