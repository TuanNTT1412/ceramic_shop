require('dotenv').config({ quiet: true });
const { Prisma } = require('@prisma/client');
const amqp = require('amqplib');
const prisma = require('./config/db');
const { runPublisher } = require('../../../infra/projection-publisher');

runPublisher(prisma, Prisma, amqp, {
  source: 'catalog',
  aggregateType: 'PRODUCT',
  eventTypes: ['PRODUCT_CHANGED','PRODUCT_REMOVED'],
  queue: 'ceramic.projection.product-kg.v1',
}).catch(() => {
  console.error('catalog projection publisher could not start or shut down cleanly. Check configuration.');
  process.exitCode = 1;
});
