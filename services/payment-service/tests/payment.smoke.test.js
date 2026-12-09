const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'payment-smoke-key';

const unexpectedQuery = () => { throw new Error('Unexpected database query'); };
const prisma = {
  $transaction: unexpectedQuery,
  paymentTransaction: { findUnique: unexpectedQuery, update: unexpectedQuery },
};
const databaseModule = require.resolve('../src/config/db');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: prisma };
const app = require('../src/app');
const orderClient = require('../src/clients/order.client');
const { startCheckout } = require('../src/modules/payment/payment.service');
const { canonicalParams } = require('../src/modules/payment/vnpay.util');

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('Payment Service smoke tests', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'payment-service');
  });

  it('POST /api/v1/payments/vnpay/checkout rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/payments/vnpay/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: '00000000-0000-0000-0000-000000000001' }),
    });
    assert.equal(res.status, 401);
  });

  it('POST /api/v1/payments/vnpay/checkout validates orderId UUID with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/payments/vnpay/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'u-1' },
      body: JSON.stringify({ orderId: 'not-a-uuid' }),
    });
    assert.equal(res.status, 400);
  });

  it('GET /api/v1/payments/vnpay/ipn rejects invalid checksum with RspCode 97', async () => {
    const res = await fetch(`${baseUrl}/api/v1/payments/vnpay/ipn?vnp_TxnRef=abc123`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.RspCode, '97');
  });

  it('GET /internal/payments/orders/:orderId rejects missing internal key with 401', async () => {
    const res = await fetch(`${baseUrl}/internal/payments/orders/00000000-0000-0000-0000-000000000001`);
    assert.equal(res.status, 401);
  });

  it('Expiry snapshot takes the Payment order lock before reading its attempts', async t => {
    const orderId = '00000000-0000-4000-8000-000000000001';
    let locked = false;
    t.mock.method(prisma, '$transaction', async run => run({
      $executeRaw: async (_sql, id) => { assert.equal(id, orderId); locked = true; },
      paymentTransaction: { findMany: async ({ where, select }) => {
        assert.equal(locked, true);
        assert.equal(where.orderId, orderId);
        assert.equal(select.updatedAt, true);
        return [];
      } },
    }));
    const res = await fetch(`${baseUrl}/internal/payments/orders/${orderId}`, {
      headers: { 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY },
    });
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).data, []);
  });

  it('Checkout refuses to open an attempt if the deadline passes while waiting for the Payment lock', async t => {
    process.env.VNPAY_TMN_CODE = 'SMOKETEST';
    process.env.VNPAY_HASH_SECRET = 'local-generated-test-key';
    process.env.VNPAY_PAYMENT_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    process.env.VNPAY_RETURN_URL = 'http://localhost/return';
    const start = new Date('2024-12-09T09:00:00.000Z');
    const deadline = new Date('2024-12-09T09:00:02.000Z');
    t.mock.timers.enable({ apis: ['Date'], now: start });
    t.mock.method(orderClient, 'getOrderPaymentContext', async () => ({
      customerId: 'customer-1', totalAmount: 300000, paymentMethod: 'VNPAY',
      orderStatus: 'PENDING', paymentStatus: 'UNPAID', paymentExpiresAt: deadline,
    }));
    t.mock.method(prisma, '$transaction', async run => run({
      $executeRaw: async () => t.mock.timers.setTime(deadline.getTime()),
      paymentTransaction: { findMany: unexpectedQuery, create: unexpectedQuery },
    }));
    await assert.rejects(startCheckout('customer-1', 'order-1', '127.0.0.1'), { appCode: 'PAYMENT_EXPIRED' });
  });

  it('Payment rejects a malformed 200 from Order and still accepts a documented 409', async t => {
    const orderId = 'order-1';
    let status = 200;
    let result = { success: true, data: { id: orderId, paymentStatus: 'UNPAID' } };
    t.mock.method(globalThis, 'fetch', async () => Response.json(result, { status }));
    await assert.rejects(orderClient.markOrderPaid(orderId, {}), { ipnCode: '99' });
    status = 409;
    result = { success: false, data: { id: orderId, orderStatus: 'CANCELED' } };
    assert.equal((await orderClient.markOrderPaid(orderId, {})).conflict, true);
  });

  it('Successful IPN keeps the original timestamp on retry, acknowledges a 409 and detects a synced duplicate', async t => {
    process.env.VNPAY_TMN_CODE = 'SMOKETEST';
    process.env.VNPAY_HASH_SECRET = 'local-generated-test-key';
    const observedAt = new Date('2024-12-09T09:01:00.000Z');
    const row = {
      id: 'attempt-1', orderId: 'order-1', provider: 'VNPAY', reference: 'PAYMENT01', amount: 300000,
      status: 'PENDING_CONFIRMATION', orderSyncedAt: null, providerPaidAt: null,
      createdAt: new Date('2024-12-09T09:00:00.000Z'), expiresAt: new Date('2024-12-09T09:30:00.000Z'),
    };
    const order = { id: row.orderId, totalAmount: row.amount, paymentMethod: 'VNPAY', paymentStatus: 'UNPAID',
      orderStatus: 'CANCELED', paymentExpiresAt: row.expiresAt };
    t.mock.method(orderClient, 'getOrderPaymentContext', async () => order);
    t.mock.method(prisma.paymentTransaction, 'findUnique', async () => ({ ...row }));
    t.mock.method(prisma.paymentTransaction, 'update', async ({ data }) => Object.assign(row, data));
    t.mock.method(prisma, '$transaction', async run => run({
      $executeRaw: async () => {},
      paymentTransaction: {
        findUnique: async () => ({ ...row }),
        findMany: async () => [row],
        update: async ({ data }) => Object.assign(row, data, { updatedAt: observedAt }),
      },
    }));
    let syncOutcome = 'failure';
    const requests = t.mock.method(orderClient, 'markOrderPaid', async (id, payload) => {
      assert.equal(id, row.orderId);
      assert.equal(payload.transactionReference, row.reference);
      assert.equal(payload.paidAt, observedAt.toISOString());
      if (syncOutcome === 'failure') throw Object.assign(new Error('Order unavailable'), { ipnCode: '99' });
      if (syncOutcome === 'conflict') return { synced: false, conflict: true, order: { ...order, requiresReview: true } };
      return { synced: true, conflict: false, order: { ...order, paymentStatus: 'PAID' } };
    });
    const params = { vnp_TmnCode: process.env.VNPAY_TMN_CODE, vnp_TxnRef: row.reference,
      vnp_Amount: '30000000', vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_TransactionNo: '123' };
    params.vnp_SecureHash = createHmac('sha512', process.env.VNPAY_HASH_SECRET)
      .update(canonicalParams(params), 'utf8').digest('hex');
    const sendIpn = async () => (await (await fetch(baseUrl + '/api/v1/payments/vnpay/ipn?' + new URLSearchParams(params))).json()).RspCode;
    assert.equal(await sendIpn(), '99');
    assert.equal(row.status, 'SUCCEEDED');
    assert.equal(row.orderSyncedAt, null);
    syncOutcome = 'conflict';
    assert.equal(await sendIpn(), '00');
    assert.equal(row.orderSyncedAt, null);
    // Order was recovered independently before the provider retried again.
    Object.assign(order, { orderStatus: 'PENDING', paymentStatus: 'PAID' });
    syncOutcome = 'success';
    assert.equal(await sendIpn(), '00');
    assert.ok(row.orderSyncedAt);
    assert.equal(await sendIpn(), '02');
    assert.equal(requests.mock.callCount(), 3);
  });
});
