const CATALOG_TTL_MS = 60_000;
const MAX_QUERIES = 20;

const sessionCaches = [];

function queryKey(params) {
  return JSON.stringify(Object.entries(params ?? {})
    .filter(([, value]) => value != null)
    .sort(([left], [right]) => left.localeCompare(right)));
}

function createCache({ ttlMs = CATALOG_TTL_MS, maxEntries = MAX_QUERIES, sessionScoped = false, swr = false } = {}) {
  const entries = new Map();

  const cache = {
    peek(params) {
      const entry = entries.get(queryKey(params));
      if (!entry) return undefined;
      if (!swr && ttlMs > 0 && entry.expiresAt <= Date.now()) {
        return undefined;
      }
      return entry.data;
    },
    set(params, data) {
      const key = queryKey(params);
      if (!entries.has(key) && entries.size >= maxEntries) {
        entries.delete(entries.keys().next().value);
      }
      const prev = entries.get(key) || {};
      entries.set(key, {
        ...prev,
        data,
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
      });
      return data;
    },
    load(params, request) {
      const key = queryKey(params);
      let entry = entries.get(key);
      if (entry?.pending) return entry.pending;
      if (!swr && ttlMs > 0 && entry?.expiresAt > Date.now()) {
        return Promise.resolve(entry.data);
      }

      if (!entry) {
        if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
        entry = {};
        entries.set(key, entry);
      }

      entry.pending = request()
        .then((data) => {
          entry.data = data;
          entry.expiresAt = ttlMs > 0 ? Date.now() + ttlMs : 0;
          return data;
        })
        .finally(() => { entry.pending = null; });
      return entry.pending;
    },
    invalidate() {
      entries.clear();
    },
  };

  if (sessionScoped) {
    sessionCaches.push(cache);
  }
  return cache;
}

// Kiểu 1 (Chủ động thao tác - TTL 60s)
export const categoriesCache = createCache({ ttlMs: CATALOG_TTL_MS });
export const publicProductsCache = createCache({ ttlMs: CATALOG_TTL_MS });
export const userAddressesCache = createCache({ ttlMs: CATALOG_TTL_MS, maxEntries: 5, sessionScoped: true });

// Kiểu 2 (Chịu ảnh hưởng từ khách/nhiều tác nhân - Hiển thị cache ngay + đồng bộ ngầm SWR)
export const productDetailCache = createCache({ swr: true, maxEntries: 20 });
export const productReviewsCache = createCache({ swr: true, maxEntries: 20 });
export const adminDashboardCache = createCache({ swr: true, maxEntries: 5, sessionScoped: true });
export const adminProductsCache = createCache({ swr: true, maxEntries: 10, sessionScoped: true });
export const adminOrdersCache = createCache({ swr: true, maxEntries: 10, sessionScoped: true });
export const adminReturnsCache = createCache({ swr: true, maxEntries: 10, sessionScoped: true });
export const adminReviewsCache = createCache({ swr: true, maxEntries: 10, sessionScoped: true });
export const adminUsersCache = createCache({ swr: true, maxEntries: 20, sessionScoped: true });
export const adminSubscribersCache = createCache({ swr: true, maxEntries: 5, sessionScoped: true });

export function clearSessionCaches() {
  sessionCaches.forEach((cache) => cache.invalidate());
}

export async function afterCatalogChange(request, includeCategories = false) {
  const response = await request;
  publicProductsCache.invalidate();
  adminProductsCache.invalidate();
  productDetailCache.invalidate();
  adminDashboardCache.invalidate();
  if (includeCategories) categoriesCache.invalidate();
  return response;
}

export async function afterInvalidation(request, ...caches) {
  const response = await request;
  caches.forEach((cache) => cache?.invalidate?.());
  return response;
}
