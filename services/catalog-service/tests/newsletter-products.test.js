const { test } = require('node:test');
const assert = require('node:assert/strict');
const prisma = require('../src/config/db');
const { getProductsForAdmin } = require('../src/modules/product/product.service');
const { findNewsletterProducts, newsletterMonth } = require('../src/modules/product/newsletter-products');

test('Newsletter month uses the Vietnam calendar, including the end of the year', () => {
  const duringDecember = newsletterMonth(new Date('2026-12-31T16:59:59.999Z'));
  assert.equal(duringDecember.gte.toISOString(), '2026-11-30T17:00:00.000Z');
  assert.equal(duringDecember.lt.toISOString(), '2026-12-31T17:00:00.000Z');
  const duringJanuary = newsletterMonth(new Date('2026-12-31T17:00:00.000Z'));
  assert.equal(duringJanuary.gte.toISOString(), duringDecember.lt.toISOString());
  assert.equal(duringJanuary.lt.toISOString(), '2027-01-31T17:00:00.000Z');
});

test('Admin Newsletter listing filters by createdAt, active status, price and confirmed stock before pagination', async (t) => {
  const variant = (id) => ({ id, price: 450000, images: [] });
  const candidates = [
    { id: 'without-stock', variants: [variant('empty'), variant('untracked')] },
    { id: 'available', variants: [variant('in-stock'), variant('empty')] },
  ];
  const originalFindMany = prisma.product.findMany;
  const products = t.mock.fn(async () => candidates);
  prisma.product.findMany = products;
  t.after(() => { prisma.product.findMany = originalFindMany; });
  const inventory = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url.pathname, '/internal/inventory/lookup');
    assert.deepEqual(JSON.parse(options.body).variantIds, ['empty', 'untracked', 'in-stock']);
    return Response.json({ success: true, data: [
      { variantId: 'empty', quantity: 0 }, { variantId: 'in-stock', quantity: 3 },
    ] });
  });
  const page = await getProductsForAdmin({ newsletter: 'true', page: '1', limit: '1', search: 'cup' });
  assert.equal(page.total, 1);
  assert.equal(page.totalPages, 1);
  assert.equal(page.products[0].id, 'available');
  assert.deepEqual(page.products[0].variants, [{ ...variant('in-stock'), stockQuantity: 3 }]);
  const [query] = products.mock.calls[0].arguments;
  const [search, eligibility] = query.where.AND;
  assert.equal(search.OR[0].name.contains, 'cup');
  assert.equal(eligibility.isActive, true);
  assert.deepEqual(eligibility.createdAt, newsletterMonth());
  assert.equal(Object.hasOwn(eligibility, 'updatedAt'), false);
  assert.deepEqual(eligibility.variants, { some: { price: { gt: 0 } } });
  assert.deepEqual(query.select.variants.where, { price: { gt: 0 } });

  inventory.mock.mockImplementation(async () => { throw new Error('Inventory unavailable'); });
  await assert.rejects(findNewsletterProducts({ id: { in: ['available'] } }, newsletterMonth()), { status: 503 });
});
