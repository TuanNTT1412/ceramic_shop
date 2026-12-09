const router = require('express').Router();
const { z } = require('zod');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const prisma = require('../../config/db');

router.use(requireInternalKey);

router.get('/returns/stats', async (req, res) => {
  const since = z.iso.datetime({ offset: true }).safeParse(req.query.since);
  if (!since.success) {
    return res.status(400).json({ success: false, message: 'Tham số since phải là thời điểm ISO có múi giờ.' });
  }
  const totals = await prisma.refund.aggregate({
    where: { createdAt: { gte: new Date(since.data) } },
    _sum: { refundAmount: true },
  });
  res.json({ success: true, data: { refundThisWeek: totals._sum.refundAmount ?? 0 } });
});

router.get('/returns/by-order/:orderId', async (req, res) => {
  const list = await prisma.returnRequest.findMany({
    where: { orderId: req.params.orderId },
    include: { aiInspection: true, refund: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ success: true, data: list });
});

module.exports = router;
