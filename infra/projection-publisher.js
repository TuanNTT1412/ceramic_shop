const { setTimeout: sleep } = require('node:timers/promises');

const CONFIRM_TIMEOUT_MS = 5_000;

async function openPublisher(amqp, url) {
  const connection = await amqp.connect(url, { timeout: CONFIRM_TIMEOUT_MS });
  let channel;
  let failure;
  // amqplib 0.10 exposes no forced close. Destroy with an error so the
  // library's socket-error handler clears heartbeats and rejects pending work.
  const abort = error => connection.connection.stream.destroy(error);
  connection.on('error', error => { failure = error; });
  connection.on('close', () => { failure ??= new Error('RabbitMQ connection closed'); });
  try {
    channel = await connection.createConfirmChannel();
  } catch (error) {
    abort(error);
    throw error;
  }

  let returnedId;
  channel.on('error', error => { failure = error; });
  channel.on('close', () => { failure ??= new Error('RabbitMQ channel closed'); });
  channel.on('return', message => { returnedId = message.properties.messageId; });

  // Exactly one publish is in flight on this channel. RabbitMQ returns
  // mandatory unroutable messages before sending their publisher confirm.
  async function publish(queue, event) {
    if (failure) throw failure;
    returnedId = undefined;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error('RabbitMQ confirm timed out');
        abort(error);
        reject(error);
      }, CONFIRM_TIMEOUT_MS);
      try {
        channel.sendToQueue(queue, Buffer.from(JSON.stringify(event)), {
          mandatory: true,
          persistent: true,
          contentType: 'application/json',
          messageId: event.eventId,
        }, error => {
          clearTimeout(timer);
          if (error) reject(error);
          else if (returnedId === event.eventId) reject(new Error('RabbitMQ message was unroutable'));
          else resolve();
        });
      } catch (error) {
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  return {
    publish,
    close() {
      failure ??= new Error('RabbitMQ publisher closed');
      abort(failure);
    },
  };
}

function publishNext(prisma, sql, join, options, publish) {
  const { source, aggregateType, eventTypes, queue } = options;
  return prisma.$transaction(async tx => {
    const [row] = await tx.$queryRaw(sql`
      SELECT "id", "aggregateType", "aggregateId", "aggregateVersion", "eventType", "payload"
      FROM public."OutboxEvent"
      WHERE "publishedAt" IS NULL AND "status" = 'PENDING'
        AND "aggregateType" = ${aggregateType}::public."OutboxAggregateType"
        AND "eventType"::text IN (${join(eventTypes)})
      ORDER BY "aggregateVersion", "id"
      LIMIT 1 FOR UPDATE SKIP LOCKED
    `);
    if (!row) return false;
    const { id, aggregateVersion, ...event } = row;
    await publish(queue, {
      ...event, schemaVersion: 1, source, eventId: source + ':' + id,
      aggregateVersion: aggregateVersion.toString(),
    });
    await tx.outboxEvent.update({ where: { id }, data: { publishedAt: new Date() } });
    return true;
  }, { timeout: 12_000 });
}

async function runPublisher(prisma, Prisma, amqp, options) {
  const raw = process.env.PROJECTION_RABBITMQ_URL?.trim();
  if (!raw || !/^amqps?:\/\//.test(raw)) throw new Error('Configure PROJECTION_RABBITMQ_URL');
  // Ensure idle connections notice broker loss even when no event is available.
  const url = new URL(raw);
  url.searchParams.set('heartbeat', '15');
  let broker;
  let stopped = false;
  let delay = 1_000;
  const stop = () => { stopped = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    while (!stopped) {
      try {
        broker ??= await openPublisher(amqp, url.toString());
        const sent = await publishNext(prisma, Prisma.sql, Prisma.join, options, broker.publish);
        delay = 1_000;
        if (!sent) await sleep(delay);
      } catch {
        broker?.close();
        broker = undefined;
        if (stopped) break;
        console.error(options.source + ' projection publisher failed; will retry');
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
    }
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    broker?.close();
    await prisma.$disconnect();
  }
}

module.exports = { openPublisher, publishNext, runPublisher };
