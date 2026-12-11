const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'gw-test-key';

let mockIdentityServer;
let mockOrderServer;
let mockPolicyServer;
let mockMarketingServer;
let gatewayServer;
let gatewayUrl;

before(async () => {
  // Mock Identity Service: handles /internal/auth/verify and /api/v1/auth/ping
  mockIdentityServer = http.createServer((req, res) => {
    if (req.url === '/internal/auth/verify' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== 'gw-test-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, message: 'Bad internal key' }));
      }
      const token = req.headers.authorization;
      if (token === 'Bearer unavailable-token') {
        res.writeHead(503);
        return res.end();
      }
      if (token === 'Bearer misconfigured-internal-key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ code: 'INVALID_INTERNAL_SERVICE_KEY' }));
      }
      if (token === 'Bearer valid-token' || token === 'Bearer policy-admin-token') {
        const user = token === 'Bearer policy-admin-token'
          ? { userId: 'u-admin', role: 'ADMIN' }
          : { userId: 'u-123', role: 'CUSTOMER', email: 'test@ceramic.vn' };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, data: { valid: true, user } }));
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, message: 'Invalid token' }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        service: 'mock-identity',
        path: req.url,
        spoofed: req.headers['x-user-id'] || null,
        forwardedFor: req.headers['x-forwarded-for'] || null,
      })
    );
  });

  // Mock Order Service: echoes received X-User-* headers
  mockOrderServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        service: 'mock-order',
        path: req.url,
        userId: req.headers['x-user-id'] || null,
        userRole: req.headers['x-user-role'] || null,
      })
    );
  });

  // Model Policy Service's role check at the downstream boundary.
  mockPolicyServer = http.createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/api/v1/admin/policies') {
      res.writeHead(404);
      return res.end();
    }

    const allowed = req.headers.authorization === 'Bearer policy-admin-token'
      && req.headers['x-user-role'] === 'ADMIN';
    res.writeHead(allowed ? 200 : 403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      service: 'mock-policy',
      path: req.url,
      userId: req.headers['x-user-id'],
      userRole: req.headers['x-user-role'],
    }));
  });

  await new Promise((r) => mockIdentityServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => mockOrderServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => mockPolicyServer.listen(0, '127.0.0.1', r));
  mockMarketingServer = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const allowed = url.pathname.includes('/admin/')
      ? req.headers['x-user-role'] === 'ADMIN'
      : url.searchParams.get('token') === 'fixture-token';
    res.writeHead(allowed ? 200 : 403);
    res.end();
  });
  await new Promise((r) => mockMarketingServer.listen(0, '127.0.0.1', r));

  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;
  process.env.ORDER_SERVICE_URL = `http://127.0.0.1:${mockOrderServer.address().port}`;
  process.env.POLICY_SERVICE_URL = `http://127.0.0.1:${mockPolicyServer.address().port}`;
  process.env.MARKETING_SERVICE_URL = `http://127.0.0.1:${mockMarketingServer.address().port}`;

  const { createGatewayApp } = require('../src/app');
  const app = createGatewayApp();
  await new Promise((r) => {
    gatewayServer = app.listen(0, '127.0.0.1', () => {
      gatewayUrl = `http://127.0.0.1:${gatewayServer.address().port}`;
      r();
    });
  });
});

after(async () => {
  await new Promise((r) => gatewayServer.close(r));
  await new Promise((r) => mockIdentityServer.close(r));
  await new Promise((r) => mockOrderServer.close(r));
  await new Promise((r) => mockPolicyServer.close(r));
  await new Promise((r) => mockMarketingServer.close(r));
});

