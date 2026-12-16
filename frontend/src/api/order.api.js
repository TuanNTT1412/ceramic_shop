import client from './client';
import {
  adminDashboardCache,
  adminOrdersCache,
  afterCatalogChange,
  afterInvalidation,
  userAddressesCache,
} from './catalogCache';

export const orderApi = {
  // ==========================================
  // CUSTOMER - ĐẶT HÀNG & QUẢN LÝ ĐƠN CỦA MÌNH
  // ==========================================
  /**
   * Tạo đơn hàng mới
   * @param {{ receiverName, receiverPhone, deliveryType, deliveryAddress?, paymentMethod, items }} data
   */
  createOrder: (data, requestId) => afterInvalidation(
    afterCatalogChange(client.post('/orders', data, {
      headers: requestId ? { 'Idempotency-Key': requestId } : {},
    })),
    adminOrdersCache,
    userAddressesCache
  ),

  /**
   * Danh sách đơn hàng của tôi
   * @param {{ page?, limit?, status? }} params
   */
  getMyOrders: (params) => client.get('/orders', { params }),

  /**
   * Chi tiết một đơn hàng của tôi
   * @param {string} id
   */
  getMyOrderDetail: (id) => client.get(`/orders/${id}`),

  /**
   * Khách hàng tự hủy đơn hàng
   * @param {string} id
   * @param {{ cancelReason: string }} data
   */
  cancelMyOrder: (id, data) => afterInvalidation(
    afterCatalogChange(client.patch(`/orders/${id}/cancel`, data)),
    adminOrdersCache
  ),

  // ==========================================
  // ADMIN & STAFF - QUẢN LÝ ĐƠN TOÀN HỆ THỐNG
  // ==========================================
  adminGetDashboardStats: () => adminDashboardCache.load('raw-stats', () => client.get('/orders/admin/stats')),
  adminGetDashboardCharts: (days = 7) => adminDashboardCache.load(
    `charts-${days}`,
    () => client.get('/orders/admin/charts', { params: { days } })
  ),
  getCachedDashboardCharts: (days = 7) => adminDashboardCache.peek(`charts-${days}`),
  getCachedDashboardSummary: () => adminDashboardCache.peek('summary'),
  setCachedDashboardSummary: (summary) => adminDashboardCache.set('summary', summary),
  adminGetAllOrders: (params) => adminOrdersCache.load(params, () => client.get('/orders/admin', { params })),
  getCachedAdminOrders: (params) => adminOrdersCache.peek(params),
  adminUpdateOrderStatus: (id, data) => afterInvalidation(
    afterCatalogChange(client.patch(`/orders/admin/${id}/status`, data)),
    adminOrdersCache
  ),
  adminUpdatePaymentStatus: (id, data) => afterInvalidation(
    client.patch(`/orders/admin/${id}/payment`, data),
    adminOrdersCache,
    adminDashboardCache
  ),
};
