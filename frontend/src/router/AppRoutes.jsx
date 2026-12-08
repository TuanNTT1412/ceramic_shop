import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { CustomerLayout, AdminLayout } from '../components/layout';
import { HomePage } from '../pages/customer/HomePage';
import { CollectionPage } from '../pages/customer/CollectionPage';
import { CartPage } from '../pages/customer/CartPage';
import { ProtectedRoute } from './ProtectedRoute';
import { ADMIN_PORTAL_ROLES, ROLES, ROUTES } from '../constants';
import { AccountActionPage } from '../pages/auth/AccountActionPage';

// Code-splitting tối ưu hiệu năng: Tải lười (Lazy load)
const ProductDetailPage = React.lazy(() =>
  import('../pages/customer/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const ArViewerPage = React.lazy(() =>
  import('../pages/customer/ArViewerPage').then((m) => ({ default: m.ArViewerPage }))
);
const CheckoutPage = React.lazy(() =>
  import('../pages/customer/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const VnpayReturnPage = React.lazy(() =>
  import('../pages/customer/VnpayReturnPage').then((m) => ({ default: m.VnpayReturnPage }))
);
const MyOrdersPage = React.lazy(() =>
  import('../pages/customer/MyOrdersPage').then((m) => ({ default: m.MyOrdersPage }))
);
const ProfilePage = React.lazy(() =>
  import('../pages/customer/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AuthPage = React.lazy(() =>
  import('../pages/auth/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const ReturnRequestPage = React.lazy(() =>
  import('../pages/customer/ReturnRequestPage').then((m) => ({ default: m.ReturnRequestPage }))
);
const UnsubscribePage = React.lazy(() =>
  import('../pages/customer/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const PoliciesPage = React.lazy(() =>
  import('../pages/customer/PoliciesPage').then((m) => ({ default: m.PoliciesPage }))
);
const ChatPage = React.lazy(() =>
  import('../pages/customer/ChatPage').then((m) => ({ default: m.ChatPage }))
);

// Code-splitting tối ưu Bundle size: Tải lười (Lazy load) các trang Quản trị Admin
const AdminDashboardPage = React.lazy(() =>
  import('../pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminCategoriesPage = React.lazy(() =>
  import('../pages/admin/AdminCategoriesPage').then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminProductsPage = React.lazy(() =>
  import('../pages/admin/AdminProductsPage').then((m) => ({ default: m.AdminProductsPage }))
);
const AdminAttributesPage = React.lazy(() =>
  import('../pages/admin/AdminAttributesPage').then((m) => ({ default: m.AdminAttributesPage }))
);
const AdminOrdersPage = React.lazy(() =>
  import('../pages/admin/AdminOrdersPage').then((m) => ({ default: m.AdminOrdersPage }))
);
const AdminReturnsPage = React.lazy(() =>
  import('../pages/admin/AdminReturnsPage').then((m) => ({ default: m.AdminReturnsPage }))
);
const AdminUsersPage = React.lazy(() =>
  import('../pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminReviewsPage = React.lazy(() =>
  import('../pages/admin/AdminReviewsPage').then((m) => ({ default: m.AdminReviewsPage }))
);
const AdminNewsletterPage = React.lazy(() =>
  import('../pages/admin/AdminNewsletterPage').then((m) => ({ default: m.AdminNewsletterPage }))
);
const AdminPoliciesPage = React.lazy(() =>
  import('../pages/admin/AdminPoliciesPage').then((m) => ({ default: m.AdminPoliciesPage }))
);

const ADMIN_ONLY_ROLES = [ROLES.ADMIN];

/**
 * Quản lý tập trung toàn bộ hệ thống định tuyến (Routing) của ứng dụng
 * Tách biệt rõ ràng giữa Tuyến đường Công khai (Public), Bảo vệ Khách hàng (Protected), và Bảo vệ Quản trị (Admin Guard)
 */
export const AppRoutes = () => {
  return (
    <Routes>
      {/* ======================================================== */}
      {/* 1. PUBLIC ROUTES (DÀNH CHO TẤT CẢ KHÁCH THƯỞNG LÃM)      */}
      {/* ======================================================== */}
      <Route
        path={ROUTES.HOME}
        element={
          <CustomerLayout>
            <HomePage />
          </CustomerLayout>
        }
      />

      {/* Bộ sưu tập tác phẩm gốm sứ nghệ thuật */}
      <Route
        path={ROUTES.PRODUCTS}
        element={
          <CustomerLayout>
            <CollectionPage />
          </CustomerLayout>
        }
      />
      <Route
        path={ROUTES.COLLECTION}
        element={
          <CustomerLayout>
            <CollectionPage />
          </CustomerLayout>
        }
      />

      {/* Chi tiết từng tác phẩm */}
      <Route
        path={ROUTES.PRODUCT_DETAIL}
        element={
          <CustomerLayout>
            <ProductDetailPage />
          </CustomerLayout>
        }
      />
      <Route
        path="/product/:id"
        element={
          <CustomerLayout>
            <ProductDetailPage />
          </CustomerLayout>
        }
      />
      <Route
        path={ROUTES.PRODUCT}
        element={
          <CustomerLayout>
            <ProductDetailPage />
          </CustomerLayout>
        }
      />

      {/* Trình xem AR nội bộ tối ưu trên thiết bị di động */}
      <Route path={ROUTES.PRODUCT_AR} element={<ArViewerPage />} />

      {/* Giỏ hàng tác phẩm */}
      <Route
        path={ROUTES.CART}
        element={
          <CustomerLayout>
            <CartPage />
          </CustomerLayout>
        }
      />

      {/* Đăng nhập & Đăng ký tài khoản */}
      <Route path={ROUTES.LOGIN} element={<AuthPage initialTab="login" />} />
      <Route path="/auth" element={<AuthPage initialTab="login" />} />
      <Route path={ROUTES.REGISTER} element={<AuthPage initialTab="register" />} />
      <Route path="/forgot-password" element={<AccountActionPage key="forgot" mode="forgot" />} />
      <Route path="/verify-email" element={<AccountActionPage key="verify" mode="verify" />} />
      <Route path="/resend-verification" element={<AccountActionPage key="resend" mode="resend" />} />
      <Route path="/reset-password" element={<AccountActionPage key="reset" mode="reset" />} />
      <Route path="/confirm-password-change" element={<AccountActionPage key="change" mode="change" />} />

      <Route
        path={ROUTES.PAYMENT_RETURN}
        element={
          <CustomerLayout>
            <VnpayReturnPage />
          </CustomerLayout>
        }
      />
      <Route
        path={ROUTES.UNSUBSCRIBE}
        element={
          <CustomerLayout>
            <UnsubscribePage />
          </CustomerLayout>
        }
      />
      <Route
        path={ROUTES.POLICIES}
        element={
          <CustomerLayout>
            <PoliciesPage />
          </CustomerLayout>
        }
      />
      <Route
        path={ROUTES.POLICY_DETAIL}
        element={
          <CustomerLayout>
            <PoliciesPage />
          </CustomerLayout>
        }
      />

      {/* ======================================================== */}
      {/* 2. PROTECTED CUSTOMER ROUTES (BẮT BUỘC ĐĂNG NHẬP)        */}
      {/* ======================================================== */}
      {/* Tiến trình Đặt hàng & Thanh toán (Checkout) */}
      <Route
        path={ROUTES.CHECKOUT}
        element={
          <ProtectedRoute layout={CustomerLayout}>
            <CheckoutPage />
          </ProtectedRoute>
        }
      />

      {/* Lịch sử đơn hàng của tôi */}
      <Route
        path={ROUTES.MY_ORDERS}
        element={
          <ProtectedRoute layout={CustomerLayout}>
            <MyOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/orders"
        element={
          <ProtectedRoute layout={CustomerLayout}>
            <MyOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.RETURN_REQUEST}
        element={
          <ProtectedRoute layout={CustomerLayout}>
            <ReturnRequestPage />
          </ProtectedRoute>
        }
      />


      {/* Hồ sơ cá nhân & Sổ địa chỉ giao nhận */}
      <Route
        path={ROUTES.PROFILE}
        element={
          <ProtectedRoute layout={CustomerLayout}>
            <ProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Trang Trợ Lý AI Chính Thức (Độc lập layout, toàn màn hình) */}
      <Route
        path={`${ROUTES.CHAT_CONVERSATION}?`}
        element={
          <ProtectedRoute>
            <React.Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center bg-surface text-primary">
                  <span className="material-symbols-outlined text-3xl animate-spin">
                    progress_activity
                  </span>
                </div>
              }
            >
              <ChatPage />
            </React.Suspense>
          </ProtectedRoute>
        }
      />

      {/* ======================================================== */}
      {/* 3. PROTECTED ADMIN PORTAL ROUTES (BẮT BUỘC ĐĂNG NHẬP + ROLE)*/}
      {/* ======================================================== */}
      <Route
        path={ROUTES.ADMIN.DASHBOARD}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminDashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.CATEGORIES}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminCategoriesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.PRODUCTS}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminProductsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.ATTRIBUTES}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminAttributesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.ORDERS}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminOrdersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.RETURNS}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminReturnsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.USERS}
        element={
          <ProtectedRoute allowedRoles={ADMIN_ONLY_ROLES} layout={AdminLayout}>
            <AdminUsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.REVIEWS}
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminReviewsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/reviews"
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminReviewsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/danh-gia"
        element={
          <ProtectedRoute allowedRoles={ADMIN_PORTAL_ROLES} layout={AdminLayout}>
            <AdminReviewsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.NEWSLETTER}
        element={
          <ProtectedRoute allowedRoles={ADMIN_ONLY_ROLES} layout={AdminLayout}>
            <AdminNewsletterPage />
          </ProtectedRoute>
        }
      />
      <Route
        path={ROUTES.ADMIN.POLICIES}
        element={
          <ProtectedRoute allowedRoles={ADMIN_ONLY_ROLES} layout={AdminLayout}>
            <AdminPoliciesPage />
          </ProtectedRoute>
        }
      />

      {/* ======================================================== */}
      {/* 4. CATCH-ALL ROUTE (TUYẾN ĐƯỜNG DỰ PHÒNG 404)           */}
      {/* ======================================================== */}
      <Route
        path="*"
        element={
          <CustomerLayout>
            <HomePage />
          </CustomerLayout>
        }
      />
    </Routes>
  );
};

export default AppRoutes;

