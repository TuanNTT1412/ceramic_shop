require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const errorHandler = require('./middlewares/error.middleware');
const returnRoutes = require('./modules/return/return.route');
const internalRoutes = require('./modules/internal/internal.route');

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

const app = express();
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY, 1));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'return-service',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Ceramic Shop Return Service running' });
});

// Public routes (giu nguyen contract /api/v1/returns/* va /api/returns/*)
app.use('/api/v1/returns', returnRoutes);
app.use('/api/returns', returnRoutes);

// Internal routes cho cac service khac
app.use('/internal', internalRoutes);

app.use(errorHandler);

if (require.main === module) {
  const PORT = process.env.PORT || 5003;
  app.listen(PORT, () => {
    console.log(`[return-service] running on port ${PORT}`);
  });
}

module.exports = app;
