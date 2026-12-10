const { Prisma } = require('@prisma/client');
const prisma = require('../../config/db');
const { getVariants } = require('../../clients/order-dependencies');

async function getUserOrderSummaries(userIds) {
  const rows = await prisma.$queryRaw`
    WITH scoped AS (
      SELECT id, "customerId", "orderStatus", "totalAmount", "createdAt"
      FROM "Order"
      WHERE "customerId" IN (${Prisma.join(userIds)})
    ), totals AS (
      SELECT "customerId", COUNT(*) AS "orderCount",
        COALESCE(SUM("totalAmount") FILTER (WHERE "orderStatus" = 'COMPLETED'), 0) AS "accumulatedSpend"
      FROM scoped GROUP BY "customerId"
    ), latest AS (
      SELECT DISTINCT ON ("customerId") id, "customerId", "orderStatus", "totalAmount"
      FROM scoped ORDER BY "customerId", "createdAt" DESC, id DESC
    )
    SELECT latest.*, totals."orderCount", totals."accumulatedSpend",
      detail."variantId", detail."productName", detail.classification
    FROM latest JOIN totals USING ("customerId")
    LEFT JOIN LATERAL (
      SELECT "variantId", "productName", classification
      FROM "OrderDetail" WHERE "orderId" = latest.id
      ORDER BY id LIMIT 1
    ) detail ON true
  `;
  const variants = await getVariants(rows.map((row) => row.variantId).filter(Boolean));
  const variantsById = new Map(variants.map((variant) => [variant.id, variant]));

  return rows.map((row) => {
    const variant = variantsById.get(row.variantId);
    return {
      userId: row.customerId,
      orderCount: Number(row.orderCount),
      accumulatedSpend: Number(row.accumulatedSpend),
      recentOrder: {
        id: row.id,
        orderStatus: row.orderStatus,
        totalAmount: row.totalAmount,
        productName: variant?.product?.name || row.productName,
        spec: variant?.variantName || row.classification,
        image: variant?.images?.[0]?.imageUrl ?? null,
      },
    };
  });
}

module.exports = { getUserOrderSummaries };