describe('API Gateway smoke tests', () => {
  it('leaves Newsletter public and distinguishes admin authentication, authorization and Identity outages', async () => {
    const publicUrl = `${gatewayUrl}/api/v1/newsletter/unsubscribe?token=fixture-token`;
    const publicResponse = await fetch(publicUrl, { headers: { Authorization: 'Bearer unavailable-token' } });
    assert.equal(publicResponse.status, 200);
    const adminUrl = `${gatewayUrl}/api/v1/admin/newsletter/subscribers`;
    for (const [token, status] of [
      ['invalid-token', 401], ['valid-token', 403], ['unavailable-token', 503],
      ['misconfigured-internal-key', 503], ['policy-admin-token', 200],
    ]) {
      const response = await fetch(adminUrl, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(response.status, status);
    }
  });

  it('omits unsubscribe query data from log paths and unmatched-route errors', async () => {
    const originalUrl = '/missing?token=fixture-token';
    const morgan = require('morgan');
    assert.equal(morgan['request-path']({ originalUrl }), '/missing');
    const response = await fetch(gatewayUrl + originalUrl);
    assert.equal(response.status, 404);
    assert.doesNotMatch(await response.text(), /fixture-token/);
  });
  it('GET /health and /health/routes report only configured service routes', async () => {
    const res1 = await fetch(`${gatewayUrl}/health`);
    assert.equal(res1.status, 200);
    const res2 = await fetch(`${gatewayUrl}/health/routes`);
    const body2 = await res2.json();
    assert.equal(res2.status, 200);
    assert.deepEqual([...new Set(body2.routes.map(({ service }) => service))].sort(), [
      'cart-service', 'catalog-service', 'ceramic-assistant-service', 'identity-service',
      'marketing-service', 'order-service', 'payment-service', 'policy-service',
      'return-service', 'review-service',
    ]);
  });

  it('Public /api/v1/auth/* proxies to identity-service and strips spoofed X-User-Id', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/auth/ping`, {
      headers: { 'X-User-Id': 'hacker-admin' },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.service, 'mock-identity');
    assert.equal(body.path, '/api/v1/auth/ping');
    assert.equal(body.spoofed, null);
    assert.ok(body.forwardedFor, 'expected x-forwarded-for header to be propagated');
  });

  it('Protected /api/v1/orders rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/orders`);
    assert.equal(res.status, 401);
  });

  it('Protected /api/v1/admin/policies rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/admin/policies`);
    assert.equal(res.status, 401);
  });

  it('Protected /api/v1/admin/newsletter/subscribers rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/admin/newsletter/subscribers`);
    assert.equal(res.status, 401);
  });

  it('Protected /api/v1/chat/models rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/chat/models`);
    assert.equal(res.status, 401);
  });

  it('Protected /api/v1/admin/policies forwards an ADMIN request to Policy Service', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/admin/policies`, {
      headers: { Authorization: 'Bearer policy-admin-token' },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      service: 'mock-policy',
      path: '/api/v1/admin/policies',
      userId: 'u-admin',
      userRole: 'ADMIN',
    });
  });

  it('Protected /api/v1/admin/policies returns the Policy Service denial for CUSTOMER', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/admin/policies`, {
      headers: {
        Authorization: 'Bearer valid-token',
        'X-User-Id': 'u-admin',
        'X-User-Role': 'ADMIN',
      },
    });
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), {
      service: 'mock-policy',
      path: '/api/v1/admin/policies',
      userId: 'u-123',
      userRole: 'CUSTOMER',
    });
  });

  it('Protected /api/v1/orders verifies token via Identity and forwards X-User-Id & X-User-Role', async () => {
    const res = await fetch(`${gatewayUrl}/api/v1/orders`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.service, 'mock-order');
    assert.equal(body.path, '/api/v1/orders');
    assert.equal(body.userId, 'u-123');
    assert.equal(body.userRole, 'CUSTOMER');
  });

  it('parseTrustProxy handles false/0, true, positive ints, CIDR strings, and defaults', () => {
    const { parseTrustProxy } = require('../src/app');
    assert.equal(parseTrustProxy(undefined, false), false);
    assert.equal(parseTrustProxy('', 1), 1);
    assert.equal(parseTrustProxy('false', 1), false);
    assert.equal(parseTrustProxy('0', 1), false);
    assert.equal(parseTrustProxy('true', false), true);
    assert.equal(parseTrustProxy('2', false), 2);
    assert.equal(parseTrustProxy('loopback', false), 'loopback');
    assert.equal(parseTrustProxy('10.0.0.0/8', false), '10.0.0.0/8');
  });
});
