const router = require('express').Router();
const { requireInternalKey } = require('./internal.middleware');
const internalController = require('./internal.controller');

router.use(requireInternalKey);

router.post('/auth/verify', internalController.verifyToken);
router.get('/users/stats', internalController.getUserStats);
router.get('/users/:id', internalController.getUserById);
router.post('/users/batch', internalController.getUsersBatch);
router.get('/users/:id/addresses/:addressId', internalController.getUserAddressById);

module.exports = router;
