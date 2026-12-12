require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const errorHandler = require('./middlewares/error.middleware');
const newsletterRoutes = require('./modules/newsletter/newsletter.route');

function parseTrustProxy(value, defaultValue = 1) {
  if (value === undefined || value === null) return defaultValue;
  const normalized = String(value).trim();
  if (!normalized) return defaultValue;
  const lower = normalized.toLowerCase();
  if (lower === 'false' || lower === '0') return false;
  if (lower === 'true') return true;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return normalized;
}

morgan.token('request-path', req => String(req.originalUrl || req.url || '').split('?', 1)[0]);

const app = express();
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY, 1));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(':method :request-path :status :response-time ms - :res[content-length]'));
}

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'marketing-service',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Ceramic Shop Marketing Service running' });
});

app.use('/api/v1/newsletter', newsletterRoutes.publicRouter);
app.use('/api/newsletter', newsletterRoutes.publicRouter);
app.use('/api/v1/admin/newsletter', newsletterRoutes.adminRouter);
app.use('/api/admin/newsletter', newsletterRoutes.adminRouter);

app.use(errorHandler);

if (require.main === module) {
  const PORT = process.env.PORT || 5011;
  app.listen(PORT, () => {
    console.log(`[marketing-service] running on port ${PORT}`);
  });
}

module.exports = app;
