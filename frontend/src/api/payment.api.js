import client from './client';

export const paymentApi = {
  /**
   * Khởi tạo hoặc lấy lại phiên thanh toán VNPay cho đơn hàng
   * @param {string} orderId
   */
  startVnpayCheckout: (orderId) => client.post('/payments/vnpay/checkout', { orderId }),

  /**
   * Xác thực kết quả trả về từ VNPay Return URL (backend verify chữ ký & trả trạng thái)
   * @param {Record<string, string>} params
   */
  verifyVnpayReturn: (params) => client.get('/payments/vnpay/return', { params }),

  /**
   * Liên kết kết quả trả về VNPay với đơn hàng thuộc về khách hàng đang đăng nhập
   * @param {string} reference
   */
  resolveVnpayReturn: (reference) => client.post('/payments/vnpay/return/resolve', { reference }),

  /**
   * Lấy trạng thái thanh toán VNPay của đơn hàng (thuộc về khách hàng đang đăng nhập)
   * @param {string} orderId
   */
  getVnpayOrderPayment: (orderId) => client.get(`/payments/vnpay/orders/${orderId}`),
};
