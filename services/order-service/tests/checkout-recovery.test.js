const assert = require('node:assert/strict');
const { test } = require('node:test');

const orderDb = {};
const cartDb = {};
for (const [path, database] of [
  ['../src/config/db', orderDb],
  ['../../cart-service/src/config/db', cartDb],
]) {
  const id = require.resolve(path);
  require.cache[id] = { id, loaded: true, exports: database };
}

const cart = require('../../cart-service/src/modules/cart/checkout-claim.service');
const { createOrder } = require('../src/modules/order/order.service');
const { getCheckoutOutcome, recoverStaleCheckoutClaims } = require('../src/modules/order/order-checkout');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function mockLock() {
  let holder;
  return {
    async acquire(owner, wait) {
      if (holder?.owner === owner) return true;
      while (holder) {
        if (!wait) return false;
        await holder.done.promise;
      }
      holder = { owner, done: deferred() };
      return true;
    },
    release(owner) {
      if (holder?.owner !== owner) return;
      const { done } = holder;
      holder = undefined;
      done.resolve();
    },
  };
}

const customerId = 'fixture-customer';
const input = { paymentMethod: 'COD', deliveryType: 'PICKUP', cartItemIds: ['item-1'] };

function fixture(t) {
  const orderLock = mockLock();
  const cartLock = mockLock();
  const flags = {};
  const claims = new Map();
  const orders = new Map();
  let items = [{ id: 'item-1', cartId: 'cart-1', variantId: 'variant-1', quantity: 2, checkoutClaimId: null }];
  let stock = 5;
  let stockWrites = 0;
  let claimCount = 0;
  const findOrder = async ({ where }) => orders.get(where.checkoutClaimId) ?? null;
  orderDb.order = {
    findUnique: findOrder,
    update: async ({ where, data }) => Object.assign([...orders.values()].find(o => o.id === where.id), data),
  };
  orderDb.$transaction = async (fn, options) => {
    assert.equal(options.isolationLevel, 'ReadCommitted');
    const owner = {};
    let pendingOrder;
    let pendingStock = stock;
    let pendingWrites = 0;
    const tx = {
      $queryRaw: async (sql, key) => {
        assert.equal(key, 'checkout:' + customerId);
        const wait = !sql.join('').includes('pg_try_advisory');
        return [{ acquired: await orderLock.acquire(owner, wait) }];
      },
      order: {
        findUnique: async params => {
          const prior = await findOrder(params);
          pendingStock = stock;
          return prior;
        },
        create: async ({ data }) => {
          assert.ok(!orders.has(data.checkoutClaimId));
          pendingOrder = { ...data, id: 'order-' + (orders.size + 1), orderDetails: data.orderDetails.create };
          return pendingOrder;
        },
      },
      inventoryStock: {
        updateMany: async ({ where, data }) => {
          if (where.quantity.gte > pendingStock) return { count: 0 };
          pendingStock -= data.quantity.decrement;
          pendingWrites++;
          return { count: 1 };
        },
      },
    };
    try {
      const result = await fn(tx);
      if (pendingOrder) {
        orders.set(pendingOrder.checkoutClaimId, pendingOrder);
        stock = pendingStock;
        stockWrites += pendingWrites;
        if (flags.loseOrderCommit) throw new Error('Connection lost after commit');
      }
      return result;
    } finally {
      orderLock.release(owner);
    }
  };
  const claimModel = {
    findUnique: async ({ where, include }) => {
      const unique = where.cartId_requestId;
      const claim = unique ? [...claims.values()].find(row => row.requestId === unique.requestId) : claims.get(where.id);
      return claim ? { ...claim, ...(include && { cart: { userId: customerId } }) } : null;
    },
    create: async ({ data }) => {
      const claim = { ...data, id: 'claim-' + ++claimCount, status: 'OPEN', orderId: null, createdAt: new Date() };
      claims.set(claim.id, claim);
      return claim;
    },
    update: async ({ where, data }) => Object.assign(claims.get(where.id), data),
    findMany: async ({ where, take }) => [...claims.values()]
      .filter(row => row.status === where.status && row.createdAt <= where.createdAt.lte && row.id > (where.id?.gt ?? ''))
      .slice(0, take).map(({ id }) => ({ id, cart: { userId: customerId } })),
  };
  cartDb.checkoutClaim = claimModel;
  cartDb.$transaction = async fn => {
    const owner = {};
    try {
      return await fn({
        $queryRaw: async (_sql, userId) => {
          assert.equal(userId, customerId);
          flags.onCartLock?.();
          await cartLock.acquire(owner, true);
          return [{ id: 'cart-1' }];
        },
        checkoutClaim: claimModel,
        cartItem: {
          findMany: async ({ where }) => items.filter(item => !where.id || where.id.in.includes(item.id)),
          updateMany: async ({ where, data }) => items
            .filter(item => where.id ? where.id.in.includes(item.id) : item.checkoutClaimId === where.checkoutClaimId)
            .forEach(item => Object.assign(item, data)),
          deleteMany: async ({ where }) => { items = items.filter(item => item.checkoutClaimId !== where.checkoutClaimId); },
        },
      });
    } finally {
      cartLock.release(owner);
    }
  };

  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = url.pathname;
    const body = options.body && JSON.parse(options.body);
    const claimPath = path.match(/^\/internal\/checkout\/claims\/([^/]+)\/(commit|release)$/);
    const outcomePath = path.match(/^\/internal\/orders\/checkout-claims\/([^/]+)\/outcome$/);
    const ok = data => Response.json({ success: true, data });
    try {
      if (path === '/internal/checkout/claims') {
        const claim = await cart.createClaim(body);
        if (flags.loseClaimResponse) throw new Error('Connection lost after Cart reserved items');
        return ok(claim);
      }
      if (path === '/internal/checkout/claims/stale') {
        return ok(await cart.listStaleClaims(url.searchParams.get('afterId')));
      }
      if (claimPath) {
        return ok(await cart.resolveClaim(claimPath[1], claimPath[2] === 'commit' ? 'COMMITTED' : 'RELEASED', body));
      }
      if (outcomePath) {
        if (flags.outcomeUnavailable) throw new Error('Order unavailable');
        const result = await getCheckoutOutcome(outcomePath[1], url.searchParams.get('customerId'));
        await flags.afterOutcome?.(result);
        return ok(result);
      }
      if (path === '/internal/variants/lookup') {
        await flags.catalogWait?.();
        return ok(flags.hideVariant ? [] : [{ id: 'variant-1', productId: 'product-1',
          variantName: 'Fixture', price: 10, product: { name: 'Fixture', isActive: true } }]);
      }
      if (path === '/internal/users/' + customerId) return ok(null);
    } catch (error) {
      if (error.status) return Response.json({ success: false, code: error.appCode, message: error.message }, { status: error.status });
      throw error;
    }
    assert.fail('Unexpected outbound request ' + path);
  });

  const firstClaim = () => claims.get('claim-1');
  return {
    flags, claims, orders, firstClaim,
    snapshot: () => ({ stock, stockWrites, items: items.map(item => ({ ...item })) }),
    place: (requestId = 'request-1') => createOrder(customerId, input, { requestId }),
    ageClaim: () => { firstClaim().createdAt = new Date(0); },
  };
}

