const assert = require('node:assert/strict');
const { test, mock } = require('node:test');
const { queue, eventType } = require('../../../infra/inventory-queue');
const { handleDelivery } = require('../src/inventory-consumer');

const event = {
  schemaVersion: 1, source: 'catalog', eventType, eventId: 'catalog:inventory-event',
  aggregateType: 'PRODUCT', aggregateId: 'inventory:variant', aggregateVersion: '9007199254740993',
  payload: { schemaVersion: 1, variantId: 'variant', quantity: 0 },
};
const delivery = (body = event, headers = {}) => ({
  content: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)),
  properties: { headers },
});
const broker = () => ({ channel: { ack: mock.fn() }, publishMessage: mock.fn() });

test('passes zero and exact catalog version to Order and acknowledges after persistence', async () => {
  const connection = broker();
  const message = delivery();
  const initialize = mock.fn(async () => assert.equal(connection.channel.ack.mock.callCount(), 0));
  await handleDelivery(connection, message, initialize);
  assert.deepEqual(initialize.mock.calls[0].arguments, ['variant', { quantity: 0, catalogVersion: '9007199254740993' }]);
  assert.deepEqual(connection.channel.ack.mock.calls[0].arguments, [message]);
  assert.equal(connection.publishMessage.mock.callCount(), 0);
});

test('retries a database failure and sends the last attempt to DLQ', async () => {
  for (const [attempt, queueSuffix, newAttempt] of [[0, '.retry.1', 1], [2, '.retry.3', 3], [3, '.dlq', 3]]) {
    const connection = broker();
    connection.publishMessage.mock.mockImplementation(async () =>
      assert.equal(connection.channel.ack.mock.callCount(), 0));
    const message = delivery(event, { 'inventory-retry': attempt });
    await handleDelivery(connection, message, async () => { throw new Error('Database unavailable'); });
    assert.deepEqual(connection.publishMessage.mock.calls[0].arguments, [
      queue + queueSuffix, message.content, { messageId: event.eventId,
        headers: { 'inventory-retry': newAttempt, 'inventory-error': 'stock_initialization_failed' } },
    ]);
    assert.equal(connection.channel.ack.mock.callCount(), 1);
  }
});

test('rejects malformed JSON, mismatched aggregate and inexact version without writing stock', async () => {
  for (const body of ['{broken', { ...event, aggregateId: 'other' }, { ...event, aggregateVersion: 9007199254740992 }]) {
    const connection = broker();
    const initialize = mock.fn();
    await handleDelivery(connection, delivery(body), initialize);
    assert.equal(initialize.mock.callCount(), 0);
    assert.equal(connection.publishMessage.mock.calls[0].arguments[0], queue + '.dlq');
    assert.equal(connection.channel.ack.mock.callCount(), 1);
  }
});

test('leaves the original unacknowledged on an unroutable retry or DLQ delivery', async () => {
  const connection = broker();
  connection.publishMessage.mock.mockImplementation(async () => { throw new Error('Unroutable'); });
  await assert.rejects(handleDelivery(connection, delivery('{broken'), mock.fn()), /Unroutable/);
  assert.equal(connection.channel.ack.mock.callCount(), 0);
});
