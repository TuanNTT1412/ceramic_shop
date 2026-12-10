const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { createClaim, getClaim, listStaleClaims, resolveClaim } = require('./checkout-claim.service');

const router = Router();
const id = z.string().min(1).max(128);
router.use(requireInternalKey);

router.post('/checkout/claims', validate(z.object({
  customerId: id, cartItemIds: z.array(id).min(1).optional(), requestId: id.optional(),
})), async (req, res) => {
  res.json({ success: true, data: await createClaim(req.body) });
});

router.get('/checkout/claims/stale', async (req, res) => {
  const query = z.object({ afterId: id.optional() }).safeParse(req.query);
  if (!query.success) return res.status(400).json({ success: false, message: 'Tham số tra cứu claim không hợp lệ.' });
  res.json({ success: true, data: await listStaleClaims(query.data.afterId) });
});

router.get('/checkout/claims/:id', async (req, res) => {
  res.json({ success: true, data: await getClaim(req.params.id) });
});

router.post('/checkout/claims/:id/commit', validate(z.object({ orderId: id })), async (req, res) => {
  await resolveClaim(req.params.id, 'COMMITTED', req.body);
  res.json({ success: true, data: null });
});

router.post('/checkout/claims/:id/release', validate(z.object({ customerId: id })), async (req, res) => {
  res.json({ success: true, data: await resolveClaim(req.params.id, 'RELEASED', req.body) });
});

module.exports = router;
