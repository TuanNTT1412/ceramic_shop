const QRCode = require('qrcode');
const { ReturnStatus } = require('@prisma/client');
const prisma = require('../../config/db');
const orderClient = require('../../clients/order.client');
const identityClient = require('../../clients/identity.client');

const RETURN_WINDOW_DAYS = Math.max(1, parseInt(process.env.RETURN_WINDOW_DAYS, 10) || 7);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function formatReturnResponse(record) {
  if (!record) return null;
  return {
    ...record,
    order: {
      id: record.orderId,
      orderCode: record.orderCode,
      receiverName: record.receiverName,
      receiverPhone: record.receiverPhone,
    },
    orderDetail: {
      id: record.orderDetailId,
      productName: record.productName,
      classification: record.classification,
      unitPrice: record.unitPrice,
      quantity: record.quantity,
      subTotal: record.subTotal,
      thumbnail: record.productImage,
    },
    customer: {
      id: record.customerId,
      name: record.customerName,
      email: record.customerEmail,
    },
  };
}

/**
 * 1. Lay danh sach san pham du dieu kien doi tra (tu Order Service + loc trung trong return_db)
 */
async function getEligibleItemsForReturn(customerId) {
  const eligibleOrders = await orderClient.getEligibleOrdersForReturn(customerId, RETURN_WINDOW_DAYS);
  const detailIds = [];
  for (const order of eligibleOrders) {
    for (const detail of order.orderDetails || []) {
      if (detail?.id) detailIds.push(detail.id);
    }
  }

  const activeReturns =
    detailIds.length > 0
      ? await prisma.returnRequest.findMany({
          where: {
            orderDetailId: { in: detailIds },
            status: { in: [ReturnStatus.TICKET_SUBMITTED, ReturnStatus.APPROVED] },
          },
          select: { orderDetailId: true },
        })
      : [];
  const blockedDetailIds = new Set(activeReturns.map((r) => r.orderDetailId));

  const eligibleItems = [];
  for (const order of eligibleOrders) {
    for (const detail of order.orderDetails || []) {
      const isReturnable = detail.isReturnable ?? detail.product?.isReturnable;
      if (!isReturnable) continue;
      if (blockedDetailIds.has(detail.id)) continue;

      eligibleItems.push({
        orderId: order.id,
        orderCode: order.orderCode,
        orderDate: order.createdAt,
        orderDetailId: detail.id,
        productId: detail.productId,
        productName: detail.productName,
        classification: detail.classification,
        unitPrice: detail.unitPrice,
        quantity: detail.quantity,
        subTotal: detail.subTotal,
        thumbnail: detail.thumbnail || detail.imageUrl || detail.variant?.images?.[0]?.imageUrl || null,
      });
    }
  }

  return eligibleItems;
}

/**
 * 2. Khoi tao yeu cau tra hang (tao DRAFT_INSPECTING hoac tai su dung DRAFT_INSPECTING cu)
 */
