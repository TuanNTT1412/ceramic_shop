const router = require('express').Router();
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const prisma = require('../../config/db');

router.use(requireInternalKey);

router.get('/returns/by-order/:orderId', async (req, res) => {
  const list = await prisma.returnRequest.findMany({
    where: { orderId: req.params.orderId },
    include: { aiInspection: true, refund: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ success: true, data: list });
});

module.exports = router;
