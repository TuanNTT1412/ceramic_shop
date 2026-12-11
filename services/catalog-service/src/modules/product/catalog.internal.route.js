const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../../config/db');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { findNewsletterProducts, newsletterMonth } = require('./newsletter-products');

const router = Router();
router.use(requireInternalKey);

router.post('/variants/lookup', validate(z.object({
  variantIds: z.array(z.string().min(1)).max(100),
})), async (req, res) => {
  const data = await prisma.productVariant.findMany({
    where: { id: { in: req.body.variantIds } },
    include: { product: true, images: { orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }] } },
  });
  res.json({ success: true, data });
});

router.post('/products/batch', validate(z.object({
  productIds: z.array(z.string().min(1)).min(1).max(100),
  newsletter: z.boolean().optional(),
})), async (req, res) => {
  if (req.body.newsletter) {
    const month = newsletterMonth();
    const data = await findNewsletterProducts({ id: { in: req.body.productIds } }, month);
    return res.json({ success: true, data, periodEndsAt: month.lt });
  }
  const data = await prisma.product.findMany({
    where: { id: { in: req.body.productIds } },
    select: {
      id: true,
      name: true,
      variants: {
        select: {
          price: true,
          images: {
            orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }],
            take: 1,
            select: { imageUrl: true },
          },
        },
      },
    },
  });
  res.json({ success: true, data });
});

router.get('/stats', async (_req, res) => {
  const [totalProducts, activeProducts, totalCategories, totalVariants, topCategory] = await Promise.all([
    prisma.product.count(), prisma.product.count({ where: { isActive: true } }), prisma.category.count(),
    prisma.productVariant.count(),
    prisma.category.findFirst({ orderBy: [{ products: { _count: 'desc' } }, { id: 'asc' }], select: { name: true } }),
  ]);
  res.json({ success: true, data: {
    totalProducts, activeProducts, totalCategories, totalVariants, topCategoryName: topCategory?.name ?? null,
  } });
});

module.exports = router;
