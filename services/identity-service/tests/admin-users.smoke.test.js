const assert = require('node:assert/strict');
const { test } = require('node:test');

const databaseModule = require.resolve('../src/config/db');
const user = { id: 'user-1', addresses: [], _count: { addresses: 0 } };
const prisma = {
  user: {
    findMany: async ({ select }) => {
      assert.equal(select.orders, undefined);
      assert.deepEqual(select._count.select, { addresses: true });
      return [user, { ...user, id: 'user-2' }];
    },
    count: async () => 2,
  },
  $transaction: (queries) => Promise.all(queries),
};
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const { getUsersForAdmin } = require('../src/modules/user/user.service');

test('admin user rows preserve counts, spend and recent-order display fields', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.deepEqual(JSON.parse(options.body), { userIds: ['user-1', 'user-2'] });
    const data = url.pathname === '/internal/orders/users/batch-summary' ? [{
      userId: 'user-1', orderCount: 3, accumulatedSpend: 120000,
      recentOrder: { id: 'order-abc123', orderStatus: 'COMPLETED', totalAmount: 120000, spec: 'Men rạn' },
    }] : [{ userId: 'user-1', reviewCount: 1 }];
    return Response.json({ success: true, data });
  });

  const result = await getUsersForAdmin();
  assert.equal(calls.mock.callCount(), 2);
  assert.deepEqual(result.pagination, { page: 1, limit: 10, total: 2, totalPages: 1 });
  const [withOrders, withoutOrders] = result.users;
  assert.deepEqual(withOrders._count, { addresses: 0, orders: 3, reviews: 1 });
  assert.equal(withOrders.accumulatedSpend, 120000);
  assert.deepEqual(withOrders.recentOrder, {
    code: '#ORD-ABC123',
    status: 'Đã hoàn tất',
    productName: 'Tác phẩm gốm sứ nghệ thuật',
    spec: 'Men rạn',
    amount: 120000,
    image: '/images/hero-vase.jpg',
  });
  assert.deepEqual(withoutOrders._count, { addresses: 0, orders: 0, reviews: 0 });
  assert.equal(withoutOrders.recentOrder, null);
});

test('admin user lookup reports an unavailable dependency instead of zero statistics', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 500 }));
  await assert.rejects(getUsersForAdmin(), { status: 503, appCode: 'DEPENDENCY_UNAVAILABLE' });
});
