const { Router } = require('express');

const router = Router();
router.use('/orders', require('../modules/order/order.route'));

module.exports = router;
