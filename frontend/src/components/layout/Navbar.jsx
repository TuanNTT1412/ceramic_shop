import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useCart, useTheme } from '../../context';
import { MemberDropdown } from './MemberDropdown';
import { ROUTES } from '../../constants';

export const Navbar = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, logout, canAccessAdminPortal } = useAuth();
  const { totalItems } = useCart();
  const { isDark, isAuto, toggleTheme, resetToAuto } = useTheme();

  // Nhận diện active: Bộ Sưu Tập Tác Phẩm sẽ active cả khi xem chi tiết tác phẩm (/product, /products/:id, /collection)
  const isCollectionActive =
    location.pathname.startsWith('/collection') ||
    location.pathname.startsWith('/products') ||
    location.pathname.startsWith('/product');

  // Gạch chân màu cam dưới chữ khi active, không dùng viên thuốc cam nền
  const navLinkClass = ({ isActive }) =>
    isActive
      ? 'relative py-2 px-3 text-[#26201b] dark:text-[#FAF3EA] font-semibold border-b-2 border-[#c2652a] dark:border-[var(--dark-primary)] transition-all'
      : 'relative py-2 px-3 text-[#524337] dark:text-[#FAF3EA] hover:text-[#26201b] dark:hover:text-[#FAF3EA] border-b-2 border-transparent hover:border-[#c2652a]/40 dark:hover:border-[#E9AD75]/40 transition-all font-medium';

  const collectionLinkClass = isCollectionActive
    ? 'relative py-2 px-3 text-[#26201b] dark:text-[#FAF3EA] font-semibold border-b-2 border-[#c2652a] dark:border-[var(--dark-primary)] transition-all'
    : 'relative py-2 px-3 text-[#524337] dark:text-[#FAF3EA] hover:text-[#26201b] dark:hover:text-[#FAF3EA] border-b-2 border-transparent hover:border-[#c2652a]/40 dark:hover:border-[#E9AD75]/40 transition-all font-medium';

  const mobileNavLinkClass = ({ isActive }) =>
    isActive
      ? 'py-2 px-3 text-[#26201b] dark:text-[#FAF3EA] font-semibold border-l-2 border-[#c2652a] dark:border-[var(--dark-primary)] bg-[#f0e7dc]/40 dark:bg-[var(--dark-bg-card-elevated)] transition-all'
      : 'py-2 px-3 text-[#524337] dark:text-[#FAF3EA] hover:text-[#26201b] dark:hover:text-[#FAF3EA] transition-all font-medium';

  const mobileCollectionLinkClass = isCollectionActive
    ? 'py-2 px-3 text-[#26201b] dark:text-[#FAF3EA] font-semibold border-l-2 border-[#c2652a] dark:border-[var(--dark-primary)] bg-[#f0e7dc]/40 dark:bg-[var(--dark-bg-card-elevated)] transition-all'
    : 'py-2 px-3 text-[#524337] dark:text-[#FAF3EA] hover:text-[#26201b] dark:hover:text-[#FAF3EA] transition-all font-medium';

  return (
    <header className="sticky top-0 z-50 bg-[#faf6f0]/95 dark:bg-[var(--dark-bg-nav)] backdrop-blur-md border-b border-[#e6dcce] dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
      {/* 1. Dải Top Banner thông báo */}
      <div className="bg-[#f0e7dc] dark:bg-[var(--dark-bg-banner)] border-b border-[#e2d6c5] dark:border-[var(--dark-border-subtle)] text-[#78614e] dark:text-[#a69585] text-xs py-1.5 px-4 sm:px-6 lg:px-8 transition-colors duration-300 ease-in-out">
        <div className="w-full flex flex-wrap justify-between items-center gap-2">
          <div className="flex items-center space-x-6 mx-auto md:mx-0 flex-wrap">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#c2652a] dark:bg-[var(--dark-primary)]"></span>
              Cam kết mộc bản thủ công
            </span>
            <span className="hidden md:inline">•</span>
            <span className="hidden md:inline">Vận chuyển toàn quốc</span>
            <span className="hidden md:inline">•</span>
            <span className="hidden md:inline">
              Bảo hiểm bể vỡ trong 5 lớp đóng gói an toàn
            </span>
          </div>
          <div className="hidden md:flex items-center space-x-4 text-xs font-mono ml-auto">
            <span>Hotline: 09874.555.46</span>
            <span>|</span>
            <span>Xưởng nung Phú Thọ</span>
          </div>
        </div>
      </div>

      {/* 2. Thanh Navigation chính */}
      <div className="w-full px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
        {/* Logo Thương Hiệu Hữu Nhật - Gốm Sứ Nghệ Thuật (Cross-fade đồng bộ 300ms cùng theme) */}
        <Link to={ROUTES.HOME} className="flex items-center gap-2 shrink-0 group">
          <div className="relative h-11 w-11 shrink-0 transition-transform duration-300 group-hover:scale-105">
            <img
              src="/images/logo_v1.png"
              alt="Hữu Nhật - Gốm Sứ Nghệ Thuật"
              className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ease-in-out drop-shadow-[0_2px_8px_rgba(230,170,80,0.25)] ${
                isDark ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            />
            <img
              src="/images/logo_dark.png"
              alt="Hữu Nhật - Gốm Sứ Nghệ Thuật"
              className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ease-in-out drop-shadow-[0_2px_8px_rgba(230,170,80,0.25)] ${
                isDark ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />
          </div>
          <div className="flex flex-col justify-center">
            <span className="font-serif text-xl font-bold tracking-wider text-[#26201b] dark:text-[#FAF3EA] uppercase block leading-tight transition-colors duration-300 ease-in-out">
              Hữu Nhật
            </span>
            <span className="text-[9px] tracking-[0.2em] font-sans font-semibold text-[#8a705b] dark:text-[#c5a059] uppercase block transition-colors duration-300 ease-in-out">
              Gốm Sứ Nghệ Thuật
            </span>
          </div>
        </Link>

        {/* Danh Mục Điều Hướng Giữa (Navigation Links: Trang Chủ, Bộ Sưu Tập, Lịch Sử Đơn Hàng) */}
        <nav className="hidden md:flex items-center space-x-1 lg:space-x-2 text-xs font-medium">
          <NavLink to={ROUTES.HOME} end className={navLinkClass}>
            Trang Chủ
          </NavLink>
          <NavLink to={ROUTES.COLLECTION} className={collectionLinkClass}>
            Bộ Sưu Tập Tác Phẩm
          </NavLink>
          <NavLink to={ROUTES.MY_ORDERS} className={navLinkClass}>
            Lịch Sử Đơn Hàng
          </NavLink>
          <a
            href={ROUTES.CHAT}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c2652a]/35 dark:border-[var(--dark-primary)]/40 bg-[#faefe4]/70 dark:bg-[var(--dark-bg-card)] px-3 py-1.5 text-xs font-semibold text-[#c2652a] dark:text-[#E9AD75] hover:bg-[#c2652a] hover:text-white dark:hover:bg-[var(--dark-primary)] dark:hover:text-[var(--dark-on-primary)] transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[15px]">smart_toy</span>
            <span>Tư vấn AI</span>
            <span className="material-symbols-outlined text-[13px] opacity-80">open_in_new</span>
          </a>
        </nav>

        {/* Cụm Thao Tác Phải (Theme Toggle, Giỏ hàng, Hội viên, Mobile Toggle) */}
        <div className="flex items-center space-x-2.5">
          {/* Nút Chuyển Đổi Giao Diện Sáng / Tối (Theme Toggle Switch: Tự động theo giờ + Nhấp đúp để đặt lại) */}
          <button
            type="button"
            onClick={toggleTheme}
            onDoubleClick={(e) => {
              e.preventDefault();
              resetToAuto();
            }}
            title={
              isAuto
                ? (isDark
                    ? "Đang tự động theo giờ (Tối 18h-6h) • Bấm để cố định Sáng (Nhấp đúp để đặt lại tự động)"
                    : "Đang tự động theo giờ (Sáng 6h-18h) • Bấm để cố định Tối (Nhấp đúp để đặt lại tự động)")
                : (isDark
                    ? "Giao diện Tối thủ công • Bấm để chuyển Sáng (Nhấp đúp để về Tự động theo giờ)"
                    : "Giao diện Sáng thủ công • Bấm để chuyển Tối (Nhấp đúp để về Tự động theo giờ)")
            }
            aria-label="Chuyển chế độ sáng tối"
            className="flex items-center justify-center w-9 h-9 rounded-full border border-[#ded0c0] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#26201b] dark:text-[#FAF3EA] hover:border-[#c2652a] dark:hover:border-[#E9AD75] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors duration-300 ease-in-out shadow-xs cursor-pointer group"
          >
            {isDark ? (
              // Icon Mặt trời (khi đang ở dark mode -> bấm để về light)
              <svg className="w-4 h-4 text-[#E9AD75] transition-transform group-hover:rotate-45" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ) : (
              // Icon Mặt trăng (khi đang ở light mode -> bấm để sang dark)
              <svg className="w-4 h-4 text-[#78614e] transition-transform group-hover:-rotate-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>

          {/* Nút Giỏ Hàng (chỉ icon và số đếm, không để chữ Giỏ Hàng) */}
          <Link
            to={ROUTES.CART}
            title="Giỏ hàng"
            aria-label="Giỏ hàng"
            className="relative flex items-center justify-center w-9 h-9 rounded-full border border-[#ded0c0] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#26201b] dark:text-[#FAF3EA] hover:border-[#c2652a] dark:hover:border-[#E9AD75] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors duration-300 ease-in-out shadow-xs group"
          >
            <svg className="w-4 h-4 transition-transform group-hover:scale-110" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
              />
            </svg>
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#c2652a] dark:bg-[var(--dark-primary)] text-white dark:text-[var(--dark-on-primary)] text-[10px] font-bold flex items-center justify-center leading-none shadow-xs">
              {totalItems || 0}
            </span>
          </Link>

          {/* Dropdown Hội Viên */}
          <MemberDropdown />

          {/* Nút Hamburger Menu trên Mobile */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-full border border-[#ded0c0] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#524337] dark:text-[#FAF3EA] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors duration-300 ease-in-out"
            aria-label="Mở Menu"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isMobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* 3. Menu Điều Hướng Thả Xuống Trên Mobile (Mobile Drawer) */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t border-[#e6dcce] dark:border-[var(--dark-border)] bg-[#faf6f0] dark:bg-[var(--dark-bg-banner)] px-4 py-4 space-y-3 font-sans transition-colors duration-300 ease-in-out">
          <nav className="flex flex-col gap-1 text-xs">
            <NavLink
              to={ROUTES.HOME}
              end
              onClick={() => setIsMobileMenuOpen(false)}
              className={mobileNavLinkClass}
            >
              Trang Chủ
            </NavLink>
            <NavLink
              to={ROUTES.COLLECTION}
              onClick={() => setIsMobileMenuOpen(false)}
              className={mobileCollectionLinkClass}
            >
              Bộ Sưu Tập Tác Phẩm
            </NavLink>
            <NavLink
              to={ROUTES.MY_ORDERS}
              onClick={() => setIsMobileMenuOpen(false)}
              className={mobileNavLinkClass}
            >
              Lịch Sử Đơn Hàng
            </NavLink>
            <a
              href={ROUTES.CHAT}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center justify-between px-3.5 py-2 rounded-md font-semibold text-[#c2652a] dark:text-[#E9AD75] bg-[#faefe4]/70 dark:bg-[var(--dark-bg-card)] hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)]"
            >
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">smart_toy</span>
                <span>Tư vấn AI</span>
              </span>
              <span className="material-symbols-outlined text-[14px]">open_in_new</span>
            </a>

            {/* Nút chuyển đổi theme trên mobile */}
            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                }}
                className="flex-1 flex items-center justify-between px-3 py-2.5 rounded-lg border border-[#e6dcce] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#26201b] dark:text-[#FAF3EA] text-xs font-medium cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {isDark ? (
                    <>
                      <svg className="w-4 h-4 text-[#E9AD75]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                      </svg>
                      <span>{isAuto ? 'Giao diện Đêm (Tự động)' : 'Giao diện Đêm (Thủ công)'}</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 text-[#78614e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                      </svg>
                      <span>{isAuto ? 'Giao diện Ngày (Tự động)' : 'Giao diện Ngày (Thủ công)'}</span>
                    </>
                  )}
                </span>
                <span className="text-[11px] text-[#c2652a] dark:text-[#E9AD75] font-semibold">Đổi</span>
              </button>
              {!isAuto && (
                <button
                  type="button"
                  onClick={() => {
                    resetToAuto();
                  }}
                  title="Đặt lại theo giờ thực tế (Tự động)"
                  className="px-2.5 py-2.5 rounded-lg border border-[#e6dcce] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#8a705b] dark:text-[#c5a059] text-[11px] font-medium hover:border-[#c2652a] cursor-pointer"
                >
                  Auto
                </button>
              )}
            </div>

            {isAuthenticated ? (
              <div className="pt-2 border-t border-[#e8d5c4] dark:border-[var(--dark-border-subtle)] mt-2 space-y-1">
                <Link
                  to={ROUTES.PROFILE}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="block px-3.5 py-2 rounded-md text-[#524337] dark:text-[#FAF3EA] hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)]"
                >
                  Quản Lý Hồ Sơ Cá Nhân
                </Link>
                <Link
                  to={ROUTES.MY_ORDERS}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="block px-3.5 py-2 rounded-md text-[#524337] dark:text-[#FAF3EA] hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)]"
                >
                  Đơn Mua Của Tôi
                </Link>
                {canAccessAdminPortal && (
                  <Link
                    to={ROUTES.ADMIN.DASHBOARD}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="block px-3.5 py-2 rounded-md font-semibold text-[#c2652a] dark:text-[#E9AD75] bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)]"
                  >
                    Cổng Quản Trị Xưởng
                  </Link>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setIsMobileMenuOpen(false);
                    await logout();
                    navigate(ROUTES.LOGIN);
                  }}
                  className="w-full text-left px-3.5 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md"
                >
                  Đăng Xuất
                </button>
              </div>
            ) : (
              <Link
                to={ROUTES.LOGIN}
                onClick={() => setIsMobileMenuOpen(false)}
                className="mt-2 block text-center px-3.5 py-2 rounded-full font-semibold text-[#c2652a] dark:text-[#E9AD75] border border-[#c2652a]/30 dark:border-[var(--dark-primary)]/30 hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)]"
              >
                Đăng Nhập / Đăng Ký
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};

export const Header = Navbar;
export default Navbar;
