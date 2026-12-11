/**
 * 1. Luon xoa cac header noi bo (x-user-*, x-internal-service-key) tu client ben ngoai de chong gia mao.
 * 2. Xac thuc Bearer token tap trung bang cach goi POST /internal/auth/verify sang identity-service.
 * 3. Khi hop le, gan cac header chuan X-User-Id, X-User-Role, X-User-Email xuong service phia sau.
 */
function stripUntrustedHeaders(req, res, next) {
  delete req.headers['x-user-id'];
  delete req.headers['x-user-role'];
  delete req.headers['x-user-email'];
  delete req.headers['x-internal-service-key'];
  next();
}

function createGatewayAuth(authMode = 'optional') {
  return async (req, res, next) => {
    if (authMode === 'public') return next();

    const authHeader = req.headers.authorization || '';
    const hasBearer = authHeader.startsWith('Bearer ') && authHeader.slice(7).trim().length > 0;

    if (!hasBearer) {
      if (authMode === 'required') {
        return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
      }
      return next();
    }

    const identityBase = process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001';
    const internalKey = (process.env.INTERNAL_SERVICE_KEY || '').trim();
    const verifyUrl = new URL('/internal/auth/verify', identityBase).toString();

    try {
      const resp = await fetch(verifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
          'X-Internal-Service-Key': internalKey,
        },
        body: JSON.stringify({}),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      const payload = await resp.json().catch(() => null);
      if (payload?.code === 'INVALID_INTERNAL_SERVICE_KEY') throw new Error('Identity rejected internal credentials');

      if (resp.status === 401 || resp.status === 403) {
        return res.status(resp.status).json({
          success: false,
          message: resp.status === 403 ? 'Không có quyền truy cập' : 'Token không hợp lệ hoặc đã hết hạn',
        });
      }
      if (!resp.ok) throw new Error('Identity unavailable');

      const user = payload?.data?.user;
      if (payload?.data?.valid === false) {
        return res.status(401).json({ success: false, message: 'Phiên đăng nhập không hợp lệ' });
      }
      if (payload?.data?.valid !== true || !user?.userId || !user?.role) {
        throw new Error('Invalid Identity response');
      }

      req.headers['x-user-id'] = String(user.userId);
      req.headers['x-user-role'] = String(user.role);
      if (user.email) req.headers['x-user-email'] = String(user.email);
      return next();
    } catch (error) {
      return res.status(503).json({
        success: false,
        message: 'Identity Service hiện không phản hồi để xác thực phiên đăng nhập',
      });
    }
  };
}

module.exports = { stripUntrustedHeaders, createGatewayAuth };
