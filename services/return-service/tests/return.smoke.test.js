const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'return-smoke-key';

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

describe('Return Service smoke tests', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'return-service');
  });

  it('GET /api/v1/returns/my-requests rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/returns/my-requests`);
    assert.equal(res.status, 401);
  });

  it('GET /api/v1/returns/admin rejects CUSTOMER role with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/returns/admin`, {
      headers: { 'X-User-Id': 'u-1', 'X-User-Role': 'CUSTOMER' },
    });
    assert.equal(res.status, 403);
  });

  it('POST /api/v1/returns/initiate validates UUID payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/returns/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'u-1' },
      body: JSON.stringify({ orderId: 'bad-id', orderDetailId: 'bad-id', reason: 'OTHER' }),
    });
    assert.equal(res.status, 400);
  });

  it('GET /internal/returns/by-order/:orderId rejects missing internal key with 401', async () => {
    const res = await fetch(`${baseUrl}/internal/returns/by-order/00000000-0000-0000-0000-000000000001`);
    assert.equal(res.status, 401);
  });
});
