import client from './client';
import {
  afterCatalogChange,
  adminProductsCache,
  productDetailCache,
  publicProductsCache,
} from './catalogCache';

export const productApi = {
  // ==========================================
  // PUBLIC - KHÁCH HÀNG & DU KHÁCH
  // ==========================================
  /**
   * Lấy danh sách sản phẩm đang bán kèm bộ lọc
   * @param {{ page?, limit?, categoryId?, minPrice?, maxPrice?, search?, sortBy?, sortOrder? }} params
   */
  getProducts: (params, config) => config
    ? client.get('/products', { ...config, params })
    : publicProductsCache.load(params, async () => {
      const response = await client.get('/products', { params });
      const data = response?.data;
      if (!Array.isArray(data) && (!Array.isArray(data?.products) || !Number.isInteger(data.totalPages))) {
        throw new Error('Dữ liệu danh sách sản phẩm không hợp lệ');
      }
      return response;
    }),
  getCachedProducts: (params) => publicProductsCache.peek(params),

  /**
   * Xem chi tiết sản phẩm kèm các biến thể (variants), ảnh và review tóm tắt
   * @param {string} id
   */
  getProductDetail: async (id, config) => {
    const response = await client.get(`/products/${id}`, config);
    if (response?.data) productDetailCache.set({ id }, response);
    return response;
  },
  getCachedProductDetail: (id) => productDetailCache.peek({ id }),

  // ==========================================
  // ADMIN & STAFF - QUẢN LÝ SẢN PHẨM & BIẾN THỂ
  // ==========================================
  adminGetProducts: (params, config) => config
    ? client.get('/products/admin', { ...config, params })
    : adminProductsCache.load(params, () => client.get('/products/admin', { params })),
  getCachedAdminProducts: (params) => adminProductsCache.peek(params),
  adminCreateProduct: (data) => afterCatalogChange(client.post('/products', data)),
  adminUpdateProduct: (id, data) => afterCatalogChange(client.patch(`/products/${id}`, data)),

  // Biến thể (Variants)
  adminCreateVariant: (productId, data) => afterCatalogChange(client.post(`/products/${productId}/variants`, data)),
  adminUpdateVariant: (variantId, data) => afterCatalogChange(client.patch(`/products/variants/${variantId}`, data)),
  adminGetVariantStock: (variantId, config) => client.get(`/orders/admin/inventory/${variantId}`, config),
  adminUpdateVariantStock: (variantId, data) => afterCatalogChange(
    client.patch(`/orders/admin/inventory/${variantId}`, data)
  ),

  // Hình ảnh biến thể
  adminUploadImage: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return client.post('/products/admin/upload-image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  adminCreateImage: (variantId, data) => afterCatalogChange(client.post(`/products/variants/${variantId}/images`, data)),
  adminUpdateImage: (imageId, data) => afterCatalogChange(client.patch(`/products/images/${imageId}`, data)),
  adminDeleteImage: (imageId) => afterCatalogChange(client.delete(`/products/images/${imageId}`)),
};
