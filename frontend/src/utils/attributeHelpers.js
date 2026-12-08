/**
 * Trích xuất thông báo lỗi dễ hiểu từ phản hồi API Backend (Zod field errors hoặc business error).
 */
export function extractApiErrorMessage(err, fallback = 'Thao tác thất bại, vui lòng thử lại.') {
  const data = err?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const details = data.errors
      .map((item) => (item?.field ? `${item.field}: ${item.message}` : item?.message))
      .filter(Boolean)
      .join('; ');
    if (details) return details;
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

/**
 * Chuyển mảng `attributes` trả về từ Backend thành map `{ [typeCode]: string[] }`.
 */
export function buildAttributeSelectionMap(attributes = []) {
  const map = {};
  if (!Array.isArray(attributes)) return map;
  for (const group of attributes) {
    if (!group?.typeCode) continue;
    const ids = Array.isArray(group.values)
      ? group.values.map((v) => v?.id).filter(Boolean)
      : [];
    if (ids.length > 0) {
      map[group.typeCode] = ids;
    }
  }
  return map;
}

/**
 * Trả về map các giá trị đã gắn nhưng hiện có `isActive === false` theo từng `typeCode`.
 */
export function buildInactiveSelectedValuesMap(attributes = []) {
  const map = {};
  if (!Array.isArray(attributes)) return map;
  for (const group of attributes) {
    if (!group?.typeCode || !Array.isArray(group.values)) continue;
    const inactive = group.values.filter((v) => v && v.isActive === false);
    if (inactive.length > 0) {
      map[group.typeCode] = inactive;
    }
  }
  return map;
}

/**
 * Tạo payload `attributes` gửi lên `POST` hoặc `PATCH` Product / Variant.
 * - Khi tạo mới: chỉ gửi các nhóm có ít nhất 1 giá trị được chọn.
 * - Khi cập nhật: chỉ gửi nhóm đã thay đổi so với lúc mở form.
 */
export function buildAttributesPayload({
  types = [],
  selectionMap = {},
  existingAttributes = [],
  isCreating = false,
}) {
  const typeCodes = new Set(types.map((t) => t.code).filter(Boolean));
  const initial = buildAttributeSelectionMap(existingAttributes);

  const payload = [];
  for (const typeCode of typeCodes) {
    const rawIds = Array.isArray(selectionMap[typeCode]) ? selectionMap[typeCode] : [];
    const uniqueIds = [...new Set(rawIds.filter(Boolean))];
    if (isCreating && uniqueIds.length === 0) continue;
    const previous = initial[typeCode] || [];
    if (!isCreating && uniqueIds.length === previous.length && uniqueIds.every(id => previous.includes(id))) continue;
    payload.push({ typeCode, valueIds: uniqueIds });
  }
  return payload;
}

export function requireSavedRecord(response, expectedId) {
  const record = response?.data;
  if (response?.success !== true || typeof record?.id !== 'string' || !record.id ||
      (expectedId && record.id !== expectedId)) {
    throw new Error('Phản hồi lưu dữ liệu từ máy chủ không hợp lệ.');
  }
  return record;
}

/**
 * Kiểm tra các nhóm `isRequired === true` trước khi submit form.
 */
export function findMissingRequiredAttributeGroup(types = [], selectionMap = {}) {
  for (const group of types) {
    if (!group?.isRequired) continue;
    const selected = Array.isArray(selectionMap[group.code]) ? selectionMap[group.code] : [];
    if (selected.length === 0) {
      return group;
    }
  }
  return null;
}
