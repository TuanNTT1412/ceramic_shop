const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.INTERNAL_SERVICE_KEY = 'test-internal-key';

const app = require('../src/app');

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe('Identity Service smoke tests', () => {
  it('GET /health returns 200 ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.service, 'identity-service');
  });

  it('GET /api/v1/users/profile rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/users/profile`);
    assert.equal(res.status, 401);
  });

  it('POST /internal/auth/verify rejects missing internal key with 401', async () => {
    const res = await fetch(`${baseUrl}/internal/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'fake' }),
    });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'INVALID_INTERNAL_SERVICE_KEY');
  });

  it('POST /internal/auth/verify rejects invalid JWT when internal key is valid', async () => {
    const res = await fetch(`${baseUrl}/internal/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': 'test-internal-key',
      },
      body: JSON.stringify({ token: 'invalid.jwt.token' }),
    });
    assert.equal(res.status, 401);
    assert.notEqual((await res.json()).code, 'INVALID_INTERNAL_SERVICE_KEY');
  });

  it('POST /api/v1/auth/login validates malformed payload with 400', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(res.status, 400);
  });
});
