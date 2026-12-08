const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createHmac, randomUUID } = require('node:crypto');

require('dotenv').config({ quiet: true });
process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = process.env.INTERNAL_SERVICE_KEY || 'ceramic-internal-dev-key';
process.env.VNPAY_TMN_CODE = process.env.VNPAY_TMN_CODE || '1J582R0U';
process.env.VNPAY_HASH_SECRET = process.env.VNPAY_HASH_SECRET || 'NRLGWFEXMTAHHAJYAWTRKVUMKUFIMIJI';
process.env.VNPAY_PAYMENT_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
process.env.VNPAY_RETURN_URL = 'http://localhost:5173/payment/vnpay-return';

const { canonicalParams, formatDate } = require('../src/modules/payment/vnpay.util');
const prisma = require('../src/config/db');
const app = require('../src/app');

let mockOrderServer;
let paymentServer;
let paymentUrl;
const internalKey = process.env.INTERNAL_SERVICE_KEY;

const customerId = randomUUID();
const orderSuccessId = randomUUID();
const orderConflictId = randomUUID();

const orderStore = new Map();
let patchBehavior = 'ok'; // 'ok' | '500' | '409'

function signVnpayQuery(params) {
  const data = canonicalParams(params);
  const hash = createHmac('sha512', process.env.VNPAY_HASH_SECRET).update(data, 'utf8').digest('hex');
  return new URLSearchParams({ ...params, vnp_SecureHash: hash }).toString();
}

before(async () => {
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  orderStore.set(orderSuccessId, {
    id: orderSuccessId,
    customerId,
    totalAmount: 250000,
    paymentMethod: 'VNPAY',
    orderStatus: 'PENDING',
    paymentStatus: 'UNPAID',
    paymentExpiresAt: expiresAt,
    paidAt: null,
  });
  orderStore.set(orderConflictId, {
    id: orderConflictId,
    customerId,
    totalAmount: 180000,
    paymentMethod: 'VNPAY',
    orderStatus: 'PENDING',
    paymentStatus: 'UNPAID',
    paymentExpiresAt: expiresAt,
    paidAt: null,
  });

  mockOrderServer = http.createServer((req, res) => {
    if (req.headers['x-internal-service-key'] !== internalKey) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false }));
    }

    const matchGet = req.url.match(/^\/internal\/orders\/([^/]+)\/payment-context$/);
    if (req.method === 'GET' && matchGet) {
      const order = orderStore.get(matchGet[1]);
      if (!order) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, data: order }));
    }

    const matchPatch = req.url.match(/^\/internal\/orders\/([^/]+)\/payment-status$/);
    if (req.method === 'PATCH' && matchPatch) {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const order = orderStore.get(matchPatch[1]);
        if (patchBehavior === '500') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, message: 'Simulated order error' }));
        }
        if (patchBehavior === '409') {
          order.orderStatus = 'CANCELED';
          res.writeHead(409, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, data: order }));
        }
        const body = JSON.parse(raw || '{}');
        order.paymentStatus = 'PAID';
        order.paidAt = body.paidAt || new Date().toISOString();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, data: order }));
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((r) => mockOrderServer.listen(0, '127.0.0.1', r));
  process.env.ORDER_SERVICE_URL = `http://127.0.0.1:${mockOrderServer.address().port}`;

  await prisma.$connect();
  await new Promise((r) => {
    paymentServer = app.listen(0, '127.0.0.1', () => {
      paymentUrl = `http://127.0.0.1:${paymentServer.address().port}`;
      r();
    });
  });
});

after(async () => {
  await prisma.paymentTransaction.deleteMany({
    where: { orderId: { in: [orderSuccessId, orderConflictId] } },
  });
  await prisma.$disconnect();
  if (paymentServer) await new Promise((r) => paymentServer.close(r));
  if (mockOrderServer) await new Promise((r) => mockOrderServer.close(r));
});

