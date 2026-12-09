const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../../config/db');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { applyPaymentResult, getSoldQuantity } = require('./order.service');
const { orderError } = require('./order.persistence');

const router = Router();
router.use(requireInternalKey);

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
