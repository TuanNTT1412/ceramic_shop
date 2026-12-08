import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants';
import { useTheme } from '../../context';

function groupConversationsByTime(conversations) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const groups = {
    today: [],
    recent: [],
    older: [],
  };

  for (const conv of conversations) {
    const ts = new Date(conv.updatedAt || conv.createdAt).getTime();
    if (!Number.isFinite(ts) || ts >= startOfToday) {
      groups.today.push(conv);
    } else if (ts >= sevenDaysAgo) {
      groups.recent.push(conv);
    } else {
      groups.older.push(conv);
    }
  }

  return [
    { key: 'today', label: 'Hôm nay', items: groups.today },
    { key: 'recent', label: '7 ngày qua', items: groups.recent },
    { key: 'older', label: 'Trước đây', items: groups.older },
  ].filter((g) => g.items.length > 0);
}

export function ChatSidebar({
  isOpenMobile,
  onCloseMobile,
  conversations,
  isLoading,
  error,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onRetryList,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onRequestDeleteConversation,
  user,
  onLogout,
}) {
  const { isDark } = useTheme();
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const grouped = useMemo(() => groupConversationsByTime(conversations), [conversations]);

  const startRename = (conv, e) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditingTitle(conv.title || '');
  };

  const cancelRename = (e) => {
    e?.stopPropagation();
    setEditingId(null);
    setEditingTitle('');
  };

  const submitRename = async (convId, e) => {
    e?.preventDefault();
    e?.stopPropagation();
    const trimmed = editingTitle.trim();
    if (!trimmed || trimmed.length > 120 || isRenaming) return;
    setIsRenaming(true);
    try {
      const ok = await onRenameConversation(convId, trimmed);
      if (ok) {
        setEditingId(null);
        setEditingTitle('');
      }
    } finally {
      setIsRenaming(false);
    }
  };

  const sidebarContent = (
    <aside className="flex h-full w-72 flex-col border-r border-outline-variant/30 bg-[#faf6f0] dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-banner)] xl:w-80">
      {/* Brand + Nút đóng trên mobile */}
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/30 px-4 py-3.5 dark:border-[var(--dark-border)]">
        <Link to={ROUTES.HOME} className="flex min-w-0 items-center gap-2.5">
          <div className="relative h-9 w-9 shrink-0">
            <img
              src="/images/logo_v1.png"
              alt="Gốm sứ Hữu Nhật"
              className={`absolute inset-0 h-full w-full object-contain ${isDark ? 'opacity-0' : 'opacity-100'}`}
            />
            <img
              src="/images/logo_dark.png"
              alt="Gốm sứ Hữu Nhật"
              className={`absolute inset-0 h-full w-full object-contain ${isDark ? 'opacity-100' : 'opacity-0'}`}
            />
          </div>
          <div className="min-w-0">
            <span className="block truncate font-serif text-sm font-bold uppercase tracking-wider text-[#2b221b] dark:text-[#FAF3EA]">
              Hữu Nhật AI
            </span>
            <span className="block truncate text-[10px] uppercase tracking-widest text-[#9c8270] dark:text-[#C6B5A7]">
              Tư vấn gốm sứ
            </span>
          </div>
        </Link>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Đóng thanh bên"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-black/5 lg:hidden dark:text-[#C6B5A7] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>

      {/* Nút Cuộc trò chuyện mới */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary shadow-xs transition-colors hover:bg-primary/90 dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">add_comment</span>
          <span>Cuộc trò chuyện mới</span>
        </button>
      </div>

      {/* Danh sách lịch sử */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {isLoading ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-10 animate-pulse rounded-xl bg-surface-container dark:bg-[var(--dark-bg-card)]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="m-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            <p>{error}</p>
            <button
              type="button"
              onClick={onRetryList}
              className="mt-2 font-semibold underline underline-offset-4 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-on-surface-variant dark:text-[#A99586]">
            Chưa có cuộc trò chuyện nào. Hãy đặt câu hỏi đầu tiên cho trợ lý Hữu Nhật.
          </p>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.key}>
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-outline dark:text-[#A99586]">
                  {group.label}
                </p>
                <ul className="space-y-1">
                  {group.items.map((conv) => {
                    const isActive = conv.id === activeConversationId;
                    const isEditing = editingId === conv.id;

                    return (
                      <li key={conv.id}>
                        {isEditing ? (
                          <form
                            onSubmit={(e) => submitRename(conv.id, e)}
                            className="flex items-center gap-1 rounded-xl border border-primary bg-surface p-1.5 dark:bg-[var(--dark-bg-card)]"
                          >
                            <input
                              type="text"
                              autoFocus
                              maxLength={120}
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              className="min-w-0 flex-1 bg-transparent px-1.5 text-xs text-on-surface outline-none dark:text-[#FAF3EA]"
                            />
                            <button
                              type="submit"
                              disabled={isRenaming || !editingTitle.trim()}
                              aria-label="Lưu tên mới"
                              className="rounded p-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[16px]">check</span>
                            </button>
                            <button
                              type="button"
                              onClick={cancelRename}
                              aria-label="Hủy đổi tên"
                              className="rounded p-1 text-on-surface-variant hover:bg-black/5 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[16px]">close</span>
                            </button>
                          </form>
                        ) : (
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              onSelectConversation(conv.id);
                              onCloseMobile();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onSelectConversation(conv.id);
                                onCloseMobile();
                              }
                            }}
                            className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-primary/12 font-semibold text-primary dark:bg-primary/20 dark:text-[#E9AD75]'
                                : 'text-on-surface hover:bg-black/5 dark:text-[#FAF3EA] dark:hover:bg-white/5'
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate">
                              {conv.title || 'Cuộc trò chuyện mới'}
                            </span>
                            <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => startRename(conv, e)}
                                title="Đổi tên"
                                aria-label={`Đổi tên ${conv.title || 'cuộc trò chuyện'}`}
                                className="rounded p-1 text-on-surface-variant hover:bg-black/10 hover:text-on-surface dark:text-[#C6B5A7] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRequestDeleteConversation(conv);
                                }}
                                title="Xóa"
                                aria-label={`Xóa ${conv.title || 'cuộc trò chuyện'}`}
                                className="rounded p-1 text-on-surface-variant hover:bg-rose-100 hover:text-rose-700 dark:text-[#C6B5A7] dark:hover:bg-rose-950/50 dark:hover:text-rose-300 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[15px]">delete</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}

            {hasMore && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="w-full rounded-xl border border-outline-variant/40 py-2 text-xs font-medium text-on-surface-variant hover:border-primary hover:text-primary dark:border-[var(--dark-border)] dark:text-[#C6B5A7] cursor-pointer"
              >
                {isLoadingMore ? 'Đang tải thêm...' : 'Xem thêm hội thoại cũ'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Sidebar */}
      <div className="space-y-2 border-t border-outline-variant/30 p-3 text-xs dark:border-[var(--dark-border)]">
        <Link
          to={ROUTES.HOME}
          className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-on-surface-variant transition-colors hover:bg-black/5 hover:text-primary dark:text-[#C6B5A7] dark:hover:bg-white/5 dark:hover:text-[#E9AD75]"
        >
          <span className="material-symbols-outlined text-[17px]">storefront</span>
          <span>Về cửa hàng Gốm sứ Hữu Nhật</span>
        </Link>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-surface px-2.5 py-2 dark:bg-[var(--dark-bg-card)]">
          <div className="min-w-0">
            <p className="truncate font-semibold text-on-surface dark:text-[#FAF3EA]">
              {user?.fullName || user?.name || user?.email || 'Khách hàng'}
            </p>
            {user?.email && (
              <p className="truncate text-[10px] text-on-surface-variant dark:text-[#A99586]">
                {user.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden h-full shrink-0 lg:block">{sidebarContent}</div>

      {/* Mobile slide-over drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
