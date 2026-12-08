require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const errorHandler = require('./middlewares/error.middleware');
const apiRoutes = require('./routes');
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
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'identity-service',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Ceramic Shop Identity Service running' });
});

// Public routes (giữ nguyên contract /api/v1 và /api cho Frontend & API Gateway)
app.use('/api/v1', apiRoutes);
app.use('/api', apiRoutes);

// Internal service-to-service routes (API Gateway & 9 services khác)
app.use('/internal', internalRoutes);

app.use(errorHandler);

if (require.main === module) {
  const PORT = process.env.PORT || 5001;
  app.listen(PORT, () => {
    console.log(`[identity-service] running on port ${PORT}`);
  });
}

module.exports = app;
