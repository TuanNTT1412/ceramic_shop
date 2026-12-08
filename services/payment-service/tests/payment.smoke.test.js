const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'payment-smoke-key';

const app = require('../src/app');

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
});
