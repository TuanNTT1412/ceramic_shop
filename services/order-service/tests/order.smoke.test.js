const { once } = require('node:events');
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const prisma = require('../src/config/db');
const { updateOrderStatus } = require('../src/modules/order/order.service');

test('Order exposes health and requires authentication for both API prefixes', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await (await fetch(url + '/health')).json()).service, 'order-service');
  for (const prefix of ['/api/v1', '/api']) {
    assert.equal((await fetch(url + prefix + '/orders')).status, 401);
    assert.equal((await fetch(url + prefix + '/orders/admin/inventory/example')).status, 401);
  }
});

test('Order can approve COD independently and still rejects unpaid VNPay', async (t) => {
  let order = { id: 'order-id', orderStatus: 'PENDING', paymentMethod: 'COD', paymentStatus: 'UNPAID' };
  t.mock.method(prisma, '$transaction', async (run) => run({
    $queryRaw: async () => [],
    order: {
      findUnique: async () => order,
      update: async ({ data }) => {
        order = { ...order, ...data };
        return order;
      },
    },
  }));

  const approved = await updateOrderStatus(order.id, { orderStatus: 'PROCESSING' });
  assert.equal(approved.orderStatus, 'PROCESSING');

  order = { ...order, orderStatus: 'PENDING', paymentMethod: 'VNPAY', paymentStatus: 'UNPAID' };
  await assert.rejects(updateOrderStatus(order.id, { orderStatus: 'PROCESSING' }), {
    appCode: 'VNPAY_UNPAID',
  });
});
