async function fetchNewsletterBatch(productIds) {
  const catalogUrl = (process.env.CATALOG_SERVICE_URL || 'http://localhost:5002').replace(/\/$/, '');
  const internalKey = (process.env.INTERNAL_SERVICE_KEY || '').trim();
  if (!internalKey) {
    throw Object.assign(new Error('Thiếu INTERNAL_SERVICE_KEY để gọi Catalog Service.'), {
      status: 503,
      appCode: 'INTERNAL_KEY_MISSING',
    });
  }

  let response;
  try {
    response = await fetch(`${catalogUrl}/internal/products/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Key': internalKey,
      },
      body: JSON.stringify({ productIds, newsletter: true }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
  } catch {
    throw Object.assign(new Error('Catalog Service hiện không khả dụng.'), {
      status: 503,
      appCode: 'CATALOG_SERVICE_UNAVAILABLE',
    });
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success !== true || !Array.isArray(payload.data) ||
      !Number.isFinite(Date.parse(payload.periodEndsAt))) {
    throw Object.assign(new Error('Không thể xác minh sản phẩm đủ điều kiện từ Catalog Service.'), {
      status: response.status === 503 ? 503 : 502,
      appCode: 'CATALOG_BATCH_FAILED',
    });
  }

  return { products: payload.data, periodEndsAt: Date.parse(payload.periodEndsAt) };
}

async function getProductsBatch(productIds) {
  const ids = [...new Set(productIds)];
  const products = [];
  let periodEndsAt;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = await fetchNewsletterBatch(ids.slice(offset, offset + 100));
    if (periodEndsAt !== undefined && batch.periodEndsAt !== periodEndsAt) {
      throw Object.assign(new Error('Đã sang tháng mới. Vui lòng chọn lại sản phẩm.'), {
        status: 400, appCode: 'NEWSLETTER_PRODUCTS_INELIGIBLE',
      });
    }
    periodEndsAt = batch.periodEndsAt;
    products.push(...batch.products);
  }
  return { products, periodEndsAt };
}

module.exports = { getProductsBatch };
