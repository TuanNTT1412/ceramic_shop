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
    findMany: async () => [
      { createdAt: new Date(), totalAmount: 250000, orderStatus: 'COMPLETED', paymentStatus: 'PAID' },
      { createdAt: new Date(), totalAmount: 100000, orderStatus: 'CANCELED', paymentStatus: 'UNPAID' },
    ],
    groupBy: async ({ by }) => {
      if (by[0] === 'orderStatus') {
        return [{ orderStatus: 'COMPLETED', _count: { _all: 1 } }, { orderStatus: 'CANCELED', _count: { _all: 1 } }];
      }
      return [{ paymentMethod: 'COD', _count: { _all: 1 }, _sum: { totalAmount: 250000 } }];
    },
  },
  orderDetail: {
    groupBy: async () => [
      { productId: 'p1', productName: 'Bình gốm Bát Tràng', _sum: { quantity: 2, subTotal: 250000 } },
    ],
  },
};
require.cache[databaseModule] = { id: databaseModule, loaded: true, exports: prisma };
const { getDashboardStats, getDashboardCharts } = require('../src/modules/order/order.service');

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

test('getDashboardCharts normalizes days and aggregates daily series, statuses, payments, and top products', async () => {
  const charts7 = await getDashboardCharts('invalid');
  assert.equal(charts7.days, 7);
  assert.equal(charts7.dailySeries.length, 7);
  assert.equal(charts7.dailySeries[6].orders, 1);
  assert.equal(charts7.dailySeries[6].revenue, 250000);
  assert.deepEqual(charts7.orderStatusBreakdown, [
    { status: 'COMPLETED', count: 1 },
    { status: 'CANCELED', count: 1 },
  ]);
  assert.deepEqual(charts7.paymentMethodBreakdown, [
    { method: 'COD', count: 1, amount: 250000 },
  ]);
  assert.deepEqual(charts7.topProducts, [
    { productId: 'p1', productName: 'Bình gốm Bát Tràng', quantity: 2, revenue: 250000 },
  ]);

  const charts30 = await getDashboardCharts('30');
  assert.equal(charts30.days, 30);
  assert.equal(charts30.dailySeries.length, 30);
});