test('failure before order creation releases the claim and allows a fresh checkout', async t => {
  const f = fixture(t);
  f.flags.hideVariant = true;
  await assert.rejects(f.place(), { status: 400 });
  assert.equal(f.firstClaim().status, 'RELEASED');
  assert.equal(f.snapshot().items[0].checkoutClaimId, null);
  assert.equal(f.orders.size, 0);
  assert.equal(f.snapshot().stockWrites, 0);
  f.flags.hideVariant = false;
  await f.place('request-2');
  assert.equal(f.orders.size, 1);
  assert.equal(f.snapshot().stock, 3);
});

test('lost Cart response leaves a claim recoverable, including an unavailable Order check', async t => {
  const f = fixture(t);
  f.flags.loseClaimResponse = true;
  await assert.rejects(f.place(), { status: 503 });
  await recoverStaleCheckoutClaims();
  assert.equal(f.firstClaim().status, 'OPEN');
  f.ageClaim();
  f.flags.outcomeUnavailable = true;
  await recoverStaleCheckoutClaims();
  assert.equal(f.firstClaim().status, 'OPEN');
  assert.equal(f.snapshot().items[0].checkoutClaimId, 'claim-1');
  f.flags.outcomeUnavailable = false;
  await recoverStaleCheckoutClaims();
  assert.equal(f.firstClaim().status, 'RELEASED');
  assert.equal(f.snapshot().items[0].checkoutClaimId, null);
  assert.equal(f.snapshot().stockWrites, 0);
});

