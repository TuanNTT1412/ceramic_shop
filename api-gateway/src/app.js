require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { getServiceRoutes } = require('./config/services');
const { stripUntrustedHeaders, createGatewayAuth } = require('./middlewares/gateway-auth.middleware');

function parseTrustProxy(value, defaultValue = false) {
  if (value === undefined || value === null) return defaultValue;
  const normalized = String(value).trim();
  if (!normalized) return defaultValue;
  const lower = normalized.toLowerCase();
  if (lower === 'false' || lower === '0') return false;
  if (lower === 'true') return true;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return normalized;
}

function requestPath(req) {
  return String(req.originalUrl || req.url || '').split('?', 1)[0];
}

morgan.token('request-path', requestPath);

function createGatewayApp() {
  const app = express();
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY, false));

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: true, credentials: true }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(
      morgan(':method :request-path :status :response-time ms - :res[content-length]', {
        skip: (req) => /^\/api(?:\/v1)?\/payments\/vnpay\/(?:return|ipn)\/?$/i.test(req.path),
      })
    );
  }

  // Global rate limit nhe tai cua ngo
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Quá nhiều yêu cầu tới hệ thống, vui lòng thử lại sau.' },
  });
  app.use(globalLimiter);
  app.use(stripUntrustedHeaders);

  const routes = getServiceRoutes();

  app.get('/health', (req, res) => {
    res.status(200).json({
      success: true,
      service: 'api-gateway',
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/routes', (req, res) => {
    res.status(200).json({
      success: true,
      service: 'api-gateway',
      routes: routes.map((r) => ({
        service: r.name,
        prefixes: r.prefixes,
        target: r.target,
        authMode: r.authMode,
      })),
    });
  });

  app.get('/', (req, res) => {
    res.json({ success: true, message: 'Ceramic Shop API Gateway running' });
  });

  // Mount proxy cho ca /api/v1 va /api (khong dung express.json() truoc proxy de stream body nguyen ven)
  for (const basePrefix of ['/api/v1', '/api']) {
    for (const route of routes) {
      const authMiddleware = createGatewayAuth(route.authMode);
      for (const prefix of route.prefixes) {
        const mountPath = `${basePrefix}${prefix}`;
        app.use(
          mountPath,
          authMiddleware,
          createProxyMiddleware({
            target: route.target,
            changeOrigin: true,
            xfwd: true,
            pathRewrite: (path) => `${mountPath}${path === '/' ? '' : path}`,
            on: {
              error: (err, req, res) => {
                if (!res.headersSent) {
                  res.status(502).json({
                    success: false,
                    service: route.name,
                    message: `Service ${route.name} hiện không khả dụng (${err.code || 'BAD_GATEWAY'})`,
                  });
                }
              },
            },
          })
        );
      }
    }
  }

  app.use((req, res) => {
    res.status(404).json({ success: false, message: `Route không tồn tại trên API Gateway: ${requestPath(req)}` });
  });

  return app;
}

const app = createGatewayApp();

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`[api-gateway] running on port ${PORT}`);
  });
}

module.exports = { app, createGatewayApp, parseTrustProxy };
