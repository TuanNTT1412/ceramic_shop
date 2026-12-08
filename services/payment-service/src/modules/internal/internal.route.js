const router = require('express').Router();
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { checkoutSchema } = require('../payment/payment.validation');
const { paymentError } = require('../payment/vnpay.util');
const paymentService = require('../payment/payment.service');

router.use(requireInternalKey);

router.get('/payments/orders/:orderId', async (req, res) => {
  const parsed = checkoutSchema.safeParse({ orderId: req.params.orderId });
  if (!parsed.success) throw paymentError(400, 'INVALID_ORDER_ID', 'ID đơn hàng không hợp lệ.');
  const attempts = await paymentService.getInternalOrderAttempts(parsed.data.orderId);
  res.json({ success: true, data: attempts });
});

module.exports = router;
