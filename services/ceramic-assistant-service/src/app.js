require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const errorHandler = require('./middlewares/error.middleware');
const chatRoutes = require('./modules/chat/chat.route');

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
    service: 'ceramic-assistant-service',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Ceramic Shop Ceramic Assistant Service running' });
});

app.use('/api/v1/chat', chatRoutes);
app.use('/api/chat', chatRoutes);

app.use(errorHandler);

if (require.main === module) {
  const PORT = process.env.PORT || 5010;
  app.listen(PORT, () => {
    console.log(`[ceramic-assistant-service] running on port ${PORT}`);
  });
}

module.exports = app;
