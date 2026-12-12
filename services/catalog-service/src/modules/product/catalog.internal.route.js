const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../../config/db');
const validate = require('../../middlewares/validate.middleware');
const { requireInternalKey } = require('../../middlewares/internal.middleware');
const { findNewsletterProducts, newsletterMonth } = require('./newsletter-products');
const { projectionSnapshot } = require('./projection-snapshot');

const router = Router();
router.use(requireInternalKey);

const projectionParams = z.object({
  kind: z.enum(['product', 'category', 'attribute-value']),
  id: z.string().min(1).max(128),
});
router.get('/chat/catalog-snapshot/:kind/:id', async (req, res) => {
  const params = projectionParams.safeParse(req.params);
  if (!params.success) return res.status(400).json({ success: false, message: 'Invalid projection aggregate' });
  const { kind, id } = params.data;
  res.json({ success: true, data: await projectionSnapshot(prisma, kind, id) });
});

router.get('/chat/catalog-snapshot', async (_req, res) => {
  const data = await prisma.$transaction(async tx => {
    const [categories, products, variantRows, types, values, productAssignments, variantAssignments] =
      await Promise.all([
        tx.category.findMany({ select: { id: true, name: true } }),
        tx.product.findMany({ select: {
          id: true, name: true, categoryId: true, isActive: true, description: true,
          widthCm: true, heightCm: true, depthCm: true,
        } }),
        tx.productVariant.findMany({ select: {
          id: true, productId: true, variantName: true, price: true,
          images: { orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }, { id: 'asc' }],
            take: 1, select: { imageUrl: true } },
        } }),
        tx.attributeType.findMany({ select: { id: true, code: true, displayName: true, scope: true, cardinality: true } }),
        tx.attributeValue.findMany({ select: {
          id: true, attributeTypeId: true, code: true, displayName: true, scope: true,
          cardinality: true, aliases: true, isActive: true, domainEntityId: true, domainKgVersion: true,
        } }),
        tx.productAttributeAssignment.findMany({ select: {
          productId: true, attributeTypeId: true, attributeValueId: true, scope: true, cardinality: true,
        } }),
        tx.variantAttributeAssignment.findMany({ select: {
          variantId: true, attributeTypeId: true, attributeValueId: true, scope: true, cardinality: true,
        } }),
      ]);
    return {
      categories, products, types, values,
      variants: variantRows.map(({ images, ...variant }) => ({ ...variant, imageUrl: images[0]?.imageUrl ?? null })),
      product_assignments: productAssignments.map(({ productId, ...row }) => ({ ownerId: productId, ...row })),
      variant_assignments: variantAssignments.map(({ variantId, ...row }) => ({ ownerId: variantId, ...row })),
    };
  }, { isolationLevel: 'RepeatableRead' });
  res.json({ success: true, data });
});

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
