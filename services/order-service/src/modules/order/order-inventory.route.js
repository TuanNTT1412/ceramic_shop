const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../../config/db');
const validate = require('../../middlewares/validate.middleware');
const { orderError } = require('./order.persistence');

const router = Router();
const updateStock = z.object({
  quantity: z.number().int().min(0).max(2_147_483_647),
  stockVersion: z.string().refine(value =>
    /^(0|[1-9]\d{0,18})$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n,
  ),
});

async function getStock(db, variantId) {
  const stock = await db.inventoryStock.findUnique({ where: { variantId } });
  if (!stock) throw orderError(404, 'Biến thể chưa có dữ liệu tồn kho.');
  return { variantId, quantity: stock.quantity, stockVersion: stock.stockVersion.toString() };
}

router.get('/:variantId', async (req, res) => {
  const data = await getStock(prisma, req.params.variantId);
  res.json({ success: true, data });
});

router.patch('/:variantId', validate(updateStock), async (req, res) => {
  const { variantId } = req.params;
  const { quantity, stockVersion } = req.body;
  const { applied, data } = await prisma.$transaction(async tx => {
    const { count } = await tx.inventoryStock.updateMany({
      where: { variantId, stockVersion: BigInt(stockVersion) },
      data: { quantity, stockVersion: { increment: 1 } },
    });
    return { applied: count === 1, data: await getStock(tx, variantId) };
  });

  if (!applied) {
    return res.status(409).json({
      success: false,
      code: 'INVENTORY_STALE',
      message: 'Tồn kho đã thay đổi. Hãy kiểm tra số tồn mới trước khi lưu lại.',
      data,
    });
  }
  return res.json({ success: true, data });
});

module.exports = router;
