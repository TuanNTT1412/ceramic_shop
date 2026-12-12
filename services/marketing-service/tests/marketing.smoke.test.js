const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'marketing-smoke-key';
process.env.RESEND_API_KEY = 're_test_mock_key';
process.env.EMAIL_FROM = 'Ceramic Shop <no-reply@ceramic.local>';
process.env.FRONTEND_URL = 'https://ceramic.local';

let mockIdentityServer;
let mockCatalogServer;
let server;
let baseUrl;
let catalogReturnProducts = true;

before(async () => {
  mockIdentityServer = http.createServer((req, res) => {
    if (req.url === '/internal/auth/verify' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== 'marketing-smoke-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, message: 'Bad internal key' }));
      }
      if (req.headers.authorization === 'Bearer customer-token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            success: true,
            data: { valid: true, user: { userId: 'u-cust', role: 'CUSTOMER' } },
          })
        );
      }
      if (req.headers.authorization === 'Bearer admin-token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            success: true,
            data: { valid: true, user: { userId: 'u-admin', role: 'ADMIN' } },
          })
        );
      }
      if (req.headers.authorization === 'Bearer unavailable-token') {
        res.writeHead(503);
        return res.end();
      }
      if (req.headers.authorization === 'Bearer misconfigured-internal-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ code: 'INVALID_INTERNAL_SERVICE_KEY' }));
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, message: 'Invalid token' }));
    }
    res.writeHead(404);
    res.end();
  });

  mockCatalogServer = http.createServer((req, res) => {
    if (req.url === '/internal/products/batch' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== 'marketing-smoke-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(
        JSON.stringify({
          success: true,
          periodEndsAt: new Date(Date.now() + 60_000).toISOString(),
          data: catalogReturnProducts
            ? [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  name: 'Bình gốm men lam',
                  variants: [{ price: 450000, images: [{ imageUrl: '/uploads/binh.jpg' }] }],
                },
              ]
            : [],
        })
      );
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockIdentityServer.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => mockCatalogServer.listen(0, '127.0.0.1', resolve));
  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;
  process.env.CATALOG_SERVICE_URL = `http://127.0.0.1:${mockCatalogServer.address().port}`;

  const app = require('../src/app');
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mockIdentityServer) await new Promise((resolve) => mockIdentityServer.close(resolve));
  if (mockCatalogServer) await new Promise((resolve) => mockCatalogServer.close(resolve));
});

