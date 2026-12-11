const { randomUUID } = require('node:crypto');
const prisma = require('../../config/db');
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

async function processInventorySync() {
  const token = randomUUID();
  const events = await prisma.$queryRaw`
    UPDATE "OutboxEvent"
    SET "status" = 'PROCESSING', "leaseUntil" = CURRENT_TIMESTAMP + INTERVAL '60 seconds',
        "lockToken" = ${token}, "attempts" = "attempts" + 1
    WHERE "id" = (
      SELECT "id" FROM "OutboxEvent"
      WHERE "eventType" = 'INVENTORY_SYNC_REQUESTED'
        AND (("status" = 'PENDING' AND "nextAttemptAt" <= CURRENT_TIMESTAMP)
          OR ("status" = 'PROCESSING' AND "leaseUntil" <= CURRENT_TIMESTAMP))
      ORDER BY "aggregateVersion" LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "aggregateVersion", "payload", "attempts"
  `;
  const event = events[0];
  if (!event) return false;

  const where = { id: event.id, lockToken: token };
  const { variantId, quantity } = event.payload;
  try {
    await serviceRequest(orderUrl(), '/internal/inventory/' + encodeURIComponent(variantId), {
      method: 'PUT', body: { quantity, catalogVersion: event.aggregateVersion.toString() },
    });
    await prisma.outboxEvent.updateMany({
      where, data: { status: 'PROCESSED', processedAt: new Date(), lockToken: null, leaseUntil: null },
    });
  } catch {
    const delay = Math.min(3_600_000, 5_000 * 2 ** Math.min(event.attempts, 10));
    await prisma.outboxEvent.updateMany({
      where, data: { status: 'PENDING', nextAttemptAt: new Date(Date.now() + delay), lockToken: null, leaseUntil: null },
    });
    logger.warn('Catalog inventory sync will retry for variant ' + variantId);
  }
  return true;
}

function startInventorySyncWorker() {
  let stopped = false;
  let timer;
  async function tick() {
    let delay = 5_000;
    try {
      if (await processInventorySync()) delay = 0;
    } catch {
      logger.error('Catalog inventory sync batch failed');
    } finally {
      if (!stopped) timer = setTimeout(tick, delay).unref();
    }
  }
  timer = setTimeout(tick, 0).unref();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { queueInitialStock, withStock, processInventorySync, startInventorySyncWorker };
