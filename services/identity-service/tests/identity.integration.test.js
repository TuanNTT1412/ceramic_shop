const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

require('dotenv').config({ quiet: true });
process.env.NODE_ENV = 'test';

const prisma = require('../src/config/db');
const app = require('../src/app');

let server;
let baseUrl;
const internalKey = process.env.INTERNAL_SERVICE_KEY || 'ceramic-internal-dev-key';
process.env.INTERNAL_SERVICE_KEY = internalKey;

const testEmail = `it_${randomUUID().slice(0, 8)}@ceramic.local`;
const testPassword = 'Password123!';
let userId;
let accessToken;
let refreshToken;
let addressId;

before(async () => {
  await prisma.$connect();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (userId) {
    await prisma.user.deleteMany({ where: { id: userId } });
  }
  await prisma.$disconnect();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('Identity Service PostgreSQL integration tests (identity_db)', () => {
  it('1. Registers user in PostgreSQL and blocks login before email verification', async () => {
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Integration Tester', email: testEmail, password: testPassword }),
    });
    const regBody = await regRes.json();
    assert.equal(regRes.status, 201);
    assert.equal(regBody.success, true);
    userId = regBody.data.id;
    assert.ok(userId);

    // Unverified user must be blocked with 403
    const loginBlocked = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    assert.equal(loginBlocked.status, 403);
  });

  it('2. Logs in after email verification and rotates refresh token in DB', async () => {
    await prisma.user.update({ where: { id: userId }, data: { emailVerified: true } });

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.ok(loginBody.data.accessToken);
    assert.ok(loginBody.data.refreshToken);
    accessToken = loginBody.data.accessToken;
    refreshToken = loginBody.data.refreshToken;

    const refreshRes = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const refreshBody = await refreshRes.json();
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshBody.data.accessToken);
    accessToken = refreshBody.data.accessToken;
    if (refreshBody.data.refreshToken) {
      refreshToken = refreshBody.data.refreshToken;
    }
  });

  it('3. Reads and updates user profile in identity_db', async () => {
    const getRes = await fetch(`${baseUrl}/api/v1/users/profile`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const getBody = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(getBody.data.email, testEmail);

    const putRes = await fetch(`${baseUrl}/api/v1/users/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ name: 'Updated Tester' }),
    });
    const putBody = await putRes.json();
    assert.equal(putRes.status, 200);
    assert.equal(putBody.data.name, 'Updated Tester');
  });

  it('4. Creates, lists, verifies via /internal, and deletes user address', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/users/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        receiverName: 'Nguyen Van A',
        receiverPhone: '0912345678',
        addressDetail: '123 Duong Gom Su, Bat Trang, Ha Noi',
        isDefault: true,
      }),
    });
    const createBody = await createRes.json();
    assert.equal(createRes.status, 201);
    addressId = createBody.data.id;
    assert.ok(addressId);

    const listRes = await fetch(`${baseUrl}/api/v1/users/addresses`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.ok(listBody.data.some((a) => a.id === addressId));

    // Internal address lookup used by order-service
    const internalAddrRes = await fetch(`${baseUrl}/internal/users/${userId}/addresses/${addressId}`, {
      headers: { 'X-Internal-Service-Key': internalKey },
    });
    const internalAddrBody = await internalAddrRes.json();
    assert.equal(internalAddrRes.status, 200);
    assert.equal(internalAddrBody.data.id, addressId);

    const delRes = await fetch(`${baseUrl}/api/v1/users/addresses/${addressId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(delRes.status, 200);
  });

  it('5. Internal /auth/verify, /users/:id, and /users/batch work against real DB', async () => {
    const verifyRes = await fetch(`${baseUrl}/internal/auth/verify`, {
      method: 'POST',
      headers: {
        'X-Internal-Service-Key': internalKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const verifyBody = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyBody.data.valid, true);
    assert.equal(verifyBody.data.user.userId, userId);

    const userRes = await fetch(`${baseUrl}/internal/users/${userId}`, {
      headers: { 'X-Internal-Service-Key': internalKey },
    });
    const userBody = await userRes.json();
    assert.equal(userRes.status, 200);
    assert.equal(userBody.data.name, 'Updated Tester');

    const batchRes = await fetch(`${baseUrl}/internal/users/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': internalKey,
      },
      body: JSON.stringify({ ids: [userId] }),
    });
    const batchBody = await batchRes.json();
    assert.equal(batchRes.status, 200);
    assert.equal(batchBody.data.length, 1);
    assert.equal(batchBody.data[0].id, userId);
  });
});
