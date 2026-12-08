const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

require('dotenv').config({ quiet: true });

function databaseIdentity(value, variable) {
  try {
    const url = new URL(value);
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname || !database) {
      throw new Error('Expected a PostgreSQL server and database');
    }

    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    const host = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? 'loopback' : hostname;
    // Credentials and schema options do not change the database being targeted.
    return JSON.stringify([host, url.port || '5432', database]);
  } catch {
    throw new Error(`${variable} must be a PostgreSQL URL with an explicit database name.`);
  }
}

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testDatabaseUrl) {
  throw new Error('Set TEST_DATABASE_URL to a dedicated PostgreSQL database before running Policy integration tests.');
}

const testDatabase = databaseIdentity(testDatabaseUrl, 'TEST_DATABASE_URL');
const applicationDatabaseUrl = process.env.DATABASE_URL?.trim();
if (applicationDatabaseUrl && testDatabase === databaseIdentity(applicationDatabaseUrl, 'DATABASE_URL')) {
  throw new Error('TEST_DATABASE_URL must point to a different database from DATABASE_URL.');
}

// Prisma and the app share this process and must both use the test database.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = process.env.INTERNAL_SERVICE_KEY || 'ceramic-internal-dev-key';

const prisma = require('../src/config/db');
const app = require('../src/app');

let mockIdentityServer;
let policyServer;
let baseUrl;

const internalKey = process.env.INTERNAL_SERVICE_KEY;
const testCode = `TEST_POLICY_${Date.now()}`;
let createdPolicyId;

before(async () => {
  mockIdentityServer = http.createServer((req, res) => {
    if (req.url === '/internal/auth/verify' && req.method === 'POST') {
      if (req.headers['x-internal-service-key'] !== internalKey) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false }));
      }
      if (req.headers.authorization === 'Bearer admin-token') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            success: true,
            data: { valid: true, user: { userId: 'admin-1', role: 'ADMIN', email: 'admin@ceramic.vn' } },
          })
        );
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, message: 'Unauthorized' }));
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockIdentityServer.listen(0, '127.0.0.1', resolve));
  process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${mockIdentityServer.address().port}`;

  await new Promise((resolve) => {
    policyServer = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${policyServer.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (createdPolicyId) {
    await prisma.outboxEvent.deleteMany({
      where: { aggregateType: 'STORE_POLICY', aggregateId: createdPolicyId },
    });
  }
  await prisma.storePolicy.deleteMany({ where: { code: testCode } });
  await prisma.$disconnect();

  if (policyServer) await new Promise((resolve) => policyServer.close(resolve));
  if (mockIdentityServer) await new Promise((resolve) => mockIdentityServer.close(resolve));
});

describe('Policy Service integration tests', () => {
  it('creates draft, publishes with PENDING outbox event, exposes public API, and withdraws atomically', async () => {
    // 1. Create draft policy
    const createRes = await fetch(`${baseUrl}/api/v1/admin/policies`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({
        code: testCode,
        title: 'Chính sách kiểm thử',
        draftContent: '# Nháp ban đầu\n\nNội dung bản nháp.',
      }),
    });
    const createBody = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.equal(createBody.success, true);
    assert.equal(createBody.data.code, testCode);
    assert.equal(createBody.data.isActive, false);
    createdPolicyId = createBody.data.id;

    // 2. Public endpoint should not see unpublished policy
    const publicBeforeRes = await fetch(`${baseUrl}/api/v1/policies/${testCode}`);
    assert.equal(publicBeforeRes.status, 404);

    // 3. Update draft
    const draftRes = await fetch(`${baseUrl}/api/v1/admin/policies/${testCode}/draft`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-token',
      },
      body: JSON.stringify({ draftContent: '# Chính sách chính thức\n\nNội dung đã duyệt.' }),
    });
    const draftBody = await draftRes.json();
    assert.equal(draftRes.status, 200);
    assert.equal(draftBody.data.draftContent, '# Chính sách chính thức\n\nNội dung đã duyệt.');

    // 4. Publish policy -> writes STORE_POLICY_PUBLISHED outbox event (PENDING)
    const pubRes = await fetch(`${baseUrl}/api/v1/admin/policies/${testCode}/publish`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
    });
    const pubBody = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.equal(pubBody.data.isActive, true);
    assert.equal(pubBody.data.draftContent, null);
    assert.ok(pubBody.data.publishedAt);

    const outboxAfterPublish = await prisma.outboxEvent.findMany({
      where: { aggregateType: 'STORE_POLICY', aggregateId: createdPolicyId },
      orderBy: { aggregateVersion: 'asc' },
    });
    assert.equal(outboxAfterPublish.length, 1);
    assert.equal(outboxAfterPublish[0].eventType, 'STORE_POLICY_PUBLISHED');
    assert.equal(outboxAfterPublish[0].status, 'PENDING');
    assert.deepEqual(outboxAfterPublish[0].payload, {
      schemaVersion: 1,
      policyId: createdPolicyId,
      code: testCode,
    });

    // 5. Public endpoint returns published policy
    const publicAfterRes = await fetch(`${baseUrl}/api/v1/policies/${testCode}`);
    const publicAfterBody = await publicAfterRes.json();
    assert.equal(publicAfterRes.status, 200);
    assert.equal(publicAfterBody.data.code, testCode);
    assert.equal(publicAfterBody.data.content, '# Chính sách chính thức\n\nNội dung đã duyệt.');

    // 6. Withdraw policy -> writes STORE_POLICY_WITHDRAWN outbox event with higher version
    const withdrawRes = await fetch(`${baseUrl}/api/v1/admin/policies/${testCode}/withdraw`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token' },
    });
    const withdrawBody = await withdrawRes.json();
    assert.equal(withdrawRes.status, 200);
    assert.equal(withdrawBody.data.isActive, false);

    const outboxAfterWithdraw = await prisma.outboxEvent.findMany({
      where: { aggregateType: 'STORE_POLICY', aggregateId: createdPolicyId },
      orderBy: { aggregateVersion: 'asc' },
    });
    assert.equal(outboxAfterWithdraw.length, 2);
    assert.equal(outboxAfterWithdraw[1].eventType, 'STORE_POLICY_WITHDRAWN');
    assert.equal(outboxAfterWithdraw[1].status, 'PENDING');
    assert.ok(outboxAfterWithdraw[1].aggregateVersion > outboxAfterWithdraw[0].aggregateVersion);

    // 7. Public endpoint returns 404 after withdrawal
    const publicAfterWithdrawRes = await fetch(`${baseUrl}/api/v1/policies/${testCode}`);
    assert.equal(publicAfterWithdrawRes.status, 404);
  });
});
