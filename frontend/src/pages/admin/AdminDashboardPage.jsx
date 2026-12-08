import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants';
import { useAuth } from '../../context';
import { Skeleton } from '../../components/ui';
import { orderApi, productApi, categoryApi, reviewApi, userApi } from '../../api';
import { formatCurrency, formatDate } from '../../utils/format';

const INITIAL_DASHBOARD_STATS = {
  // Đơn hàng & Doanh thu
  revenueThisWeek: 0,
  grossRevenueThisWeek: 0,
  refundThisWeek: 0,
  totalOrders: 0,
  completedOrders: 0,
  pendingOrders: 0,
  shippingOrders: 0,
  pickupOrders: 0,
  recentOrders: [],

  // Kho tác phẩm & SKU
  totalProducts: 0,
  activeProducts: 0,
  totalVariants: 0,
  lowStockVariants: 0,

  // Danh mục
  totalCategories: 0,
  topCategoryName: null,

  // Đánh giá
  totalReviews: 0,
  averageRating: null,
  pendingReplyReviews: 0,

  // Người dùng
  totalUsers: null,
  totalCustomers: null,
  totalStaff: null,
};

export const AdminDashboardPage = () => {
  const { isAdmin } = useAuth();
  const [isLoading, setIsLoading] = useState(() => !orderApi.getCachedDashboardSummary());

  // Dữ liệu tổng hợp từ các API Backend thực tế
  const [stats, setStats] = useState(
    () => orderApi.getCachedDashboardSummary() || INITIAL_DASHBOARD_STATS
  );

  useEffect(() => {
    let isMounted = true;

    const fetchDashboardData = async () => {
      if (!orderApi.getCachedDashboardSummary()) {
        setIsLoading(true);
      }
      try {
        // 1. Gọi API thống kê chuyên biệt từ Backend (GET /orders/admin/stats)
        try {
          const statsRes = await orderApi.adminGetDashboardStats();
          if (!isMounted) return;
          if (statsRes?.data?.data) {
            const d = statsRes.data.data;
            const summary = {
              revenueThisWeek: d.revenueThisWeek || 0,
              grossRevenueThisWeek: d.grossRevenueThisWeek || 0,
              refundThisWeek: d.refundThisWeek || 0,
              totalOrders: d.totalOrders || 0,
              completedOrders: d.completedOrders || 0,
              pendingOrders: d.pendingOrders || 0,
              shippingOrders: d.shippingOrders || 0,
              pickupOrders: d.pickupOrders || 0,
              recentOrders: d.recentOrders || [],
              totalProducts: d.totalProducts || 0,
              activeProducts: d.activeProducts || 0,
              totalVariants: d.totalProducts || 0,
              lowStockVariants: 0,
              totalCategories: d.totalCategories || 0,
              topCategoryName: null,
              totalReviews: d.totalReviews || 0,
              averageRating: null,
              pendingReplyReviews: 0,
              totalUsers: d.totalUsers || 0,
              totalCustomers: d.totalUsers || 0,
              totalStaff: 0,
            };
            orderApi.setCachedDashboardSummary(summary);
            setStats(summary);
            setIsLoading(false);
            return;
          }
        } catch {
          // Fallback sang tổng hợp qua các API quản trị nếu cần
        }

        // 2. Gọi song song các API quản trị hiện có của hệ thống
        const [ordersRes, productsRes, categoriesRes, reviewsRes, usersRes] = await Promise.allSettled([
          orderApi.adminGetAllOrders(),
          productApi.adminGetProducts({ limit: 100 }),
          categoryApi.getCategories(),
          reviewApi.getAllReviews({ limit: 100 }),
          isAdmin ? userApi.adminGetUsers() : null,
        ]);

        if (!isMounted) return;

        // 1. Xử lý Đơn hàng & Doanh thu
        let ordersList = [];
        if (ordersRes.status === 'fulfilled') {
          const raw = ordersRes.value?.data;
          ordersList = Array.isArray(raw) ? raw : raw?.orders || [];
        }

        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

        let revenueThisWeek = 0;
        let completedCount = 0;
        let pendingCount = 0;
        let shippingCount = 0;
        let pickupCount = 0;

        ordersList.forEach((order) => {
          const orderDate = new Date(order.createdAt || 0);
          const isDeliveredOrCompleted =
            order.orderStatus === 'DELIVERED' ||
            order.orderStatus === 'COMPLETED' ||
            order.paymentStatus === 'PAID';

          if (isDeliveredOrCompleted && orderDate >= oneWeekAgo) {
            revenueThisWeek += Number(order.totalAmount || 0);
          }

          if (order.orderStatus === 'DELIVERED' || order.orderStatus === 'COMPLETED') {
            completedCount++;
          }
          if (order.orderStatus === 'PENDING') {
            pendingCount++;
          }
          if (order.orderStatus === 'SHIPPING') {
            shippingCount++;
          }
          if (order.deliveryType === 'PICKUP') {
            pickupCount++;
          }
        });

        // 2. Xử lý Sản phẩm & Biến thể SKU
        let productsList = [];
        if (productsRes.status === 'fulfilled') {
          const raw = productsRes.value?.data;
          productsList = Array.isArray(raw) ? raw : raw?.products || [];
        }

        let totalVariantsCount = 0;
        let lowStockCount = 0;
        let activeProductsCount = 0;

        productsList.forEach((prod) => {
          if (prod.isActive) activeProductsCount++;
          const variants = prod.variants || [];
          totalVariantsCount += variants.length;
          variants.forEach((v) => {
            if ((v.stockQuantity ?? 0) <= 5) {
              lowStockCount++;
            }
          });
        });

        // 3. Xử lý Danh mục
        let categoriesList = [];
        if (categoriesRes.status === 'fulfilled') {
          const raw = categoriesRes.value?.data;
          categoriesList = Array.isArray(raw) ? raw : raw?.categories || [];
        }

        // Tìm danh mục nhiều sản phẩm nhất
        let topCat = null;
        let maxProdCount = -1;
        categoriesList.forEach((cat) => {
          const pCount = cat._count?.products ?? (cat.products?.length || 0);
          if (pCount > maxProdCount) {
            maxProdCount = pCount;
            topCat = cat.name;
          }
        });

        // 4. Xử lý Đánh giá
        let reviewsList = [];
        if (reviewsRes.status === 'fulfilled') {
          const raw = reviewsRes.value?.data;
          reviewsList = Array.isArray(raw) ? raw : raw?.reviews || [];
        }

        let totalRatingSum = 0;
        let pendingReplyCount = 0;
        reviewsList.forEach((r) => {
          totalRatingSum += Number(r.rating || 0);
          if (!r.adminReply) pendingReplyCount++;
        });

        const avgRating =
          reviewsList.length > 0 ? (totalRatingSum / reviewsList.length).toFixed(1) : null;

        // 5. Xử lý Người dùng
        let usersList = [];
        let hasUserData = false;
        if (usersRes.status === 'fulfilled') {
          const raw = usersRes.value?.data;
          const uList = Array.isArray(raw) ? raw : raw?.users || [];
          if (uList.length > 0) {
            usersList = uList;
            hasUserData = true;
          }
        }

        const fallbackSummary = {
          revenueThisWeek,
          totalOrders: ordersList.length,
          completedOrders: completedCount,
          pendingOrders: pendingCount,
          shippingOrders: shippingCount,
          pickupOrders: pickupCount,
          recentOrders: ordersList.slice(0, 5),

          totalProducts: productsList.length,
          activeProducts: activeProductsCount,
          totalVariants: totalVariantsCount,
          lowStockVariants: lowStockCount,

          totalCategories: categoriesList.length,
          topCategoryName: topCat,

          totalReviews: reviewsList.length,
          averageRating: avgRating,
          pendingReplyReviews: pendingReplyCount,

          totalUsers: hasUserData ? usersList.length : null,
          totalCustomers: hasUserData ? usersList.filter((u) => u.role === 'CUSTOMER').length : null,
          totalStaff: hasUserData ? usersList.filter((u) => u.role !== 'CUSTOMER').length : null,
        };
        orderApi.setCachedDashboardSummary(fallbackSummary);
        setStats(fallbackSummary);
      } catch (err) {
        console.warn('Lỗi khi tải dữ liệu bảng điều khiển:', err?.message);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchDashboardData();

    return () => {
      isMounted = false;
    };
  }, [isAdmin]);

  return (
    <div className="flex flex-col gap-8 animate-fadeIn pb-16">
      {/* ========================================================= */}
      {/* 0. HEADER CONTEXT                                         */}
      {/* ========================================================= */}
      <div className="pb-6 border-b border-outline-variant/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl lg:text-4xl font-headline font-bold text-on-surface tracking-tight">
            Tổng Quan Hệ Thống Gốm Sứ Nghệ Thuật Hữu Nhật
          </h1>
          <p className="max-w-2xl text-xs md:text-sm text-on-surface-variant font-body mt-1 leading-relaxed">
            Tổng hợp toàn diện chỉ số kinh doanh, kho tác phẩm, điều vận đơn hàng và thẩm định từ khách hàng.
          </p>
        </div>
        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-primary font-medium">
            <span className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin"></span>
            <span>Đang cập nhật từ Database...</span>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* 1. KHU VỰC: DOANH THU & VẬN HÀNH ĐƠN HÀNG                  */}
      {/* ========================================================= */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-4 bg-primary rounded-full"></span>
            <h2 className="text-base font-headline font-bold text-on-surface">
              Chỉ Số Đơn Hàng &amp; Doanh Thu
            </h2>
          </div>
          <Link
            to={ROUTES.ADMIN.ORDERS}
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-0.5"
          >
            <span>Chi tiết đơn hàng</span>
            <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Doanh thu thuần tuần này & Tiền hoàn trả */}
          <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between hover:shadow-sm transition-all">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-label font-semibold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                  <span>Doanh thu thuần</span>
                  <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-sans font-bold">Thực tế</span>
                </span>
                <div className="text-xl font-headline font-bold text-primary mt-1">
                  {formatCurrency(stats.revenueThisWeek)}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[19px]">payments</span>
              </div>
            </div>

            {/* Chỉ số hoàn tiền từ Sổ cái hoàn tiền (Backend Đợt 5) */}
            <div className="mt-2.5 pt-2 border-t border-outline-variant/20 space-y-1 text-[11px]">
              <div className="flex items-center justify-between text-on-surface-variant font-medium">
                <span>Tiền hoàn trả:</span>
                <span className="font-semibold text-rose-700 font-mono">
                  {stats.refundThisWeek > 0 ? `-${formatCurrency(stats.refundThisWeek)}` : '0 ₫'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                <span>Đơn thành công:</span>
                <span className="font-semibold text-emerald-800 font-mono">{stats.completedOrders} đơn</span>
              </div>
            </div>
          </div>

          {/* Tổng đơn hàng */}
          <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between hover:shadow-sm transition-all">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-label font-semibold uppercase tracking-wider text-on-surface-variant">
                  Tổng đơn hàng
                </span>
                <div className="text-2xl font-headline font-bold text-on-surface mt-1">
                  {stats.totalOrders} <span className="text-xs font-normal text-on-surface-variant">đơn</span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-on-surface">
                <span className="material-symbols-outlined text-[19px]">receipt_long</span>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant/20 pt-2">
              <span>Đã hoàn thành:</span>
              <span className="font-bold text-emerald-800">{stats.completedOrders} đơn</span>
            </div>
          </div>

          {/* Chờ xác nhận (PENDING) */}
          <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between hover:shadow-sm transition-all relative overflow-hidden">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-label font-semibold uppercase tracking-wider text-primary">
                  Chờ duyệt (PENDING)
                </span>
                <div className="text-2xl font-headline font-bold text-primary mt-1">
                  {stats.pendingOrders} <span className="text-xs font-normal text-on-surface-variant">đơn</span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-primary-fixed flex items-center justify-center text-on-primary-fixed-variant">
                <span className="material-symbols-outlined text-[19px]">pending_actions</span>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant/20 pt-2">
              <span className="text-tertiary font-medium flex items-center gap-1">
                {stats.pendingOrders > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping"></span>
                )}
                {stats.pendingOrders > 0 ? 'Cần xử lý' : 'Đã duyệt hết'}
              </span>
              <span className="font-semibold text-on-surface">{stats.pendingOrders} đơn mới</span>
            </div>
          </div>

          {/* Đang giao (SHIPPING) */}
          <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between hover:shadow-sm transition-all">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-label font-semibold uppercase tracking-wider text-on-surface-variant">
                  Đang giao (SHIPPING)
                </span>
                <div className="text-2xl font-headline font-bold text-on-surface mt-1">
                  {stats.shippingOrders} <span className="text-xs font-normal text-on-surface-variant">kiện</span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed">
                <span className="material-symbols-outlined text-[19px]">local_shipping</span>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant/20 pt-2">
              <span className="text-secondary font-medium">Vận chuyển ngoại tỉnh</span>
              <span className="font-semibold text-on-surface">{stats.shippingOrders} đơn</span>
            </div>
          </div>

          {/* Tại Showroom (PICKUP) */}
          <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between hover:shadow-sm transition-all">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-label font-semibold uppercase tracking-wider text-on-surface-variant">
                  Tại Showroom (PICKUP)
                </span>
                <div className="text-2xl font-headline font-bold text-on-surface mt-1">
                  {stats.pickupOrders} <span className="text-xs font-normal text-on-surface-variant">đơn</span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center text-on-surface">
                <span className="material-symbols-outlined text-[19px]">storefront</span>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-on-surface-variant flex items-center justify-between border-t border-outline-variant/20 pt-2">
              <span>Nhận trực tiếp:</span>
              <span className="font-semibold text-primary">{stats.pickupOrders} đơn</span>
            </div>
          </div>
        </div>

        {/* Danh sách đơn hàng mới nhất từ DB */}
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">history</span>
              <h3 className="font-headline text-base font-bold text-on-surface">
                Đơn Hàng Gần Đây Trong Cơ Sở Dữ Liệu
              </h3>
            </div>
            <Link to={ROUTES.ADMIN.ORDERS} className="text-xs font-semibold text-primary hover:underline">
              Xem toàn bộ đơn
            </Link>
          </div>

          {isLoading && stats.recentOrders.length === 0 ? (
            <div role="status" aria-label="Đang tải danh sách đơn hàng gần đây" className="divide-y divide-outline-variant/20 mt-2">
              <span className="sr-only">Đang tải danh sách đơn hàng gần đây...</span>
              {[0, 1, 2, 3, 4].map((slot) => (
                <div key={slot} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <Skeleton className="w-16 h-4 rounded-sm" />
                    <Skeleton className="w-32 h-3.5 rounded-sm" />
                    <Skeleton className="w-20 h-3 rounded-sm hidden sm:block" />
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Skeleton className="w-20 h-4 rounded-sm" />
                    <Skeleton className="w-16 h-5 rounded-sm" />
                  </div>
                </div>
              ))}
            </div>
          ) : stats.recentOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-on-surface-variant">
              Chưa có đơn hàng nào được ghi nhận trong cơ sở dữ liệu.
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/20 mt-2">
              {stats.recentOrders.map((ord) => (
                <div key={ord.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono font-semibold text-on-surface">
                      #{ord.id.slice(-6).toUpperCase()}
                    </span>
                    <span className="text-on-surface-variant truncate">
                      {ord.receiverName || ord.customer?.name || 'Khách vãng lai'}
                    </span>
                    <span className="text-[11px] text-secondary hidden sm:inline">
                      {formatDate(ord.createdAt, false)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-bold text-primary">
                      {formatCurrency(ord.totalAmount)}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-surface-container-high text-on-surface">
                      {ord.orderStatus || 'PENDING'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ========================================================= */}
      {/* 2. KHU VỰC: KHO TÁC PHẨM & BIẾN THỂ SKU                    */}
      {/* ========================================================= */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-4 bg-primary rounded-full"></span>
            <h2 className="text-base font-headline font-bold text-on-surface">
              Kho Tác Phẩm &amp; Tồn Kho Men Nung
            </h2>
          </div>
          <Link
            to={ROUTES.ADMIN.PRODUCTS}
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-0.5"
          >
            <span>Quản lý tác phẩm</span>
            <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Tổng tác phẩm */}
          <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-secondary font-label">
                Tổng tác phẩm gốc
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-3xl font-sans font-bold text-on-surface tracking-tight">
                {stats.totalProducts}
              </span>
              <span className="text-xs text-secondary font-body">mã tác phẩm</span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-outline-variant/20 flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
              <span>Đang lưu trữ trong CSDL</span>
            </div>
          </div>

          {/* Card 2: Đang mở bán */}
          <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-secondary font-label">
                Đang mở bán
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-3xl font-sans font-bold text-primary tracking-tight">
                {stats.activeProducts}
              </span>
              <span className="text-xs text-secondary font-body">tác phẩm kích hoạt</span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-outline-variant/20 flex items-center gap-1.5 text-xs text-secondary font-medium">
              <span>
                {stats.totalProducts > 0
                  ? `${((stats.activeProducts / stats.totalProducts) * 100).toFixed(0)}% hiển thị storefront`
                  : 'Chưa có sản phẩm'}
              </span>
            </div>
          </div>

          {/* Card 3: Tổng biến thể SKU */}
          <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-secondary font-label">
                Tổng biến thể SKU
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-3xl font-sans font-bold text-on-surface tracking-tight">
                {stats.totalVariants}
              </span>
              <span className="text-xs text-secondary font-body">quy cách men / size</span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-outline-variant/20 flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
              <span>Biến thể có trong Database</span>
            </div>
          </div>

          {/* Card 4: Cảnh báo tồn kho */}
          <div className="p-5 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-tertiary font-label">
                Cảnh báo tồn kho
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <span className="text-3xl font-sans font-bold text-tertiary tracking-tight">
                {stats.lowStockVariants}
              </span>
              <span className="text-xs text-secondary font-body">SKU còn ≤ 5 món</span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-outline-variant/20 flex items-center gap-1.5 text-xs text-tertiary font-medium">
              <span>{stats.lowStockVariants > 0 ? 'Cần bổ sung thêm sản phẩm' : 'Tồn kho ổn định'}</span>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 3. KHU VỰC: DANH MỤC & ĐÁNH GIÁ & KHÁCH HÀNG              */}
      {/* ========================================================= */}
      <div className={`grid grid-cols-1 gap-6 ${isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {/* Nhóm Danh Mục */}
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[19px]">category</span>
                <h3 className="font-headline font-bold text-sm text-on-surface">Phân Loại Danh Mục</h3>
              </div>
              <Link to={ROUTES.ADMIN.CATEGORIES} className="text-xs text-primary font-semibold hover:underline">
                Xem tất cả
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Tổng số nhóm danh mục:</span>
                <span className="font-bold text-on-surface text-base">{stats.totalCategories} nhóm</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Nhóm nhiều tác phẩm nhất:</span>
                <span className="font-bold text-primary truncate max-w-[140px]">
                  {stats.topCategoryName || 'Chưa xác định'}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-outline-variant/20 text-[11px] text-on-surface-variant">
            Đồng bộ 100% với cây phân cấp danh mục
          </div>
        </div>

        {/* Nhóm Đánh Giá & Thẩm Định */}
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-amber-500 text-[19px]">star</span>
                <h3 className="font-headline font-bold text-sm text-on-surface">Thẩm Định &amp; Đánh Giá</h3>
              </div>
              <Link to={ROUTES.ADMIN.REVIEWS} className="text-xs text-primary font-semibold hover:underline">
                Xem đánh giá
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Điểm trung bình:</span>
                <div className="flex items-center gap-1 font-bold text-amber-600 text-base">
                  <span>{stats.averageRating !== null ? stats.averageRating : 'Chưa có'}</span>
                  {stats.averageRating !== null && (
                    <span className="material-symbols-outlined text-[16px]" style={{ fontVariationSettings: "'FILL' 1" }}>
                      star
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Tổng số lượt đánh giá:</span>
                <span className="font-bold text-on-surface">{stats.totalReviews} đánh giá</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-on-surface-variant">Chờ phản hồi:</span>
                <span className="font-bold text-primary px-2 py-0.5 rounded-full bg-primary/10">
                  {stats.pendingReplyReviews} đánh giá
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-outline-variant/20 text-[11px] text-on-surface-variant">
            Đồng bộ từ phản hồi của khách hàng
          </div>
        </div>

        {/* Nhóm Khách Hàng & Nhân Sự */}
        {isAdmin && (
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-outline-variant/20">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[19px]">group</span>
                  <h3 className="font-headline font-bold text-sm text-on-surface">Khách Hàng &amp; Nhân Sự</h3>
                </div>
                <Link to={ROUTES.ADMIN.USERS} className="text-xs text-primary font-semibold hover:underline">
                  Xem tài khoản
                </Link>
              </div>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-on-surface-variant">Tổng tài khoản hệ thống:</span>
                  <span className="font-bold text-on-surface text-base">
                    {stats.totalUsers !== null ? `${stats.totalUsers} người` : 'null'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-on-surface-variant">Khách hàng (Customer):</span>
                  <span className="font-bold text-emerald-800">
                    {stats.totalCustomers !== null ? `${stats.totalCustomers} tài khoản` : 'null'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-on-surface-variant">Ban quản trị &amp; Nhân viên:</span>
                  <span className="font-semibold text-on-surface">
                    {stats.totalStaff !== null ? `${stats.totalStaff} tài khoản` : 'null'}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-outline-variant/20 text-[11px] text-on-surface-variant">
              Dữ liệu phân quyền thực tế theo JWT &amp; DB
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboardPage;
