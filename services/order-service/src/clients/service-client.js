async function serviceRequest(base, path, { method = 'GET', body, authorization } = {}) {
  try {
    const headers = { 'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY?.trim() || '' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (authorization) headers.Authorization = authorization;
    const response = await fetch(new URL(path, base), {
      method, headers, body: JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 204) return null;
    const payload = await response.json();
    if (response.ok && payload.success !== false) return payload.data;
    if (response.status >= 400 && response.status < 500) {
      throw Object.assign(new Error(payload.message || 'Yêu cầu liên service không hợp lệ'), {
        status: response.status, appCode: payload.code,
      });
    }
  } catch (error) {
    if (error.status) throw error;
  }
  throw Object.assign(new Error('Service phụ thuộc hiện không khả dụng'), {
    status: 503, appCode: 'DEPENDENCY_UNAVAILABLE',
  });
}

module.exports = { serviceRequest };
