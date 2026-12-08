import client from './client';
import { afterCatalogChange, categoriesCache } from './catalogCache';

export const categoryApi = {
  // Public
  getCategories: (params) => categoriesCache.load(params, async () => {
    const response = await client.get('/categories', { params });
    if (!Array.isArray(response?.data)) throw new Error('Dữ liệu danh mục không hợp lệ');
    return response;
  }),
  getCachedCategories: (params) => categoriesCache.peek(params),
  getCategoryDetail: (id) => client.get(`/categories/${id}`),

  // Admin / Staff
  adminCreateCategory: (data) => afterCatalogChange(client.post('/categories', data), true),
  adminUpdateCategory: (id, data) => afterCatalogChange(client.put(`/categories/${id}`, data), true),
  adminDeleteCategory: (id) => afterCatalogChange(client.delete(`/categories/${id}`), true),
};
