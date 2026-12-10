require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const routes = require('./routes');
const errorHandler = require('./middlewares/error.middleware');
const { startVnpayExpiryWorker } = require('./modules/order/order-expiration.worker');
const { processCartFinalizations } = require('./modules/order/order.service');
const { recoverStaleCheckoutClaims } = require('./modules/order/order-checkout');
const logger = require('./config/logger');

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/health', (_req, res) => res.json({ success: true, service: 'order-service', status: 'ok' }));
app.use('/api/v1', routes);
app.use('/api', routes);
app.use('/internal', require('./modules/order/order.internal.route'));
app.use(errorHandler);

if (require.main === module) {
  const port = Number(process.env.PORT || 5006);
  const host = process.env.BIND_HOST || '127.0.0.1';
  const server = app.listen(port, host, () => console.log(`[order-service] running on ${host}:${port}`));
  server.once('close', startVnpayExpiryWorker());
  let stopped = false;
  let timer;
  let recoveryCursor;
  async function retryCartConfirmations() {
    try {
      await processCartFinalizations();
    } catch {
      logger.error('Order cart confirmation batch failed');
    }
    if (stopped) return;
    try {
      recoveryCursor = await recoverStaleCheckoutClaims(recoveryCursor);
    } catch {
      logger.warn('Order checkout claim recovery batch failed');
    } finally {
      if (!stopped) timer = setTimeout(retryCartConfirmations, 5_000).unref();
    }
  }
  timer = setTimeout(retryCartConfirmations, 0).unref();
  server.once('close', () => {
    stopped = true;
    clearTimeout(timer);
  });
}

module.exports = app;
