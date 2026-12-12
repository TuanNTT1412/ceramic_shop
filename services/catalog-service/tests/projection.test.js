const { EventEmitter } = require('node:events');
const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const amqp = require('amqplib');
const { openPublisher, publishNext } = require('../../../infra/projection-publisher');
const { projectionSnapshot } = require('../src/modules/product/projection-snapshot');

const options = {
  queue: 'product', source: 'catalog', aggregateType: 'PRODUCT', eventTypes: ['PRODUCT_CHANGED'],
};
const event = {
  id: 'fixture', aggregateType: 'PRODUCT', aggregateId: 'product', aggregateVersion: 9007199254740993n,
  eventType: 'PRODUCT_CHANGED', payload: { schemaVersion: 1, productId: 'product' },
};

test('publishNext preserves bigint identity and only marks after a routed confirm', async () => {
  const marks = [];
  const tx = {
    $queryRaw: async query => {
      assert.match(query, /"status" = 'PENDING'/);
      assert.match(query, /FOR UPDATE SKIP LOCKED/);
      assert.match(query, /PRODUCT_CHANGED/);
      assert.doesNotMatch(query, /INVENTORY_SYNC_REQUESTED|PROCESSED/);
      return [event];
    },
    outboxEvent: { update: async row => marks.push(row) },
  };
  const prisma = { $transaction: callback => callback(tx) };
  const sql = (parts, ...parameters) => String.raw({ raw: parts }, ...parameters);
  const deliver = callback => publishNext(prisma, sql, values => values.join(','), options, callback);
  const attempts = [];
  await assert.rejects(deliver(async (_queue, row) => {
    attempts.push(row);
    throw new Error('broker unavailable');
  }), /broker unavailable/);
  assert.deepEqual(marks, []);
  assert.equal(await deliver(async (queue, row) => {
    assert.equal(queue, 'product');
    assert.equal(row.aggregateVersion, '9007199254740993');
    assert.equal(row.eventId, 'catalog:fixture');
    assert.deepEqual(row, attempts[0]);
    assert.deepEqual(marks, []);
  }), true);
  assert.deepEqual(marks[0].where, { id: event.id });
  assert.ok(marks[0].data.publishedAt instanceof Date);
});

test('publisher rejects a mandatory return even when broker confirms', async () => {
  const channel = new EventEmitter();
  const connection = Object.assign(new EventEmitter(), {
    createConfirmChannel: async () => channel,
    connection: { stream: { destroy() {} } },
  });
  channel.sendToQueue = (_queue, _body, properties, callback) => {
    assert.equal(properties.persistent, true);
    assert.equal(properties.mandatory, true);
    channel.emit('return', { properties });
    callback(null);
  };
  const broker = await openPublisher({ connect: async () => connection }, 'amqp://fixture');
  await assert.rejects(broker.publish('missing', { eventId: 'catalog:fixture' }), /unroutable/);
});

test('Catalog takes coherent scoped snapshots and only confirms a known deletion', async () => {
  let version = 9007199254740993n;
  const tx = {
    outboxEvent: { aggregate: async ({ where }) => {
      assert.notEqual(where.aggregateId, 'value');
      assert.deepEqual(where.eventType.in, ['PRODUCT_CHANGED', 'PRODUCT_REMOVED']);
      return { _max: { aggregateVersion: version } };
    } },
    category: { findUnique: async () => null },
    attributeValue: { findUnique: async () => ({ id: 'value', attributeTypeId: 'type',
      attributeType: { id: 'type' } }) },
    product: { findUnique: async () => ({ id: 'product', category: { id: 'category' },
      attributeAssignments: [{ attributeValueId: 'value' }],
      variants: [{ id: 'variant', attributeAssignments: [] }],
    }) },
    attributeType: { findMany: async () => [{ id: 'type' }] },
  };
  tx.attributeValue.findMany = async () => [{ id: 'value', attributeTypeId: 'type' }];
  const prisma = { $transaction: (callback, transaction) => {
    assert.equal(transaction.isolationLevel, 'RepeatableRead');
    return callback(tx);
  } };
  const product = await projectionSnapshot(prisma, 'product', 'product');
  assert.equal(product.version, '9007199254740993');
  assert.deepEqual(product.catalog.product_assignments, [{ ownerId: 'product', attributeValueId: 'value' }]);
  assert.deepEqual(product.catalog.variants, [{ id: 'variant' }]);
  assert.deepEqual((await projectionSnapshot(prisma, 'attribute-value', 'value')).catalog.types, [{ id: 'type' }]);
  assert.equal((await projectionSnapshot(prisma, 'category', 'category')).deleted, true);
  version = null;
  assert.equal((await projectionSnapshot(prisma, 'category', 'category')).deleted, false);
});

const testUrl = process.env.PROJECTION_TEST_RABBITMQ_URL;
test('RabbitMQ confirms a routed persistent publish and refuses unroutable and disconnected sends',
  { skip: !testUrl }, async () => {
    const url = new URL(testUrl);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
    assert.equal(decodeURIComponent(url.pathname), '/ceramic_projection_test');
    const queue = 'ceramic.test.' + randomUUID();
    const broker = await openPublisher(amqp, testUrl);
    const connection = await amqp.connect(testUrl);
    try {
      await assert.rejects(broker.publish(queue, { eventId: 'catalog:fixture' }), /unroutable/);
      const channel = await connection.createChannel();
      await channel.assertQueue(queue, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
      await broker.publish(queue, { eventId: 'catalog:fixture' });
      const message = await channel.get(queue, { noAck: true });
      assert.equal(message.properties.deliveryMode, 2);
      assert.equal(message.properties.messageId, 'catalog:fixture');
      broker.close();
      await assert.rejects(broker.publish(queue, { eventId: 'catalog:fixture' }));
      await channel.deleteQueue(queue);
    } finally {
      broker.close();
      await connection.close();
    }
  });