async function initiateReturn(customerId, data) {
  const { orderId, orderDetailId, reason, customerNote } = data;

  const ctx = await orderClient.getOrderDetailReturnContext(orderDetailId, customerId, RETURN_WINDOW_DAYS);
  if (!ctx || ctx.orderId !== orderId || (customerId && ctx.customerId !== customerId)) {
    throw httpError(404, 'Đơn hàng không tồn tại hoặc không thuộc về bạn');
  }
  if (ctx.orderStatus !== 'COMPLETED') {
    throw httpError(400, 'Chỉ có thể yêu cầu trả hàng đối với đơn hàng đã giao thành công');
  }

  const completedTime = new Date(ctx.completedAt || ctx.updatedAt);
  const deadlineTime = new Date(completedTime);
  deadlineTime.setDate(deadlineTime.getDate() + RETURN_WINDOW_DAYS);
  if (new Date() > deadlineTime) {
    throw httpError(
      400,
      `Đơn hàng đã quá thời hạn yêu cầu đổi trả (${RETURN_WINDOW_DAYS} ngày kể từ khi nhận hàng)`
    );
  }

  const isReturnable = ctx.isReturnable ?? ctx.product?.isReturnable;
  if (!isReturnable) {
    throw httpError(400, 'Sản phẩm này không thuộc danh mục áp dụng chính sách đổi trả của shop');
  }

  const resolvedCustomerId = customerId || ctx.customerId;
  const userSummary = await identityClient.getUserSummary(resolvedCustomerId);

  const primaryImgUrl = ctx.productImage || ctx.thumbnail || '';
  const imgMatch = primaryImgUrl.match(/ceramic_shop\/products\/(B\d+)\//i);
  const codeMatch = ctx.productName?.match(/\b(B\d{1,2})\b/i);
  const productCode =
    data.productCode ||
    ctx.aiProductCode ||
    (imgMatch ? imgMatch[1].toUpperCase() : null) ||
    (codeMatch ? codeMatch[1].toUpperCase() : 'B1');

  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const returnCode = `RET-${todayStr}-${randomSuffix}`;
  const captureSessionId = `SESSION-${Date.now()}-${randomSuffix}`;

  const snapshotFields = {
    orderCode: ctx.orderCode,
    productName: ctx.productName,
    classification: ctx.classification ?? null,
    unitPrice: ctx.unitPrice,
    quantity: ctx.quantity,
    subTotal: ctx.subTotal ?? ctx.unitPrice * ctx.quantity,
    aiProductCode: productCode,
    productImage: primaryImgUrl || null,
    customerName: userSummary?.name || ctx.customerName || ctx.receiverName || null,
    customerEmail: userSummary?.email || ctx.customerEmail || null,
    receiverName: ctx.receiverName || null,
    receiverPhone: ctx.receiverPhone || null,
  };

  const newReturnRequest = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderDetailId}))`;

    const existingActive = await tx.returnRequest.findFirst({
      where: {
        orderDetailId,
        status: { in: [ReturnStatus.TICKET_SUBMITTED, ReturnStatus.APPROVED] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingActive) {
      const msg =
        existingActive.status === ReturnStatus.APPROVED
          ? `Sản phẩm này đã được phê duyệt đổi trả / hoàn tiền thành công (Mã: ${existingActive.returnCode})`
          : `Sản phẩm này đã có yêu cầu trả hàng đang xử lý (Mã: ${existingActive.returnCode})`;
      throw httpError(400, msg);
    }

    const existingDraft = await tx.returnRequest.findFirst({
      where: {
        orderDetailId,
        status: ReturnStatus.DRAFT_INSPECTING,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingDraft) {
      await tx.aiInspection.deleteMany({ where: { returnRequestId: existingDraft.id } });
      return tx.returnRequest.update({
        where: { id: existingDraft.id },
        data: {
          reason,
          customerNote,
          ...snapshotFields,
        },
      });
    }

    return tx.returnRequest.create({
      data: {
        returnCode,
        orderId,
        customerId: resolvedCustomerId,
        orderDetailId,
        reason,
        customerNote,
        status: ReturnStatus.DRAFT_INSPECTING,
        ...snapshotFields,
      },
    });
  });

  let aiBaseUrl = process.env.AI_CAPTURE_BASE_URL || 'http://localhost:8000';
  try {
    const aiInternalUrl = process.env.AI_SERVER_INTERNAL_URL || 'http://localhost:8000';
    const tunnelRes = await fetch(`${aiInternalUrl}/api/tunnel`, {
      signal: AbortSignal.timeout(1200),
    });
    if (tunnelRes.ok) {
      const tunnelData = await tunnelRes.json();
      if (tunnelData?.public_url && /^https?:\/\//i.test(tunnelData.public_url)) {
        aiBaseUrl = String(tunnelData.public_url).replace(/\/+$/, '');
      }
    }
  } catch {
    // Fallback ve AI_CAPTURE_BASE_URL trong .env neu AI Server chua bat hoac timeout
  }

  aiBaseUrl = aiBaseUrl.replace(/\/+$/, '');
  const captureUrl = `${aiBaseUrl}/capture/${captureSessionId}?returnId=${newReturnRequest.id}&productCode=${productCode}`;
  const qrCode = await QRCode.toDataURL(captureUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#000000', light: '#ffffff' },
  });

  return {
    returnRequest: formatReturnResponse(newReturnRequest),
    captureSessionId,
    captureUrl,
    productCode,
    qrCode,
    message: 'Khởi tạo thành công. Vui lòng quét mã QR để chụp ảnh 4 góc giám định AI.',
  };
}

/**
 * 3. Tiep nhan ket qua Module 4 AI + Phan hoi so bo cua khach
 */
async function submitAiInspection(customerId, returnRequestId, aiData) {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${returnRequestId}))`;

    const returnRequest = await tx.returnRequest.findFirst({
      where: { id: returnRequestId, ...(customerId ? { customerId } : {}) },
      include: { aiInspection: true, refund: true },
    });

    if (!returnRequest) {
      throw httpError(404, 'Không tìm thấy yêu cầu trả hàng của bạn');
    }

    // Idempotent: nếu AI Webhook hoặc Frontend đã đồng bộ kết quả trước đó thì trả về bản ghi hiện có
    if (
      returnRequest.aiInspection &&
      (returnRequest.status === ReturnStatus.TICKET_SUBMITTED ||
        (aiData.captureSessionId &&
          returnRequest.aiInspection.captureSessionId === aiData.captureSessionId))
    ) {
      return {
        updatedReturnRequest: formatReturnResponse(returnRequest),
        message: 'Kết quả giám định AI đã được đồng bộ trước đó.',
        alreadySynced: true,
      };
    }

    if (returnRequest.status !== ReturnStatus.DRAFT_INSPECTING) {
      throw httpError(400, `Hồ sơ này đang ở trạng thái '${returnRequest.status}', không thể nộp giám định AI nữa`);
    }
    if (returnRequest.aiInspection) {
      throw httpError(400, 'Yêu cầu trả hàng này đã được thực hiện giám định AI');
    }

    const itemTotal = returnRequest.subTotal || returnRequest.unitPrice * returnRequest.quantity;
    let effectiveDamageScore = Number(aiData.aiDamageScore || 0);
    if (aiData.aiDetectedDamage && effectiveDamageScore < 0.15) {
      // Quy đổi mức hoàn hợp lý theo loại khuyết tật nếu đầu vào chỉ gửi % diện tích pixel rất nhỏ
      const typeWeights = { CRACK: [0.35, 0.15], CHIP: [0.30, 0.12], STAIN: [0.15, 0.05], RIBBON: [0.12, 0.04], THREAD: [0.12, 0.04] };
      const counts = {};
      if (Array.isArray(aiData.defectDetails) && aiData.defectDetails.length > 0) {
        aiData.defectDetails.forEach((d) => {
          const cat = String(d?.category || 'CRACK').toUpperCase();
          counts[cat] = (counts[cat] || 0) + 1;
        });
      } else if (aiData.aiDefectType) {
        String(aiData.aiDefectType)
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
          .forEach((cat) => {
            counts[cat] = (counts[cat] || 0) + 1;
          });
      }
      let severityScore = 0;
      Object.entries(counts).forEach(([cat, cnt]) => {
        const [baseW, extraW] = typeWeights[cat] || [0.15, 0.05];
        severityScore += baseW + Math.max(0, cnt - 1) * extraW;
      });
      const areaBonus = Math.min(Math.max(effectiveDamageScore, 0), 0.25);
      effectiveDamageScore = Number(
        Math.min(Math.max((severityScore || 0.2) + areaBonus, 0.15), 1.0).toFixed(4)
      );
    }
    const estimatedRefundAmount = aiData.aiDetectedDamage
      ? Math.round(itemTotal * effectiveDamageScore)
      : 0;

    await tx.aiInspection.create({
      data: {
        returnRequestId: returnRequest.id,
        captureSessionId: aiData.captureSessionId,
        capturedImages: aiData.capturedImages,
        aiDetectedDamage: aiData.aiDetectedDamage,
        aiDamageScore: effectiveDamageScore,
        aiDefectType: aiData.aiDefectType,
        estimatedRefundAmount,
        customerAgreedWithAi: aiData.customerAgreedWithAi,
        customerRejectReason: aiData.customerRejectReason,
        defectDetails: aiData.defectDetails,
        resultImages: aiData.resultImages,
      },
    });

    const newStatus =
      aiData.customerAgreedWithAi === true
        ? ReturnStatus.TICKET_SUBMITTED
        : ReturnStatus.CANCELLED_BY_CUSTOMER;
    const message =
      aiData.customerAgreedWithAi === true
        ? 'Bạn đã đồng ý với mức ước lượng AI. Phiếu yêu cầu đã được gửi đến shop.'
        : 'Bạn đã từ chối mức ước lượng AI. Quy trình trả hàng đã dừng lại.';

    const updated = await tx.returnRequest.update({
      where: { id: returnRequest.id },
      data: { status: newStatus },
      include: { aiInspection: true, refund: true },
    });

    return {
      updatedReturnRequest: formatReturnResponse(updated),
      message,
    };
  });

  return result;
}

