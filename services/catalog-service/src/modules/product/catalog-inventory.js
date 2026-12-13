const logger = require('../../config/logger');
const { serviceRequest } = require('../../clients/service-client');
const { allocateProductVersion } = require('./product-outbox');

const EVENT = 'INVENTORY_SYNC_REQUESTED';
const orderUrl = () => process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006';

async function queueInitialStock(tx, variantId, quantity) {
  if (quantity === undefined) return;
  const aggregateId = 'inventory:' + variantId;
  const aggregateVersion = await allocateProductVersion(tx, aggregateId);
  await tx.outboxEvent.create({
    data: {
      aggregateType: 'PRODUCT', aggregateId, aggregateVersion, eventType: EVENT,
      payload: { schemaVersion: 1, variantId, quantity },
    },
  });
}

async function withStock(products, { required = false } = {}) {
  const variantIds = [...new Set(products.flatMap(product => product.variants.map(variant => variant.id)))];
  const stock = new Map();
  try {
    for (let offset = 0; offset < variantIds.length; offset += 100) {
      const rows = await serviceRequest(orderUrl(), '/internal/inventory/lookup', {
        method: 'POST', body: { variantIds: variantIds.slice(offset, offset + 100) },
      });
      for (const row of rows) stock.set(row.variantId, row.quantity);
    }
  } catch (error) {
    if (required) throw error;
    logger.warn('Catalog inventory read unavailable');
  }
  return products.map(product => ({
    ...product,
    variants: product.variants.map(variant => ({ ...variant, stockQuantity: stock.get(variant.id) ?? null })),
  }));
}

module.exports = { queueInitialStock, withStock };
