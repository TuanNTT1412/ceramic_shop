const { once } = require('node:events');
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'fixture-cart-key';
const app = require('../src/app');

test('Cart has public health, protects customer routes and validates internal claims', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await (await fetch(base + '/health')).json()).service, 'cart-service');
  for (const prefix of ['/api', '/api/v1']) {
    assert.equal((await fetch(base + prefix + '/cart')).status, 401);
  }
  const path = base + '/internal/checkout/claims';
  assert.equal((await fetch(path, { method: 'POST' })).status, 401);
  assert.equal((await fetch(path + '/stale')).status, 401);
  assert.equal((await fetch(path + '/stale?afterId=', {
    headers: { 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY },
  })).status, 400);
  const invalid = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY },
    body: JSON.stringify({ customerId: 'customer', cartItemIds: [] }),
  });
  assert.equal(invalid.status, 400);
});
