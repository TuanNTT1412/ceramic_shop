if (require.main === module) require('dotenv').config({ quiet: true });
const { setTimeout: sleep } = require('node:timers/promises');
const { z } = require('zod');
const { queue, eventType } = require('../../../infra/inventory-queue');
const { brokerUrl, openPublisher } = require('../../../infra/projection-publisher');
const { quantity, catalogVersion, initializeStock } = require('./modules/order/inventory-initialization');

const RETRY_DELAYS_MS = [5_000, 30_000, 120_000];
const RETRY_HEADER = 'inventory-retry';
const quorum = { 'x-queue-type': 'quorum' };
const deadLetter = {
  ...quorum,
  'x-overflow': 'reject-publish',
  'x-dead-letter-strategy': 'at-least-once',
  'x-dead-letter-exchange': '',
};
const queueOptions = args => ({ durable: true, arguments: args });
const retryQueue = attempt => queue + '.retry.' + attempt;
const dlq = queue + '.dlq';

const eventSchema = z.strictObject({
  schemaVersion: z.literal(1),
  source: z.literal('catalog'),
  eventType: z.literal(eventType),
  eventId: z.string().regex(/^catalog:[\w-]{1,128}$/),
  aggregateType: z.literal('PRODUCT'),
  aggregateId: z.string(),
  aggregateVersion: catalogVersion,
  payload: z.strictObject({
    schemaVersion: z.literal(1),
    variantId: z.string().min(1).max(128),
    quantity,
  }),
}).refine(event => event.aggregateId === 'inventory:' + event.payload.variantId);

async function declareQueues(channel) {
  await channel.assertQueue(dlq, queueOptions(quorum));
  await channel.assertQueue(queue, queueOptions({
    ...deadLetter,
    'x-dead-letter-routing-key': dlq,
    'x-delivery-limit': 20,
    'x-single-active-consumer': true,
  }));
  for (const [index, delay] of RETRY_DELAYS_MS.entries()) {
    await channel.assertQueue(retryQueue(index + 1), queueOptions({
      ...deadLetter,
      'x-dead-letter-routing-key': queue,
      'x-message-ttl': delay,
    }));
  }
}

function decodeMessage(body) {
  try {
    const result = eventSchema.safeParse(JSON.parse(body.toString('utf8')));
    return result.success ? result.data : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

async function handleDelivery(broker, message, initialize = initializeStock) {
  const event = decodeMessage(message.content);
  const attempt = message.properties.headers?.[RETRY_HEADER] ?? 0;
  const validAttempt = Number.isInteger(attempt) && attempt >= 0 && attempt <= RETRY_DELAYS_MS.length;
  let destination = dlq;
  let reason = event && validAttempt ? null : 'invalid_message';
  let nextAttempt = validAttempt ? attempt : 0;
  if (!reason) {
    try {
      const { variantId, quantity: initialQuantity } = event.payload;
      await initialize(variantId, { quantity: initialQuantity, catalogVersion: event.aggregateVersion });
    } catch {
      reason = 'stock_initialization_failed';
      if (attempt < RETRY_DELAYS_MS.length) destination = retryQueue(++nextAttempt);
    }
    if (!reason) {
      broker.channel.ack(message);
      return;
    }
  }
  // Relay the raw body so malformed deliveries can be inspected in the DLQ.
  // A failed confirm leaves the original unacked on the current connection.
  await broker.publishMessage(destination, message.content, {
    messageId: event?.eventId,
    headers: { [RETRY_HEADER]: nextAttempt, 'inventory-error': reason },
  });
  broker.channel.ack(message);
  console.warn('Inventory delivery moved to %s (%s), event=%s', destination, reason, event?.eventId ?? 'unvalidated');
}

async function runConsumer(amqp, { declareOnly = false } = {}) {
  const url = brokerUrl('INVENTORY_RABBITMQ_URL');
  let stopped = false;
  let broker;
  let delay = 1_000;
  const stop = () => {
    stopped = true;
    broker?.close();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    while (!stopped) {
      let processing;
      try {
        broker = await openPublisher(amqp, url);
        if (stopped) break;
        await declareQueues(broker.channel);
        if (declareOnly) return;
        await broker.channel.prefetch(1);
        const active = broker;
        await active.channel.consume(queue, message => {
          if (!message) {
            active.close();
            return;
          }
          processing = handleDelivery(active, message).catch(() => active.close());
        }, { noAck: false });
        console.log('Order inventory consumer ready');
        delay = 1_000;
        await active.closed;
      } catch (error) {
        if (declareOnly) throw error;
      } finally {
        broker?.close();
        await processing;
        broker = undefined;
      }
      if (!stopped) {
        console.warn('Order inventory consumer lost its connection; will retry');
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
    }
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

if (require.main === module) {
  const amqp = require('amqplib');
  const prisma = require('./config/db');
  runConsumer(amqp, { declareOnly: process.argv.includes('--declare-only') }).catch(() => {
    console.error('Order inventory consumer could not start. Check configuration and queues.');
    process.exitCode = 1;
  }).finally(() => prisma.$disconnect());
}

module.exports = { declareQueues, handleDelivery };