describe('Marketing Service smoke tests', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'marketing-service');
    assert.equal(body.status, 'ok');
  });

  it('GET /api/v1/admin/newsletter/subscribers rejects unauthenticated and spoofed headers with 401', async () => {
    const res1 = await fetch(`${baseUrl}/api/v1/admin/newsletter/subscribers`);
    assert.equal(res1.status, 401);

    const res2 = await fetch(`${baseUrl}/api/v1/admin/newsletter/subscribers`, {
      headers: { 'X-User-Id': 'fake-admin', 'X-User-Role': 'ADMIN' },
    });
    assert.equal(res2.status, 401);
  });

  it('GET /api/v1/admin/newsletter/subscribers rejects CUSTOMER role with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/newsletter/subscribers`, {
      headers: { Authorization: 'Bearer customer-token' },
    });
    assert.equal(res.status, 403);
  });

  it('distinguishes an invalid token from an unavailable Identity service', async () => {
    for (const [token, status] of [
      ['invalid-token', 401], ['unavailable-token', 503], ['misconfigured-internal-key', 503],
    ]) {
      const response = await fetch(`${baseUrl}/api/v1/admin/newsletter/subscribers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, status);
    }
  });

  it('POST /api/v1/newsletter/subscribe validates email and omits unsubscribeToken from response', async () => {
    const badRes = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badRes.status, 400);

    const prisma = require('../src/config/db');
    const origFindUnique = prisma.subscriber.findUnique;
    const origCreate = prisma.subscriber.create;
    let capturedSelect;
    prisma.subscriber.findUnique = async () => null;
    prisma.subscriber.create = async (args) => {
      capturedSelect = args.select;
      return {
        id: '22222222-2222-4222-8222-222222222222',
        email: args.data.email,
        isActive: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    };

    try {
      const res = await fetch(`${baseUrl}/api/v1/newsletter/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'Khach@Ceramic.VN' }),
      });
      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.equal(body.data.email, 'khach@ceramic.vn');
      assert.equal(body.data.unsubscribeToken, undefined);
      assert.equal(capturedSelect.unsubscribeToken, undefined);
    } finally {
      prisma.subscriber.findUnique = origFindUnique;
      prisma.subscriber.create = origCreate;
    }
  });

  it('GET /api/v1/newsletter/unsubscribe rejects missing token with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/newsletter/unsubscribe`);
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.code, 'INVALID_UNSUBSCRIBE_TOKEN');
  });

  it('keeps unsubscribe tokens out of access logs and database error responses', async (t) => {
    const prisma = require('../src/config/db');
    const originalFindUnique = prisma.subscriber.findUnique;
    prisma.subscriber.findUnique = async () => { throw new Error('Database error fixture-token'); };
    t.after(() => { prisma.subscriber.findUnique = originalFindUnique; });
    const originalUrl = '/api/v1/newsletter/unsubscribe?token=fixture-token';
    assert.equal(require('morgan')['request-path']({ originalUrl }), '/api/v1/newsletter/unsubscribe');
    const response = await fetch(baseUrl + originalUrl);
    assert.equal(response.status, 500);
    assert.doesNotMatch(await response.text(), /fixture-token/);
  });

  it('POST /api/v1/admin/newsletter/send fetches Catalog batch, mocks Resend, and handles empty products', async () => {
    const prisma = require('../src/config/db');
    const origFindMany = prisma.subscriber.findMany;
    const origFetch = global.fetch;

    let recipients = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'khach@ceramic.vn',
        isActive: true,
        unsubscribeToken: 'secret-token-123',
      },
    ];
    prisma.subscriber.findMany = async () => recipients;

    const resendCalls = [];
    const failedRecipients = new Set();
    global.fetch = async (url, opts) => {
      if (url === 'https://api.resend.com/emails') {
        const mail = JSON.parse(opts.body);
        resendCalls.push(mail);
        if (failedRecipients.has(mail.to)) {
          return new Response(JSON.stringify({ message: 'Provider rejected request' }), { status: 422 });
        }
        return new Response(JSON.stringify({ id: '33333333-3333-4333-8333-333333333333' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(url, opts);
    };

    try {
      catalogReturnProducts = true;
      const res = await fetch(`${baseUrl}/api/v1/admin/newsletter/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({
          subscriberIds: ['22222222-2222-4222-8222-222222222222'],
          productIds: ['11111111-1111-4111-8111-111111111111'],
          subject: 'Mẻ lò mới tháng 12',
          message: 'Kính mời thưởng lãm.',
        }),
      });
      const body = await res.json();
      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { deliveryStatus: 'sent', total: 1, successCount: 1, failedCount: 0 });
      assert.equal(resendCalls.length, 1);
      assert.equal(resendCalls[0].to, 'khach@ceramic.vn');
      assert.match(resendCalls[0].html, /Bình gốm men lam/);
      assert.match(resendCalls[0].html, /secret-token-123/);

      catalogReturnProducts = false;
      const emptyRes = await fetch(`${baseUrl}/api/v1/admin/newsletter/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer admin-token',
        },
        body: JSON.stringify({
          subscriberIds: ['22222222-2222-4222-8222-222222222222'],
          productIds: ['11111111-1111-4111-8111-111111111111'],
          subject: 'Mẻ lò mới tháng 12',
        }),
      });
      const emptyBody = await emptyRes.json();
      assert.equal(emptyRes.status, 400);
      assert.equal(emptyBody.code, 'NO_PRODUCTS_FOUND');
      assert.equal(resendCalls.length, 1);

      catalogReturnProducts = true;
      recipients = [...recipients, {
        id: '44444444-4444-4444-8444-444444444444',
        email: 'rejected@example.test',
        unsubscribeToken: 'test-recipient-token',
      }];
      const request = (productIds) => fetch(`${baseUrl}/api/v1/admin/newsletter/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
        body: JSON.stringify({ subscriberIds: recipients.map(({ id }) => id), productIds, subject: 'Newsletter' }),
      });
      const eligible = '11111111-1111-4111-8111-111111111111';
      const ineligible = '55555555-5555-4555-8555-555555555555';
      const invalid = await request([eligible, ineligible]);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).code, 'NEWSLETTER_PRODUCTS_INELIGIBLE');
      assert.equal(resendCalls.length, 1);

      failedRecipients.add(recipients[1].email);
      const partial = await request([eligible]);
      assert.equal(partial.status, 200);
      assert.deepEqual((await partial.json()).data, { deliveryStatus: 'partial', total: 2, successCount: 1, failedCount: 1 });

      failedRecipients.add(recipients[0].email);
      const failed = await request([eligible]);
      assert.equal(failed.status, 502);
      const failedBody = await failed.json();
      assert.equal(failedBody.success, false);
      assert.equal(failedBody.code, 'NEWSLETTER_SEND_FAILED');
      assert.deepEqual(failedBody.data, { deliveryStatus: 'failed', total: 2, successCount: 0, failedCount: 2 });
    } finally {
      prisma.subscriber.findMany = origFindMany;
      global.fetch = origFetch;
      catalogReturnProducts = true;
    }
  });

  it('splits selected products into Catalog batches of at most 100 and rejects a month rollover', async (t) => {
    const { getProductsBatch } = require('../src/clients/catalog.client');
    const requests = [];
    let rollover = false;
    const periodEnd = Date.now() + 60_000;
    t.mock.method(global, 'fetch', async (_url, { body }) => {
      const request = JSON.parse(body);
      assert.equal(request.newsletter, true);
      requests.push(request.productIds);
      const newPeriod = rollover && requests.length === 2;
      return Response.json({
        success: true,
        periodEndsAt: new Date(periodEnd + (newPeriod ? 60_000 : 0)).toISOString(),
        data: request.productIds.map((id) => ({ id })),
      });
    });
    const ids = Array.from({ length: 101 }, (_, i) => String(i));
    const result = await getProductsBatch([...ids, ids[0]]);
    assert.deepEqual(requests.map((batch) => batch.length), [100, 1]);
    assert.deepEqual(result.products.map(({ id }) => id), ids);
    requests.length = 0;
    rollover = true;
    await assert.rejects(getProductsBatch(ids), { appCode: 'NEWSLETTER_PRODUCTS_INELIGIBLE' });
  });
});
