const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { getProductStats, getByOrderDetails, countReviews } = require('./review.service');

const router = Router();
router.use(requireInternalKey);

router.get('/reviews/products/:productId/stats', async (req, res) => {
  res.json({ success: true, data: await getProductStats(req.params.productId) });
});

router.post('/reviews/by-order-details', validate(z.object({
  orderDetailIds: z.array(z.string().min(1)).max(100),
})), async (req, res) => {
  res.json({ success: true, data: await getByOrderDetails(req.body.orderDetailIds) });
});

router.get('/reviews/stats', async (_req, res) => {
  res.json({ success: true, data: { totalReviews: await countReviews() } });
});

module.exports = router;
