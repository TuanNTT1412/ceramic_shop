import client from './client';
import { afterCatalogChange } from './catalogCache';

export const attributeApi = {
  /**
   * Lấy danh sách nhóm thuộc tính kèm các giá trị thuộc tính
   * @param {{ scope?: 'PRODUCT' | 'VARIANT', includeInactive?: boolean }} params
   */
  getTypes: (params) => client.get('/attributes/types', { params }),

  /**
   * Lấy danh sách giá trị thuộc tính theo bộ lọc
   * @param {{ scope?: 'PRODUCT' | 'VARIANT', typeCode?: string, includeInactive?: boolean }} params
   */
  getValues: (params) => client.get('/attributes/values', { params }),

  /**
   * Thêm giá trị thuộc tính mới (Chỉ ADMIN)
   * @param {{ typeCode: string, code: string, displayName: string, aliases?: string[] }} data
   */
  createValue: (data) => afterCatalogChange(client.post('/attributes/values', data)),

  /**
   * Cập nhật tên hiển thị, alias hoặc trạng thái hoạt động của giá trị (Chỉ ADMIN)
   * @param {string} id
   * @param {{ displayName?: string, aliases?: string[], isActive?: boolean }} data
   */
  updateValue: (id, data) => afterCatalogChange(client.patch(`/attributes/values/${id}`, data)),
};
