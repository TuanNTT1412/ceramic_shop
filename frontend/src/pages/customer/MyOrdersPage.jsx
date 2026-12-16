import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useAddToCart, useToast } from '../../context';
import {
  ROUTES,
  PAYMENT_METHOD,
  RETURN_STATUS_MAP,
  RETURN_REASONS,
} from '../../constants';
import { orderApi, paymentApi, reviewApi, returnApi } from '../../api';
import { Skeleton } from '../../components/ui/Skeleton';
import { Pagination } from '../../components/shared';
import { formatCurrency, formatDate, getErrorMessage } from '../../utils/format';

const RETURN_REASON_LABELS = Object.fromEntries(RETURN_REASONS.map((r) => [r.value, r.label]));
const RETURN_WINDOW_DAYS = 7;
const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
const AI_ORIGIN = (import.meta.env.VITE_AI_URL || 'https://ai.gomsuhuunhat.io.vn').replace(/\/+$/, '');
const resolveMediaUrl = (url) => {
  if (typeof url !== 'string' || !url.trim()) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};
const resolveAiMediaUrl = (url) => {
  if (typeof url !== 'string' || !url.trim()) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${AI_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

function formatCountdownMMSS(remainingMs) {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
const ordersByAccount = new WeakMap();
const EMPTY_ORDERS = [];

export const MyOrdersPage = () => {
  const { isAuthenticated, user } = useAuth();
  return isAuthenticated && user ? <MyOrdersContent key={user.id} account={user} /> : null;
};

const MyOrdersContent = ({ account }) => {
  const [orderResult, setOrderResult] = useState(null);
  const [returnRequests, setReturnRequests] = useState([]);
  const [returnsLoaded, setReturnsLoaded] = useState(false);
  const [failedQuery, setFailedQuery] = useState(null);
  const isMounted = useRef(false);
  const latestRequest = useRef(0);
  const activeQuery = useRef(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshedExpiredIdsRef = useRef(new Set());
  const [refreshingOrderId, setRefreshingOrderId] = useState(null);
  const [isReordering, setIsReordering] = useState(false);
  const [activeStatus, setActiveStatus] = useState('all'); // all, pending, processing, shipping, ready_for_pickup, completed, canceled, returns
  const [searchQuery, setSearchQuery] = useState('');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const effectiveStatus = activeStatus === 'returns' ? 'all' : activeStatus;
  const effectiveSearch = activeStatus === 'returns' ? '' : search;
  const effectivePage = activeStatus === 'returns' ? 1 : currentPage;
  const queryKey = JSON.stringify([effectiveStatus, effectiveSearch, effectivePage]);
  const result = orderResult?.key === queryKey ? orderResult.data : ordersByAccount.get(account)?.get(queryKey);
  const orderList = result?.orders ?? null;
  const orders = orderList ?? EMPTY_ORDERS;
  const totalPages = result?.totalPages ?? 0;

  // Modals state
  const [reviewModalData, setReviewModalData] = useState(null); // { title }
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewContent, setReviewContent] = useState("");
  const [reviewImages, setReviewImages] = useState([]);

  const [cancelModalOrder, setCancelModalOrder] = useState(null); // { code, id }
  const [cancelReason, setCancelReason] = useState(
    "Tôi muốn thay đổi mẫu sản phẩm khác",
  );
  const [returnDetailModalData, setReturnDetailModalData] = useState(null);
  const [aiPreviewImage, setAiPreviewImage] = useState(null); // { url, label, isAnnotated }

  const addToCart = useAddToCart();
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = searchQuery.trim();
      if (keyword === search) return;
      setCurrentPage(1);
      setSearch(keyword);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, search]);

  // Tải danh sách đơn hàng thực tế từ Backend
  const fetchOrders = useCallback(async () => {
    if (activeQuery.current !== queryKey) return false;
    const requestId = ++latestRequest.current;
    try {
      const [res, returnsRes] = await Promise.all([
        orderApi.getMyOrders({
          page: effectivePage,
          search: effectiveSearch || undefined,
          orderStatus:
            effectiveStatus === 'all'
              ? undefined
              : effectiveStatus.toUpperCase(),
        }),
        returnApi.getMyReturns().catch(() => null),
      ]);
      if (requestId !== latestRequest.current) return false;
      if (!Array.isArray(res?.data?.orders)) throw new Error('Dữ liệu đơn hàng không hợp lệ');

      const returnsList = returnsRes?.data || [];
      const activeReturns = Array.isArray(returnsList)
        ? returnsList.filter((ret) => ret.status !== 'CANCELLED_BY_CUSTOMER')
        : [];
      setReturnRequests(activeReturns);
      setReturnsLoaded(true);
      const returnsByOrderDetailId = {};
      activeReturns.forEach((ret) => {
        if (ret.orderDetailId && !returnsByOrderDetailId[ret.orderDetailId]) {
          returnsByOrderDetailId[ret.orderDetailId] = ret;
        }
      });

      const statusMap = {
        PENDING: { label: 'Chờ xác nhận', color: 'bg-amber-50 text-amber-800', icon: 'hourglass_empty' },
        PROCESSING: { label: 'Đang chuẩn bị', color: 'bg-blue-50 text-blue-800', icon: 'sync' },
        SHIPPING: { label: 'Đang giao hàng', color: 'bg-indigo-50 text-indigo-800', icon: 'local_shipping' },
        READY_FOR_PICKUP: { label: 'Chờ nhận tại xưởng', color: 'bg-purple-50 text-purple-800', icon: 'storefront' },
        COMPLETED: { label: 'Đã hoàn thành', color: 'bg-emerald-50 text-emerald-800', icon: 'check_circle' },
        CANCELED: { label: 'Đã hủy đơn', color: 'bg-rose-50 text-rose-800', icon: 'cancel' },
      };

      const vnpayStates = {};
      const vnpayOrders = res.data.orders.filter(
        (o) => o.paymentMethod === PAYMENT_METHOD.VNPAY
      );
      if (vnpayOrders.length > 0) {
        await Promise.all(
          vnpayOrders.map(async (o) => {
            try {
              const payRes = await paymentApi.getVnpayOrderPayment(o.id);
              if (payRes?.data) {
                vnpayStates[o.id] = payRes.data;
              }
            } catch {
              // Bỏ qua nếu không lấy được chi tiết giao dịch VNPay
            }
          })
        );
      }
      if (requestId !== latestRequest.current) return false;

      const now = new Date();
      const formatted = res.data.orders.map((o) => {
        const vnpState = vnpayStates[o.id];
        const effectivePaymentStatus = vnpState?.paymentStatus || o.paymentStatus;
        const effectiveOrderStatus = vnpState?.orderStatus || o.orderStatus;
        const effectiveExpiresAt = vnpState?.paymentExpiresAt || o.paymentExpiresAt;
        const effectivePaidAt = vnpState?.paidAt || o.paidAt;
        const currentStatus = statusMap[effectiveOrderStatus] || statusMap.PENDING;
        const isVnpay = o.paymentMethod === PAYMENT_METHOD.VNPAY;
        const isVnpayExpired =
          isVnpay && effectiveExpiresAt ? new Date(effectiveExpiresAt).getTime() <= now.getTime() : false;

        let paymentMethodText;
        if (isVnpay) {
          paymentMethodText =
            effectivePaymentStatus === 'PAID'
              ? 'VNPay: Đã thanh toán'
              : isVnpayExpired
              ? 'VNPay: Hết hạn thanh toán'
              : 'VNPay: Chưa thanh toán';
        } else if (o.paymentMethod === PAYMENT_METHOD.PAYOS) {
          paymentMethodText =
            effectivePaymentStatus === 'PAID' ? 'PayOS: Đã thanh toán' : 'PayOS: Chờ thanh toán';
        } else {
          paymentMethodText =
            effectivePaymentStatus === 'PAID'
              ? 'COD: Đã thanh toán'
              : 'COD: Thanh toán khi nhận hàng';
        }

        return {
          id: o.id,
          code: o.orderCode,
          date: new Date(o.createdAt).toLocaleDateString('vi-VN'),
          time: formatDate(o.createdAt, true) || new Date(o.createdAt).toLocaleString('vi-VN'),
          status: effectiveOrderStatus,
          cancelReason: o.cancelReason,
          statusLabel: currentStatus.label,
          statusColor: currentStatus.color,
          statusIcon: currentStatus.icon,
          totalAmount: o.totalAmount,
          totalPrice: formatCurrency(o.totalAmount),
          paymentMethod: o.paymentMethod,
          paymentStatus: effectivePaymentStatus,
          paymentExpiresAt: effectiveExpiresAt,
          paidAt: effectivePaidAt,
          isVnpayExpired,
          paymentMethodText,
          paymentBadgeColor:
            effectivePaymentStatus === 'PAID'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-amber-50 text-amber-800',
          deliveryType: o.deliveryType === 'PICKUP' ? 'Nhận tại cửa hàng' : 'Giao hàng tận nơi',
          pickupAddress: o.deliveryType === 'PICKUP' ? {
            title: 'Xưởng Gốm Sứ Nghệ Thuật Hữu Nhật',
            desc: 'Đào Xá, Phú Thọ, Việt Nam (08:30 – 18:00)',
            hotline: '09874.555.46',
          } : null,
          canCancel:
            ['PENDING', 'PROCESSING'].includes(effectiveOrderStatus) &&
            effectivePaymentStatus === 'UNPAID',
          canPay:
            isVnpay &&
            effectiveOrderStatus === 'PENDING' &&
            effectivePaymentStatus === 'UNPAID' &&
            Boolean(effectiveExpiresAt) &&
            !isVnpayExpired,
          hasReviewedAll: (o.orderDetails || []).length > 0 && (o.orderDetails || []).every((d) => Boolean(d.review)),
          hasReviewedAny: (o.orderDetails || []).some((d) => Boolean(d.review)),
          hasReturnableItems: (o.orderDetails || []).some((d) => d.product?.isReturnable === true),
          isWithinReturnWindow: (() => {
            const completedRef = o.completedAt || o.updatedAt;
            if (!completedRef) return true;
            return (
              Date.now() <=
              new Date(completedRef).getTime() + RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000
            );
          })(),
          items: (o.orderDetails || []).map((d) => ({
            id: d.id,
            variantId: d.variantId,
            title: d.productName,
            variant: d.classification || d.variantName || 'Tác phẩm gốm sứ nghệ thuật',
            spec: d.classification || d.variantName || 'Tác phẩm gốm sứ nghệ thuật',
            price: d.unitPrice ?? d.price ?? 0,
            quantity: d.quantity,
            isReturnable: d.product?.isReturnable === true,
            returnRequest: returnsByOrderDetailId[d.id] || null,
            image:
              d.variant?.images?.find((img) => img.isPrimary)?.imageUrl ||
              d.variant?.images?.[0]?.imageUrl ||
              d.variant?.images?.[0]?.url ||
              d.imageUrl ||
              '/images/product-1.jpg',
            review: d.review ? {
              id: d.review.id,
              rating: d.review.rating,
              comment: d.review.comment,
              images: d.review.images || [],
            } : null,
          })),
        };
      });
      const totalPages = res.data.pagination?.totalPages ?? 0;
      const lastPage = Math.max(totalPages, 1);
      if (currentPage > lastPage) {
        setCurrentPage(lastPage);
        return true;
      }
      const snapshot = { orders: formatted, totalPages, total: res.data.pagination?.total ?? null };
      const pages = ordersByAccount.get(account) ?? new Map();
      if (!pages.has(queryKey) && pages.size >= 20) pages.delete(pages.keys().next().value);
      pages.set(queryKey, snapshot);
      ordersByAccount.set(account, pages);
      setOrderResult({ key: queryKey, data: snapshot });
      setFailedQuery(null);
      return true;
    } catch (err) {
      console.warn('Lỗi tải danh sách đơn hàng:', err?.message);
      if (requestId === latestRequest.current) setFailedQuery(queryKey);
      return false;
    }
  }, [account, effectivePage, effectiveSearch, effectiveStatus, queryKey]);

  useEffect(() => {
    isMounted.current = true;
    activeQuery.current = queryKey;
    void fetchOrders();
    return () => {
      isMounted.current = false;
      activeQuery.current = null;
      latestRequest.current += 1;
    };
  }, [fetchOrders, queryKey]);

  useEffect(() => {
    const hasActiveCountdown = orders.some(
      (o) =>
        o.paymentMethod === PAYMENT_METHOD.VNPAY &&
        o.status === "PENDING" &&
        o.paymentStatus === "UNPAID" &&
        o.paymentExpiresAt &&
        new Date(o.paymentExpiresAt).getTime() > nowMs,
    );
    if (!hasActiveCountdown) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [orders, nowMs]);

  useEffect(() => {
    const newlyExpired = orders.filter(
      (o) =>
        o.paymentMethod === PAYMENT_METHOD.VNPAY &&
        o.status === "PENDING" &&
        o.paymentStatus === "UNPAID" &&
        o.paymentExpiresAt &&
        new Date(o.paymentExpiresAt).getTime() <= nowMs &&
        !refreshedExpiredIdsRef.current.has(o.id),
    );
    if (newlyExpired.length > 0) {
      newlyExpired.forEach((o) => refreshedExpiredIdsRef.current.add(o.id));
      void fetchOrders();
    }
  }, [orders, nowMs, fetchOrders]);

  useEffect(() => {
    const hasExpiredPendingVnpay = orders.some(
      (o) =>
        o.paymentMethod === PAYMENT_METHOD.VNPAY &&
        o.status === "PENDING" &&
        o.paymentStatus === "UNPAID" &&
        o.paymentExpiresAt &&
        new Date(o.paymentExpiresAt).getTime() <= nowMs,
    );
    if (!hasExpiredPendingVnpay) return;
    const pollTimer = setInterval(() => {
      void fetchOrders();
    }, 5000);
    return () => clearInterval(pollTimer);
  }, [orders, nowMs, fetchOrders]);

  const cachedOrdersById = useMemo(() => {
    const map = new Map();
    const pages = ordersByAccount.get(account);
    if (pages) {
      pages.forEach((snap) => {
        snap?.orders?.forEach((o) => {
          if (o?.id) map.set(o.id, o);
        });
      });
    }
    orders.forEach((o) => {
      if (o?.id) map.set(o.id, o);
    });
    return map;
  }, [account, orders]);

  const latestReturnByDetailId = useMemo(() => {
    const map = {};
    returnRequests.forEach((ret) => {
      if (ret.orderDetailId && !map[ret.orderDetailId]) {
        map[ret.orderDetailId] = ret.id;
      }
    });
    return map;
  }, [returnRequests]);

  const filteredReturns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return returnRequests.filter((ret) => {
      if (!query) return true;
      const matchedOrder = cachedOrdersById.get(ret.orderId);
      const matchedItem = matchedOrder?.items?.find((it) => it.id === ret.orderDetailId);
      return (
        ret.returnCode?.toLowerCase().includes(query) ||
        ret.order?.orderCode?.toLowerCase().includes(query) ||
        ret.orderDetail?.productName?.toLowerCase().includes(query) ||
        matchedOrder?.code?.toLowerCase().includes(query) ||
        matchedItem?.title?.toLowerCase().includes(query)
      );
    });
  }, [returnRequests, searchQuery, cachedOrdersById]);
  // Xử lý Hủy đơn (Khớp Prisma enum CANCELED & quy tắc VNPay)
  const handleConfirmCancel = async () => {
    if (!cancelModalOrder) return;
    try {
      await orderApi.cancelMyOrder(cancelModalOrder.id, { cancelReason });
      if (!isMounted.current) return;
      latestRequest.current += 1;
      const updatedOrders = (ordersByAccount.get(account)?.get(queryKey)?.orders ?? orders).map((o) => {
        if (o.id !== cancelModalOrder.id) return o;
        return {
          ...o,
          status: 'CANCELED',
          statusLabel: 'Đã hủy đơn',
          statusColor: 'bg-[#fee2e2] text-[#b91c1c]',
          statusIcon: 'cancel',
          cancelReason,
          canCancel: false,
          canPay: false,
        };
      });
      const pages = ordersByAccount.get(account);
      pages?.clear();
      if (activeQuery.current === queryKey && result) {
        const visibleOrders = activeStatus === 'all'
          ? updatedOrders
          : updatedOrders.filter((o) => o.id !== cancelModalOrder.id);
        const snapshot = {
          ...result,
          orders: visibleOrders,
          total: result.total === null ? null : Math.max(0, result.total - (updatedOrders.length - visibleOrders.length)),
        };
        pages?.set(queryKey, snapshot);
        setOrderResult({ key: queryKey, data: snapshot });
        void fetchOrders();
      }
      toast.success(`Đã hủy đơn ${cancelModalOrder.code} thành công.`);
    } catch (apiErr) {
      toast.error(
        getErrorMessage(
          apiErr,
          "Không thể hủy đơn hàng lúc này. Vui lòng kiểm tra lại.",
        ),
      );
      fetchOrders();
    } finally {
      setCancelModalOrder(null);
    }
  };

  const handleRetryVnpay = async (order) => {
    try {
      const res = await paymentApi.startVnpayCheckout(order.id);
      const checkoutUrl = res?.data?.checkoutUrl;
      if (!checkoutUrl) {
        throw new Error("Không nhận được liên kết thanh toán VNPay.");
      }
      if (res?.data?.reference) {
        sessionStorage.setItem(
          "vnpay_pending_order",
          JSON.stringify({ orderId: order.id, reference: res.data.reference }),
        );
      }
      window.location.assign(checkoutUrl);
    } catch (err) {
      toast.error(getErrorMessage(err, "Không thể khởi tạo thanh toán VNPay."));
      void fetchOrders();
    }
  };

  const handleRefreshVnpayOrder = async (order) => {
    if (!order?.id || refreshingOrderId === order.id) return;
    setRefreshingOrderId(order.id);
    try {
      await paymentApi.getVnpayOrderPayment(order.id);
      if (await fetchOrders()) {
        toast.info(`Đã cập nhật trạng thái đơn ${order.code}.`);
      } else {
        toast.error('Chưa thể cập nhật trạng thái đơn hàng lúc này.');
      }
    } catch (err) {
      toast.error(
        getErrorMessage(err, 'Chưa thể cập nhật trạng thái đơn hàng lúc này.'),
      );
    } finally {
      setRefreshingOrderId(null);
    }
  };

  // Mua lại tác phẩm
  const handleReorder = async (order) => {
    if (isReordering) return;

    setIsReordering(true);
    try {
      let addedItems = 0;
      for (const item of order.items) {
        if (!item.variantId) {
          toast.error(`Không tìm thấy phân loại của ${item.title}.`);
          continue;
        }

        if (await addToCart(item.variantId, item.quantity)) {
          addedItems += 1;
        }
      }

      if (addedItems === 0) return;
      if (addedItems < order.items.length) {
        toast.warning(
          `Chỉ thêm được ${addedItems}/${order.items.length} mục của đơn ${order.code} vào giỏ hàng.`,
        );
      }
      navigate(ROUTES.CART);
    } finally {
      setIsReordering(false);
    }
  };

  // Tải ảnh đánh giá từ máy
  const handleReviewImagesUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    if (reviewImages.length + files.length > 5) {
      toast.warning("Tối đa 5 hình ảnh feedback.");
    }

    const slots = Math.max(0, 5 - reviewImages.length);
    files.slice(0, slots).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (loadEvt) => {
        if (loadEvt.target?.result) {
          setReviewImages((prev) => [...prev, loadEvt.target.result]);
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  // Gửi hoặc cập nhật đánh giá
  const handleSubmitReview = async () => {
    if (reviewContent.trim().length < 10) {
      toast.warning("Vui lòng chia sẻ cảm nhận từ 10 ký tự trở lên.");
      return;
    }
    const orderDetailId = reviewModalData?.orderDetailId;
    if (!orderDetailId) {
      toast.warning("Không tìm thấy thông tin sản phẩm để đánh giá.");
      return;
    }

    try {
      // Chỉ gửi ảnh nếu là URL hợp lệ (backend validate z.string().url())
      const validUrls = reviewImages.filter(
        (img) =>
          typeof img === "string" &&
          (img.startsWith("http://") || img.startsWith("https://")),
      );

      if (reviewModalData?.reviewId) {
        // Cập nhật đánh giá đã có
        await reviewApi.updateReview(reviewModalData.reviewId, {
          rating: reviewStars,
          comment: reviewContent.trim(),
          images: validUrls,
        });
        toast.success("Cập nhật đánh giá tác phẩm thành công!");
      } else {
        // Gửi mới đánh giá
        await reviewApi.createReview({
          orderDetailId,
          rating: reviewStars,
          comment: reviewContent.trim(),
          images: validUrls,
        });
        toast.success(
          "Đã gửi đánh giá thành công! Cảm ơn quý khách đã chia sẻ trải nghiệm.",
        );
      }

      setReviewModalData(null);
      setReviewContent("");
      setReviewImages([]);
      setReviewStars(5);
      fetchOrders();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        "Không thể lưu đánh giá, vui lòng thử lại";
      toast.error(msg);
    }
  };

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-screen pb-20">
      {/* Top Background Ambient Glow */}
      <div className="relative w-full overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[720px] h-[320px] bg-gradient-to-b from-primary-fixed/40 via-surface-container/20 to-transparent dark:from-primary/10 dark:via-transparent blur-3xl pointer-events-none -z-10" />

        <div className="max-w-6xl mx-auto px-6 sm:px-8 lg:px-12 pt-8 pb-16">
          {/* ========================================================= */}
          {/* PAGE HEADER WITH WARM EDITORIAL ACCENT */}
          {/* ========================================================= */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10">
            <div>
              <h1 className="font-headline text-4xl sm:text-5xl text-on-surface dark:text-[#FAF3EA] font-semibold tracking-tight">
                Đơn Hàng &amp; Đánh Giá Của Tôi
              </h1>
              <p className="text-sm sm:text-base text-on-surface-variant dark:text-[#FAF3EA] mt-2 font-body max-w-xl leading-relaxed">
                Theo dõi hành trình từng kiện tác phẩm gốm sứ nghệ thuật và chia
                sẻ cảm nhận thưởng lãm cùng Hữu Nhật.
              </p>
            </div>

            {/* Search Bar with warm surface */}
            <div className="w-full md:w-80 relative">
              <label className="sr-only" htmlFor="order-search">
                Tìm kiếm theo tên sản phẩm hoặc mã đơn hàng
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3.5 text-on-surface-variant dark:text-[#FAF3EA] text-[20px] pointer-events-none">
                  search
                </span>
                <input
                  id="order-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo ORD-, RET- hoặc tên tác phẩm..."
                  className="w-full pl-10 pr-4 py-2.5 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#FAF3EA] placeholder:text-outline text-sm rounded-lg shadow-sm focus:outline-none focus:bg-surface-container-low dark:focus:bg-[#181411] transition-all font-body"
                />
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* STATUS FILTER TABS (PRISMA ORDER STATUS) */}
          {/* ========================================================= */}
          <div className="w-full overflow-x-auto pb-3 mb-8 scrollbar-none">
            <div className="inline-flex items-center gap-2 p-1.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl">
              {[
                { key: "all", label: "Tất cả" },
                { key: "pending", label: "Chờ xác nhận" },
                { key: "processing", label: "Đang xử lý" },
                { key: "shipping", label: "Đang giao hàng" },
                { key: "ready_for_pickup", label: "Chờ nhận tại cửa hàng" },
                { key: "completed", label: "Hoàn thành" },
                { key: "canceled", label: "Đã hủy" },
                { key: "returns", label: "Trả hàng / Hoàn tiền" },
              ].map((tab) => {
                const isActive = activeStatus === tab.key;
                const count = isActive
                  ? tab.key === 'returns'
                    ? returnsLoaded
                      ? filteredReturns.length
                      : null
                    : result?.total
                  : null;
                return (
                  <button
                    key={tab.key}
                    onClick={() => {
                      setActiveStatus(tab.key);
                      setCurrentPage(1);
                    }}
                    type="button"
                    className={`status-tab px-4 py-2 rounded-lg text-xs transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      isActive
                        ? "font-semibold bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] text-primary shadow-sm"
                        : "font-medium text-on-surface-variant dark:text-[#FAF3EA] hover:text-on-surface dark:hover:text-[#FAF3EA]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    {count != null && <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        isActive
                          ? "bg-primary/10 text-primary font-bold"
                          : "bg-surface-variant dark:bg-[var(--dark-bg-card-elevated)] text-on-surface-variant dark:text-[#FAF3EA]"
                      }`}
                    >
                      {count}
                    </span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ========================================================= */}
          {/* ORDERS & RETURNS FEED */}
          {/* ========================================================= */}
          <div className="flex flex-col gap-8">
            {activeStatus === 'returns' && returnsLoaded ? (
              filteredReturns.length === 0 ? (
                <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-12 text-center space-y-3 shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]">
                  <span className="material-symbols-outlined text-4xl text-outline">
                    assignment_return
                  </span>
                  <h3 className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-semibold">
                    Chưa có phiếu trả hàng / hoàn tiền nào
                  </h3>
                  <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                    Các yêu cầu đổi trả hoặc hoàn tiền theo từng tác phẩm sẽ hiển thị độc lập tại đây.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveStatus('completed')}
                    className="inline-block mt-2 px-5 py-2.5 bg-primary text-on-primary text-xs font-semibold rounded-lg shadow-sm hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    Xem Đơn Đã Hoàn Thành
                  </button>
                </div>
              ) : (
                filteredReturns.map((ret) => {
                  const statusMeta = RETURN_STATUS_MAP[ret.status] || {
                    label: ret.status,
                    color: 'bg-stone-100 text-stone-700 border-stone-200',
                    dotColor: 'bg-stone-400',
                  };
                  const matchedOrder = cachedOrdersById.get(ret.orderId);
                  const matchedItem = matchedOrder?.items?.find((it) => it.id === ret.orderDetailId);
                  const itemImage =
                    matchedItem?.image ||
                    resolveMediaUrl(ret.aiInspection?.capturedImages?.truoc) ||
                    '/images/product-1.jpg';
                  const itemTitle = ret.orderDetail?.productName || matchedItem?.title || 'Tác phẩm gốm sứ';
                  const itemSpec = ret.orderDetail?.classification || matchedItem?.spec || 'Tiêu chuẩn';
                  const unitPrice = ret.orderDetail?.unitPrice ?? matchedItem?.price ?? 0;
                  const quantity = ret.orderDetail?.quantity ?? matchedItem?.quantity ?? 1;
                  const subTotal = ret.orderDetail?.subTotal ?? unitPrice * quantity;
                  const isLatestTicketForItem =
                    !latestReturnByDetailId[ret.orderDetailId] ||
                    latestReturnByDetailId[ret.orderDetailId] === ret.id;
                  const isReturnableItem = matchedItem ? matchedItem.isReturnable : true;
                  const withinWindow = matchedOrder ? matchedOrder.isWithinReturnWindow : true;
                  const canContinueDraft =
                    ret.status === 'DRAFT_INSPECTING' &&
                    isLatestTicketForItem &&
                    isReturnableItem &&
                    withinWindow;
                  const canReinspect =
                    ret.status === 'REJECTED' &&
                    isLatestTicketForItem &&
                    isReturnableItem &&
                    withinWindow;

                  return (
                    <article
                      key={ret.id}
                      data-return-status={ret.status}
                      className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-5 relative transition-all hover:shadow-md border border-outline-variant/20 dark:border-[var(--dark-border)]"
                    >
                      {/* Return Card Header */}
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 bg-surface-container-low/40 dark:bg-[var(--dark-bg-section-alt)] -mx-6 -mt-6 sm:-mx-8 sm:-mt-8 px-6 sm:px-8 pt-6 sm:pt-7 rounded-t-2xl">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-xs font-bold text-primary tracking-wider bg-primary/10 px-2.5 py-1 rounded">
                            {ret.returnCode}
                          </span>
                          <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-label">
                            {formatDate(ret.createdAt, true)}
                          </span>
                          {(ret.order?.orderCode || matchedOrder?.code) && (
                            <>
                              <span className="text-xs text-on-surface-variant/40 dark:text-[#FAF3EA]">•</span>
                              <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                                Đơn hàng:{' '}
                                <span className="font-mono font-semibold text-on-surface dark:text-[#FAF3EA]">
                                  {ret.order?.orderCode || matchedOrder?.code}
                                </span>
                              </span>
                            </>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${statusMeta.color}`}
                        >
                          {statusMeta.dotColor && (
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`} />
                          )}
                          {statusMeta.label}
                        </span>
                      </div>

                      {/* Returned Item Row */}
                      <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center justify-between py-1">
                        <div className="flex gap-4 items-center min-w-0">
                          <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)]">
                            <img
                              alt={itemTitle}
                              src={itemImage}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex flex-col gap-1 min-w-0">
                            <h3 className="font-headline text-lg sm:text-xl text-on-surface dark:text-[#FAF3EA] font-semibold tracking-tight truncate">
                              {itemTitle}
                            </h3>
                            <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body">
                              {itemSpec}
                            </p>
                            <div className="flex items-center gap-2 text-xs text-on-surface dark:text-[#FAF3EA] mt-0.5">
                              <span className="font-semibold">{formatCurrency(unitPrice)}</span>
                              <span className="text-on-surface-variant/70 dark:text-[#FAF3EA]">× {quantity}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                            Giá trị sản phẩm
                          </span>
                          <span className="text-base font-semibold text-on-surface dark:text-[#FAF3EA]">
                            {formatCurrency(subTotal)}
                          </span>
                        </div>
                      </div>

                      {/* Reason & Workshop Note */}
                      <div className="bg-surface-container-low/70 dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-4 flex flex-col gap-1.5 text-xs">
                        <div className="text-on-surface dark:text-[#FAF3EA]">
                          <span className="text-on-surface-variant dark:text-[#FAF3EA]/70">Lý do đổi trả: </span>
                          <strong className="font-semibold">{RETURN_REASON_LABELS[ret.reason] || ret.reason}</strong>
                        </div>
                        {ret.customerNote && (
                          <div className="text-on-surface-variant dark:text-[#FAF3EA]/80">
                            Mô tả khách hàng: {ret.customerNote}
                          </div>
                        )}
                        {ret.adminNote && (
                          <div className="text-amber-900 dark:text-amber-300 font-medium pt-1">
                            Phản hồi từ xưởng: {ret.adminNote}
                          </div>
                        )}
                      </div>

                      {/* Return Card Footer */}
                      <div className="pt-3 flex flex-wrap items-center justify-between gap-4 border-t border-surface-container-high/60 dark:border-[var(--dark-border)]">
                        <div className="flex flex-wrap items-center gap-5 text-xs">
                          {ret.aiInspection?.estimatedRefundAmount != null && (
                            <div>
                              <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                                AI đề xuất hoàn
                              </span>
                              <span className="font-mono font-semibold text-on-surface dark:text-[#FAF3EA]">
                                {formatCurrency(ret.aiInspection.estimatedRefundAmount)}
                              </span>
                            </div>
                          )}
                          {ret.status === 'APPROVED' && ret.refund?.refundAmount != null && (
                            <div>
                              <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                                Số tiền duyệt hoàn
                              </span>
                              <span className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(ret.refund.refundAmount)}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 ml-auto">
                          {canContinueDraft && (
                            <button
                              type="button"
                              onClick={() => navigate(`/return-request/${ret.orderId}?detailId=${ret.orderDetailId}`)}
                              className="px-4 py-2 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-xs font-semibold rounded-lg transition-all cursor-pointer"
                            >
                              Tiếp tục quét QR AI
                            </button>
                          )}
                          {canReinspect && (
                            <button
                              type="button"
                              onClick={() => navigate(`/return-request/${ret.orderId}?detailId=${ret.orderDetailId}`)}
                              className="px-4 py-2 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-xs font-semibold rounded-lg transition-all cursor-pointer"
                            >
                              Giám định lại
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setReturnDetailModalData({
                                order: matchedOrder || {
                                  id: ret.orderId,
                                  code: ret.order?.orderCode,
                                  hasReturnableItems: true,
                                },
                                item: matchedItem || {
                                  id: ret.orderDetailId,
                                  title: itemTitle,
                                  isReturnable: true,
                                },
                                ret,
                              })
                            }
                            className="px-4 py-2 bg-primary hover:bg-primary/90 text-on-primary text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                          >
                            Xem chi tiết phiếu
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )
            ) : orderList === null && failedQuery === queryKey ? (
              <div role="status" className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-12 text-center space-y-3 shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]">
                <p className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-semibold">
                  Chưa thể tải lịch sử đơn hàng.
                </p>
                <button
                  type="button"
                  className="text-primary font-semibold text-sm hover:underline cursor-pointer"
                  onClick={() => {
                    setFailedQuery(null);
                    void fetchOrders();
                  }}
                >
                  Thử lại
                </button>
              </div>
            ) : orderList === null ? (
              <div role="status" className="space-y-8">
                <span className="sr-only">Đang tải lịch sử đơn hàng</span>
                {[0, 1].map((slot) => (
                  <div key={slot} className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 space-y-4 border border-outline-variant/30 dark:border-[var(--dark-border)]">
                    <Skeleton className="h-5 w-36" />
                    <div className="flex items-center gap-4">
                      <Skeleton className="h-16 w-16 rounded-lg dark:bg-[var(--dark-bg-section-alt)]" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/3 dark:bg-[var(--dark-bg-section-alt)]" />
                        <Skeleton className="h-3 w-1/3 dark:bg-[var(--dark-bg-section-alt)]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : orders.length === 0 ? (
              <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-12 text-center space-y-3 shadow-sm border border-outline-variant/30 dark:border-[var(--dark-border)]">
                <span className="material-symbols-outlined text-4xl text-outline">
                  inventory_2
                </span>
                <h3 className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-semibold">
                  Không tìm thấy đơn hàng nào
                </h3>
                <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                  Quý khách có thể chọn danh mục khác hoặc thưởng lãm thêm các
                  tác phẩm mẻ lò mới.
                </p>
                <Link
                  to={ROUTES.COLLECTION}
                  className="inline-block mt-2 px-5 py-2.5 bg-primary text-on-primary text-xs font-semibold rounded-lg shadow-sm hover:bg-primary/90 transition-all"
                >
                  Khám Phá Bộ Sưu Tập
                </Link>
              </div>
            ) : (
              orders.map((order) => (
                <article
                  key={order.id}
                  data-order-status={order.status}
                  className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-6 relative transition-all hover:shadow-md"
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-5 bg-surface-container-low/40 dark:bg-[var(--dark-bg-section-alt)] -mx-6 -mt-6 sm:-mx-8 sm:-mt-8 px-6 sm:px-8 pt-6 sm:pt-7 rounded-t-2xl">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-xs font-bold text-on-surface dark:text-[#FAF3EA] tracking-wider bg-surface-container dark:bg-[var(--dark-bg-card)] px-2.5 py-1 rounded">
                        {order.code}
                      </span>
                      <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-label">
                        {order.time}
                      </span>
                      <span className="text-xs text-on-surface-variant/40 dark:text-[#FAF3EA]">
                        •
                      </span>
                      <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                        {order.deliveryType}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${order.statusColor}`}
                      >
                        {order.statusDotColor && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${order.statusDotColor} animate-pulse`}
                          />
                        )}
                        {order.statusLabel}
                      </span>

                      {order.paymentMethodText && (
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium ${order.paymentBadgeColor}`}
                        >
                          {order.paymentMethodText}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Processing / Workshop / Tracking / Cancel info banners */}
                  {order.workshopNote && (
                    <div className="bg-surface-container-low/70 dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-4 flex items-center gap-3 text-xs text-on-surface dark:text-[#FAF3EA]">
                      <p className="leading-relaxed">
                        <strong>Quy trình tuyển gốm:</strong> Nghệ nhân đang
                        kiểm tra men và bọc đệm rơm 5 lớp để bảo vệ cốt gốm khi
                        luân chuyển.
                      </p>
                    </div>
                  )}

                  {order.pickupAddress && (
                    <div className="bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                      <div className="flex items-start gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                          <span className="material-symbols-outlined text-[20px]">
                            pin_drop
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-on-surface dark:text-[#FAF3EA] text-sm block">
                            {order.pickupAddress.title}
                          </span>
                          <span>{order.pickupAddress.desc}</span>
                          <div className="text-primary font-medium mt-1">
                            Hotline hỗ trợ: {order.pickupAddress.hotline}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-2 w-full sm:w-auto">
                        <a
                          href="https://maps.app.goo.gl/9HbHiyZLUzeWutEK9"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#FAF3EA] hover:text-primary rounded-lg text-xs font-medium border border-outline-variant dark:border-[var(--dark-border)] transition-colors cursor-pointer"
                        >
                          Xem chỉ đường cửa hàng
                        </a>
                        <a
                          href="https://www.facebook.com/gomsunghethuathuunhat/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 bg-surface-container dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#FAF3EA] hover:text-primary rounded-lg text-xs font-medium hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors cursor-pointer"
                        >
                          Liên hệ cửa hàng
                        </a>
                      </div>
                    </div>
                  )}

                  {order.successNote && (
                    <div className="bg-[#f6f0e8] dark:bg-[var(--dark-bg-section-alt)] rounded-xl px-4 py-2.5 text-xs text-[#15803d] font-medium">
                      <span>{order.successNote}</span>
                    </div>
                  )}

                  {order.paymentMethod === PAYMENT_METHOD.VNPAY &&
                    ((order.status === "PENDING" &&
                      order.paymentStatus === "UNPAID" &&
                      order.paymentExpiresAt) ||
                      order.paidAt) &&
                    (() => {
                      const showCountdown =
                        order.status === "PENDING" &&
                        order.paymentStatus === "UNPAID" &&
                        Boolean(order.paymentExpiresAt);
                      const remainingMs = showCountdown
                        ? new Date(order.paymentExpiresAt).getTime() - nowMs
                        : 0;
                      const isExpiredNow = showCountdown && remainingMs <= 0;

                      return (
                        <div
                          className={`rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                            isExpiredNow
                              ? "bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200"
                              : "bg-surface-container-low/70 dark:bg-[var(--dark-bg-section-alt)] text-on-surface-variant dark:text-[#FAF3EA]"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5 text-primary">
                              schedule
                            </span>
                            <div className="space-y-1">
                              {order.paymentStatus === "PAID" &&
                                order.paidAt && (
                                  <p>
                                    Đã thanh toán VNPay lúc:{" "}
                                    <strong>
                                      {formatDate(order.paidAt, true)}
                                    </strong>
                                  </p>
                                )}
                              {showCountdown && (
                                <p>
                                  {isExpiredNow ? (
                                    <span className="font-semibold text-rose-700 dark:text-rose-300">
                                      Đã hết thời gian thanh toán — đang chờ hệ
                                      thống cập nhật trạng thái đơn...
                                    </span>
                                  ) : (
                                    <>
                                      Thời gian thanh toán còn lại:{" "}
                                      <span className="font-mono font-bold text-primary text-sm">
                                        {formatCountdownMMSS(remainingMs)}
                                      </span>
                                    </>
                                  )}
                                </p>
                              )}
                            </div>
                          </div>
                          {isExpiredNow && order.status === "PENDING" && (
                            <button
                              type="button"
                              disabled={refreshingOrderId === order.id}
                              onClick={() => handleRefreshVnpayOrder(order)}
                              className="shrink-0 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {refreshingOrderId === order.id
                                ? "Đang cập nhật..."
                                : "Cập nhật trạng thái"}
                            </button>
                          )}
                        </div>
                      );
                    })()}

                  {order.cancelReason && (
                    <div className="bg-surface-container-low/80 dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-4 text-xs text-[#b91c1c]">
                      <span className="leading-relaxed">
                        Lý do hủy: {order.cancelReason}
                      </span>
                    </div>
                  )}

                  {/* Items List */}
                  <div className="flex flex-col gap-5">
                    {order.items.map((item, itIdx) => (
                      <div
                        key={itIdx}
                        className="flex flex-col sm:flex-row gap-5 items-start sm:items-center justify-between py-1"
                      >
                        <div className="flex gap-4 items-center min-w-0">
                          {/* Khung ảnh vuông theo phong cách */}
                          <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)]">
                            <img
                              alt={item.title}
                              src={item.image}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex flex-col gap-1 min-w-0">
                            <h3 className="font-headline text-lg sm:text-xl text-on-surface dark:text-[#FAF3EA] font-semibold tracking-tight truncate">
                              {item.title}
                            </h3>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-body">
                                {item.spec}
                              </p>
                              {!item.isReturnable && (
                                <span className="text-[10px] text-stone-500 dark:text-stone-400 font-sans italic bg-stone-100 dark:bg-stone-800/60 px-1.5 py-0.5 rounded">
                                  Độc bản • Không áp dụng đổi trả
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-on-surface dark:text-[#FAF3EA] mt-0.5">
                              <span className="font-semibold">
                                {formatCurrency(item.price)}
                              </span>
                              <span className="text-on-surface-variant/70 dark:text-[#FAF3EA]">
                                × {item.quantity}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          {order.status === "COMPLETED" && (
                            item.returnRequest ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setReturnDetailModalData({ order, item, ret: item.returnRequest })}
                                  className={`px-3 py-1.5 border text-[11px] font-semibold rounded-lg transition-all cursor-pointer ${
                                    item.returnRequest.status === "APPROVED"
                                      ? "border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                                      : item.returnRequest.status === "REJECTED"
                                      ? "border-rose-300 dark:border-rose-700/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                                      : item.returnRequest.status === "TICKET_SUBMITTED"
                                      ? "border-blue-300 dark:border-blue-700/60 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                                      : "border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                                  }`}
                                >
                                  {RETURN_STATUS_MAP[item.returnRequest.status]?.label || item.returnRequest.status}
                                </button>
                                {item.returnRequest.status === "DRAFT_INSPECTING" && item.isReturnable && order.isWithinReturnWindow && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/return-request/${order.id}?detailId=${item.id}`)}
                                    className="px-3 py-1.5 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-[11px] font-semibold rounded-lg transition-all cursor-pointer"
                                  >
                                    Tiếp tục quét QR AI
                                  </button>
                                )}
                                {item.returnRequest.status === "REJECTED" && item.isReturnable && order.isWithinReturnWindow && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/return-request/${order.id}?detailId=${item.id}`)}
                                    className="px-3 py-1.5 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-[11px] font-semibold rounded-lg transition-all cursor-pointer"
                                  >
                                    Giám định lại
                                  </button>
                                )}
                              </>
                            ) : item.isReturnable && order.isWithinReturnWindow ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/return-request/${order.id}?detailId=${item.id}`)}
                                className="px-3 py-1.5 border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-[11px] font-semibold rounded-lg transition-all cursor-pointer"
                              >
                                Yêu cầu trả hàng
                              </button>
                            ) : null
                          )}

                          {order.items.length === 1 && (
                            <div className="text-right ml-2">
                              <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] block">
                                {order.status === "CANCELED" ||
                                order.status === "CANCELLED"
                                  ? "Giá trị đơn hủy"
                                  : order.status === "READY_FOR_PICKUP"
                                    ? "Tổng cần thanh toán"
                                    : "Tổng thanh toán"}
                              </span>
                              <span
                                className={`text-base font-semibold ${
                                  order.status === "CANCELED" ||
                                  order.status === "CANCELLED"
                                    ? "text-on-surface-variant/80 dark:text-[#FAF3EA]"
                                    : "text-primary"
                                }`}
                              >
                                {order.totalPrice ||
                                  formatCurrency(order.totalAmount)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Hiển thị tổng thanh toán nếu đơn có nhiều hơn 1 sản phẩm */}
                  {order.items.length > 1 && (
                    <div className="pt-3 pb-1 flex items-center justify-between border-t border-outline-variant/30 dark:border-[var(--dark-border)] text-xs">
                      <span className="text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                        Tổng cộng ({order.items.length} món gốm):
                      </span>
                      <div className="text-right">
                        <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA] block">
                          {order.status === "CANCELED" ||
                          order.status === "CANCELLED"
                            ? "Giá trị đơn hủy"
                            : order.status === "READY_FOR_PICKUP"
                              ? "Tổng cần thanh toán"
                              : "Tổng thanh toán"}
                        </span>
                        <span className="text-base font-semibold text-primary">
                          {order.totalPrice ||
                            formatCurrency(order.totalAmount)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Thông tin vận chuyển tinh gọn & thực tế (Cho đơn SHIPPING) */}
                  {order.status === "SHIPPING" && (
                    <div className="bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]">
                            Đơn vị vận chuyển:{" "}
                            {order.shippingProvider || "Đang bàn giao"}
                          </span>
                          {order.trackingCode && (
                            <span className="text-xs font-mono bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] px-2 py-0.5 rounded border border-outline-variant dark:border-[var(--dark-border)] font-semibold text-primary">
                              {order.trackingCode}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                          {order.shippingNote ||
                            "Kiện gốm đang trên đường vận chuyển, bọc chống sốc đa tầng."}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                        {order.trackingCode && (
                          <button
                            type="button"
                            onClick={() => {
                              if (order.trackingCode) {
                                navigator.clipboard?.writeText(
                                  order.trackingCode,
                                );
                                toast.success(
                                  `Đã sao chép mã vận đơn: ${order.trackingCode}`,
                                );
                              }
                            }}
                            className="px-3.5 py-2 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-medium rounded-lg transition-all border border-outline-variant dark:border-[var(--dark-border)] cursor-pointer"
                          >
                            Sao chép mã
                          </button>
                        )}
                        <a
                          href={
                            order.trackingUrl ||
                            `https://i.ghtk.vn/${order.trackingCode || ""}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 bg-primary hover:bg-primary/90 text-on-primary text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
                        >
                          Tra cứu bưu cục
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Card Bottom / Action Row */}
                  {order.status === "PENDING" &&
                    (() => {
                      const isExpiredNow =
                        order.paymentMethod === PAYMENT_METHOD.VNPAY &&
                        order.paymentStatus === "UNPAID" &&
                        Boolean(order.paymentExpiresAt) &&
                        new Date(order.paymentExpiresAt).getTime() <= nowMs;
                      const canPayNow = order.canPay && !isExpiredNow;

                      return (
                        <div className="pt-4 flex flex-wrap items-center justify-end gap-3 border-t border-surface-container-high/60">
                          {order.canCancel && (
                            <button
                              type="button"
                              onClick={() => setCancelModalOrder(order)}
                              className="px-4 py-2 rounded-lg text-xs font-medium text-error hover:bg-error-container/40 active:scale-95 transition-all bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] cursor-pointer"
                            >
                              Hủy đơn
                            </button>
                          )}
                          {canPayNow && (
                            <button
                              type="button"
                              onClick={() =>
                                order.paymentMethod === PAYMENT_METHOD.VNPAY
                                  ? handleRetryVnpay(order)
                                  : toast.info(
                                      "Đang chuyển hướng sang cổng thanh toán...",
                                    )
                              }
                              className="px-5 py-2 rounded-lg text-xs font-semibold text-on-primary bg-primary hover:bg-primary/90 active:scale-95 transition-all shadow-sm cursor-pointer"
                            >
                              Thanh toán lại VNPay
                            </button>
                          )}
                        </div>
                      );
                    })()}

                  {order.status === "PROCESSING" && (
                    <div className="pt-4 flex flex-wrap items-center justify-end gap-3 border-t border-surface-container-high/60">
                      {order.canCancel && (
                        <button
                          type="button"
                          onClick={() => setCancelModalOrder(order)}
                          className="px-4 py-2 rounded-lg text-xs font-medium text-error hover:bg-error-container/40 active:scale-95 transition-all bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] cursor-pointer"
                        >
                          Hủy đơn
                        </button>
                      )}
                      <a
                        href="https://www.facebook.com/gomsunghethuathuunhat/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-semibold rounded-lg transition-all cursor-pointer"
                      >
                        Liên hệ hỗ trợ
                      </a>
                    </div>
                  )}

                  {order.status === "COMPLETED" && (
                    <div className="pt-4 flex items-center justify-end gap-3 border-t border-surface-container-high/60">
                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        disabled={isReordering}
                        className="px-4 py-2 border border-outline-variant dark:border-[var(--dark-border)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-semibold rounded-lg transition-all cursor-pointer"
                      >
                        Mua lại tác phẩm
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const firstItem = order.items?.[0];
                          const existingReview = firstItem?.review;
                          setReviewModalData({
                            orderId: order.id,
                            orderDetailId: firstItem?.id,
                            reviewId: existingReview?.id || null,
                            items: order.items || [],
                            title: order.items.map((i) => i.title).join(" & "),
                          });
                          if (existingReview) {
                            setReviewStars(existingReview.rating || 5);
                            setReviewContent(existingReview.comment || "");
                            setReviewImages(existingReview.images || []);
                          } else {
                            setReviewStars(5);
                            setReviewContent("");
                            setReviewImages([]);
                          }
                        }}
                        className={`px-5 py-2.5 text-xs font-semibold rounded-lg shadow-sm active:scale-95 transition-all cursor-pointer ${
                          order.hasReviewedAny
                            ? "bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] hover:bg-surface-container-highest dark:hover:bg-[var(--dark-bg-card-elevated)] text-on-surface dark:text-[#FAF3EA] border border-outline-variant/50 dark:border-[var(--dark-border)]"
                            : "bg-primary hover:bg-primary/90 text-on-primary"
                        }`}
                      >
                        {order.hasReviewedAny
                          ? "Chỉnh sửa đánh giá"
                          : "Viết đánh giá kèm ảnh"}
                      </button>
                    </div>
                  )}

                  {(order.status === "CANCELED" ||
                    order.status === "CANCELLED") && (
                    <div className="pt-4 flex items-center justify-end border-t border-surface-container-high/60">
                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        disabled={isReordering}
                        className="px-4 py-2 border border-outline-variant dark:border-[var(--dark-border)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-semibold rounded-lg transition-all cursor-pointer"
                      >
                        Đặt lại đơn hàng
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
          {activeStatus !== 'returns' && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={(page) => {
                setCurrentPage(page);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* WRITE REVIEW MODAL (SAHARA WARM STYLE) */}
      {/* ========================================================= */}
      {reviewModalData && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setReviewModalData(null)}
        >
          <div
            className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl w-full max-w-lg p-6 sm:p-8 shadow-xl flex flex-col gap-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold tracking-wider text-primary uppercase font-label">
                  {reviewModalData.reviewId
                    ? "Cập nhật cảm nhận"
                    : "Chia sẻ cảm nhận"}
                </span>
                <h3 className="font-headline text-2xl font-semibold text-on-surface dark:text-[#FAF3EA] mt-1 truncate max-w-xs sm:max-w-md">
                  {reviewModalData.reviewId
                    ? "Chỉnh Sửa Đánh Giá"
                    : reviewModalData.title || "Đánh Giá Sản Phẩm"}
                </h3>
              </div>
              <button
                type="button"
                className="w-8 h-8 rounded-full bg-surface-container dark:bg-[var(--dark-bg-card)] flex items-center justify-center text-on-surface-variant dark:text-[#FAF3EA] hover:text-on-surface dark:hover:text-[#FAF3EA] cursor-pointer"
                onClick={() => setReviewModalData(null)}
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>

            {/* Selector nếu đơn có nhiều món */}
            {reviewModalData.items && reviewModalData.items.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]">
                  Chọn món gốm cần đánh giá:
                </label>
                <select
                  value={reviewModalData.orderDetailId}
                  onChange={(e) => {
                    const selId = e.target.value;
                    const selItem = reviewModalData.items.find(
                      (it) => it.id === selId,
                    );
                    const rev = selItem?.review;
                    setReviewModalData((prev) => ({
                      ...prev,
                      orderDetailId: selId,
                      reviewId: rev?.id || null,
                      title: selItem?.title || prev.title,
                    }));
                    if (rev) {
                      setReviewStars(rev.rating || 5);
                      setReviewContent(rev.comment || "");
                      setReviewImages(rev.images || []);
                    } else {
                      setReviewStars(5);
                      setReviewContent("");
                      setReviewImages([]);
                    }
                  }}
                  className="p-2.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-xs rounded-xl border border-outline-variant dark:border-[var(--dark-border)] text-on-surface dark:text-[#FAF3EA] focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {reviewModalData.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.title} ({it.variant}){" "}
                      {it.review ? "• (Đã đánh giá)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Rating Stars Selection */}
            <div className="flex flex-col items-center justify-center py-2 bg-surface-container-low/50 dark:bg-[var(--dark-bg-section-alt)] rounded-xl gap-2">
              <span className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                Chất lượng tác phẩm gốm sứ nghệ thuật:
              </span>
              <div className="flex items-center gap-1 text-surface-container-highest cursor-pointer">
                {[1, 2, 3, 4, 5].map((star) => (
                  <span
                    key={star}
                    onClick={() => setReviewStars(star)}
                    className={`material-symbols-outlined text-[32px] cursor-pointer transition-colors ${
                      reviewStars >= star
                        ? "text-primary"
                        : "text-outline-variant"
                    }`}
                    style={{ fontVariationSettings: '"FILL" 1' }}
                  >
                    star
                  </span>
                ))}
              </div>
              <span className="text-xs font-semibold text-primary">
                {reviewStars}/5 -{" "}
                {reviewStars === 5
                  ? "Rất ưng ý và tinh tế"
                  : reviewStars === 4
                    ? "Hài lòng về chất men"
                    : `${reviewStars} sao`}
              </span>
            </div>

            {/* Textarea */}
            <div className="flex flex-col gap-2">
              <label
                className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]"
                htmlFor="modal-review-content"
              >
                Cảm nhận chi tiết (Chất men, độ đầm tay, âm gõ, vân nứt hỏa
                biến...)
              </label>
              <textarea
                id="modal-review-content"
                rows={4}
                value={reviewContent}
                onChange={(e) => setReviewContent(e.target.value)}
                placeholder="Hãy kể về trải nghiệm khi thưởng gốm trong không gian của bạn..."
                className="w-full p-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-on-surface dark:text-[#FAF3EA] placeholder:text-outline text-xs rounded-xl focus:outline-none focus:ring-1 focus:ring-primary transition-all font-body resize-none"
              />
              <span className="text-[11px] text-on-surface-variant/70 dark:text-[#FAF3EA] text-right">
                Tối thiểu 10 ký tự chia sẻ cảm nhận thực tế
              </span>
            </div>

            {/* Photo Upload Box */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]">
                Thêm ảnh thực tế
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                <input
                  type="file"
                  id="modal-photo-upload"
                  multiple
                  accept="image/*"
                  onChange={handleReviewImagesUpload}
                  className="hidden"
                />
                <label
                  htmlFor="modal-photo-upload"
                  className="w-16 h-16 rounded-xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] flex flex-col items-center justify-center text-on-surface-variant dark:text-[#FAF3EA] gap-1 transition-all cursor-pointer border border-dashed border-outline-variant dark:border-[var(--dark-border)]"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    add_a_photo
                  </span>
                  <span className="text-[9px]">Tải ảnh</span>
                </label>

                {/* Previews */}
                {reviewImages.map((src, i) => (
                  <div
                    key={i}
                    className="relative w-16 h-16 rounded-xl overflow-hidden border border-outline-variant dark:border-[var(--dark-border)]"
                  >
                    <img
                      src={src}
                      alt="Feedback"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReviewImages((prev) =>
                          prev.filter((_, idx) => idx !== i),
                        )
                      }
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center text-[10px]"
                    >
                      ✕
                    </button>
                  </div>
                ))}

                <div className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed max-w-xs">
                  Khuyến khích góc chụp tự nhiên với ánh sáng ngày để cộng đồng
                  thưởng lãm rõ nhất chất gốm.
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                className="px-4 py-2 text-xs font-semibold text-on-surface-variant dark:text-[#FAF3EA] hover:text-on-surface dark:hover:text-[#FAF3EA] cursor-pointer"
                onClick={() => setReviewModalData(null)}
              >
                Để sau
              </button>
              <button
                type="button"
                onClick={handleSubmitReview}
                className="px-5 py-2.5 bg-primary text-on-primary text-xs font-semibold rounded-lg shadow-sm hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer"
              >
                <span>
                  {reviewModalData.reviewId
                    ? "Lưu Cập Nhật Đánh Giá"
                    : "Gửi Đánh Giá Tác Phẩm"}
                </span>
                <span className="material-symbols-outlined text-[15px]">
                  send
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* CANCEL ORDER MODAL */}
      {/* ========================================================= */}
      {cancelModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setCancelModalOrder(null)}
        >
          <div
            className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl w-full max-w-md p-6 sm:p-7 shadow-xl flex flex-col gap-5 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-10 rounded-full bg-error-container text-error flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">
                warning
              </span>
            </div>
            <div>
              <h3 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA]">
                Xác Nhận Hủy Đơn Hàng?
              </h3>
              <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mt-1.5 leading-relaxed">
                Đơn hàng{" "}
                <span className="font-mono font-bold text-on-surface dark:text-[#FAF3EA]">
                  {cancelModalOrder.code}
                </span>{" "}
                sẽ bị hủy ngay lập tức trên hệ thống xưởng nung.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <label
                className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]"
                htmlFor="modal-cancel-reason"
              >
                Lý do hủy đơn
              </label>
              <select
                id="modal-cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full p-2.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-xs rounded-lg text-on-surface dark:text-[#FAF3EA] focus:outline-none"
              >
                <option value="Tôi muốn thay đổi mẫu sản phẩm khác">
                  Tôi muốn thay đổi mẫu sản phẩm khác
                </option>
                <option value="Tôi muốn cập nhật lại địa chỉ nhận hàng">
                  Tôi muốn cập nhật lại địa chỉ nhận hàng
                </option>
                <option value="Đặt trùng lặp đơn hàng">
                  Đặt trùng lặp đơn hàng
                </option>
                <option value="Thay đổi kế hoạch tài chính cá nhân">
                  Thay đổi kế hoạch tài chính cá nhân
                </option>
                <option value="Lý do khác">Lý do khác</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                className="px-4 py-2 text-xs font-medium text-on-surface-variant dark:text-[#FAF3EA] cursor-pointer"
                onClick={() => setCancelModalOrder(null)}
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-2 bg-error text-on-error text-xs font-semibold rounded-lg shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                Xác nhận Hủy Đơn
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Xem Kết Quả Đổi Trả & Giám Định AI */}
      {returnDetailModalData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fadeIn"
          onClick={() => setReturnDetailModalData(null)}
        >
          <div
            className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] w-full max-w-2xl rounded-xl shadow-2xl border border-outline-variant/40 dark:border-[var(--dark-border)] overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-surface-container dark:bg-[var(--dark-bg-section-alt)] border-b border-outline-variant/30 dark:border-[var(--dark-border)] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono font-semibold text-primary uppercase tracking-wider">
                  Phiếu trả hàng #{returnDetailModalData.ret.returnCode}
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA] mt-0.5">
                  Kết Quả Giám Định &amp; Xử Lý Đổi Trả
                </h3>
                {(returnDetailModalData.item?.title || returnDetailModalData.ret.orderDetail?.productName) && (
                  <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA]/75 mt-0.5">
                    {returnDetailModalData.item?.title || returnDetailModalData.ret.orderDetail?.productName}
                    {(returnDetailModalData.order?.code || returnDetailModalData.ret.order?.orderCode)
                      ? ` • Đơn ${returnDetailModalData.order?.code || returnDetailModalData.ret.order?.orderCode}`
                      : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReturnDetailModalData(null)}
                className="w-8 h-8 rounded-md hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface-variant dark:text-[#FAF3EA] flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-lg bg-surface-container-low dark:bg-[var(--dark-bg-page)] border border-outline-variant/40 dark:border-[var(--dark-border)]">
                <div>
                  <span className="text-on-surface-variant dark:text-[#FAF3EA]/70">
                    Trạng thái phiếu:{" "}
                  </span>
                  <strong className="text-on-surface dark:text-[#FAF3EA]">
                    {RETURN_STATUS_MAP[returnDetailModalData.ret.status]?.label || returnDetailModalData.ret.status}
                  </strong>
                </div>
                <span className="font-mono text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70">
                  {formatDate(returnDetailModalData.ret.createdAt, true)}
                </span>
              </div>

              {returnDetailModalData.ret.adminNote && (
                <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 space-y-1">
                  <div className="font-semibold text-amber-900 dark:text-amber-300">
                    Phản hồi từ Xưởng Hữu Nhật:
                  </div>
                  <p className="text-amber-800 dark:text-[#FAF3EA] leading-relaxed">
                    {returnDetailModalData.ret.adminNote}
                  </p>
                </div>
              )}

              {returnDetailModalData.ret.aiInspection ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-surface-container-low dark:bg-[var(--dark-bg-page)] border border-outline-variant/40 dark:border-[var(--dark-border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                        Kết luận AI
                      </span>
                      <strong
                        className={
                          returnDetailModalData.ret.aiInspection
                            .aiDetectedDamage
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        {returnDetailModalData.ret.aiInspection.aiDetectedDamage
                          ? "Phát hiện hư hại"
                          : "Nguyên vẹn"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                        Mức hư hại
                      </span>
                      <strong className="font-mono text-on-surface dark:text-[#FAF3EA]">
                        {Math.round(
                          (returnDetailModalData.ret.aiInspection
                            .aiDamageScore || 0) * 100,
                        )}
                        %
                      </strong>
                    </div>
                    <div>
                      <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                        Loại khuyết tật
                      </span>
                      <strong className="text-on-surface dark:text-[#FAF3EA]">
                        {returnDetailModalData.ret.aiInspection.aiDefectType ||
                          "Không có"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 block">
                        {returnDetailModalData.ret.status === "APPROVED" &&
                        returnDetailModalData.ret.refund?.refundAmount != null
                          ? "Số tiền hoàn được duyệt"
                          : "AI đề xuất hoàn"}
                      </span>
                      <strong className="font-mono text-primary">
                        {formatCurrency(
                          returnDetailModalData.ret.status === "APPROVED" &&
                            returnDetailModalData.ret.refund?.refundAmount != null
                            ? returnDetailModalData.ret.refund.refundAmount
                            : returnDetailModalData.ret.aiInspection
                                .estimatedRefundAmount || 0,
                        )}
                      </strong>
                    </div>
                  </div>

                  {(() => {
                    const ai = returnDetailModalData.ret.aiInspection;
                    const captured = ai.capturedImages || {};
                    const result = ai.resultImages || {};
                    const defectList = Array.isArray(ai.defectDetails)
                      ? ai.defectDetails
                      : [];
                    const defectViews = new Set(
                      defectList
                        .map((d) => String(d?.view || "").toLowerCase())
                        .filter(Boolean),
                    );
                    const slots = [
                      { key: "truoc", altKey: "front", label: "Trước" },
                      { key: "sau", altKey: "back", label: "Sau" },
                      { key: "trai", altKey: "left", label: "Trái" },
                      { key: "phai", altKey: "right", label: "Phải" },
                    ]
                      .map((s) => {
                        const rawUrl = resolveAiMediaUrl(
                          captured[s.key] || captured[s.altKey],
                        );
                        const singleAnnotatedUrl = resolveAiMediaUrl(
                          result[`annotated_${s.altKey}`],
                        );
                        const tripletOverlayUrl = resolveAiMediaUrl(
                          result[s.altKey],
                        );
                        const hasDefect =
                          defectViews.has(s.altKey) || defectViews.has(s.key);
                        // Đồng bộ cả 4 góc đều ưu tiên hiển thị ảnh đã tách nền (singleAnnotatedUrl / panel 3), chỉ giữ badge Có lỗi theo hasDefect
                        const hasProcessedImg = Boolean(
                          singleAnnotatedUrl || tripletOverlayUrl,
                        );
                        const isAnnotated = Boolean(
                          hasDefect && hasProcessedImg,
                        );
                        const isTripletPanel = Boolean(
                          !singleAnnotatedUrl && tripletOverlayUrl,
                        );
                        const url = hasProcessedImg
                          ? singleAnnotatedUrl || tripletOverlayUrl
                          : rawUrl;
                        return {
                          ...s,
                          url,
                          fallbackUrl: rawUrl,
                          isAnnotated,
                          isTripletPanel,
                        };
                      })
                      .filter((s) => Boolean(s.url));
                    if (slots.length === 0) return null;
                    return (
                      <div>
                        <div className="font-semibold text-on-surface dark:text-[#FAF3EA] mb-2">
                          Ảnh giám định AI 4 góc{" "}
                          <span className="text-[11px] font-normal text-on-surface-variant">
                            (bấm vào ảnh để phóng to)
                          </span>
                          :
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {slots.map((s) => (
                            <div
                              key={s.key}
                              onClick={() =>
                                setAiPreviewImage({
                                  url: s.url,
                                  fallbackUrl: s.fallbackUrl,
                                  label: `Góc ${s.label}${s.isAnnotated ? " — Có khuyết tật" : " — Nguyên vẹn"}`,
                                  isAnnotated: s.isAnnotated,
                                  isTripletPanel: s.isTripletPanel,
                                })
                              }
                              className="rounded-lg overflow-hidden border border-outline-variant/40 dark:border-[var(--dark-border)] bg-surface-container-low dark:bg-[var(--dark-bg-page)] cursor-zoom-in group relative"
                            >
                              <div className="relative w-full aspect-square overflow-hidden">
                                <img
                                  src={s.url}
                                  alt={s.label}
                                  onError={(e) => {
                                    if (
                                      s.fallbackUrl &&
                                      e.currentTarget.src !== s.fallbackUrl
                                    ) {
                                      e.currentTarget.src = s.fallbackUrl;
                                    }
                                  }}
                                  className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 ${
                                    s.isTripletPanel ? "object-right" : "object-center"
                                  }`}
                                />
                                {s.isAnnotated && (
                                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-rose-600/90 text-white text-[10px] font-semibold">
                                    Có lỗi
                                  </span>
                                )}
                                <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/55 text-white flex items-center justify-center opacity-80 group-hover:opacity-100">
                                  <span className="material-symbols-outlined text-[15px]">
                                    zoom_in
                                  </span>
                                </span>
                              </div>
                              <div className="px-2 py-1 text-center text-[11px] font-medium text-on-surface-variant dark:text-[#FAF3EA]">
                                {s.label}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="p-6 text-center rounded-lg bg-surface-container-low dark:bg-[var(--dark-bg-page)] border border-outline-variant/40 dark:border-[var(--dark-border)] text-on-surface-variant dark:text-[#FAF3EA]/80">
                  Phiếu đổi trả chưa có kết quả quét AI. Vui lòng hoàn tất chụp
                  ảnh 4 góc qua mã QR để hệ thống phân tích.
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-surface-container dark:bg-[var(--dark-bg-section-alt)] border-t border-outline-variant/30 dark:border-[var(--dark-border)] flex justify-end gap-2">
              {(() => {
                const modalRet = returnDetailModalData.ret;
                const isLatestModalTicket =
                  !latestReturnByDetailId[modalRet.orderDetailId] ||
                  latestReturnByDetailId[modalRet.orderDetailId] === modalRet.id;
                const modalItemReturnable =
                  returnDetailModalData.item?.isReturnable ??
                  returnDetailModalData.order.hasReturnableItems;
                const modalWithinWindow =
                  returnDetailModalData.order?.isWithinReturnWindow ?? true;
                const canResumeModal =
                  modalRet.status === "DRAFT_INSPECTING" &&
                  isLatestModalTicket &&
                  modalItemReturnable &&
                  modalWithinWindow;
                const canReinspectModal =
                  modalRet.status === "REJECTED" &&
                  isLatestModalTicket &&
                  modalItemReturnable &&
                  modalWithinWindow;

                if (!canResumeModal && !canReinspectModal) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const ordId = returnDetailModalData.order.id;
                      const detailId =
                        returnDetailModalData.item?.id || modalRet.orderDetailId;
                      setReturnDetailModalData(null);
                      navigate(
                        detailId
                          ? `/return-request/${ordId}?detailId=${detailId}`
                          : `/return-request/${ordId}`,
                      );
                    }}
                    className="px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold cursor-pointer"
                  >
                    {canResumeModal ? "Tiếp tục quét QR AI" : "Giám định lại"}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => setReturnDetailModalData(null)}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox phóng to ảnh giám định AI ngay tại trang */}
      {aiPreviewImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setAiPreviewImage(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white text-xs px-1">
              <span className="font-semibold tracking-wide">
                {aiPreviewImage.label}
              </span>
              <button
                type="button"
                onClick={() => setAiPreviewImage(null)}
                className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                title="Đóng"
              >
                <span className="material-symbols-outlined text-[18px]">
                  close
                </span>
              </button>
            </div>
            {aiPreviewImage.isTripletPanel ? (
              <div className="max-h-[82vh] max-w-[82vh] w-full aspect-square rounded-xl overflow-hidden bg-black/40 shadow-2xl border border-white/15">
                <img
                  src={aiPreviewImage.url}
                  alt={aiPreviewImage.label}
                  onError={(e) => {
                    if (
                      aiPreviewImage.fallbackUrl &&
                      e.currentTarget.src !== aiPreviewImage.fallbackUrl
                    ) {
                      e.currentTarget.src = aiPreviewImage.fallbackUrl;
                    }
                  }}
                  className="w-full h-full object-cover object-right"
                />
              </div>
            ) : (
              <img
                src={aiPreviewImage.url}
                alt={aiPreviewImage.label}
                onError={(e) => {
                  if (
                    aiPreviewImage.fallbackUrl &&
                    e.currentTarget.src !== aiPreviewImage.fallbackUrl
                  ) {
                    e.currentTarget.src = aiPreviewImage.fallbackUrl;
                  }
                }}
                className="max-h-[82vh] max-w-full rounded-xl object-contain bg-black/40 shadow-2xl border border-white/15"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MyOrdersPage;
