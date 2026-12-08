// ==========================================
// 1. VAI TRÒ NGƯỜI DÙNG (ROLES)
// ==========================================
export const ROLES = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
  STAFF: 'STAFF',
};
export const ADMIN_PORTAL_ROLES = [ROLES.ADMIN, ROLES.STAFF];

// ==========================================
// 2. TRẠNG THÁI ĐƠN HÀNG (ORDER STATUS)
// ==========================================
export const ORDER_STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SHIPPING: 'SHIPPING',
  READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  COMPLETED: 'COMPLETED',
  CANCELED: 'CANCELED',
};

export const ORDER_STATUS_MAP = {
  [ORDER_STATUS.PENDING]: {
    label: 'Chờ xác nhận',
    color: 'bg-amber-50 text-amber-800 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  [ORDER_STATUS.PROCESSING]: {
    label: 'Đang chuẩn bị hàng',
    color: 'bg-blue-50 text-blue-800 border-blue-200',
    dotColor: 'bg-blue-500',
  },
  [ORDER_STATUS.SHIPPING]: {
    label: 'Đang giao hàng',
    color: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotColor: 'bg-indigo-500',
  },
  [ORDER_STATUS.READY_FOR_PICKUP]: {
    label: 'Chờ nhận tại cửa hàng',
    color: 'bg-purple-50 text-purple-800 border-purple-200',
    dotColor: 'bg-purple-500',
  },
  [ORDER_STATUS.COMPLETED]: {
    label: 'Giao thành công',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  [ORDER_STATUS.CANCELED]: {
    label: 'Đã hủy',
    color: 'bg-rose-50 text-rose-800 border-rose-200',
    dotColor: 'bg-rose-500',
  },
};

// ==========================================
// 3. PHƯƠNG THỨC & TRẠNG THÁI THANH TOÁN
// ==========================================
export const PAYMENT_METHOD = {
  COD: 'COD',
  VNPAY: 'VNPAY',
  PAYOS: 'PAYOS',
};

export const PAYMENT_METHOD_LABEL = {
  [PAYMENT_METHOD.COD]: 'Thanh toán khi nhận hàng (COD)',
  [PAYMENT_METHOD.VNPAY]: 'Thanh toán trực tuyến (VNPay)',
  [PAYMENT_METHOD.PAYOS]: 'Chuyển khoản QR (PayOS)',
};

export const PAYMENT_STATUS = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
};

export const PAYMENT_STATUS_MAP = {
  [PAYMENT_STATUS.UNPAID]: {
    label: 'Chưa thanh toán',
    color: 'bg-stone-100 text-stone-700 border-stone-200',
  },
  [PAYMENT_STATUS.PAID]: {
    label: 'Đã thanh toán',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

// ==========================================
// 4. HÌNH THỨC NHẬN HÀNG & ĐƠN VỊ VẬN CHUYỂN
// ==========================================
export const DELIVERY_TYPE = {
  PICKUP: 'PICKUP',
  SHIPPING: 'SHIPPING',
};

export const DELIVERY_TYPE_LABEL = {
  [DELIVERY_TYPE.PICKUP]: 'Nhận trực tiếp tại cửa hàng',
  [DELIVERY_TYPE.SHIPPING]: 'Giao hàng tận nơi',
};

export const SHIPPING_PROVIDER = {
  GHTK: 'GHTK',
  VTP: 'VTP',
  VNPOST: 'VNPOST',
  AHAMOVE: 'AHAMOVE',
};

// ==========================================
// 5. LOCAL STORAGE KEYS
// ==========================================
export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'ceramic_access_token',
  REFRESH_TOKEN: 'ceramic_refresh_token',
  USER_INFO: 'ceramic_user_info',
  CART_LOCAL: 'ceramic_cart_local',
};

// ==========================================
// 6. TRẠNG THÁI & LÝ DO ĐỔI TRẢ (RETURN TICKET)
// ==========================================
export const RETURN_STATUS = {
  DRAFT_INSPECTING: 'DRAFT_INSPECTING',
  CANCELLED_BY_CUSTOMER: 'CANCELLED_BY_CUSTOMER',
  TICKET_SUBMITTED: 'TICKET_SUBMITTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
};

export const RETURN_STATUS_MAP = {
  [RETURN_STATUS.DRAFT_INSPECTING]: {
    label: 'Đang quét ảnh AI',
    color: 'bg-amber-50 text-amber-800 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  [RETURN_STATUS.CANCELLED_BY_CUSTOMER]: {
    label: 'Khách đã hủy',
    color: 'bg-stone-100 text-stone-600 border-stone-200',
    dotColor: 'bg-stone-400',
  },
  [RETURN_STATUS.TICKET_SUBMITTED]: {
    label: 'Chờ duyệt hoàn tiền',
    color: 'bg-blue-50 text-blue-800 border-blue-200',
    dotColor: 'bg-blue-500',
  },
  [RETURN_STATUS.APPROVED]: {
    label: 'Đã duyệt hoàn tiền',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  [RETURN_STATUS.REJECTED]: {
    label: 'Đã từ chối',
    color: 'bg-rose-50 text-rose-800 border-rose-200',
    dotColor: 'bg-rose-500',
  },
};

export const RETURN_REASONS = [
  { value: 'DAMAGED_IN_TRANSIT', label: 'Vỡ hoặc nứt trong quá trình vận chuyển' },
  { value: 'DEFECTIVE_PRODUCT', label: 'Lỗi men, nứt chân chim lò nung, lỗi kỹ thuật gốm' },
  { value: 'WRONG_ITEM', label: 'Xưởng giao sai tác phẩm hoặc sai phân loại' },
  { value: 'NOT_AS_DESCRIBED', label: 'Tác phẩm không đúng như mô tả / hình ảnh' },
  { value: 'OTHER', label: 'Lý do khác' },
];

// ==========================================
// 7. ROUTE PATH CONSTANTS
// ==========================================
export const ROUTES = {
  HOME: '/',
  PRODUCTS: '/products',
  COLLECTION: '/collection',
  PRODUCT: '/product',
  PRODUCT_DETAIL: '/products/:id',
  PRODUCT_AR: '/ar/:id',
  CART: '/cart',
  CHECKOUT: '/checkout',
  PAYMENT_RETURN: '/payment/vnpay-return',
  MY_ORDERS: '/my-orders',
  MY_ORDER_DETAIL: '/my-orders/:id',
  RETURN_REQUEST: '/return-request/:orderId',
  PROFILE: '/profile',
  CHAT: '/chat',
  CHAT_CONVERSATION: '/chat/:conversationId',
  POLICIES: '/policies',
  POLICY_DETAIL: '/policies/:code',
  UNSUBSCRIBE: '/unsubscribe',
  LOGIN: '/login',
  REGISTER: '/register',

  // Admin routes
  ADMIN: {
    DASHBOARD: '/admin',
    PRODUCTS: '/admin/products',
    ATTRIBUTES: '/admin/attributes',
    CATEGORIES: '/admin/categories',
    ORDERS: '/admin/orders',
    RETURNS: '/admin/returns',
    USERS: '/admin/users',
    REVIEWS: '/admin/reviews',
    NEWSLETTER: '/admin/newsletter',
    POLICIES: '/admin/policies',
  },
};
