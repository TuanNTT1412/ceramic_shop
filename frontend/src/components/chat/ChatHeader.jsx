import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants';

export function ChatHeader({
  title,
  models,
  modelsLoading,
  modelsError,
  selectedModel,
  isUpdatingModel,
  onSelectModel,
  onOpenSidebar,
  onRetryModels,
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

      <div className="flex items-center gap-2">
        {modelsError ? (
          <button
            type="button"
            onClick={onRetryModels}
            className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 cursor-pointer"
          >
            Tải lại model
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <label htmlFor="chat-model-select" className="sr-only">
              Chọn mô hình AI
            </label>
            <select
              id="chat-model-select"
              value={selectedModel || ''}
              disabled={modelsLoading || isUpdatingModel || models.length === 0}
              onChange={(e) => onSelectModel(e.target.value)}
              aria-label="Chọn mô hình AI"
              className="max-w-[190px] truncate rounded-xl border border-outline-variant/50 bg-surface px-3 py-1.5 text-xs font-medium text-on-surface outline-none focus:border-primary disabled:opacity-60 dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-page)] dark:text-[#FAF3EA] sm:max-w-[260px] cursor-pointer"
            >
              {modelsLoading && <option value="">Đang tải mô hình...</option>}
              {!modelsLoading && !selectedModel && <option value="" disabled>Chọn lại mô hình AI</option>}
              {!modelsLoading &&
                models.map((model) => (
                  <option key={model.id} value={model.id} disabled={model.enabled === false}>
                    {model.name || model.id}
                    {model.default ? ' (Mặc định)' : ''}
                    {model.enabled === false ? ' — Tạm khóa' : ''}
                  </option>
                ))}
            </select>
          </div>
        )}

        <Link
          to={ROUTES.POLICIES}
          target="_blank"
          rel="noopener noreferrer"
          title="Chính sách cửa hàng"
          className="hidden items-center gap-1 rounded-xl border border-outline-variant/40 px-2.5 py-1.5 text-xs font-medium text-on-surface-variant transition-colors hover:border-primary hover:text-primary dark:border-[var(--dark-border)] dark:text-[#C6B5A7] dark:hover:text-[#E9AD75] sm:inline-flex"
        >
          <span>Chính sách</span>
        </Link>
      </div>
    </header>
  );
}
