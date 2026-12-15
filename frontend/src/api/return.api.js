import client from './client';
import {
  adminDashboardCache,
  adminOrdersCache,
  adminReturnsCache,
  afterInvalidation,
} from './catalogCache';

export const returnApi = {
  // ==========================================
  // CUSTOMER - KHỞI TẠO & THEO DÕI ĐỔI TRẢ
  // ==========================================
  /**
   * Lấy danh sách sản phẩm đủ điều kiện yêu cầu trả hàng
   */
  getEligibleItems: () => client.get('/returns/eligible-items'),

  /**
   * Tra cứu đơn hàng theo mã đơn (cho cổng đổi trả)
   * @param {string} orderCode
   */
  lookupOrder: (orderCode) => client.get(`/returns/order-lookup/${orderCode}`),

  /**
   * Khách khởi tạo yêu cầu trả hàng (nhận session & QR code)
   * @param {{ orderId: string, orderDetailId: string, reason: string, customerNote?: string }} data
   */
  initiateReturn: (data) => afterInvalidation(
    client.post('/returns/initiate', data),
    adminReturnsCache,
    adminDashboardCache
  ),

  /**
   * Đồng bộ / nộp kết quả giám định AI vào return-service (idempotent với webhook AI)
   * @param {string} id - returnRequestId
   * @param {object} data
   */
  submitAiInspection: (id, data) => afterInvalidation(
    client.post(`/returns/${id}/ai-inspection`, data),
    adminReturnsCache,
    adminDashboardCache
  ),

  /**
   * Danh sách phiếu trả hàng của tôi
   */
  getMyReturns: () => client.get('/returns/my-requests'),

  /**
   * Chi tiết phiếu trả hàng của tôi
   * @param {string} id
   */
  getMyReturnDetail: (id) => client.get(`/returns/my-requests/${id}`),

  // ==========================================
  // ADMIN & STAFF - PHÊ DUYỆT & QUẢN TRỊ TICKET
  // ==========================================
  /**
   * Danh sách toàn bộ phiếu trả hàng
   * @param {{ status?: string, search?: string }} params
   */
  adminGetAllReturns: (params) => adminReturnsCache.load(params, () => client.get('/returns/admin', { params })),
  getCachedAdminReturns: (params) => adminReturnsCache.peek(params),

  /**
   * Chi tiết 1 phiếu trả hàng (kèm ảnh chụp AI 4 góc, vết nứt, refund)
   * @param {string} id
   */
  adminGetReturnDetail: (id) => client.get(`/returns/admin/${id}`),

  /**
   * Phê duyệt hoàn tiền (APPROVED -> Ghi nhận dòng tiền âm)
   * @param {string} id
   * @param {{ refundAmount?: number, adminNote?: string }} data
   */
  adminApproveReturn: (id, data) => afterInvalidation(
    client.patch(`/returns/admin/${id}/approve`, data),
    adminReturnsCache,
    adminOrdersCache,
    adminDashboardCache
  ),

  /**
   * Từ chối yêu cầu hoàn tiền (REJECTED)
   * @param {string} id
   * @param {{ adminNote?: string }} data
   */
  adminRejectReturn: (id, data) => afterInvalidation(
    client.patch(`/returns/admin/${id}/reject`, data),
    adminReturnsCache,
    adminDashboardCache
  ),
};
