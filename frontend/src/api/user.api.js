import client from './client';
import {
  adminDashboardCache,
  adminUsersCache,
  afterInvalidation,
  userAddressesCache,
} from './catalogCache';

export const userApi = {
  // ==========================================
  // CUSTOMER - HỒ SƠ & SỔ ĐỊA CHỈ
  // ==========================================
  getProfile: (config) => client.get('/users/profile', config),
  updateProfile: (data) => client.put('/users/profile', data),
  changePassword: (data) => client.put('/users/change-password', data, { timeout: 25000 }),

  getAddresses: () => userAddressesCache.load(undefined, () => client.get('/users/addresses')),
  getCachedAddresses: () => userAddressesCache.peek(),
  createAddress: (data) => afterInvalidation(client.post('/users/addresses', data), userAddressesCache),
  updateAddress: (id, data) => afterInvalidation(client.put(`/users/addresses/${id}`, data), userAddressesCache),
  deleteAddress: (id) => afterInvalidation(client.delete(`/users/addresses/${id}`), userAddressesCache),
  setDefaultAddress: (id) => afterInvalidation(client.patch(`/users/addresses/${id}/default`), userAddressesCache),

  // ==========================================
  // ADMIN - QUẢN LÝ NGƯỜI DÙNG
  // ==========================================
  adminGetUsers: (params) => adminUsersCache.load(params, () => client.get('/users/admin', { params })),
  getCachedAdminUsers: (params) => adminUsersCache.peek(params),
  adminUpdateUserStatus: (id, isActive) => afterInvalidation(
    client.patch(`/users/admin/${id}/status`, { isActive }),
    adminUsersCache,
    adminDashboardCache
  ),
};
