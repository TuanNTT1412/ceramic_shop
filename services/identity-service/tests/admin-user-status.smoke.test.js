const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'admin-user-status-test';
process.env.INTERNAL_SERVICE_KEY = 'admin-user-internal-test';
const databaseModule = require.resolve('../src/config/db');
const users = new Map([
  ['admin', { id: 'admin', isActive: true, emailVerified: true, role: 'ADMIN', sessionVersion: 0 }],
  ['staff', { id: 'staff', isActive: true, emailVerified: true, role: 'STAFF', sessionVersion: 0 }],
  ['member', { id: 'member', isActive: true, emailVerified: true, role: 'CUSTOMER', sessionVersion: 0 }],
]);
const user = {
  findUnique: async ({ where }) => users.get(where.id) ?? null,
  update: async ({ where, data }) => {
    const target = users.get(where.id);
    assert.equal(where.role, target.role);
    assert.equal(where.isActive, target.isActive);
    const { sessionVersion, ...changes } = data;
    assert.equal(sessionVersion.increment, 1);
    Object.assign(target, changes);
    target.sessionVersion++;
    return target;
  },
};
const prisma = { user };
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const app = require('../src/app');

test('only admins can lock and unlock eligible accounts, revoking their old sessions', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const token = (userId) => jwt.sign({ userId, role: users.get(userId).role, version: users.get(userId).sessionVersion },
    process.env.JWT_ACCESS_SECRET);
  const patchStatus = (actor, target, isActive) => fetch(`${base}/api/v1/users/admin/${target}/status`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token(actor)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ isActive }),
  });
  const originalMemberToken = token('member');
  assert.equal((await patchStatus('staff', 'member', false)).status, 403);
  assert.equal((await patchStatus('admin', 'member', 'false')).status, 400);
  assert.equal((await patchStatus('admin', 'admin', false)).status, 400);
  assert.equal((await patchStatus('admin', 'member', false)).status, 200);
  assert.equal(users.get('member').isActive, false);
  assert.equal((await patchStatus('admin', 'member', true)).status, 200);
  assert.equal(users.get('member').isActive, true);
  const oldSession = await fetch(base + '/internal/auth/verify', {
    method: 'POST',
    headers: { authorization: `Bearer ${originalMemberToken}`, 'x-internal-service-key': process.env.INTERNAL_SERVICE_KEY },
  });
  assert.equal(oldSession.status, 401);
  assert.equal(users.get('member').sessionVersion, 2);
  t.mock.method(user, 'update', async () => { throw Object.assign(new Error('conflict'), { code: 'P2025' }); });
  assert.equal((await patchStatus('admin', 'member', false)).status, 409);
  assert.equal(users.get('member').isActive, true);
  assert.equal(users.get('member').role, 'CUSTOMER');
});
