const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../../config/db');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { applyPaymentResult, getSoldQuantity } = require('./order.service');
const { orderError } = require('./order.persistence');
const { getPaymentContext, syncOrderPayment } = require('./order-payment');
const { getEligibleReturns, getReturnContext, getReturnOrderByCode } = require('./order-return');
const { getUserOrderSummaries } = require('./order-user-stats');
const { getCheckoutOutcome } = require('./order-checkout');

const router = Router();
router.use(requireInternalKey);

router.get('/orders/checkout-claims/:claimId/outcome', async (req, res) => {
  const id = z.string().min(1).max(128);
  const input = z.object({ claimId: id, customerId: id }).safeParse({
    claimId: req.params.claimId, customerId: req.query.customerId,
  });
  if (!input.success) throw orderError(400, 'Tham số kiểm tra claim không hợp lệ.');
  const { claimId, customerId } = input.data;
  res.json({ success: true, data: await getCheckoutOutcome(claimId, customerId) });
});
router.post('/orders/users/batch-summary', validate(z.object({
  userIds: z.array(z.string().trim().min(1)).min(1).max(100),
})), async (req, res) => {
  res.json({ success: true, data: await getUserOrderSummaries(req.body.userIds) });
});

router.post('/inventory/lookup', validate(z.object({
  variantIds: z.array(z.string().min(1)).max(100),
})), async (req, res) => {
  const data = await prisma.inventoryStock.findMany({
    where: { variantId: { in: req.body.variantIds } },
    select: { variantId: true, quantity: true },
  });
  res.json({ success: true, data });
});

router.put('/inventory/:variantId', validate(z.object({
  quantity: z.number().int().min(0).max(2_147_483_647),
  catalogVersion: z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => {
    try { return BigInt(value) <= 9_223_372_036_854_775_807n; } catch { return false; }
  }),
})), async (req, res) => {
  await prisma.$executeRaw`
    INSERT INTO "InventoryStock" ("variantId", "quantity", "catalogVersion")
    VALUES (${req.params.variantId}, ${req.body.quantity}::integer, ${BigInt(req.body.catalogVersion)})
    ON CONFLICT ("variantId") DO NOTHING
  `;
  res.json({ success: true, data: null });
});

router.get('/orders/details/:id/review-context', async (req, res) => {
  const detail = await prisma.orderDetail.findUnique({
    where: { id: req.params.id },
    select: { productId: true, classification: true, order: { select: { customerId: true, orderStatus: true } } },
  });
  if (!detail) throw orderError(404, 'Không tìm thấy dòng chi tiết đơn hàng');
  const { order, ...product } = detail;
  res.json({ success: true, data: { ...product, ...order } });
});

const returnQuery = z.object({
  customerId: z.string().trim().min(1).max(128),
  windowDays: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive()).default(7),
}).strict();

function readReturnQuery(query) {
  const parsed = returnQuery.safeParse(query);
  if (!parsed.success) throw orderError(400, 'Tham số tra cứu đổi trả không hợp lệ');
  return parsed.data;
}

router.get('/orders/eligible-for-return', async (req, res) => {
  const { customerId, windowDays } = readReturnQuery(req.query);
  res.json({ success: true, data: await getEligibleReturns(customerId, windowDays) });
});

router.get('/orders/details/:orderDetailId/return-context', async (req, res) => {
  const { customerId, windowDays } = readReturnQuery(req.query);
  res.json({ success: true, data: await getReturnContext(req.params.orderDetailId, customerId, windowDays) });
});

router.get('/orders/by-code/:orderCode', async (req, res) => {
  res.json({ success: true, data: await getReturnOrderByCode(req.params.orderCode) });
});

router.get('/orders/:id/payment-context', async (req, res) => {
  res.json({ success: true, data: await getPaymentContext(req.params.id) });
});

const vnpayDate = z.iso.datetime({ offset: true });
router.patch('/orders/:id/payment-status', validate(z.strictObject({
  paymentStatus: z.literal('PAID'),
  transactionReference: z.string().regex(/^[A-Za-z0-9]{1,100}$/),
  paidAt: vnpayDate,
  attemptCreatedAt: vnpayDate,
  attemptExpiresAt: vnpayDate,
}).refine(body => Date.parse(body.attemptExpiresAt) > Date.parse(body.attemptCreatedAt), {
  message: 'Thời hạn giao dịch phải sau thời điểm tạo giao dịch',
})), async (req, res) => {
  const { conflict, data } = await syncOrderPayment(req.params.id, req.body);
  if (conflict) {
    return res.status(409).json({ success: false, code: 'PAYMENT_REQUIRES_REVIEW', message: 'Cần đối soát thanh toán VNPay', data });
  }
  res.json({ success: true, data });
});

router.get('/orders/:id', async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { orderDetails: true } });
  if (!order) throw orderError(404, 'Không tìm thấy đơn hàng');
  const { checkoutClaimId, cartRetryAt, cartFinalizedAt, ...data } = order;
  res.json({ success: true, data });
});

router.post('/orders/:id/payment-result', validate(z.object({
  transactionId: z.string().min(1).max(100),
  amount: z.number().int().positive(),
  paidAt: z.iso.datetime({ offset: true }),
})), async (req, res) => {
  const data = await applyPaymentResult(req.params.id, req.body);
  res.json({ success: true, data });
});

router.get('/products/:id/sold', async (req, res) => {
  res.json({ success: true, data: { soldCount: await getSoldQuantity(req.params.id) } });
});

module.exports = router;
