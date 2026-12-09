const { once } = require('node:events');
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'fixture-review-key';
const app = require('../src/app');

test('Review keeps direct and nested routes and protects internal APIs', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await (await fetch(base + '/health')).json()).service, 'review-service');
  for (const prefix of ['/api', '/api/v1']) {
    for (const endpoint of ['/reviews', '/products/example/reviews']) {
      assert.equal((await fetch(base + prefix + endpoint, { method: 'POST' })).status, 401);
      assert.equal((await fetch(base + prefix + endpoint + '?rating=6')).status, 400);
    }
  }
  assert.equal((await fetch(base + '/internal/reviews/stats')).status, 401);
});
