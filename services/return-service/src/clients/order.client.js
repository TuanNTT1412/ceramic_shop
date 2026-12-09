function orderServiceBase() {
  return (process.env.ORDER_SERVICE_URL || 'http://localhost:5006').replace(/\/$/, '');
}

function internalHeaders() {
  const key = process.env.INTERNAL_SERVICE_KEY;
  if (!key) {
    const err = new Error('INTERNAL_SERVICE_KEY chưa được cấu hình.');
    err.status = 503;
    throw err;
  }
  return { 'X-Internal-Service-Key': key };
}

async function fetchOrderJson(path) {
  let res;
  try {
    res = await fetch(`${orderServiceBase()}${path}`, {
      method: 'GET',
      headers: internalHeaders(),
      signal: AbortSignal.timeout(4500),
    });
  } catch {
    const err = new Error('Order Service hiện không khả dụng.');
    err.status = 503;
    throw err;
  }

  if (res.status === 404) return null;

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(payload?.message || 'Lỗi khi truy vấn Order Service.');
    err.status = res.status >= 500 ? 503 : res.status;
    throw err;
  }
  return payload?.data ?? null;
}

async function getEligibleOrdersForReturn(customerId, windowDays) {
  const qs = new URLSearchParams({
    customerId: String(customerId),
    windowDays: String(windowDays),
  });
  const data = await fetchOrderJson(`/internal/orders/eligible-for-return?${qs.toString()}`);
  return Array.isArray(data) ? data : [];
}

async function getOrderDetailReturnContext(orderDetailId, customerId, windowDays) {
  const qs = new URLSearchParams();
  if (customerId) qs.set('customerId', String(customerId));
  if (windowDays !== undefined) qs.set('windowDays', String(windowDays));
  return fetchOrderJson(`/internal/orders/details/${encodeURIComponent(orderDetailId)}/return-context?${qs.toString()}`);
}

async function getOrderByCode(orderCode) {
  return fetchOrderJson(`/internal/orders/by-code/${encodeURIComponent(orderCode)}`);
}

module.exports = {
  getEligibleOrdersForReturn,
  getOrderDetailReturnContext,
  getOrderByCode,
};
