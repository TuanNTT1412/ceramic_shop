const { once } = require('node:events');
const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.INTERNAL_SERVICE_KEY = 'order-contract-test';
const unexpectedQuery = () => { throw new Error('Unexpected database query'); };
const prisma = {
  $transaction: unexpectedQuery,
  order: { findUnique: unexpectedQuery, findMany: unexpectedQuery, findFirst: unexpectedQuery },
  orderDetail: { findFirst: unexpectedQuery },
};
const databaseModule = require.resolve('../src/config/db');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: prisma };
const app = require('../src/app');
const { processExpiredOrders } = require('../src/modules/order/order-expiration.service');
const { syncOrderPayment } = require('../src/modules/order/order-payment');

const created = new Date('2024-12-09T09:00:00.500Z');
const deadline = new Date('2024-12-09T09:30:00.500Z');
const payment = {
  paymentStatus: 'PAID',
  transactionReference: 'VNPAY01',
  paidAt: '2024-12-09T09:00:00.000Z',
  attemptCreatedAt: '2024-12-09T09:00:00.600Z',
  attemptExpiresAt: deadline.toISOString(),
};

function mockOrder(t) {
  const order = {
    id: 'order-1', customerId: 'customer-1', totalAmount: 300000, orderStatus: 'PENDING',
    paymentMethod: 'VNPAY', paymentStatus: 'UNPAID', paymentExpiresAt: deadline, createdAt: created,
    paidAt: null, paidTransactionId: null, paymentRequiresReview: false,
  };
  let restored = 0;
  let pending = Promise.resolve();
  const orderModel = {
    findUnique: async ({ where }) => where.id === order.id ? { ...order } : null,
    update: async ({ data }) => ({ ...Object.assign(order, data) }),
  };
  const tx = {
    $queryRaw: async () => [],
    order: orderModel,
    orderDetail: { findMany: async () => [{ variantId: 'variant-1', quantity: 2 }] },
    inventoryStock: { update: async ({ data }) => {
      assert.equal(data.stockVersion.increment, 1);
      restored += data.quantity.increment;
    } },
  };
  t.mock.method(prisma.order, 'findUnique', orderModel.findUnique);
  t.mock.method(prisma.order, 'findMany', async () => [{ id: order.id, paymentExpiresAt: deadline }]);
  t.mock.method(prisma, '$transaction', run => {
    const operation = pending.then(() => run(tx));
    pending = operation.catch(() => {});
    return operation;
  });
  return { order, restored: () => restored };
}

async function serve(t) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return (path, { body, auth = true } = {}) => fetch(base + '/internal' + path, {
    method: body === undefined ? 'GET' : 'PATCH',
    headers: {
      ...(auth && { 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: JSON.stringify(body),
  });
}

test('Payment contract accepts a timely capture and an identical replay; conflicts preserve the original payment', async t => {
  const { order } = mockOrder(t);
  const request = await serve(t);
  const context = '/orders/order-1/payment-context';
  const status = '/orders/order-1/payment-status';
  assert.equal((await request(context, { auth: false })).status, 401);
  assert.equal((await request('/orders/missing/payment-context')).status, 404);
  const unpaid = (await (await request(context)).json()).data;
  assert.equal(unpaid.customerId, order.customerId);
  assert.equal(unpaid.paymentExpiresAt, deadline.toISOString());
  assert.equal(unpaid.totalAmount, order.totalAmount);
  assert.equal((await request(status, { body: { ...payment, paymentStatus: 'UNPAID' } })).status, 400);
  assert.equal((await request(status, { body: payment })).status, 200);
  assert.equal((await request(status, { body: payment })).status, 200);
  assert.equal(order.paymentStatus, 'PAID');
  assert.equal(order.paidTransactionId, payment.transactionReference);
  const conflict = await request(status, { body: { ...payment, transactionReference: 'OTHER01' } });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).data.requiresReview, true);
  assert.equal(order.paidTransactionId, payment.transactionReference);
});

