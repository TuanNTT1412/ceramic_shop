require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const routes = require('./modules/review/review.route');
const internalRoutes = require('./modules/review/review.internal.route');
const errorHandler = require('./middlewares/error.middleware');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.get('/health', (_req, res) => res.json({ success: true, service: 'review-service', status: 'ok' }));
for (const prefix of ['/api/v1', '/api']) {
  app.use(prefix + '/reviews', routes);
  app.use(prefix + '/products/:productId/reviews', routes);
}
app.use('/internal', internalRoutes);
app.use(errorHandler);

if (require.main === module) {
  const port = Number(process.env.PORT || 5009);
  const host = process.env.BIND_HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`[review-service] running on ${host}:${port}`));
}

module.exports = app;
