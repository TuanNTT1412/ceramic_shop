const { z } = require('zod');
const prisma = require('../../config/db');

const quantity = z.number().int().min(0).max(2_147_483_647);
const catalogVersion = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => {
  try { return BigInt(value) <= 9_223_372_036_854_775_807n; } catch { return false; }
});

async function initializeStock(variantId, input) {
  await prisma.$executeRaw`
    INSERT INTO "InventoryStock" ("variantId", "quantity", "catalogVersion")
    VALUES (${variantId}, ${input.quantity}::integer, ${BigInt(input.catalogVersion)})
    ON CONFLICT ("variantId") DO NOTHING
  `;
}

module.exports = { quantity, catalogVersion, initializeStock };
