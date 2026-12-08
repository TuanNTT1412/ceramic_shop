import client from './client';
import {
  adminDashboardCache,
  adminReviewsCache,
  afterInvalidation,
  productDetailCache,
  productReviewsCache,
} from './catalogCache';

export const reviewApi = {
  /**
   * Lấy danh sách đánh giá của sản phẩm
   * @param {string} productId
   * @param {{ page?, limit? }} params
   */
  getReviewsByProduct: async (productId, params, config) => {
    const response = await client.get(`/products/${productId}/reviews`, { ...config, params });
    productReviewsCache.set({ productId, ...params }, response);
    return response;
  },
  getCachedReviewsByProduct: (productId, params) => productReviewsCache.peek({ productId, ...params }),

  /**
   * Lấy danh sách tất cả đánh giá dành cho Admin/Staff
   * @param {{ page?, limit?, rating? }} params
   */
  getAllReviews: (params) => adminReviewsCache.load(params, () => client.get('/reviews', { params })),
  getCachedAdminReviews: (params) => adminReviewsCache.peek(params),

  /**
   * Khách hàng gửi đánh giá sau khi nhận hàng
   * @param {{ orderDetailId: string, rating: number, comment?: string, images?: string[] }} data
   */
  createReview: (data) => afterInvalidation(
    client.post('/reviews', data),
    adminReviewsCache,
    productReviewsCache,
    productDetailCache,
    adminDashboardCache
  ),

  /**
   * Khách hàng chỉnh sửa đánh giá đã gửi
   * @param {string} reviewId
   * @param {{ rating?: number, comment?: string, images?: string[] }} data
   */
  updateReview: (reviewId, data) => afterInvalidation(
    client.put(`/reviews/${reviewId}`, data),
    adminReviewsCache,
    productReviewsCache,
    productDetailCache
  ),

  /**
   * Admin / Staff gửi phản hồi đánh giá của khách
   * @param {string} reviewId
   * @param {{ adminReply: string }} data
   */
  adminReplyReview: (reviewId, data) => afterInvalidation(
    client.post(`/reviews/${reviewId}/reply`, data),
    adminReviewsCache,
    productReviewsCache,
    adminDashboardCache
  ),
};
