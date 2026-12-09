async function authenticate(req, res, next) {
  const authorization = req.get('authorization');
  if (!authorization?.startsWith('Bearer ') || !authorization.slice(7).trim()) {
    return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
  }

  try {
    const identityUrl = process.env.IDENTITY_SERVICE_URL || 'http://127.0.0.1:5001';
    const response = await fetch(new URL('/internal/auth/verify', identityUrl), {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY?.trim() || '',
      },
      signal: AbortSignal.timeout(8_000),
      redirect: 'error',
    });
    const result = await response.json();
    if (response.status === 401 || response.status === 403) {
      return res.status(response.status).json({ success: false, message: result.message });
    }
    const user = result.data?.user;
    if (!response.ok || typeof user?.userId !== 'string' || typeof user.role !== 'string') {
      throw new Error('Invalid Identity response');
    }
    req.user = user;
    return next();
  } catch {
    return res.status(503).json({ success: false, message: 'Identity Service hiện không khả dụng' });
  }
}

const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Không có quyền truy cập' });
  }
  return next();
};

module.exports = { authenticate, authorize };
