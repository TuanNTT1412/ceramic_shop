const assert = require('node:assert/strict');
const { test } = require('node:test');

const currentUser = {
  id: 'fixture-user',
  email: 'customer@example.test',
  isActive: true,
  emailVerified: false,
  sessionVersion: 0,
};

const db = require.resolve('../src/config/db');
require.cache[db] = {
  id: db,
  filename: db,
  loaded: true,
  exports: {
    $transaction: (callback) => callback({
      $queryRaw: async () => [],
      user: { findUnique: async () => currentUser },
      accountActionToken: { findUnique: async () => null, upsert: async () => {} },
    }),
  },
};

const { issueAction, VERIFY_EMAIL, RESET_PASSWORD, CHANGE_PASSWORD } =
  require('../src/modules/auth/account-action.service');

test('Identity sends account action links directly via Resend', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.FRONTEND_URL = 'https://shop.example.test';
  process.env.RESEND_API_KEY = 're_identity_fixture';
  process.env.EMAIL_FROM = 'Shop <account@example.test>';
  const requests = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'fixture-message' }));

  for (const [purpose, pathname, emailVerified] of [
    [VERIFY_EMAIL, '/verify-email', false],
    [RESET_PASSWORD, '/reset-password', false],
    [CHANGE_PASSWORD, '/confirm-password-change', true],
  ]) {
    currentUser.emailVerified = emailVerified;
    assert.equal(await issueAction(currentUser, purpose), true);
    const [endpoint, request] = requests.mock.calls.at(-1).arguments;
    assert.equal(endpoint, 'https://api.resend.com/emails');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.Authorization, 'Bearer re_identity_fixture');
    const email = JSON.parse(request.body);
    assert.equal(email.from, 'Shop <account@example.test>');
    assert.equal(email.to, currentUser.email);
    const link = new URL(email.text.match(/https:\/\/[^\s]+/)[0]);
    assert.equal(link.origin, 'https://shop.example.test');
    assert.equal(link.pathname, pathname);
    assert.match(new URLSearchParams(link.hash.slice(1)).get('token'), /^[a-f0-9]{64}$/);
  }
  assert.equal(requests.mock.callCount(), 3);

  requests.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  await assert.rejects(issueAction(currentUser, RESET_PASSWORD), /HTTP 403/);
});
