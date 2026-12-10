async function fetchBatch(base, path, userIds) {
  try {
    const response = await fetch(new URL(path, base), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': process.env.INTERNAL_SERVICE_KEY?.trim() || '',
      },
      body: JSON.stringify({ userIds }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      const { success, data } = await response.json();
      if (success && Array.isArray(data)) return data;
    }
  } catch {
    // A failed dependency must not appear as zero orders or reviews.
  }
  throw Object.assign(new Error('Dịch vụ thống kê người dùng hiện không khả dụng'), {
    status: 503, appCode: 'DEPENDENCY_UNAVAILABLE',
  });
}

async function getAdminUserStats(userIds) {
  const orderUrl = process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006';
  const reviewUrl = process.env.REVIEW_SERVICE_URL || 'http://127.0.0.1:5009';
  const orders = new Map();
  const reviews = new Map();

  for (let offset = 0; offset < userIds.length; offset += 100) {
    const batch = userIds.slice(offset, offset + 100);
    const [orderRows, reviewRows] = await Promise.all([
      fetchBatch(orderUrl, '/internal/orders/users/batch-summary', batch),
      fetchBatch(reviewUrl, '/internal/reviews/users/batch-count', batch),
    ]);
    for (const row of orderRows) orders.set(row.userId, row);
    for (const row of reviewRows) reviews.set(row.userId, row.reviewCount);
  }
  return { orders, reviews };
}

module.exports = { getAdminUserStats };
