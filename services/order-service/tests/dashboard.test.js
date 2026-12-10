const assert = require('node:assert/strict');
const { test } = require('node:test');

const databaseModule = require.resolve('../src/config/db');
const prisma = {
  inventoryStock: { count: async ({ where }) => {
    assert.deepEqual(where, { quantity: { lte: 5 } });
    return 7;
  } },
  order: {
    count: async () => 1,
    aggregate: async ({ where }) => {
      assert.ok(where.createdAt.gte instanceof Date);
      assert.deepEqual(where.OR, [{ orderStatus: 'COMPLETED' }, { paymentStatus: 'PAID' }]);
      return { _sum: { totalAmount: 300000 } };
    },
    findMany: async () => [],
  },
};
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const { getDashboardStats } = require('../src/modules/order/order.service');

for (const [refund, net] of [[120000, 180000], [350000, 0]]) {
  test(`dashboard returns user totals and applies refund ${refund} to weekly gross revenue`, async (t) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (url.pathname === '/internal/returns/stats') {
        assert.ok(Number.isFinite(Date.parse(url.searchParams.get('since'))));
        return Response.json({ data: { refundThisWeek: refund } });
      }
      if (url.pathname === '/internal/users/stats') {
        return Response.json({ data: { totalUsers: 5, totalCustomers: 3, totalStaff: 2 } });
      }
      if (url.pathname === '/internal/stats') {
        return Response.json({ data: { totalProducts: 12, totalVariants: 16 } });
      }
      return Response.json({ data: {} });
    });

    const stats = await getDashboardStats();
    assert.equal(stats.totalUsers, 5);
    assert.equal(stats.totalCustomers, 3);
    assert.equal(stats.totalStaff, 2);
    assert.equal(stats.totalProducts, 12);
    assert.equal(stats.totalVariants, 16);
    assert.equal(stats.lowStockVariants, 7);
    assert.equal(stats.grossRevenueThisWeek, 300000);
    assert.equal(stats.refundThisWeek, refund);
    assert.equal(stats.revenueThisWeek, net);
  });
}
