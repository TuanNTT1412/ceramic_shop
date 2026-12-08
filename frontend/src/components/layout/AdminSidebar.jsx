import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import { ROUTES } from '../../constants';
import { useAuth } from '../../context';

export const AdminSidebar = ({
  isCollapsed = false,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const { isAdmin } = useAuth();
  const navItems = [
    {
      to: ROUTES.ADMIN.DASHBOARD,
      label: 'Tổng Quan Hệ Thống',
      icon: 'dashboard',
      badge: null,
      end: true,
    },
    {
      to: ROUTES.ADMIN.PRODUCTS,
      label: 'Quản Lý Sản Phẩm',
      icon: 'inventory_2',
      badge: null,
    },
    {
      to: ROUTES.ADMIN.ATTRIBUTES,
      label: 'Thuộc Tính Sản Phẩm',
      icon: 'tune',
      badge: null,
    },
    {
      to: ROUTES.ADMIN.CATEGORIES,
      label: 'Quản Lý Danh Mục',
      icon: 'category',
      badge: null,
    },
    {
      to: ROUTES.ADMIN.ORDERS,
      label: 'Quản Lý Đơn Hàng',
      icon: 'receipt_long',
      badge: 'Mới',
    },
    {
      to: ROUTES.ADMIN.RETURNS,
      label: 'Đổi Trả & Hoàn Tiền',
      icon: 'assignment_return',
      badge: null,
    },
    {
      to: ROUTES.ADMIN.USERS,
      label: 'Khách Hàng & Tài Khoản',
      icon: 'group',
      badge: null,
      adminOnly: true,
    },
    {
      to: ROUTES.ADMIN.REVIEWS,
      label: 'Đánh Giá & Phản Hồi',
      icon: 'rate_review',
      badge: '08',
    },
    {
      to: ROUTES.ADMIN.NEWSLETTER,
      label: 'Sổ Mở Mẻ Lò',
      icon: 'mail',
      badge: null,
      adminOnly: true,
    },
    {
      to: ROUTES.ADMIN.POLICIES,
      label: 'Chính Sách Cửa Hàng',
      icon: 'policy',
      badge: null,
      adminOnly: true,
    },
  ];

  const getNavLinkClass = ({ isActive }) => {
    const base = isCollapsed
      ? 'flex items-center justify-center w-11 h-11 mx-auto rounded-xl text-xs font-label font-medium transition-all group relative '
      : 'flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-label font-medium transition-all group relative ';
    if (isActive) {
      return (
        base +
        'bg-primary text-white font-semibold shadow-sm dark:bg-[#E9AD75] dark:text-[#241B17]'
      );
    }
    return (
      base +
      'text-on-surface-variant hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-on-surface dark:text-[#C6B5A7] dark:hover:text-[#FAF3EA]'
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed left-0 top-0 h-full bg-surface-container-low z-50 flex flex-col justify-between py-5 border-r border-outline-variant/30 transition-all duration-300 shadow-[0_2px_16px_rgba(58,48,42,0.04)] ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${
          isMobileOpen
            ? 'translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-6">
          {/* Logo / Brand Header */}
          <div className={`flex items-center ${isCollapsed ? 'justify-center px-0' : 'px-5 gap-3'}`}>
            <Link
              to={ROUTES.ADMIN.DASHBOARD}
              className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-1'} group`}
            >
              <img
                src="/images/logo_v1.png"
                alt="Hữu Nhật Logo"
                className="h-10 w-auto object-contain shrink-0 group-hover:scale-105 transition-transform drop-shadow-[0_2px_8px_rgba(230,170,80,0.3)]"
              />
              {!isCollapsed && (
                <div className="flex flex-col overflow-hidden">
                  <span className="font-headline text-lg font-bold tracking-tight text-on-surface leading-tight">
                    HỮU NHẬT
                  </span>
                  <span className="text-[10px] font-label tracking-wider uppercase text-on-surface-variant">
                    Gốm Sứ Nghệ Thuật
                  </span>
                </div>
              )}
            </Link>
          </div>

          {/* Navigation Links */}
          <nav className={`flex flex-col ${isCollapsed ? 'px-2 items-center' : 'px-3'} space-y-1.5`}>
            {navItems.filter((item) => isAdmin || !item.adminOnly).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onCloseMobile}
                className={getNavLinkClass}
                title={isCollapsed ? item.label : undefined}
              >
                <span className="material-symbols-outlined text-[20px] shrink-0">
                  {item.icon}
                </span>

                {!isCollapsed && (
                  <span className="flex-1 truncate">{item.label}</span>
                )}

                {!isCollapsed && item.badge && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary text-on-primary shrink-0">
                    {item.badge}
                  </span>
                )}

                {isCollapsed && item.badge && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary ring-2 ring-surface-container-low" />
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>
    </>
  );
};

export default AdminSidebar;

