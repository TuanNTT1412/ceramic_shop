async function authenticate(req, res, next) {
  // 1. Khi đi qua API Gateway, Gateway đã verify JWT và gắn X-User-Id / X-User-Role
  const gatewayUserId = req.headers['x-user-id'];
  if (gatewayUserId) {
    req.user = {
      userId: String(gatewayUserId),
      role: req.headers['x-user-role'] ? String(req.headers['x-user-role']) : 'CUSTOMER',
    };
    return next();
  }

  // 2. Fallback khi gọi trực tiếp vào service với Bearer token -> nhờ Identity Service verify
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
  }

  const identityUrl = (process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001').replace(/\/$/, '');
  const internalKey = process.env.INTERNAL_SERVICE_KEY;
  if (!internalKey) {
    return res.status(503).json({ success: false, message: 'Thiếu INTERNAL_SERVICE_KEY để xác thực token.' });
  }

  try {
    const response = await fetch(`${identityUrl}/internal/auth/verify`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'X-Internal-Service-Key': internalKey,
      },
      signal: AbortSignal.timeout(4000),
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.data?.valid || !payload?.data?.user?.userId) {
      return res.status(response.status === 401 ? 401 : 401).json({
        success: false,
        message: payload?.message || 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
      });
    }

    req.user = payload.data.user;
    return next();
  } catch {
    return res.status(503).json({ success: false, message: 'Identity Service hiện không khả dụng.' });
  }
}

module.exports = { authenticate };
