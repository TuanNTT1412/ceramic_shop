const { once } = require('node:events');
const { createServer } = require('node:http');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createProductSchema, updateProductSchema } = require('../src/modules/product/product.validation');

process.env.NODE_ENV = 'test';
const app = require('../src/app');

test('Catalog accepts optional HTTP(S) model URLs on create and update', () => {
  const glbUrl = 'https://example.test/model.glb?token=fixture';
  const product = createProductSchema.parse({
    name: 'Fixture',
    categoryId: '1de6c601-5d47-451e-a75e-c8cea766a5bf',
    glbUrl,
    initialVariant: {
      variantName: 'Default', price: 10000, stockQuantity: 1,
      initialImage: { imageUrl: 'https://example.test/model.jpg' },
    },
  });
  assert.equal(product.glbUrl, glbUrl);
  assert.equal(updateProductSchema.parse({ glbUrl }).glbUrl, glbUrl);
  assert.equal(updateProductSchema.parse({ glbUrl: null }).glbUrl, null);
  assert.equal(updateProductSchema.safeParse({ glbUrl: 'file:///model.glb' }).success, false);
});

test('Catalog exposes health, protects admin writes and forwards nested review requests', async (t) => {
  const reviewServer = createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/internal/auth/verify') {
      const role = req.headers.authorization === 'Bearer fixture-admin' ? 'ADMIN' : 'STAFF';
      return res.end(JSON.stringify({ success: true, data: { user: { userId: 'fixture-user', role } } }));
    }
    res.end(JSON.stringify({ url: req.url, body: JSON.parse(Buffer.concat(chunks)) }));
  }).listen(0, '127.0.0.1');
  await once(reviewServer, 'listening');
  t.after(() => reviewServer.close());
  process.env.REVIEW_SERVICE_URL = `http://127.0.0.1:${reviewServer.address().port}`;
  process.env.IDENTITY_SERVICE_URL = process.env.REVIEW_SERVICE_URL;

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(url + '/health');
  assert.equal((await health.json()).service, 'catalog-service');
  assert.equal((await fetch(url + '/api/v1/products/admin', {
    headers: { 'X-User-Role': 'ADMIN' },
  })).status, 401);
  assert.equal((await fetch(url + '/api/v1/products/admin?newsletter=true', {
    headers: { Authorization: 'Bearer fixture-staff' },
  })).status, 403);
  assert.equal((await fetch(url + '/api/v1/products/variants/test-id', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture-staff' },
    body: JSON.stringify({ stockQuantity: 7 }),
  })).status, 400);
  const response = await fetch(url + '/api/v1/products/test-id/reviews?page=2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 5 }),
  });
  assert.deepEqual(await response.json(), {
    url: '/api/v1/products/test-id/reviews?page=2',
    body: { rating: 5 },
  });
});

test('Catalog scopes batch validation to Newsletter and enforces the existing 100-ID limit', async (t) => {
  const prisma = require('../src/config/db');
  const oldKey = process.env.INTERNAL_SERVICE_KEY;
  const originalFindMany = prisma.product.findMany;
  const findMany = t.mock.fn(async () => []);
  prisma.product.findMany = findMany;
  process.env.INTERNAL_SERVICE_KEY = 'newsletter-catalog-test';
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    prisma.product.findMany = originalFindMany;
    if (oldKey === undefined) delete process.env.INTERNAL_SERVICE_KEY;
    else process.env.INTERNAL_SERVICE_KEY = oldKey;
  });
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/internal/products/batch`;
  const request = (body, internalKey = 'newsletter-catalog-test') => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Service-Key': internalKey },
    body: JSON.stringify(body),
  });
  assert.equal((await request({ productIds: ['p1'], newsletter: true }, 'invalid-key')).status, 401);
  assert.equal((await request({
    productIds: Array.from({ length: 101 }, (_, i) => `p${i}`), newsletter: true,
  })).status, 400);
  assert.equal(findMany.mock.callCount(), 0);
  const newsletter = await request({ productIds: ['p1'], newsletter: true });
  assert.equal(newsletter.status, 200);
  const body = await newsletter.json();
  assert.deepEqual(body.data, []);
  assert.ok(Number.isFinite(Date.parse(body.periodEndsAt)));
  assert.deepEqual(findMany.mock.calls[0].arguments[0].where.AND[0], { id: { in: ['p1'] } });
  const standard = await request({ productIds: ['p1'] });
  assert.deepEqual(await standard.json(), { success: true, data: [] });
  assert.deepEqual(findMany.mock.calls[1].arguments[0].where, { id: { in: ['p1'] } });
});

test('internal chatbot snapshot keeps variant price, preferred image and scoped Domain KG mappings', async (t) => {
  const prisma = require('../src/config/db');
  const oldKey = process.env.INTERNAL_SERVICE_KEY;
  const oldTransaction = prisma.$transaction;
  const empty = { findMany: async () => [] };
  const tx = {
    category: empty, product: empty, attributeType: empty, variantAttributeAssignment: empty,
    productVariant: { findMany: async ({ select }) => {
      assert.deepEqual(select.images.orderBy, [{ isPrimary: 'desc' }, { displayOrder: 'asc' }, { id: 'asc' }]);
      return [{ id: 'variant', price: 200, images: [{ imageUrl: '/fixture.jpg' }] }];
    } },
    attributeValue: { findMany: async () => [{ id: 'value', domainEntityId: 'color', domainKgVersion: 'release' }] },
    productAttributeAssignment: { findMany: async () => [{ productId: 'product', attributeValueId: 'value', scope: 'PRODUCT' }] },
  };
  prisma.$transaction = async (read, options) => {
    assert.equal(options.isolationLevel, 'RepeatableRead');
    return read(tx);
  };
  process.env.INTERNAL_SERVICE_KEY = 'chat-catalog-fixture';
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    prisma.$transaction = oldTransaction;
    if (oldKey === undefined) delete process.env.INTERNAL_SERVICE_KEY;
    else process.env.INTERNAL_SERVICE_KEY = oldKey;
  });
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/internal/chat/catalog-snapshot`;
  assert.equal((await fetch(url)).status, 401);
  const response = await fetch(url, { headers: { 'X-Internal-Service-Key': 'chat-catalog-fixture' } });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.variants, [{ id: 'variant', price: 200, imageUrl: '/fixture.jpg' }]);
  assert.deepEqual(data.values, [{ id: 'value', domainEntityId: 'color', domainKgVersion: 'release' }]);
  assert.deepEqual(data.product_assignments, [{ ownerId: 'product', attributeValueId: 'value', scope: 'PRODUCT' }]);
});
