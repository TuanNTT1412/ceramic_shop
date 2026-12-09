const { serviceRequest } = require('./service-client');

async function getVariants(ids) {
  const stockUrl = process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006';
  const catalogUrl = process.env.CATALOG_SERVICE_URL || 'http://127.0.0.1:5002';
  const variantIds = [...new Set(ids)];
  const result = new Map();
  for (let offset = 0; offset < variantIds.length; offset += 100) {
    const body = { variantIds: variantIds.slice(offset, offset + 100) };
    const [variants, rows] = await Promise.all([
      serviceRequest(catalogUrl, '/internal/variants/lookup', { method: 'POST', body }),
      serviceRequest(stockUrl, '/internal/inventory/lookup', { method: 'POST', body }),
    ]);
    const stock = new Map(rows.map(row => [row.variantId, row.quantity]));
    for (const variant of variants) {
      result.set(variant.id, { ...variant, stockQuantity: stock.get(variant.id) ?? 0 });
    }
  }
  return result;
}

module.exports = { getVariants };
