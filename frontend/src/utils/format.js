import { STORAGE_KEYS } from '../constants';

/**
 * Định dạng số thành chuỗi tiền tệ VND (VD: 250000 -> "250.000 ₫")
 */
export function formatCurrency(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) {
    return '0 ₫';
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);
}

/**
 * Định dạng ngày giờ chuẩn Việt Nam (VD: "31/10/2026, 14:30")
 */
export function formatDate(dateString, withTime = true) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';

  const options = {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime && {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };

  return new Intl.DateTimeFormat('vi-VN', options).format(date);
}

/**
 * Định dạng số điện thoại chuẩn Việt Nam dạng chấm: 0911.111.111 (4-3-3 số)
 * Giữ nguyên chuỗi gốc nếu chứa ký tự không hợp lệ hoặc vượt quá 10 chữ số để validation báo đúng lỗi.
 * @param {string|number} phone
 * @returns {string}
 */
export function formatPhoneNumber(phone) {
  if (!phone) return '';
  const raw = String(phone);
  if (!/^\+?[\d.\s-]*$/.test(raw.trim())) {
    return raw;
  }

  let cleaned = raw.replace(/\D/g, '');

  // Xử lý tiền tố quốc tế 84 (chỉ khi đủ/đang nhập theo đầu 84)
  if (cleaned.startsWith('84') && cleaned.length > 9) {
    cleaned = '0' + cleaned.slice(2);
  }

  if (cleaned.length > 10) {
    return raw;
  }

  // Tối đa 10 chữ số chuẩn di động VN
  if (cleaned.length <= 4) {
    return cleaned;
  }
  if (cleaned.length <= 7) {
    return `${cleaned.slice(0, 4)}.${cleaned.slice(4)}`;
  }
  return `${cleaned.slice(0, 4)}.${cleaned.slice(4, 7)}.${cleaned.slice(7, 10)}`;
}

/**
 * Chuẩn hóa và kiểm tra số điện thoại di động Việt Nam.
 * Chấp nhận dấu chấm, khoảng trắng, dấu gạch ngang, tiền tố +84 hoặc 84.
 * Trả về { valid, phone, error } với phone là 10 chữ số bắt đầu bằng 0 khi hợp lệ.
 * @param {string|number} raw
 * @returns {{ valid: boolean, phone: string, error: string | null }}
 */
export function validateVietnamesePhone(raw) {
  if (raw === null || raw === undefined) {
    return { valid: false, phone: '', error: 'Vui lòng nhập số điện thoại người nhận' };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { valid: false, phone: '', error: 'Vui lòng nhập số điện thoại người nhận' };
  }

  if (!/^\+?[\d.\s-]+$/.test(trimmed)) {
    return {
      valid: false,
      phone: '',
      error: 'Số điện thoại chỉ được chứa chữ số (có thể ngăn cách bằng dấu chấm, khoảng trắng hoặc dấu gạch ngang)',
    };
  }

  let digits;
  if (trimmed.startsWith('+')) {
    const afterPlus = trimmed.slice(1).replace(/[.\s-]/g, '');
    if (!afterPlus.startsWith('84')) {
      return {
        valid: false,
        phone: '',
        error: 'Số điện thoại có dấu + phải bắt đầu bằng +84 hoặc dùng đầu số 03, 05, 07, 08, 09',
      };
    }
    digits = '0' + afterPlus.slice(2);
  } else {
    digits = trimmed.replace(/[.\s-]/g, '');
    if (digits.startsWith('84')) {
      digits = '0' + digits.slice(2);
    }
  }

  if (digits.length < 10) {
    return {
      valid: false,
      phone: '',
      error: 'Số điện thoại còn thiếu chữ số (cần đủ 10 chữ số, ví dụ: 0911.111.111)',
    };
  }

  if (digits.length > 10) {
    return {
      valid: false,
      phone: '',
      error: 'Số điện thoại vượt quá 10 chữ số (ví dụ: 0911.111.111)',
    };
  }

  if (!/^0[35789]\d{8}$/.test(digits)) {
    return {
      valid: false,
      phone: '',
      error: 'Số điện thoại phải bắt đầu bằng đầu số di động hợp lệ (03, 05, 07, 08, 09)',
    };
  }

  return { valid: true, phone: digits, error: null };
}

/**
 * Làm sạch số điện thoại chỉ còn 10 chữ số bắt đầu bằng 0 khi hợp lệ (không âm thầm xóa chữ cái).
 * @param {string|number} phone
 * @returns {string}
 */
export function cleanPhoneNumber(phone) {
  if (!phone) return '';
  const trimmed = String(phone).trim();
  if (!/^\+?[\d.\s-]+$/.test(trimmed)) {
    return trimmed;
  }
  let cleaned = trimmed.startsWith('+')
    ? trimmed.slice(1).replace(/[.\s-]/g, '')
    : trimmed.replace(/[.\s-]/g, '');
  if (cleaned.startsWith('84')) {
    cleaned = '0' + cleaned.slice(2);
  }
  return cleaned;
}

/**
 * Rút trích thông điệp lỗi thân thiện từ phản hồi Axios / BE
 */
export function getErrorMessage(error, defaultMessage = 'Đã có lỗi xảy ra. Vui lòng thử lại.') {
  if (!error) return defaultMessage;

  // Lỗi từ backend trả về cấu trúc chuẩn { success: false, message: "..." }
  if (error.response?.data?.message) {
    return error.response.data.message;
  }

  // Lỗi validation mảng errors
  if (error.response?.data?.errors && Array.isArray(error.response.data.errors)) {
    return error.response.data.errors.map(e => e.message || e).join(', ');
  }

  if (error.message) {
    if (error.message.includes('Network Error')) {
      return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng.';
    }
    return error.message;
  }

  return defaultMessage;
}

/**
 * Tiện ích truy xuất LocalStorage an toàn (chống crash khi JSON parse lỗi)
 */
export const storage = {
  get: (key, defaultValue = null) => {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultValue;
    } catch {
      return localStorage.getItem(key) || defaultValue;
    }
  },
  set: (key, value) => {
    try {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, serialized);
    } catch (e) {
      console.error('Storage set error:', e);
    }
  },
  remove: (key) => {
    localStorage.removeItem(key);
  },
  clearAuth: () => {
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER_INFO);
  },
};

const CLOUDINARY_UPLOAD_RE = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i;
const CLOUDINARY_EXISTING_TRANSFORM_RE = /^(?:s--[^/]+--|(?:w|h|c|f|q|dpr|ar|g|e|t)_[^/]+|[^/]*,[^/]*)$/i;

/**
 * Chèn tham số resize/nén an toàn cho URL ảnh Cloudinary chuẩn (không đụng ảnh local, Base64 hay URL có chữ ký)
 * @param {string} url
 * @param {{ width?: number, quality?: string, crop?: string }} options
 */
export function optimizeCloudinaryUrl(url, { width = 600, quality = 'auto', crop = 'limit' } = {}) {
  if (!url || typeof url !== 'string') return url;
  const match = url.match(CLOUDINARY_UPLOAD_RE);
  if (!match) return url;

  const [, prefix, rest] = match;
  const firstSegment = rest.split('/')[0] || '';
  if (CLOUDINARY_EXISTING_TRANSFORM_RE.test(firstSegment)) {
    return url;
  }

  return `${prefix}f_auto,q_${quality},w_${width},c_${crop}/${rest}`;
}
