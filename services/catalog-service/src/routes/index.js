const { Router } = require('express');

const router = Router();
router.use('/products', require('../modules/product/product.route'));
router.use('/categories', require('../modules/category/category.route'));
router.use('/attributes', require('../modules/attribute/attribute.route'));

module.exports = router;
