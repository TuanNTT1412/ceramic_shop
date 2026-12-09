const { z } = require('zod');
const { serviceRequest } = require('./service-client');

const date = z.iso.datetime({ offset: true });
const attemptSchema = z.object({
  orderId: z.string(),
  customerId: z.string(),
  provider: z.literal('VNPAY'),
  status: z.enum(['PENDING_CONFIRMATION', 'SUCCEEDED', 'FAILED', 'CANCELED', 'EXPIRED']),
  reference: z.string().regex(/^[A-Za-z0-9]{1,100}$/),
  amount: z.number().int().positive(),
  providerResponseCode: z.string().nullable(),
  providerTransactionStatus: z.string().nullable(),
  providerPaidAt: date.nullable(),
  orderSyncedAt: date.nullable(),
  createdAt: date,
  expiresAt: date,
  updatedAt: date.optional(),
});

async function getOrderPaymentAttempts(order) {
  const base = process.env.PAYMENT_SERVICE_URL || 'http://localhost:5008';
  const data = await serviceRequest(base, '/internal/payments/orders/' + encodeURIComponent(order.id));
  const result = z.array(attemptSchema).safeParse(data);
  if (!result.success || result.data.some(attempt => attempt.orderId !== order.id ||
      attempt.customerId !== order.customerId || attempt.amount !== order.totalAmount)) {
    throw Object.assign(new Error('Payment Service trả về giao dịch không hợp lệ hoặc không khớp đơn'), {
      status: 503, appCode: 'PAYMENT_ATTEMPTS_INVALID',
    });
  }
  return result.data;
}

module.exports = { getOrderPaymentAttempts };