/**
 * 4. Khach hang xem danh sach & chi tiet phieu tra hang cua minh
 */
async function getMyReturns(customerId) {
  const list = await prisma.returnRequest.findMany({
    where: { customerId },
    include: { aiInspection: true, refund: true },
    orderBy: { createdAt: 'desc' },
  });
  return list.map(formatReturnResponse);
}

async function getMyReturnDetail(customerId, id) {
  const detail = await prisma.returnRequest.findFirst({
    where: { id, customerId },
    include: { aiInspection: true, refund: true },
  });
  if (!detail) {
    throw httpError(404, 'Không tìm thấy thông tin phiếu trả hàng');
  }
  return formatReturnResponse(detail);
}

/**
 * 5. Staff / Admin xem danh sach & chi tiet phieu tra hang
 */
async function getAllReturns(query = {}) {
  const { status, search, includeDrafts } = query;
  const where = {};

  if (status) {
    where.status = status;
  } else if (!(includeDrafts === true || includeDrafts === 'true')) {
    where.status = { not: ReturnStatus.DRAFT_INSPECTING };
  }

  if (search) {
    where.OR = [
      { returnCode: { contains: search, mode: 'insensitive' } },
      { customerName: { contains: search, mode: 'insensitive' } },
      { orderCode: { contains: search, mode: 'insensitive' } },
    ];
  }

  const list = await prisma.returnRequest.findMany({
    where,
    include: { aiInspection: true, refund: true },
    orderBy: { createdAt: 'desc' },
  });
  return list.map(formatReturnResponse);
}

