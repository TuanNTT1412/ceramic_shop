const express = require('express');
const returnController = require('./return.controller');
const returnValidation = require('./return.validation');
const validate = require('../../middlewares/validate.middleware');
const { authenticate, authorize } = require('../../middlewares/auth.middleware');
const { safeEqual } = require('../../middlewares/internal.middleware');

const router = express.Router();

// Ho tro Webhook noi bo tu AI Server (port 8000) HOAC Bearer Token / Gateway user
const authOrWebhook = (req, res, next) => {
  const serviceKey = req.headers['x-ai-service-key'];
  const expectedServiceKey = process.env.AI_SERVICE_KEY || 'module4_secret';
  if (safeEqual(serviceKey, expectedServiceKey) || req.headers['x-service-auth'] === 'ai_worker') {
    req.isInternalService = true;
    return next();
  }
  return authenticate(req, res, next);
};

const staffAuth = [authenticate, authorize('STAFF', 'ADMIN')];

// Admin & Staff routes
router.get('/admin', ...staffAuth, returnController.getAllReturns);
router.get('/admin/:id', ...staffAuth, returnController.getReturnDetail);
router.patch('/admin/:id/approve', ...staffAuth, validate(returnValidation.approveReturnSchema), returnController.approveReturn);
router.patch('/admin/:id/reject', ...staffAuth, validate(returnValidation.rejectReturnSchema), returnController.rejectReturn);

// Customer & Portal routes
router.get('/order-lookup/:orderCode', returnController.lookupOrderByCode);
router.get('/eligible-items', authenticate, returnController.getEligibleItems);
router.post('/initiate', authenticate, validate(returnValidation.initiateReturnSchema), returnController.initiateReturn);
router.post('/:id/ai-inspection', authOrWebhook, validate(returnValidation.submitAiInspectionSchema), returnController.submitAiInspection);
router.get('/my-requests', authenticate, returnController.getMyReturns);
router.get('/my-requests/:id', authenticate, returnController.getMyReturnDetail);

module.exports = router;
