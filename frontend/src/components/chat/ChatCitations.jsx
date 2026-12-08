import React from 'react';
import { Link } from 'react-router-dom';
import { chatProductUrl } from './chatLinks';

function isSafeHttpUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatCitationLocation(citation) {
  const headings = Array.isArray(citation.heading) ? citation.heading : [citation.heading];
  const location = Array.isArray(citation.locator) ? citation.locator : [citation.locator];
  const pages = [...new Set(location.flatMap((item) => {
    const page = item?.location?.pdfPage ?? item?.pdfPage;
    return Number.isInteger(page) && page > 0 ? [page] : [];
  }))];
  return [headings.filter((value) => typeof value === 'string' && value).join(' › '),
    pages.length ? `trang PDF ${pages.join(', ')}` : ''].filter(Boolean).join(' · ');
}

export function ChatCitations({ citations }) {
  if (!Array.isArray(citations) || citations.length === 0) return null;

  return (
    <div className="mt-4 border-t border-outline-variant/25 pt-3 dark:border-[var(--dark-border)]">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant dark:text-[#C6B5A7]">
        <span className="material-symbols-outlined text-[14px] text-primary dark:text-[#E9AD75]">
          menu_book
        </span>
        Nguồn tham khảo
      </p>
      <ul className="space-y-1.5">
        {citations.map((citation, idx) => {
          const indexLabel = citation.id || idx + 1;
          const title = citation.title || citation.sourceId || 'Tài liệu tham khảo';

          if (citation.type === 'policy') {
            const targetUrl = citation.policyCode ? `/policies/${encodeURIComponent(citation.policyCode)}` : null;

            return (
              <li
                key={`policy-${indexLabel}-${citation.chunkId || citation.policyCode || idx}`}
                className="flex items-start gap-2 text-xs text-on-surface-variant dark:text-[#C6B5A7]"
              >
                <span className="mt-0.5 inline-flex h-4 min-w-[18px] items-center justify-center rounded bg-primary/10 px-1 font-mono text-[10px] font-semibold text-primary dark:bg-primary/20 dark:text-[#E9AD75]">
                  {indexLabel}
                </span>
                <div className="min-w-0 flex-1">
                  {targetUrl ? (
                    <Link
                      to={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline dark:text-[#E9AD75]"
                    >
                      {title}
                    </Link>
                  ) : (
                    <span className="font-medium text-on-surface dark:text-[#FAF3EA]">{title}</span>
                  )}
                  <span className="ml-1.5 text-[11px] text-outline dark:text-[#A99586]">
                    (Chính sách cửa hàng)
                  </span>
                </div>
              </li>
            );
          }

          if (citation.type === 'product') {
            const targetUrl = chatProductUrl(citation);

            return (
              <li
                key={`product-${indexLabel}-${citation.variantId || citation.productId || idx}`}
                className="flex items-start gap-2 text-xs text-on-surface-variant dark:text-[#C6B5A7]"
              >
                <span className="mt-0.5 inline-flex h-4 min-w-[18px] items-center justify-center rounded bg-primary/10 px-1 font-mono text-[10px] font-semibold text-primary dark:bg-primary/20 dark:text-[#E9AD75]">
                  {indexLabel}
                </span>
                <div className="min-w-0 flex-1">
                  {targetUrl ? (
                    <Link
                      to={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline dark:text-[#E9AD75]"
                    >
                      {title}
                    </Link>
                  ) : (
                    <span className="font-medium text-on-surface dark:text-[#FAF3EA]">{title}</span>
                  )}
                  <span className="ml-1.5 text-[11px] text-outline dark:text-[#A99586]">
                    (Sản phẩm cửa hàng)
                  </span>
                </div>
              </li>
            );
          }

          // Mặc định: knowledge citation
          const hasValidExternalUrl = isSafeHttpUrl(citation.url);
          const locationLabel = formatCitationLocation(citation);
          return (
            <li
              key={`knowledge-${indexLabel}-${citation.chunkId || citation.sourceId || idx}`}
              className="flex items-start gap-2 text-xs text-on-surface-variant dark:text-[#C6B5A7]"
            >
              <span className="mt-0.5 inline-flex h-4 min-w-[18px] items-center justify-center rounded bg-primary/10 px-1 font-mono text-[10px] font-semibold text-primary dark:bg-primary/20 dark:text-[#E9AD75]">
                {indexLabel}
              </span>
              <div className="min-w-0 flex-1">
                {hasValidExternalUrl ? (
                  <a
                    href={citation.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary hover:underline dark:text-[#E9AD75]"
                  >
                    {title} ↗
                  </a>
                ) : (
                  <span className="font-medium text-on-surface dark:text-[#FAF3EA]">{title}</span>
                )}
                {locationLabel && (
                  <span className="ml-1.5 text-[11px] text-on-surface-variant dark:text-[#C6B5A7]">
                    — {locationLabel}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
