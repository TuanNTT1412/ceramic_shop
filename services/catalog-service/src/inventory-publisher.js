require('dotenv').config({ quiet: true });
const { Prisma } = require('@prisma/client');
const amqp = require('amqplib');
const prisma = require('./config/db');
const { runPublisher } = require('../../../infra/projection-publisher');
const { queue, eventType } = require('../../../infra/inventory-queue');

runPublisher(prisma, Prisma, amqp, {
  source: 'catalog',
  aggregateType: 'PRODUCT',
  eventTypes: [eventType],
  queue,
  urlEnv: 'INVENTORY_RABBITMQ_URL',
}).catch(() => {
  console.error('Catalog inventory publisher could not start or shut down cleanly. Check configuration.');
  process.exitCode = 1;
});
