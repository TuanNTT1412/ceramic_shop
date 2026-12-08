import React, { useState } from 'react';
import { PolicyMarkdown } from '../shared/PolicyMarkdown';
import { formatDate } from '../../utils/format';
import { ChatCitations } from './ChatCitations';
import { ChatProductCard } from './ChatProductCard';

export function ChatMessage({ message, modelNameMap }) {
  const [copied, setCopied] = useState(false);

  if (!message) return null;

  const isUser = message.role === 'USER';
  const timeLabel = message.createdAt ? formatDate(message.createdAt) : '';

  const handleCopy = async () => {
    if (!message.content || !navigator?.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] space-y-1 sm:max-w-[75%]">
          <div className="rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-sm leading-relaxed text-on-primary shadow-xs dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)]">
            <p className="whitespace-pre-wrap break-words">{message.content}</p>
          </div>
          <div className="flex items-center justify-end gap-2 px-1 text-[11px] text-on-surface-variant dark:text-[#A99586]">
            {message.isPending ? <span>Đang gửi...</span> : timeLabel && <span>{timeLabel}</span>}
          </div>
        </div>
      </div>
    );
  }

  const usedModelLabel = message.usedModel
    ? modelNameMap?.[message.usedModel] || message.usedModel
    : null;
  const requestedModelLabel = message.requestedModel && message.requestedModel !== message.usedModel
    ? modelNameMap?.[message.requestedModel] || message.requestedModel
    : null;
  const products = Array.isArray(message.products) ? message.products : [];
  const citations = Array.isArray(message.citations) ? message.citations : [];

  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-outline-variant/40 bg-surface-container-low text-primary dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#E9AD75]">
        <span className="material-symbols-outlined text-[18px]">smart_toy</span>
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <div className="rounded-2xl rounded-tl-sm border border-outline-variant/35 bg-surface-container-low px-4 py-3.5 text-on-surface shadow-xs dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#FAF3EA] sm:px-5">
          <PolicyMarkdown content={message.content || ''} />

          {products.length > 0 && (
            <div className="mt-4 border-t border-outline-variant/25 pt-3 dark:border-[var(--dark-border)]">
              <p className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant dark:text-[#C6B5A7]">
                <span className="material-symbols-outlined text-[14px] text-primary dark:text-[#E9AD75]">
                  storefront
                </span>
                Sản phẩm gợi ý ({products.length})
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {products.map((product, idx) => (
                  <ChatProductCard
                    key={`${product.productId || 'prod'}-${product.variantId || idx}`}
                    product={product}
                  />
                ))}
              </div>
              <p className="mt-2 text-[11px] italic text-on-surface-variant dark:text-[#A99586]">
                Giá và tồn kho có thể thay đổi. Vui lòng xem trang sản phẩm để biết thông tin mới.
              </p>
            </div>
          )}

          <ChatCitations citations={citations} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-on-surface-variant dark:text-[#A99586]">
          <div className="flex flex-wrap items-center gap-2">
            {timeLabel && <span>{timeLabel}</span>}
            {usedModelLabel && (
              <span className="rounded-md bg-surface-container px-2 py-0.5 font-medium text-on-surface-variant dark:bg-[var(--dark-bg-card)] dark:text-[#C6B5A7]">
                {usedModelLabel}
                {requestedModelLabel && ` (đã yêu cầu: ${requestedModelLabel})`}
              </span>
            )}
          </div>

          {message.content && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface dark:text-[#C6B5A7] dark:hover:bg-[var(--dark-bg-card)] dark:hover:text-[#FAF3EA] cursor-pointer"
              title="Sao chép câu trả lời"
            >
              <span className="material-symbols-outlined text-[13px]">
                {copied ? 'check' : 'content_copy'}
              </span>
              <span>{copied ? 'Đã sao chép' : 'Sao chép'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
