require('dotenv').config({ quiet: true });
const { Prisma } = require('@prisma/client');
const amqp = require('amqplib');
const prisma = require('./config/db');
const { runPublisher } = require('../../../infra/projection-publisher');

runPublisher(prisma, Prisma, amqp, {
  source: 'policy',
  aggregateType: 'STORE_POLICY',
  eventTypes: ['STORE_POLICY_PUBLISHED','STORE_POLICY_WITHDRAWN'],
  queue: 'ceramic.projection.policy-vector.v1',
}).catch(() => {
  console.error('policy projection publisher could not start or shut down cleanly. Check configuration.');
  process.exitCode = 1;
});
