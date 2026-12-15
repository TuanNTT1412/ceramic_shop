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
