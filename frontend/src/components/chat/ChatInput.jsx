import React, { useEffect, useRef } from 'react';

const MAX_QUESTION_LENGTH = 1500;

export function ChatInput({
  value,
  onChange,
  onSend,
  disabled,
  isSending,
  modelSelect,
  placeholder = 'Nhập câu hỏi về gốm sứ, sản phẩm, bảo quản hoặc chính sách...',
}) {
  const textareaRef = useRef(null);
  const trimmedLength = value.trim().length;
  const isOverLimit = trimmedLength > MAX_QUESTION_LENGTH;
  const canSend = !disabled && !isSending && trimmedLength > 0 && !isOverLimit;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [value]);

  const handleKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  return (
    <div className="border-t border-outline-variant/30 bg-surface-container-lowest px-3 py-3 dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] sm:px-6">
      <div className="mx-auto max-w-4xl space-y-1.5">
        <div className="flex flex-col gap-1 rounded-2xl border border-outline-variant/50 bg-surface p-2 shadow-xs focus-within:border-primary dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-page)]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={placeholder}
            aria-label="Ô nhập câu hỏi cho trợ lý AI"
            className="max-h-36 min-h-[40px] w-full resize-none bg-transparent px-2 py-2 text-sm text-on-surface placeholder-on-surface-variant/70 outline-none dark:text-[#FAF3EA] dark:placeholder-[#A99586]"
          />
          <div className="flex items-center justify-end gap-2">
            {modelSelect}
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              title="Gửi câu hỏi (Enter)"
              aria-label="Gửi câu hỏi"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">
                {isSending ? 'hourglass_top' : 'send'}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-on-surface-variant dark:text-[#A99586]">
          <span>Trợ lý AI có thể mắc sai sót. Vui lòng kiểm tra thông tin trước khi mua hàng.</span>
          {trimmedLength > 1100 && (
            <span className={isOverLimit ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
              {trimmedLength.toLocaleString('vi-VN')} / {MAX_QUESTION_LENGTH.toLocaleString('vi-VN')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
