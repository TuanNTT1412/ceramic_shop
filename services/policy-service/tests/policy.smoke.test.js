const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'policy-smoke-key';

let mockIdentityServer;
let server;
let baseUrl;

before(async () => {
  mockIdentityServer = http.createServer((req, res) => {
    if (req.url === '/internal/auth/verify' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== 'policy-smoke-key') {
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
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, message: 'Invalid token' }));
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockIdentityServer.listen(0, '127.0.0.1', resolve));
  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;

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
});

describe('Policy Service smoke tests', () => {
  it('serves the publication ID and returns an explicit null with the version after withdrawal', async (t) => {
    const prisma = require('../src/config/db');
    const originalFind = prisma.storePolicy.findMany;
    const originalTransaction = prisma.$transaction;
    const row = { id: 'policy', code: 'RETURN_REFUND', title: 'Fixture',
      content: 'Published policy', publishedAt: new Date('2026-01-02T03:04:05.123Z') };
    prisma.storePolicy.findMany = async ({ where }) => {
      assert.deepEqual(where, { isActive: true, content: { not: null }, publishedAt: { not: null } });
      return [row];
    };
    prisma.$transaction = async (read, options) => {
      assert.equal(options.isolationLevel, 'RepeatableRead');
      return read({
        storePolicy: { findFirst: async ({ where }) => {
          assert.equal(where.id, 'policy');
          return null;
        } },
        outboxEvent: { aggregate: async () => ({ _max: { aggregateVersion: 76n } }) },
      });
    };
    t.after(() => {
      prisma.storePolicy.findMany = originalFind;
      prisma.$transaction = originalTransaction;
    });
    assert.equal((await fetch(baseUrl + '/internal/chat/policies')).status, 401);
    const headers = { 'X-Internal-Service-Key': 'policy-smoke-key' };
    const published = await fetch(baseUrl + '/internal/chat/policies', { headers });
    assert.equal(published.status, 200);
    const { id, ...fields } = row;
    assert.deepEqual((await published.json()).data,
      [{ ...fields, policyId: id, publishedAt: row.publishedAt.toISOString() }]);
    const withdrawn = await fetch(baseUrl + '/internal/chat/policies/policy', { headers });
    assert.equal(withdrawn.status, 200);
    assert.deepEqual((await withdrawn.json()).data, { publication: null, version: '76' });
  });

  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'policy-service');
    assert.equal(body.status, 'ok');
  });

  it('GET /api/v1/admin/policies rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/policies`);
    assert.equal(res.status, 401);
  });

  it('GET /api/v1/admin/policies ignores spoofed X-User-* headers without Bearer token', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/policies`, {
      headers: { 'X-User-Id': 'fake-admin', 'X-User-Role': 'ADMIN' },
    });
    assert.equal(res.status, 401);
  });

  it('GET /api/v1/admin/policies rejects CUSTOMER role with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/policies`, {
      headers: { Authorization: 'Bearer customer-token' },
    });
    assert.equal(res.status, 403);
  });

  it('GET /api/v1/policies/invalid-code rejects invalid policy code with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/policies/invalid-code`);
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.code, 'POLICY_CODE_INVALID');
  });

  it('POST /api/v1/admin/policies validates payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/policies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ code: 'bad', title: '', draftContent: '' }),
    });
    assert.equal(res.status, 400);
  });
});
