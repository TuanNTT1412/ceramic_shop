import client from './client';

export const authApi = {
  /**
   * Đăng ký tài khoản khách hàng mới
   * @param {{ email, password, name, phone? }} data
   */
  register: (data) => client.post('/auth/register', data, { timeout: 25000 }),
  resendVerification: (email) => client.post('/auth/resend-verification', { email }),
  forgotPassword: (email) => client.post('/auth/forgot-password', { email }),
  verifyEmail: (data) => client.post('/auth/verify-email', data),
  checkVerifyEmail: (token, signal) => client.post('/auth/verify-email/check', { token }, { signal }),
  checkResetPassword: (token, signal) => client.post('/auth/reset-password/check', { token }, { signal }),
  checkPasswordChange: (token, signal) => client.post('/auth/confirm-password-change/check', { token }, { signal }),
  resetPassword: (data) => client.post('/auth/reset-password', data),
  confirmPasswordChange: (data) => client.post('/auth/confirm-password-change', data),

  /**
   * Đăng nhập lấy access & refresh token
   * @param {{ email, password }} data
   */
  login: (data) => client.post('/auth/login', data),

  /**
   * Làm mới Access Token
   * @param {string} refreshToken
   */
  refresh: (refreshToken) => client.post('/auth/refresh', { refreshToken }),

  /**
   * Đăng xuất và thu hồi Refresh Token
   * @param {string} refreshToken
   */
  logout: (refreshToken) => client.post('/auth/logout', { refreshToken }),
};