test('checkout outcome lookup requires an internal key and a customer', async t => {
  const request = await serve(t);
  const path = '/orders/checkout-claims/claim-1/outcome';
  assert.equal((await request(path + '?customerId=customer-1', { auth: false })).status, 401);
  assert.equal((await request(path)).status, 400);
});

test('Payment contract rejects late captures and captures for canceled orders without reopening them', async t => {
  const { order } = mockOrder(t);
  const request = await serve(t);
  const status = '/orders/order-1/payment-status';
  const shorterAttempt = { ...payment, paidAt: '2024-12-09T09:20:00.000Z', attemptExpiresAt: '2024-12-09T09:10:00.000Z' };
  assert.equal((await request(status, { body: shorterAttempt })).status, 409);
  assert.equal((await request(status, { body: { ...payment, paidAt: '2024-12-09T09:31:00.000Z',
    attemptExpiresAt: '2024-12-09T09:32:00.000Z' } })).status, 409);
  order.orderStatus = 'CANCELED';
  assert.equal((await request(status, { body: payment })).status, 409);
  assert.equal(order.orderStatus, 'CANCELED');
  assert.equal(order.paymentStatus, 'UNPAID');
});

function attempt(overrides = {}) {
  return {
    orderId: 'order-1', customerId: 'customer-1', provider: 'VNPAY', reference: payment.transactionReference,
    amount: 300000, status: 'SUCCEEDED', providerPaidAt: payment.paidAt, orderSyncedAt: null,
    providerResponseCode: '00', providerTransactionStatus: '00',
    createdAt: payment.attemptCreatedAt, expiresAt: payment.attemptExpiresAt,
    ...overrides,
  };
}

test('Expiry fails closed on Payment errors, malformed responses and pending or ambiguous attempts', async t => {
  const { order, restored } = mockOrder(t);
  const responses = [
    new Error('Payment network unavailable'),
    new Response('unavailable', { status: 503 }),
    Response.json({ success: true, data: null }),
    Response.json({ success: true, data: [attempt({ customerId: 'another-customer' })] }),
    Response.json({ success: true, data: [attempt({ status: 'PENDING_CONFIRMATION', providerPaidAt: null })] }),
    Response.json({ success: true, data: [attempt({ status: 'FAILED', providerResponseCode: '07',
      providerTransactionStatus: '02', providerPaidAt: null })] }),
  ];
  t.mock.method(globalThis, 'fetch', async () => {
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  });
  for (const outcome of ['failed', 'failed', 'failed', 'failed', 'skipped', 'skipped']) {
    assert.equal((await processExpiredOrders())[outcome], 1);
    assert.equal(order.orderStatus, 'PENDING');
  }
  assert.equal(restored(), 0);
});

test('Expiry recovers a successful IPN while a concurrent replay remains idempotent', async t => {
  const { order, restored } = mockOrder(t);
  let paymentRead;
  const reachedPayment = new Promise(resolve => { paymentRead = resolve; });
  let sendAttempts;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.pathname, '/internal/payments/orders/order-1');
    assert.equal(options.headers['X-Internal-Service-Key'], process.env.INTERNAL_SERVICE_KEY);
    return new Promise(resolve => { sendAttempts = resolve; paymentRead(); });
  });
  const expiry = processExpiredOrders();
  await reachedPayment;
  const replay = syncOrderPayment(order.id, payment);
  sendAttempts(Response.json({ success: true, data: [attempt()] }));
  assert.equal((await expiry).recovered, 1);
  assert.equal((await replay).conflict, false);
  assert.equal(order.paymentStatus, 'PAID');
  assert.equal(restored(), 0);
});

test('Concurrent expiry workers restore inventory once, and late evidence is flagged for review', async t => {
  const { order, restored } = mockOrder(t);
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    success: true,
    data: [attempt({ status: 'CANCELED', providerResponseCode: '24', providerTransactionStatus: '02', providerPaidAt: null })],
  }));
  const results = await Promise.all([processExpiredOrders(), processExpiredOrders()]);
  assert.equal(results.reduce((sum, row) => sum + row.canceled, 0), 1);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(order.orderStatus, 'CANCELED');
  assert.equal(restored(), 2);
  assert.equal((await syncOrderPayment(order.id, payment)).conflict, true);
  assert.equal(order.paymentRequiresReview, true);
  assert.equal(restored(), 2);
});

