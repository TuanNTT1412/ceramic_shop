const http = require('node:http');
const https = require('node:https');

function proxyReview(req, res, next) {
  if (!/^\/api(?:\/v1)?\/products\/[^/]+\/reviews(?:\/|$)/i.test(req.path)) return next();

  const target = new URL(process.env.REVIEW_SERVICE_URL || 'http://127.0.0.1:5009');
  target.pathname = req.path;
  const queryStart = req.originalUrl.indexOf('?');
  target.search = queryStart < 0 ? '' : req.originalUrl.slice(queryStart);
  const client = target.protocol === 'https:' ? https : http;
  const upstream = client.request(target, {
    method: req.method,
    headers: { ...req.headers, host: target.host },
    timeout: 15_000,
  }, (response) => {
    res.writeHead(response.statusCode, response.headers);
    response.on('error', () => res.destroy());
    response.pipe(res);
  });

  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    res.status(502).json({ success: false, message: 'Dịch vụ đánh giá hiện không khả dụng' });
  });
  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });
  req.pipe(upstream);
}

module.exports = proxyReview;
