require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const routes = require('./routes');
const errorHandler = require('./middlewares/error.middleware');
const { startInventorySyncWorker } = require('./modules/product/catalog-inventory');

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
// Forward nested Review requests before reading their bodies.
app.use(require('./clients/review-proxy'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/health', (_req, res) => res.json({ success: true, service: 'catalog-service', status: 'ok' }));
app.use('/api/v1', routes);
app.use('/api', routes);
app.use('/internal', require('./modules/product/catalog.internal.route'));
app.use(errorHandler);

if (require.main === module) {
  const port = Number(process.env.PORT || 5002);
  const host = process.env.BIND_HOST || '127.0.0.1';
  const server = app.listen(port, host, () => console.log(`[catalog-service] running on ${host}:${port}`));
  server.once('close', startInventorySyncWorker());
}

module.exports = app;