test('Return order endpoints enforce owner, status, window and product eligibility, and use Catalog via HTTP', async t => {
  const now = new Date();
  const old = new Date(now.getTime() - 8 * 86400000);
  const order = {
    id: 'order-1', orderCode: 'ORD-ONE', orderStatus: 'COMPLETED', customerId: 'customer-1',
    createdAt: old, completedAt: now, updatedAt: now, receiverPhone: 'private',
  };
  const detail = { id: 'detail-1', orderId: order.id, productId: 'product-1', variantId: 'variant-1',
    productName: 'Bình gốm cũ', classification: 'Màu xanh', unitPrice: 120000, quantity: 2, subTotal: 240000 };
  let returnable = true;
  let catalogAvailable = true;
  t.mock.method(prisma.order, 'findMany', async ({ where }) => {
    assert.equal(where.customerId, order.customerId);
    assert.equal(where.orderStatus, 'COMPLETED');
    assert.equal(where.OR[1].completedAt, null);
    return [{ ...order, orderDetails: [detail] }];
  });
  t.mock.method(prisma.orderDetail, 'findFirst', async ({ where }) =>
    where.order.customerId === order.customerId ? { ...detail, order: { ...order } } : null);
  t.mock.method(prisma.order, 'findFirst', async ({ where, select }) => {
    assert.equal(where.orderCode.mode, 'insensitive');
    if (where.orderCode.equals.toUpperCase() !== order.orderCode) return null;
    return { ...Object.fromEntries(Object.keys(select).filter(key => key in order).map(key => [key, order[key]])),
      orderDetails: [detail] };
  });
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.pathname !== '/internal/variants/lookup') return originalFetch(url, options);
    if (!catalogAvailable) throw new Error('Catalog unavailable');
    assert.deepEqual(JSON.parse(options.body), { variantIds: [detail.variantId] });
    return Response.json({
      success: true, data: [{ id: detail.variantId, product: { id: detail.productId, isReturnable: returnable,
        aiProductCode: 'B3' }, images: [{ imageUrl: 'image' }] }],
    });
  });
  const request = await serve(t);
  const eligible = '/orders/eligible-for-return?customerId=customer-1&windowDays=7';
  const context = '/orders/details/detail-1/return-context';
  const owner = context + '?customerId=customer-1&windowDays=7';
  assert.equal((await request(eligible, { auth: false })).status, 401);
  assert.equal((await request(context)).status, 400);
  assert.equal((await request(context + '?customerId=another')).status, 404);
  const list = (await (await request(eligible)).json()).data;
  assert.equal(list[0].orderDetails[0].subTotal, 240000);
  const snapshot = (await (await request(owner)).json()).data;
  assert.equal(snapshot.productName, detail.productName);
  assert.equal(snapshot.aiProductCode, 'B3');
  assert.equal(snapshot.productImage, 'image');
  assert.equal(snapshot.orderId, order.id);
  const lookup = (await (await request('/orders/by-code/ord-one')).json()).data;
  assert.equal(lookup.orderDetails[0].product.isReturnable, true);
  assert.equal(lookup.receiverPhone, undefined);
  assert.equal((await request('/orders/by-code/missing')).status, 404);
  order.orderStatus = 'SHIPPING';
  assert.equal((await request(owner)).status, 400);
  Object.assign(order, { orderStatus: 'COMPLETED', completedAt: old });
  assert.equal((await request(owner)).status, 400);
  assert.equal((await request(context + '?customerId=customer-1&windowDays=9')).status, 200);
  order.completedAt = null;
  assert.equal((await request(owner)).status, 200);
  returnable = false;
  assert.equal((await request(owner)).status, 400);
  assert.deepEqual((await (await request(eligible)).json()).data, []);
  catalogAvailable = false;
  assert.equal((await request(eligible)).status, 503);
});
