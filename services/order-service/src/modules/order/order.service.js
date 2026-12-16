const { randomBytes } = require("node:crypto");
const prisma = require("../../config/db");
const logger = require("../../config/logger");
const { sendEmail } = require("../../clients/resend.client");
const { orderError, assertDirectCancellation, lockOrder, cancelAndRestoreStock } = require("./order.persistence");
const { getCustomer, getCustomers, getVariants, getReviews, claimCart, updateClaim, saveShippingAddress } = require("../../clients/order-dependencies");
const { serviceRequest } = require("../../clients/service-client");
const { lockCheckout } = require("./order-checkout");

const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatVnd = (amount = 0) => `${Number(amount || 0).toLocaleString("vi-VN")} ₫`;

function buildOrderConfirmationEmailHtml(order) {
  const deliveryLabel =
    order.deliveryType === "SHIPPING"
      ? `Giao tận nơi — ${escapeHtml(order.deliveryAddress || "")}`
      : "Nhận tại cửa hàng — Xưởng Gốm Sứ Nghệ Thuật Hữu Nhật (Đào Xá, Phú Thọ, Việt Nam)";

  const itemsHtml = (order.orderDetails || [])
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #e5d8cb;font-size:14px;color:#2b221b;">
          <strong>${escapeHtml(item.productName)}</strong>
          ${item.classification ? `<div style="font-size:12px;color:#7e6c5e;">Phân loại: ${escapeHtml(item.classification)}</div>` : ""}
        </td>
        <td align="center" style="padding:10px 8px;border-bottom:1px solid #e5d8cb;font-size:14px;color:#5e4f43;white-space:nowrap;">
          × ${Number(item.quantity || 1)}
        </td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid #e5d8cb;font-size:14px;font-weight:bold;color:#2b221b;white-space:nowrap;">
          ${escapeHtml(formatVnd(item.subTotal))}
        </td>
      </tr>`
    )
    .join("");

  const shippingText = order.shippingFee > 0 ? formatVnd(order.shippingFee) : "Miễn phí";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xác nhận đơn hàng ${escapeHtml(order.orderCode)}</title>
</head>
<body style="margin:0;padding:0;background-color:#faf6f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#2b221b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#faf6f0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#f5eee6;border:1px solid #e5d8cb;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #e5d8cb;text-align:center;background-color:#f0e7dc;">
              <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c2652a;font-weight:bold;margin-bottom:6px;">
                Gốm Sứ Nghệ Thuật Hữu Nhật
              </div>
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.35;color:#2b221b;">
                Xác Nhận Đơn Hàng
              </h1>
              <p style="margin:8px 0 0 0;font-size:13px;color:#5e4f43;">
                Mã đơn hàng: <strong style="color:#c2652a;">${escapeHtml(order.orderCode)}</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border:1px solid #e5d8cb;border-radius:12px;margin-bottom:20px;">
                <tr>
                  <td style="padding:16px 20px;font-size:13px;line-height:1.7;color:#5e4f43;">
                    <div><strong style="color:#2b221b;">Người nhận:</strong> ${escapeHtml(order.receiverName)}</div>
                    <div><strong style="color:#2b221b;">Số điện thoại:</strong> ${escapeHtml(order.receiverPhone)}</div>
                    <div><strong style="color:#2b221b;">Hình thức nhận hàng:</strong> ${deliveryLabel}</div>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
                <thead>
                  <tr>
                    <th align="left" style="padding:0 0 8px 0;border-bottom:2px solid #e5d8cb;font-size:12px;text-transform:uppercase;color:#7e6c5e;">Tác phẩm</th>
                    <th align="center" style="padding:0 8px 8px 8px;border-bottom:2px solid #e5d8cb;font-size:12px;text-transform:uppercase;color:#7e6c5e;">SL</th>
                    <th align="right" style="padding:0 0 8px 0;border-bottom:2px solid #e5d8cb;font-size:12px;text-transform:uppercase;color:#7e6c5e;">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemsHtml}
                </tbody>
              </table>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;color:#5e4f43;">
                <tr>
                  <td style="padding:6px 0;">Phí vận chuyển</td>
                  <td align="right" style="padding:6px 0;font-weight:bold;color:#2b221b;">${escapeHtml(shippingText)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0 0 0;border-top:1px solid #e5d8cb;font-size:16px;font-weight:bold;color:#2b221b;">Tổng thanh toán</td>
                  <td align="right" style="padding:10px 0 0 0;border-top:1px solid #e5d8cb;font-size:18px;font-weight:bold;color:#c2652a;">${escapeHtml(formatVnd(order.totalAmount))}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 24px 32px;border-top:1px solid #e5d8cb;text-align:center;font-size:12px;line-height:1.6;color:#7e6c5e;">
              Cảm ơn Quý khách đã đồng hành cùng Gốm Sứ Nghệ Thuật Hữu Nhật.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function publicOrder(order) {
  const { paymentRequiresReview, paidTransactionId, checkoutClaimId, cartRetryAt, cartFinalizedAt, ...data } = order;
  return { ...data, requiresReview: paymentRequiresReview };
}

async function hydrateOrders(orders, { admin = false, reviews = false } = {}) {
  const details = orders.flatMap(order => order.orderDetails);
  const variantIds = [...new Set(details.map(detail => detail.variantId))];
  const [variants, customers, reviewRows] = await Promise.all([
    getVariants(variantIds),
    admin ? getCustomers(orders.map(order => order.customerId)) : [],
    reviews ? getReviews(details.map(detail => detail.id)) : [],
  ]);
  const variantById = new Map(variants.map(variant => [variant.id, variant]));
  const customerById = new Map(customers.map(customer => [customer.id, customer]));
  const reviewByDetail = new Map(reviewRows.map(review => [review.orderDetailId, review]));

  return orders.map(order => {
    const customer = customerById.get(order.customerId);
    return {
      ...publicOrder(order),
      ...(admin ? { customer: customer ? { name: customer.name, email: customer.email } : null } : {}),
      orderDetails: order.orderDetails.map(detail => {
        const catalogVariant = variantById.get(detail.variantId);
        const { product, ...variant } = catalogVariant || {};
        return {
          ...detail,
          product: product ? { id: product.id, name: product.name, isReturnable: product.isReturnable } : null,
          variant: catalogVariant ? { ...variant, images: admin ? variant.images.slice(0, 1) : variant.images } : null,
          ...(reviews ? { review: reviewByDetail.get(detail.id) || null } : {}),
        };
      }),
    };
  });
}

const getAllOrders = async () => {
  const orders = await prisma.order.findMany({ orderBy: { createdAt: "desc" }, include: { orderDetails: true } });
  return hydrateOrders(orders, { admin: true });
};

const getOrderDetail = async (id) => {
  const order = await prisma.order.findUnique({ where: { id }, include: { orderDetails: true } });
  if (!order) throw orderError(404, "Không tìm thấy đơn hàng");
  return (await hydrateOrders([order], { admin: true }))[0];
};

const updateOrderStatus = async (id, data) => {
  return prisma.$transaction(async tx => {
    const order = await lockOrder(tx, id);
    if (!order) throw orderError(404, "Không tìm thấy đơn hàng");
    if (data.orderStatus === "CANCELED") {
      assertDirectCancellation(order);
      return publicOrder(await cancelAndRestoreStock(tx, order, data.cancelReason));
    }
    if (order.paymentMethod === "VNPAY" && order.paymentStatus !== "PAID") {
      throw orderError(409, "Đơn VNPay chưa thanh toán.", "VNPAY_UNPAID");
    }
    if (["COMPLETED", "CANCELED"].includes(order.orderStatus)) {
      throw orderError(400,
        `Đơn hàng đã ở trạng thái ${order.orderStatus === "COMPLETED" ? "Đã hoàn thành" : "Đã hủy"}, không thể thay đổi trạng thái nữa`);
    }
    if (data.orderStatus === "READY_FOR_PICKUP" && order.deliveryType !== "PICKUP") {
      throw orderError(400, "Trạng thái Chờ nhận tại cửa hàng chỉ áp dụng cho đơn PICKUP");
    }

    const { orderStatus, shippingProvider, trackingCode, cancelReason } = data;
    const updateData = { orderStatus, shippingProvider, trackingCode, cancelReason };
    if (data.orderStatus === "SHIPPING" && !order.shippedAt) updateData.shippedAt = new Date();
    if (data.orderStatus === "COMPLETED") {
      if (!order.completedAt) updateData.completedAt = new Date();
      if (order.paymentMethod !== "VNPAY") updateData.paymentStatus = "PAID";
    }
    return publicOrder(await tx.order.update({ where: { id }, data: updateData }));
  });
};

const updatePaymentStatus = (id, paymentStatus) => prisma.$transaction(async tx => {
  const order = await lockOrder(tx, id);
  if (!order) throw orderError(404, "Không tìm thấy đơn hàng");
  if (order.paymentMethod === "VNPAY") {
    throw orderError(409, "Chỉ kết quả đã xác minh từ VNPay mới được cập nhật thanh toán.");
  }
  return publicOrder(await tx.order.update({ where: { id }, data: { paymentStatus } }));
});

async function finalizeCart(order) {
  try {
    await updateClaim(order.checkoutClaimId, "commit", { orderId: order.id });
    await prisma.order.update({
      where: { id: order.id },
      data: { cartFinalizedAt: new Date(), cartRetryAt: null },
    });
  } catch {
    await prisma.order.updateMany({
      where: { id: order.id, cartFinalizedAt: null },
      data: { cartRetryAt: new Date(Date.now() + 15_000) },
    });
    logger.warn("Checkout cart confirmation pending for order " + order.id);
  }
}

async function processCartFinalizations() {
  const orders = await prisma.order.findMany({
    where: { checkoutClaimId: { not: null }, cartFinalizedAt: null, cartRetryAt: { lte: new Date() } },
    orderBy: { cartRetryAt: "asc" },
    take: 10,
    select: { id: true, checkoutClaimId: true },
  });
  await Promise.all(orders.map(finalizeCart));
}

const createOrder = async (customerId, data, { requestId, authorization } = {}) => {
  if (!["COD", "VNPAY"].includes(data.paymentMethod)) throw orderError(400, "Phương thức thanh toán không hợp lệ.");
  let claimId;
  let createdOrder;
  let newlyCreated = false;
  try {
    const result = await prisma.$transaction(async tx => {
      await lockCheckout(tx, customerId);
      const claim = await claimCart({
        customerId,
        cartItemIds: data.cartItemIds ? [...new Set(data.cartItemIds)] : undefined,
        requestId,
      });
      if (typeof claim?.claimId !== "string" || !Array.isArray(claim.items)) {
        throw orderError(503, "Phản hồi giữ giỏ hàng không hợp lệ.");
      }
      claimId = claim.claimId;
      const prior = await tx.order.findUnique({ where: { checkoutClaimId: claimId }, include: { orderDetails: true } });
      if (prior) {
        if (prior.customerId !== customerId) throw orderError(409, "Giỏ hàng đã thuộc một lượt đặt khác.");
        return { order: prior, created: false };
      }
      if (claim.status !== "OPEN") {
        throw orderError(409, "Lượt chốt giỏ hàng đã được xử lý.", "CART_CLAIM_RESOLVED");
      }
      if (!claim.items.length) throw orderError(400, "Giỏ hàng của bạn đang trống");
      const variants = await getVariants(claim.items.map(item => item.variantId));
      const variantById = new Map(variants.map(variant => [variant.id, variant]));
      const orderDetails = claim.items.map(({ variantId, quantity }) => {
        const variant = variantById.get(variantId);
        if (!variant?.product?.isActive || !Number.isInteger(quantity) || quantity < 1) {
          throw orderError(400, "Một số sản phẩm đã chọn không còn khả dụng.");
        }
        return {
          productId: variant.productId,
          variantId,
          productName: variant.product.name,
          classification: variant.variantName,
          unitPrice: variant.price,
          quantity,
          subTotal: variant.price * quantity,
        };
      });
      const shippingFee = data.deliveryType === "SHIPPING" ? 50000 : 0;
      const totalAmount = orderDetails.reduce((total, item) => total + item.subTotal, shippingFee);
      const orderCode = "ORD-" + Date.now() + "-" + randomBytes(6).toString("hex");
      const paymentStart = new Date();
      const newOrder = await tx.order.create({
        data: {
          orderCode, customerId, checkoutClaimId: claimId, cartRetryAt: new Date(paymentStart.getTime() + 15_000),
          receiverName: data.receiverName, receiverPhone: data.receiverPhone,
          deliveryType: data.deliveryType, deliveryAddress: data.deliveryAddress,
          paymentMethod: data.paymentMethod, paymentStatus: "UNPAID",
          ...(data.paymentMethod === "VNPAY" ? {
            createdAt: paymentStart, paymentExpiresAt: new Date(paymentStart.getTime() + 30 * 60_000),
          } : {}),
          shippingFee, totalAmount, orderDetails: { create: orderDetails },
        },
        include: { orderDetails: true },
      });
      for (const { variantId, quantity } of orderDetails.sort((a, b) => a.variantId.localeCompare(b.variantId))) {
        const reserved = await tx.inventoryStock.updateMany({
          where: { variantId, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity }, stockVersion: { increment: 1 } },
        });
        if (!reserved.count) throw orderError(400, "Sản phẩm không còn đủ tồn kho.");
      }
      return { order: newOrder, created: true };
    }, { timeout: 22_000, isolationLevel: "ReadCommitted" });
    createdOrder = result.order;
    newlyCreated = result.created;
  } catch (error) {
    if (!claimId || !error.status || error.status < 400 || error.status >= 500 || error.appCode === "CART_CLAIM_RESOLVED") {
      throw error;
    }
    // The Order transaction has ended. Cart checks the outcome again under
    // its row lock before releasing, including when this request times out.
    let resolution;
    try {
      resolution = await updateClaim(claimId, "release", { customerId });
    } catch {
      throw orderError(503, "Chưa thể xác nhận kết quả đặt hàng. Vui lòng thử lại.", "CART_RELEASE_PENDING");
    }
    if (resolution?.status === "RELEASED") throw error;
    if (resolution?.status === "COMMITTED") {
      createdOrder = await prisma.order.findUnique({ where: { checkoutClaimId: claimId }, include: { orderDetails: true } });
      if (!createdOrder || createdOrder.customerId !== customerId || createdOrder.id !== resolution.orderId) {
        throw orderError(503, "Kết quả chốt giỏ không khớp đơn hàng.", "CART_RELEASE_PENDING");
      }
    } else {
      throw orderError(503, "Chưa thể xác nhận kết quả đặt hàng. Vui lòng thử lại.", "CART_RELEASE_PENDING");
    }
  }

  if (!createdOrder.cartFinalizedAt) {
    try { await finalizeCart(createdOrder); } catch { logger.warn("Cart confirmation requires retry"); }
  }
  if (newlyCreated) {
    await saveShippingAddress(createdOrder, authorization).catch(() => {
      logger.warn("Không thể lưu sổ địa chỉ cho đơn " + createdOrder.orderCode);
    });
    try {
      const customer = await getCustomer(customerId);
      if (customer?.email) {
        await sendEmail({
          to: customer.email,
          subject: "Xác nhận đơn hàng " + createdOrder.orderCode + " - Gốm Sứ Hữu Nhật",
          html: buildOrderConfirmationEmailHtml(createdOrder),
        });
      }
    } catch {
      logger.warn("Không thể gửi email xác nhận đơn hàng " + createdOrder.orderCode);
    }
  }
  return publicOrder(createdOrder);
};

function applyPaymentResult(id, { transactionId, amount, paidAt }) {
  return prisma.$transaction(async tx => {
    const order = await lockOrder(tx, id);
    if (!order || order.paymentMethod !== "VNPAY") throw orderError(404, "Không tìm thấy đơn VNPay");
    if (amount !== order.totalAmount) throw orderError(409, "Số tiền thanh toán không khớp đơn hàng");
    if (order.paidTransactionId === transactionId) return publicOrder(order);
    const paidTime = new Date(paidAt);
    const acceptsPayment = order.orderStatus === "PENDING" && order.paymentStatus === "UNPAID" &&
      order.paymentExpiresAt && paidTime >= new Date(Math.floor(order.createdAt.getTime() / 1000) * 1000) &&
      paidTime <= order.paymentExpiresAt;
    const data = acceptsPayment
      ? { paymentStatus: "PAID", paidAt: paidTime, paidTransactionId: transactionId }
      : { paymentRequiresReview: true };
    return publicOrder(await tx.order.update({ where: { id }, data }));
  });
}

async function getSoldQuantity(productId) {
  const result = await prisma.orderDetail.aggregate({
    where: { productId, order: { orderStatus: "COMPLETED" } },
    _sum: { quantity: true },
  });
  return result._sum.quantity || 0;
}

async function getSoldQuantities(productIds = []) {
  const ids = [...new Set((productIds || []).filter((id) => typeof id === "string" && id.trim()))].slice(0, 500);
  if (ids.length === 0) return {};
  const rows = await prisma.orderDetail.groupBy({
    by: ["productId"],
    where: { productId: { in: ids }, order: { orderStatus: "COMPLETED" } },
    _sum: { quantity: true },
  });
  return Object.fromEntries(rows.map((r) => [r.productId, r._sum.quantity || 0]));
}

const getMyOrders = async (userId, query = {}) => {
  const { search, orderStatus, paymentStatus } = query;

  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.max(parseInt(query.limit, 10) || 10, 1);
  const skip = (page - 1) * limit;

  const where = { customerId: userId };

  if (orderStatus) {
    where.orderStatus = orderStatus;
  }

  if (paymentStatus) {
    where.paymentStatus = paymentStatus;
  }

  if (search && search.trim() !== "") {
    const keyword = search.trim();

    where.OR = [
      {
        orderCode: {
          contains: keyword,
          mode: "insensitive",
        },
      },
      {
        orderDetails: {
          some: {
            productName: {
              contains: keyword,
              mode: "insensitive",
            },
          },
        },
      },
    ];
  }

  const [orders, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: { orderDetails: true },
    }),
    prisma.order.count({ where }),
  ]);

  return {
    orders: await hydrateOrders(orders, { reviews: true }),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

const getMyOrderDetail = async (userId, orderId) => {
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId: userId }, include: { orderDetails: true },
  });
  if (!order) throw orderError(404, "Không tìm thấy đơn hàng");
  return (await hydrateOrders([order], { reviews: true }))[0];
};

const cancelMyOrder = async (id, customerId) => {
  return prisma.$transaction(async tx => {
    const order = await lockOrder(tx, id);
    if (!order || order.customerId !== customerId) throw orderError(404, "Không tìm thấy đơn hàng");
    assertDirectCancellation(order);
    return publicOrder(await cancelAndRestoreStock(tx, order, "Khách hàng tự hủy đơn"));
  });
};

// ==========================================
// THỐNG KÊ TỔNG QUAN HỆ THỐNG (DASHBOARD STATS)
// ==========================================
const getDashboardStats = async () => {
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  const [
    totalOrders,
    pendingOrders,
    shippingOrders,
    pickupOrders,
    completedOrders,
    lowStockVariants,
    revenueThisWeekAgg,
    refundStats,
    userStats,
    catalogStats,
    reviewStats,
    recentOrders,
  ] = await Promise.all([
    prisma.order.count(),
    prisma.order.count({ where: { orderStatus: "PENDING" } }),
    prisma.order.count({ where: { orderStatus: "SHIPPING" } }),
    prisma.order.count({ where: { deliveryType: "PICKUP" } }),
    prisma.order.count({ where: { orderStatus: "COMPLETED" } }),
    prisma.inventoryStock.count({ where: { quantity: { lte: 5 } } }),
    prisma.order.aggregate({
      _sum: { totalAmount: true },
      where: {
        createdAt: { gte: oneWeekAgo },
        OR: [
          { orderStatus: "COMPLETED" },
          { paymentStatus: "PAID" },
        ],
      },
    }),
    serviceRequest(process.env.ORDER_RETURNS_SERVICE_URL || "http://127.0.0.1:5003",
      "/internal/returns/stats?" + new URLSearchParams({ since: oneWeekAgo.toISOString() })),
    serviceRequest(process.env.IDENTITY_SERVICE_URL || "http://127.0.0.1:5001", "/internal/users/stats"),
    serviceRequest(process.env.CATALOG_SERVICE_URL || "http://127.0.0.1:5002", "/internal/stats"),
    serviceRequest(process.env.ORDER_REVIEW_SERVICE_URL || "http://127.0.0.1:5009", "/internal/reviews/stats"),
    prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        customerId: true,
        receiverName: true,
        totalAmount: true,
        orderStatus: true,
        createdAt: true,
      },
    }),
  ]);

  const grossRevenue = revenueThisWeekAgg._sum?.totalAmount || 0;
  const totalRefunded = refundStats.refundThisWeek;
  const netRevenue = Math.max(0, grossRevenue - totalRefunded);
  const customers = await getCustomers(recentOrders.map(order => order.customerId));
  const names = new Map(customers.map(customer => [customer.id, customer.name]));

  return {
    revenueThisWeek: netRevenue,
    grossRevenueThisWeek: grossRevenue,
    refundThisWeek: totalRefunded,
    totalOrders,
    completedOrders,
    pendingOrders,
    shippingOrders,
    pickupOrders,
    ...catalogStats,
    ...reviewStats,
    lowStockVariants,
    totalUsers: userStats.totalUsers,
    totalCustomers: userStats.totalCustomers,
    totalStaff: userStats.totalStaff,
    recentOrders: recentOrders.map(({ customerId, ...order }) => ({
      ...order, customer: names.has(customerId) ? { name: names.get(customerId) } : null,
    })),
  };
};

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function toVnDateKey(date) {
  const vnDate = new Date(date.getTime() + VN_OFFSET_MS);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vnDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Thống kê chuỗi thời gian & phân bố đơn hàng phục vụ biểu đồ Admin.
 * @param {number|string} daysInput - 7 hoặc 30 ngày gần nhất (mặc định 7).
 */
const getDashboardCharts = async (daysInput = 7) => {
  const days = Number(daysInput) === 30 ? 30 : 7;
  const nowVn = new Date(Date.now() + VN_OFFSET_MS);
  const startUtcMidnight = Date.UTC(
    nowVn.getUTCFullYear(),
    nowVn.getUTCMonth(),
    nowVn.getUTCDate() - (days - 1),
  );
  const startDate = new Date(startUtcMidnight - VN_OFFSET_MS);

  const buckets = new Map();
  for (let i = 0; i < days; i += 1) {
    const dayDate = new Date(startUtcMidnight + i * 24 * 60 * 60 * 1000);
    const y = dayDate.getUTCFullYear();
    const m = String(dayDate.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dayDate.getUTCDate()).padStart(2, "0");
    const key = `${y}-${m}-${d}`;
    buckets.set(key, { date: key, label: `${d}/${m}`, revenue: 0, orders: 0 });
  }

  const [ordersInRange, statusGroups, paymentGroups, topProductGroups] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: startDate } },
      select: {
        createdAt: true,
        totalAmount: true,
        orderStatus: true,
        paymentStatus: true,
      },
    }),
    prisma.order.groupBy({
      by: ["orderStatus"],
      where: { createdAt: { gte: startDate } },
      _count: { _all: true },
    }),
    prisma.order.groupBy({
      by: ["paymentMethod"],
      where: {
        createdAt: { gte: startDate },
        orderStatus: { not: "CANCELED" },
      },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.orderDetail.groupBy({
      by: ["productId", "productName"],
      where: {
        order: {
          createdAt: { gte: startDate },
          orderStatus: { not: "CANCELED" },
        },
      },
      _sum: { quantity: true, subTotal: true },
      orderBy: { _sum: { subTotal: "desc" } },
      take: 5,
    }),
  ]);

  for (const order of ordersInRange) {
    const key = toVnDateKey(new Date(order.createdAt));
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (order.orderStatus !== "CANCELED") {
      bucket.orders += 1;
    }
    if (order.orderStatus === "COMPLETED" || order.paymentStatus === "PAID") {
      bucket.revenue += order.totalAmount || 0;
    }
  }

  return {
    days,
    dailySeries: Array.from(buckets.values()),
    orderStatusBreakdown: statusGroups.map((group) => ({
      status: group.orderStatus,
      count: group._count?._all ?? 0,
    })),
    paymentMethodBreakdown: paymentGroups.map((group) => ({
      method: group.paymentMethod,
      count: group._count?._all ?? 0,
      amount: group._sum?.totalAmount || 0,
    })),
    topProducts: topProductGroups.map((group) => ({
      productId: group.productId,
      productName: group.productName,
      quantity: group._sum?.quantity || 0,
      revenue: group._sum?.subTotal || 0,
    })),
  };
};

module.exports = {
  // Admin
  getAllOrders,
  getOrderDetail,
  updateOrderStatus,
  updatePaymentStatus,
  getDashboardStats,
  getDashboardCharts,
  // Customer
  createOrder,
  getMyOrders,
  getMyOrderDetail,
  cancelMyOrder,
  applyPaymentResult,
  getSoldQuantity,
  getSoldQuantities,
  processCartFinalizations,
};
