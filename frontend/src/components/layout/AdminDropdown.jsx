import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../../context';
import { ROUTES } from '../../constants';

export const AdminDropdown = () => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const { user, logout, isStaff } = useAuth();
  const displayName = user?.name || (isStaff ? 'Nhân Viên' : 'Quản Trị Viên');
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
    toast.success('Đã đăng xuất khỏi phiên quản trị.');
    navigate(ROUTES.LOGIN);
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      {/* 1. NÚT KÍCH HOẠT (ĐỒNG NHẤT 100% KIỂU DÁNG VỚI BÊN KHÁCH HÀNG) */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all duration-200 text-xs font-medium cursor-pointer ${
          isOpen
            ? 'border-[#c2652a] bg-[#faefe4] dark:bg-[var(--dark-bg-card-hover)] text-[#c2652a] shadow-sm'
            : 'border-[#ded0c0] dark:border-[var(--dark-border)] bg-white dark:bg-[var(--dark-bg-card)] text-[#26201b] dark:text-[#FAF3EA] hover:border-[#c2652a]/50 hover:bg-[#faf6f0] dark:hover:bg-[var(--dark-bg-card-hover)]'
        }`}
        aria-expanded={isOpen}
      >
        {/* Avatar tròn nhỏ */}
        <div className="w-5 h-5 rounded-full bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] border border-[#ebd8c8] dark:border-[var(--dark-border)] flex items-center justify-center text-[#c2652a] text-[10px] font-bold">
          {displayName.charAt(0).toUpperCase()}
        </div>

        {/* Tên người dùng */}
        <span className="font-sans font-medium max-w-[110px] truncate">
          {displayName}
        </span>

        {/* Mũi tên xổ xuống */}
        <svg
          className={`w-3.5 h-3.5 text-[#8a705b] dark:text-[var(--dark-text-muted)] transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#c2652a]' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* 2. MENU DROPDOWN PANEL (ĐỒNG NHẤT KHUNG & PHONG CÁCH) */}
      {isOpen && (
        <div className="absolute right-0 mt-2.5 w-64 rounded-2xl bg-[#faf6f0]/95 dark:bg-[var(--dark-bg-card-elevated)] backdrop-blur-xl border border-[#e6dcce] dark:border-[var(--dark-border)] shadow-[0_12px_36px_rgba(0,0,0,0.35)] z-50 p-2 overflow-hidden transform opacity-100 scale-100 transition-all origin-top-right animate-scaleUp">
          {/* Thông tin tài khoản ngắn gọn */}
          <div className="px-3 py-2 border-b border-[#ebdcd0] dark:border-[var(--dark-border-subtle)] mb-1">
            <p className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] truncate">
              {displayName}
            </p>
          </div>

          {/* DANH SÁCH MENU ĐIỀU HƯỚNG QUẢN TRỊ */}
          <div className="space-y-1 text-xs">
            {/* Mục 1: Hồ sơ cá nhân */}
            <Link
              to={ROUTES.PROFILE}
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#26201b] dark:text-[#FAF3EA] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] dark:hover:text-primary transition-colors group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#f0e5d8] dark:bg-[var(--dark-bg-card)] group-hover:bg-[#faefe4] dark:group-hover:bg-[var(--dark-bg-card-hover)] flex items-center justify-center text-[#735e4d] dark:text-[var(--dark-text-muted)] group-hover:text-[#c2652a] dark:group-hover:text-primary transition-colors shrink-0">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                  />
                </svg>
              </div>
              <span className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-primary transition-colors">
                Quản Lý Hồ Sơ Cá Nhân
              </span>
            </Link>

            {/* Mục 2: Xem cửa hàng bán lẻ */}
            <Link
              to={ROUTES.HOME}
              onClick={() => setIsOpen(false)}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#26201b] dark:text-[#FAF3EA] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] dark:hover:text-primary transition-colors group"
            >
              <div className="w-8 h-8 rounded-lg bg-[#f0e5d8] dark:bg-[var(--dark-bg-card)] group-hover:bg-[#faefe4] dark:group-hover:bg-[var(--dark-bg-card-hover)] flex items-center justify-center text-[#735e4d] dark:text-[var(--dark-text-muted)] group-hover:text-[#c2652a] dark:group-hover:text-primary transition-colors shrink-0">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                  />
                </svg>
              </div>
              <span className="font-semibold text-xs text-[#26201b] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-primary transition-colors">
                Xem Cửa Hàng Bán Lẻ
              </span>
            </Link>

            {/* Mục 3: Đăng xuất */}
            <div className="pt-1 border-t border-[#ebdcd0] dark:border-[var(--dark-border-subtle)]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors group cursor-pointer text-left font-medium"
              >
                <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/40 group-hover:bg-rose-100 dark:group-hover:bg-rose-900/50 flex items-center justify-center text-rose-600 transition-colors shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                </div>
                <span className="font-semibold text-xs text-rose-600">Đăng Xuất Quản Trị</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDropdown;