test('recovery leaves a checkout in progress alone and concurrent replays create one order', async t => {
  const f = fixture(t);
  const catalogReached = deferred();
  const proceed = deferred();
  f.flags.catalogWait = () => { catalogReached.resolve(); return proceed.promise; };
  const checkout = f.place();
  await catalogReached.promise;
  f.ageClaim();
  try {
    await recoverStaleCheckoutClaims();
    assert.equal(f.firstClaim().status, 'OPEN');
  } finally {
    proceed.resolve();
  }
  const [first, replay] = await Promise.all([checkout, f.place()]);
  assert.equal(replay.id, first.id);
  assert.equal(f.firstClaim().status, 'COMMITTED');
  assert.equal(f.orders.size, 1);
  assert.equal(f.snapshot().stockWrites, 1);
  assert.deepEqual(f.snapshot().items, []);
});

test('a checkout starting after the no-order snapshot must see Cart release before it can reuse the claim', async t => {
  const f = fixture(t);
  f.flags.loseClaimResponse = true;
  await assert.rejects(f.place(), { status: 503 });
  f.flags.loseClaimResponse = false;
  f.ageClaim();
  const checked = deferred();
  const proceed = deferred();
  f.flags.afterOutcome = async outcome => {
    assert.equal(outcome.state, 'NO_ORDER');
    checked.resolve();
    await proceed.promise;
  };
  const recovery = recoverStaleCheckoutClaims();
  await checked.promise;
  const cartReached = deferred();
  f.flags.onCartLock = () => cartReached.resolve();
  const replay = assert.rejects(f.place(), { status: 409, appCode: 'CART_CLAIM_RESOLVED' });
  try {
    await cartReached.promise;
    assert.equal(f.orders.size, 0);
    assert.equal(f.firstClaim().status, 'OPEN');
  } finally {
    proceed.resolve();
  }
  await Promise.all([recovery, replay]);
  assert.equal(f.firstClaim().status, 'RELEASED');
  assert.equal(f.snapshot().stockWrites, 0);
  await f.place('request-2');
  assert.equal(f.orders.size, 1);
  assert.equal(f.snapshot().stockWrites, 1);
});

test('lost Order commit response finalizes an existing order without creating it or decrementing twice', async t => {
  const f = fixture(t);
  f.flags.loseOrderCommit = true;
  await assert.rejects(f.place(), /Connection lost after commit/);
  assert.equal(f.firstClaim().status, 'OPEN');
  const order = [...f.orders.values()][0];
  f.ageClaim();
  await recoverStaleCheckoutClaims();
  assert.equal(f.firstClaim().status, 'COMMITTED');
  assert.equal(f.firstClaim().orderId, order.id);
  assert.deepEqual(f.snapshot().items, []);
  assert.equal((await f.place()).id, order.id);
  assert.equal(f.orders.size, 1);
  assert.equal(f.snapshot().stockWrites, 1);
});
