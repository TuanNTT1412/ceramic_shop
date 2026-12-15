import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants';

export function ChatHeader({
  title,
  onOpenSidebar,
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 bg-surface-container-lowest px-3 py-3 dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Mở danh sách cuộc trò chuyện"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-outline-variant/40 bg-surface text-on-surface hover:border-primary lg:hidden dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-page)] dark:text-[#FAF3EA] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        <div className="min-w-0">
          <h1 className="truncate font-headline text-base font-bold text-on-surface dark:text-[#FAF3EA] sm:text-lg">
            {title || 'Cuộc trò chuyện mới'}
          </h1>
          <p className="hidden text-[11px] text-on-surface-variant dark:text-[#A99586] sm:block">
            Trợ lý tư vấn Gốm sứ Nghệ thuật Hữu Nhật
          </p>
        </div>
      </div>

      <Link
        to={ROUTES.POLICIES}
        target="_blank"
        rel="noopener noreferrer"
        title="Chính sách cửa hàng"
        className="hidden items-center gap-1 rounded-xl border border-outline-variant/40 px-2.5 py-1.5 text-xs font-medium text-on-surface-variant transition-colors hover:border-primary hover:text-primary dark:border-[var(--dark-border)] dark:text-[#C6B5A7] dark:hover:text-[#E9AD75] sm:inline-flex"
      >
        <span>Chính sách</span>
      </Link>
    </header>
  );
}