async function getReturnDetail(id) {
  const detail = await prisma.returnRequest.findUnique({
    where: { id },
    include: { aiInspection: true, refund: true },
  });
  if (!detail) {
    throw httpError(404, 'Không tìm thấy phiếu yêu cầu trả hàng');
  }
  return formatReturnResponse(detail);
}

/**
 * 6. Staff duyet / tu choi phieu tra hang
 */
async function approveReturn(id, staffId, data = {}) {
  const returnRequest = await getReturnDetail(id);

  if (returnRequest.status !== ReturnStatus.TICKET_SUBMITTED) {
    let errorMsg = `Không thể duyệt phiếu đang ở trạng thái ${returnRequest.status}`;
    if (returnRequest.status === ReturnStatus.APPROVED) {
      errorMsg = 'Phiếu yêu cầu trả hàng này đã được duyệt trước đó';
    } else if (returnRequest.status === ReturnStatus.REJECTED) {
      errorMsg = 'Phiếu yêu cầu trả hàng này đã bị từ chối trước đó';
    } else if (returnRequest.status === ReturnStatus.DRAFT_INSPECTING) {
      errorMsg = 'Phiếu đang ở trạng thái nháp, khách hàng chưa hoàn tất giám định AI';
    } else if (returnRequest.status === ReturnStatus.CANCELLED_BY_CUSTOMER) {
      errorMsg = 'Phiếu yêu cầu trả hàng này đã bị khách hàng hủy';
    }
    throw httpError(400, errorMsg);
  }

  const maxRefund = returnRequest.subTotal || 0;
  const finalAmount =
    data.refundAmount !== undefined && data.refundAmount !== null
      ? Number(data.refundAmount)
      : returnRequest.aiInspection?.estimatedRefundAmount ?? maxRefund;

  if (!Number.isFinite(finalAmount) || finalAmount < 0 || finalAmount > maxRefund) {
    throw httpError(
      400,
      `Số tiền hoàn không hợp lệ (phải từ 0 đến ${maxRefund.toLocaleString('vi-VN')}đ)`
    );
  }

  return prisma.$transaction(async (tx) => {
    const updatedRequest = await tx.returnRequest.update({
      where: { id },
      data: {
        status: ReturnStatus.APPROVED,
        reviewedBy: staffId,
        reviewedAt: new Date(),
        adminNote: data.adminNote || 'Đã duyệt yêu cầu hoàn trả',
      },
      include: { aiInspection: true },
    });

    const refundRecord = await tx.refund.upsert({
      where: { returnRequestId: id },
      update: {
        refundAmount: finalAmount,
        adminNote: data.adminNote || 'Đã duyệt yêu cầu hoàn trả',
        performedBy: staffId,
        createdAt: new Date(),
      },
      create: {
        returnRequestId: id,
        refundAmount: finalAmount,
        adminNote: data.adminNote || 'Đã duyệt yêu cầu hoàn trả',
        performedBy: staffId,
        createdAt: new Date(),
      },
    });

    return {
      returnRequest: formatReturnResponse({ ...updatedRequest, refund: refundRecord }),
      refund: refundRecord,
      message: 'Duyệt yêu cầu trả hàng và ghi nhận hoàn tiền thành công',
    };
  });
}

