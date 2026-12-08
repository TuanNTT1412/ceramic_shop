const { timingSafeEqual } = require('node:crypto');

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

function requireInternalKey(req, res, next) {
  const expectedKey = process.env.INTERNAL_SERVICE_KEY;
  if (!expectedKey) {
    return res.status(503).json({
      success: false,
      message: 'INTERNAL_SERVICE_KEY chưa được cấu hình trên return-service.',
    });
  }

  const providedKey = req.headers['x-internal-service-key'];
  if (!safeEqual(providedKey, expectedKey)) {
    return res.status(401).json({
      success: false,
      message: 'Không có quyền truy cập internal API.',
    });
  }
  return next();
}

module.exports = { requireInternalKey, safeEqual };
