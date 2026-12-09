const { paymentError } = require('../modules/payment/vnpay.util');

function orderServiceBase() {
  return (process.env.ORDER_SERVICE_URL || 'http://localhost:5006').replace(/\/$/, '');
}

function internalHeaders(extra = {}) {
  const key = process.env.INTERNAL_SERVICE_KEY;
  if (!key) {
    throw paymentError(503, 'INTERNAL_CONFIG', 'INTERNAL_SERVICE_KEY chưa được cấu hình.', '99');
  }
  return {
    'X-Internal-Service-Key': key,
    ...extra,
  };
}

/**
 * Doc ngu canh thanh toan cua don hang tu Order Service.
 * Tra ve null neu order-service tra 404.
 */
async function getOrderPaymentContext(orderId) {
  const url = `${orderServiceBase()}/internal/orders/${encodeURIComponent(orderId)}/payment-context`;
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: internalHeaders(),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw paymentError(503, 'ORDER_SERVICE_UNAVAILABLE', 'Order Service hiện không khả dụng.', '99');
  }

  if (res.status === 404) return null;

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.data) {
    throw paymentError(503, 'ORDER_SERVICE_ERROR', payload?.message || 'Lỗi khi lấy thông tin đơn hàng.', '99');
  }
  return payload.data;
}

/**
 * Dong bo trang thai PAID sang Order Service (idempotent).
 * Tra ve { synced: boolean, conflict: boolean, order?: object }.
 * - 2xx: { synced: true, conflict: false, order }
 * - 409: { synced: false, conflict: true, order } (don da huy / qua han -> can doi soat, khong tra 99 cho VNPay)
 * - 5xx / timeout / network: nem paymentError(..., '99') de VNPay retry IPN.
 */
async function markOrderPaid(orderId, body) {
  const url = `${orderServiceBase()}/internal/orders/${encodeURIComponent(orderId)}/payment-status`;
  let res;
  try {
    res = await fetch(url, {
      method: 'PATCH',
      headers: internalHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw paymentError(503, 'ORDER_SYNC_TIMEOUT', 'Không thể kết nối Order Service để đồng bộ thanh toán.', '99');
  }

  const payload = await res.json().catch(() => null);
  if (res.status === 409) {
    return {
      synced: false,
      conflict: true,
      order: payload?.data || null,
    };
  }
  if (!res.ok || payload?.success !== true || payload.data?.id !== orderId || payload.data.paymentStatus !== 'PAID') {
    throw paymentError(503, 'ORDER_SYNC_FAILED', payload?.message || 'Đồng bộ thanh toán sang Order Service thất bại.', '99');
  }

  return {
    synced: true,
    conflict: false,
    order: payload.data,
  };
}

module.exports = { getOrderPaymentContext, markOrderPaid };
