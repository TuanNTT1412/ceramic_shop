const prisma = require('../../config/db');
const { withStock } = require('./catalog-inventory');

const vietnamOffset = 7 * 60 * 60 * 1000;

function newsletterMonth(now = new Date()) {
  // Vietnam uses UTC+7. Shift into local calendar time before computing boundaries.
  const local = new Date(now.getTime() + vietnamOffset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  return {
    gte: new Date(Date.UTC(year, month, 1) - vietnamOffset),
    lt: new Date(Date.UTC(year, month + 1, 1) - vietnamOffset),
  };
}

async function findNewsletterProducts(filters, createdAt) {
  const candidates = await prisma.product.findMany({
    where: { AND: [filters, { isActive: true, createdAt, variants: { some: { price: { gt: 0 } } } }] },
    select: {
      id: true, name: true,
      variants: {
        where: { price: { gt: 0 } },
        select: {
          id: true, price: true,
          images: {
            orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }],
            take: 1,
            select: { imageUrl: true },
          },
        },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const products = await withStock(candidates, { required: true });
  return products
    .map(product => ({
      ...product,
      variants: product.variants.filter(variant =>
        Number.isInteger(variant.stockQuantity) && variant.stockQuantity > 0),
    }))
    .filter(product => product.variants.length > 0);
}

module.exports = { findNewsletterProducts, newsletterMonth };
