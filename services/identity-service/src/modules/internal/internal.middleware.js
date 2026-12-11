const { timingSafeEqual } = require('node:crypto');

function requireInternalKey(req, res, next) {
  const configured = process.env.INTERNAL_SERVICE_KEY?.trim();
  if (!configured) {
    return res.status(503).json({ success: false, message: 'INTERNAL_SERVICE_KEY chưa được cấu hình' });
  }
  const provided = String(req.headers['x-internal-service-key'] || '').trim();
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_INTERNAL_SERVICE_KEY',
      message: 'Unauthorized internal service call',
    });
  }
  return next();
}

module.exports = { requireInternalKey };