describe('Payment Service PostgreSQL integration tests (payment_db)', () => {
  let successRef;

  it('1. Checkout creates PaymentTransaction in payment_db and reuses open attempt', async () => {
    const res1 = await fetch(`${paymentUrl}/api/v1/payments/vnpay/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({ orderId: orderSuccessId }),
    });
    const body1 = await res1.json();
    assert.equal(res1.status, 201);
    assert.ok(body1.data.reference);
    assert.ok(body1.data.checkoutUrl.includes('sandbox.vnpayment.vn'));
    successRef = body1.data.reference;

    // Second call returns same attempt (200) instead of creating duplicate
    const res2 = await fetch(`${paymentUrl}/api/v1/payments/vnpay/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({ orderId: orderSuccessId }),
    });
    const body2 = await res2.json();
    assert.equal(res2.status, 200);
    assert.equal(body2.data.reference, successRef);
  });

  it('2. IPN returns 99 when order-service fails (500), then syncs on retry (00), then duplicate (02)', async () => {
    const query = signVnpayQuery({
      vnp_TmnCode: process.env.VNPAY_TMN_CODE,
      vnp_TxnRef: successRef,
      vnp_Amount: '25000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: '14500001',
      vnp_BankCode: 'NCB',
      vnp_PayDate: formatDate(new Date()),
    });

    // Simulate order-service 500 -> VNPay gets 99 to retry, orderSyncedAt stays null
    patchBehavior = '500';
    const ipnFail = await fetch(`${paymentUrl}/api/v1/payments/vnpay/ipn?${query}`);
    const bodyFail = await ipnFail.json();
    assert.equal(bodyFail.RspCode, '99');

    const txAfterFail = await prisma.paymentTransaction.findUnique({ where: { reference: successRef } });
    assert.equal(txAfterFail.status, 'SUCCEEDED');
    assert.equal(txAfterFail.orderSyncedAt, null);

    // Retry when order-service is healthy -> syncs PAID, sets orderSyncedAt, returns 00
    patchBehavior = 'ok';
    const ipnRetry = await fetch(`${paymentUrl}/api/v1/payments/vnpay/ipn?${query}`);
    const bodyRetry = await ipnRetry.json();
    assert.equal(bodyRetry.RspCode, '00');

    const txAfterSync = await prisma.paymentTransaction.findUnique({ where: { reference: successRef } });
    assert.ok(txAfterSync.orderSyncedAt);
    assert.equal(orderStore.get(orderSuccessId).paymentStatus, 'PAID');

    // Third IPN -> duplicate (02)
    const ipnDup = await fetch(`${paymentUrl}/api/v1/payments/vnpay/ipn?${query}`);
    const bodyDup = await ipnDup.json();
    assert.equal(bodyDup.RspCode, '02');
  });

  it('3. IPN returns 00 (not 99) when order-service responds 409 conflict', async () => {
    const resCheckout = await fetch(`${paymentUrl}/api/v1/payments/vnpay/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({ orderId: orderConflictId }),
    });
    const { data } = await resCheckout.json();
    const conflictRef = data.reference;

    const query = signVnpayQuery({
      vnp_TmnCode: process.env.VNPAY_TMN_CODE,
      vnp_TxnRef: conflictRef,
      vnp_Amount: '18000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: '14500002',
      vnp_BankCode: 'NCB',
      vnp_PayDate: formatDate(new Date()),
    });

    patchBehavior = '409';
    const ipnConflict = await fetch(`${paymentUrl}/api/v1/payments/vnpay/ipn?${query}`);
    const bodyConflict = await ipnConflict.json();
    assert.equal(bodyConflict.RspCode, '00');

    const tx = await prisma.paymentTransaction.findUnique({ where: { reference: conflictRef } });
    assert.equal(tx.status, 'SUCCEEDED');
    assert.equal(tx.orderSyncedAt, null);
  });

  it('4. resolveReturn & GET /internal/payments/orders/:orderId read real payment_db', async () => {
    const resResolve = await fetch(`${paymentUrl}/api/v1/payments/vnpay/return/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': customerId },
      body: JSON.stringify({ reference: successRef }),
    });
    const bodyResolve = await resResolve.json();
    assert.equal(resResolve.status, 200);
    assert.equal(bodyResolve.data.paymentStatus, 'PAID');
    assert.equal(bodyResolve.data.requiresReview, false);

    const resInternal = await fetch(`${paymentUrl}/internal/payments/orders/${orderSuccessId}`, {
      headers: { 'X-Internal-Service-Key': internalKey },
    });
    const bodyInternal = await resInternal.json();
    assert.equal(resInternal.status, 200);
    assert.equal(bodyInternal.data.length, 1);
    assert.equal(bodyInternal.data[0].reference, successRef);
  });
});
