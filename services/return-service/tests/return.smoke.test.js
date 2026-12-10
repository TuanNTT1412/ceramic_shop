const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'return-smoke-key';

const prisma = { refund: { aggregate: () => { throw new Error('Unexpected database query'); } } };
const databaseModule = require.resolve('../src/config/db');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: prisma };
const app = require('../src/app');
const orderClient = require('../src/clients/order.client');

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

  it('POST /api/v1/returns/initiate rejects an expired or mismatched order before writing', async (t) => {
    const orderId = '00000000-0000-4000-8000-000000000001';
    const orderDetailId = '00000000-0000-4000-8000-000000000002';
    const context = { customerId: 'u-1', orderId, orderStatus: 'COMPLETED', completedAt: '2020-01-01', isReturnable: true };
    const lookup = t.mock.method(orderClient, 'getOrderDetailReturnContext', async (detail, owner, days) => {
      assert.equal(detail, orderDetailId);
      assert.equal(owner, 'u-1');
      assert.ok(days >= 1);
      return context;
    });
    const init = () => fetch(`${baseUrl}/api/v1/returns/initiate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'u-1' },
      body: JSON.stringify({ orderId, orderDetailId, reason: 'OTHER' }),
    });
    assert.equal((await init()).status, 400);
    context.orderId = orderDetailId;
    assert.equal((await init()).status, 404);
    assert.equal(lookup.mock.callCount(), 2);
  });

  it('GET /internal/returns/by-order/:orderId rejects missing internal key with 401', async () => {
    const res = await fetch(`${baseUrl}/internal/returns/by-order/00000000-0000-0000-0000-000000000001`);
    assert.equal(res.status, 401);
  });

  it('GET /internal/returns/stats checks access and aggregates booked refunds since the requested time', async t => {
    const path = `${baseUrl}/internal/returns/stats`;
    const since = '2024-12-01T00:00:00.000Z';
    const headers = { 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY };
    let sum = 250000;
    const aggregate = t.mock.method(prisma.refund, 'aggregate', async ({ where, _sum }) => {
      assert.deepEqual(where, { createdAt: { gte: new Date(since) } });
      assert.deepEqual(_sum, { refundAmount: true });
      return { _sum: { refundAmount: sum } };
    });
    assert.equal((await fetch(path + '?since=' + since)).status, 401);
    assert.equal((await fetch(path, { headers })).status, 400);
    assert.equal((await fetch(path + '?since=bad', { headers })).status, 400);
    assert.equal(aggregate.mock.callCount(), 0);
    for (const expected of [250000, 0]) {
      const response = await fetch(path + '?since=' + since, { headers });
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data, { refundThisWeek: expected });
      sum = null;
    }
  });
});
