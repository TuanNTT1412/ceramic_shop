/**
 * Xac thuc qua Identity Service (/internal/auth/verify).
 * Khong tin tuong truc tiep cac header danh tinh (X-User-Id, X-User-Role) neu chua duoc xac thuc token.
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length === 0) {
    return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
  }

  const identityUrl = (process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001').replace(/\/$/, '');
  const internalKey = (process.env.INTERNAL_SERVICE_KEY || '').trim();
  if (!internalKey) {
    return res.status(503).json({ success: false, message: 'Thiếu INTERNAL_SERVICE_KEY để xác thực token.' });
  }

  try {
    const response = await fetch(`${identityUrl}/internal/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        'X-Internal-Service-Key': internalKey,
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(4000),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.data?.valid || !payload?.data?.user?.userId || !payload?.data?.user?.role) {
      return res.status(401).json({
        success: false,
        message: payload?.message || 'Token không hợp lệ hoặc đã hết hạn',
      });
    }

    req.user = payload.data.user;
    return next();
  } catch {
    return res.status(503).json({ success: false, message: 'Identity Service hiện không khả dụng.' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Không có quyền truy cập',
      });
    }
    return next();
  };
}

module.exports = { authenticate, authorize };
