import client from './client';
import { adminSubscribersCache, afterInvalidation } from './catalogCache';

export const newsletterApi = {
  /**
   * Đăng ký nhận thông báo Sổ Mở Mẻ Lò (Public)
   * @param {string} email
   */
  subscribe: (email) => afterInvalidation(client.post('/newsletter/subscribe', { email }), adminSubscribersCache),

  /**
   * Hủy đăng ký nhận thông báo qua token (Public)
   * @param {string} token
   */
  unsubscribe: (token) => afterInvalidation(
    client.get('/newsletter/unsubscribe', { params: { token } }),
    adminSubscribersCache
  ),

  /**
   * Admin lấy danh sách người đăng ký đang hoạt động
   */
  adminGetSubscribers: () => adminSubscribersCache.load(undefined, () => client.get('/admin/newsletter/subscribers')),
  getCachedSubscribers: () => adminSubscribersCache.peek(),

  /**
   * Admin gửi thiệp thông báo mẻ lò mới kèm sản phẩm
   * @param {{ subscriberIds: string[], productIds: string[], subject: string, message?: string }} data
   */
  adminSendNewsletter: (data) => afterInvalidation(
    client.post('/admin/newsletter/send', data, { timeout: 60000 }),
    adminSubscribersCache
  ),
};