async function rejectReturn(id, staffId, data = {}) {
  const returnRequest = await getReturnDetail(id);

  if (returnRequest.status !== ReturnStatus.TICKET_SUBMITTED) {
    let errorMsg = `Không thể từ chối phiếu đang ở trạng thái ${returnRequest.status}`;
    if (returnRequest.status === ReturnStatus.APPROVED) {
      errorMsg = 'Phiếu yêu cầu này đã được duyệt, không thể từ chối';
    } else if (returnRequest.status === ReturnStatus.REJECTED) {
      errorMsg = 'Phiếu yêu cầu này đã bị từ chối trước đó';
    } else if (returnRequest.status === ReturnStatus.DRAFT_INSPECTING) {
      errorMsg = 'Phiếu đang ở trạng thái nháp, chưa nộp để từ chối';
    } else if (returnRequest.status === ReturnStatus.CANCELLED_BY_CUSTOMER) {
      errorMsg = 'Phiếu yêu cầu này đã bị khách hàng hủy';
    }
    throw httpError(400, errorMsg);
  }

  const updatedRequest = await prisma.returnRequest.update({
    where: { id },
    data: {
      status: ReturnStatus.REJECTED,
      reviewedBy: staffId,
      reviewedAt: new Date(),
      adminNote: data.adminNote || 'Từ chối yêu cầu đổi trả',
    },
    include: { aiInspection: true, refund: true },
  });

  return {
    returnRequest: formatReturnResponse(updatedRequest),
    message: 'Đã từ chối yêu cầu trả hàng thành công',
  };
}

/**
 * 7. Tra cuu don theo orderCode (Portal doi tra)
 */
async function lookupOrderByCode(orderCode) {
  const order = await orderClient.getOrderByCode(orderCode);
  if (!order) return null;

  const detailIds = (order.orderDetails || []).map((d) => d.id).filter(Boolean);
  const existingReturns =
    detailIds.length > 0
      ? await prisma.returnRequest.findMany({
          where: { orderDetailId: { in: detailIds } },
          select: { id: true, orderDetailId: true, returnCode: true, status: true },
        })
      : [];

  const returnsByDetail = new Map();
  for (const r of existingReturns) {
    if (!returnsByDetail.has(r.orderDetailId)) returnsByDetail.set(r.orderDetailId, []);
    returnsByDetail.get(r.orderDetailId).push({ id: r.id, returnCode: r.returnCode, status: r.status });
  }

  return {
    ...order,
    orderDetails: (order.orderDetails || []).map((detail) => ({
      ...detail,
      returnRequests: returnsByDetail.get(detail.id) || [],
    })),
  };
}

module.exports = {
  lookupOrderByCode,
  getEligibleItemsForReturn,
  initiateReturn,
  submitAiInspection,
  getMyReturns,
  getMyReturnDetail,
  getAllReturns,
  getReturnDetail,
  approveReturn,
  rejectReturn,
  formatReturnResponse,
};
