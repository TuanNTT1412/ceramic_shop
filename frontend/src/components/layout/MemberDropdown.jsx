import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../../context';
import { ROUTES } from '../../constants';

export const MemberDropdown = () => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const { user, isAuthenticated, logout, canAccessAdminPortal } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  // Đóng dropdown khi click ra ngoài vùng hiển thị
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setIsOpen(false);
    await logout();
    toast.success('Đã đăng xuất tài khoản thành công.');
    navigate(ROUTES.LOGIN);
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* 1. NÚT KÍCH HOẠT HỘI VIÊN */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1.5 ${
          isAuthenticated ? 'px-3' : 'px-2'
        } py-1.5 rounded-full border transition-all duration-200 text-xs font-medium cursor-pointer ${
          isOpen
            ? 'border-[#c2652a] dark:border-[var(--dark-primary)] bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] shadow-sm'
            : 'border-[#ded0c0] dark:border-[var(--dark-border-subtle)] bg-white dark:bg-[var(--dark-bg-card)] text-[#26201b] dark:text-[#FAF3EA] hover:border-[#c2652a]/50 dark:hover:border-[var(--dark-primary)]/50 hover:bg-[#faf6f0] dark:hover:bg-[var(--dark-bg-card-hover)]'
        }`}
        aria-expanded={isOpen}
      >
        <div className="w-5 h-5 rounded-full bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] border border-[#ebd8c8] dark:border-[var(--dark-border-subtle)] flex items-center justify-center text-[#c2652a] dark:text-[#E9AD75]">
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
              d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
            />
          </svg>
        </div>
        {isAuthenticated && (
          <span className="font-sans font-medium max-w-[85px] truncate">
            {user?.name || 'Hội Viên'}
          </span>
        )}
        <svg
          className={`w-3.5 h-3.5 text-[#8a705b] dark:text-[#FAF3EA] transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#c2652a] dark:text-[#E9AD75]' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* 2. MENU DROPDOWN PANEL (TINH GIẢN, GỌN GÀNG, ĐỒNG BỘ DARK THEME) */}
      {isOpen && (
        <div className="absolute right-0 mt-2.5 w-60 rounded-2xl bg-[#faf6f0]/95 dark:bg-[var(--dark-bg-card)] backdrop-blur-xl border border-[#e6dcce] dark:border-[var(--dark-border)] shadow-[0_12px_36px_rgba(90,60,40,0.14)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] z-50 p-2 overflow-hidden transform opacity-100 scale-100 transition-all origin-top-right animate-scaleUp">
          {/* Thông tin tài khoản ngắn gọn (khi đã đăng nhập) */}
          {isAuthenticated && (
            <div className="px-3 py-2 border-b border-[#ebdcd0] dark:border-[var(--dark-border-subtle)] mb-1">
              <p className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] truncate">{user?.name}</p>
            </div>
          )}

          {/* DANH SÁCH MENU ĐIỀU HƯỚNG */}
          <div className="space-y-1 text-xs">
            {/* Nếu chưa đăng nhập: Mục Đăng Nhập & Đăng Ký Tài Khoản */}
            {!isAuthenticated && (
              <>
                <Link
                  to={ROUTES.LOGIN}
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#c2652a] dark:text-[#E9AD75] font-semibold hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors group"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] flex items-center justify-center text-[#c2652a] dark:text-[#E9AD75] shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
                      />
                    </svg>
                  </div>
                  <span className="font-semibold text-xs text-[#c2652a] dark:text-[#E9AD75]">Đăng Nhập</span>
                </Link>

                <Link
                  to={ROUTES.REGISTER}
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#524337] dark:text-[#FAF3EA] hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors group"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#f0e5d8] dark:bg-[var(--dark-bg-card-elevated)] group-hover:bg-[#faefe4] dark:group-hover:bg-[#342a22] flex items-center justify-center text-[#735e4d] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-[#d47a3e] transition-colors shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.8"
                        d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
                      />
                    </svg>
                  </div>
                  <span className="font-semibold text-xs group-hover:text-[#c2652a] dark:group-hover:text-[#d47a3e] transition-colors">
                    Đăng Ký Tài Khoản
                  </span>
                </Link>
              </>
            )}

            {/* Mục 1: Quản lý hồ sơ cá nhân (chỉ hiển thị khi đã đăng nhập) */}
            {isAuthenticated && (
              <Link
                to={ROUTES.PROFILE}
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#26201b] dark:text-[#FAF3EA] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors group"
              >
                <div className="w-8 h-8 rounded-lg bg-[#f0e5d8] dark:bg-[var(--dark-bg-card-elevated)] group-hover:bg-[#faefe4] dark:group-hover:bg-[var(--dark-bg-card-hover)] flex items-center justify-center text-[#735e4d] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-[var(--dark-primary)] transition-colors shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.8"
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                </div>
                <span className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-[var(--dark-primary)] transition-colors">
                  Quản Lý Hồ Sơ Cá Nhân
                </span>
              </Link>
            )}

            {/* Mục 2: Cổng Quản Trị Xưởng Gốm */}
            {canAccessAdminPortal && (
              <div className="pt-1 border-t border-[#ebdcd0] dark:border-[var(--dark-border-subtle)]">
                <Link
                  to={ROUTES.ADMIN.DASHBOARD}
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)] text-[#c2652a] dark:text-[#E9AD75] transition-colors group"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#ebdcd0] dark:bg-[var(--dark-border-subtle)] group-hover:bg-white dark:group-hover:bg-[var(--dark-bg-card-hover)] flex items-center justify-center text-[#c2652a] dark:text-[#E9AD75] transition-colors shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.8"
                        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.8"
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                  </div>
                  <span className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-[#f0a878] transition-colors">
                    Cổng Quản Trị Xưởng
                  </span>
                </Link>
              </div>
            )}

            {/* Mục 4: Đăng Xuất (khi đã đăng nhập) */}
            {isAuthenticated && (
              <div className="pt-1 border-t border-[#ebdcd0] dark:border-[var(--dark-border-subtle)]">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left group cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="1.8"
                        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                      />
                    </svg>
                  </div>
                  <span className="font-semibold text-xs text-rose-600 dark:text-rose-400">Đăng Xuất Tài Khoản</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MemberDropdown;
