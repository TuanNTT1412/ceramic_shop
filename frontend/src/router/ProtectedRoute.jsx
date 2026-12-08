import React, { useEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, useToast } from '../context';
import { ROUTES } from '../constants';

/**
 * Route Guard bảo vệ các trang yêu cầu đăng nhập hoặc vai trò cụ thể
 * Theo chuẩn thực tế: Toast thông báo + Điều hướng đến /login kèm query redirect để sau khi đăng nhập sẽ quay lại đúng vị trí
 *
 * @param {React.ReactNode} children - Giao diện trang được bảo vệ
 * @param {React.ComponentType} layout - Khung trang chứa nội dung được bảo vệ
 * @param {string[]} allowedRoles - Các vai trò được phép truy cập khi trang có phân quyền
 * @param {string} customRedirect - Đường dẫn trang xác thực (mặc định ROUTES.LOGIN)
 */
export const ProtectedRoute = ({
  children,
  layout: Layout,
  allowedRoles,
  customRedirect = ROUTES.LOGIN,
}) => {
  const { user, isAuthenticated, canAccessAdminPortal, isLoading, sessionStatus, retrySessionCheck } = useAuth();
  const location = useLocation();
  const toast = useToast();
  const hasNotifiedRef = useRef(false);
  const hasAllowedRole = !allowedRoles || allowedRoles.includes(user?.role);
  const verificationFailed = isAuthenticated && sessionStatus === 'error';

  useEffect(() => {
    if (isLoading || verificationFailed) return;

    if (!isAuthenticated && !hasNotifiedRef.current) {
      hasNotifiedRef.current = true;
      toast.warning('Vui lòng đăng nhập để tiếp tục truy cập tính năng này');
    } else if (isAuthenticated && !hasAllowedRole && !hasNotifiedRef.current) {
      hasNotifiedRef.current = true;
      toast.error('Bạn không có quyền truy cập trang này');
    }
  }, [isLoading, isAuthenticated, hasAllowedRole, verificationFailed, toast]);

  // Đang kiểm tra token / tải profile từ server
  if (isLoading || verificationFailed) {
    const status = (
      <div role="status" className="min-h-[50vh] flex flex-col items-center justify-center p-8 text-center font-body gap-4">
        {verificationFailed ? (
          <>
            <p className="text-sm text-on-surface-variant">Chưa thể xác thực phiên làm việc.</p>
            <button type="button" onClick={retrySessionCheck} className="text-sm text-primary font-semibold hover:underline cursor-pointer">
              Thử lại
            </button>
          </>
        ) : (
          <>
            <div className="w-10 h-10 border-3 border-primary/20 border-t-primary rounded-full animate-spin" aria-hidden="true" />
            <p className="text-xs text-on-surface-variant">Đang xác thực phiên làm việc…</p>
          </>
        )}
      </div>
    );
    return Layout && isAuthenticated ? <Layout isSessionPending>{status}</Layout> : status;
  }

  // 1. Trường hợp chưa đăng nhập: chuyển hướng về Auth kèm redirect query param
  if (!isAuthenticated) {
    const currentPath = location.pathname + location.search;
    const redirectParam = encodeURIComponent(currentPath);
    return (
      <Navigate
        to={`${customRedirect}?redirect=${redirectParam}`}
        replace
        state={{ from: location }}
      />
    );
  }

  if (!hasAllowedRole) {
    return <Navigate to={canAccessAdminPortal ? ROUTES.ADMIN.DASHBOARD : ROUTES.HOME} replace />;
  }

  // 3. Đã xác thực đầy đủ quyền hạn
  return Layout ? <Layout>{children}</Layout> : children;
};

export default ProtectedRoute;

