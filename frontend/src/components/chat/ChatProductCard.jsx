import React from 'react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '../../utils/format';
import { chatProductUrl } from './chatLinks';

export function ChatProductCard({ product }) {
  if (!product) return null;

  const productUrl = chatProductUrl(product);

  const dimensions = [product.widthCm, product.heightCm, product.depthCm]
    .filter((v) => typeof v === 'number' && !Number.isNaN(v))
    .join(' × ');

  const visibleAttributes = Array.isArray(product.attributes)
    ? product.attributes.slice(0, 4)
    : [];

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-outline-variant/35 bg-surface p-3 shadow-xs transition-colors dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)]">
      <div className="flex gap-3">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-outline-variant/25 bg-surface-container dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card-elevated)]">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.productName || 'Sản phẩm gốm sứ'}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-outline dark:text-[#A99586]">
              <span className="material-symbols-outlined text-2xl">inventory_2</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {product.category && (
            <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-outline dark:text-[#A99586]">
              {product.category}
            </span>
          )}
          <h4 className="line-clamp-2 font-headline text-sm font-semibold text-on-surface dark:text-[#FAF3EA]">
            {product.productName}
          </h4>
          {product.variantName && (
            <p className="mt-0.5 truncate text-xs text-on-surface-variant dark:text-[#C6B5A7]">
              Phiên bản: {product.variantName}
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="font-headline text-sm font-bold text-primary dark:text-[#E9AD75]">
              {typeof product.price === 'number' ? formatCurrency(product.price) : 'Liên hệ'}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                product.inStock
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
              }`}
            >
              {product.inStock
                ? typeof product.stockQuantity === 'number'
                  ? `Còn hàng (${product.stockQuantity})`
                  : 'Còn hàng'
                : 'Tạm hết hàng'}
            </span>
          </div>
        </div>
      </div>

      {(visibleAttributes.length > 0 || dimensions) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {visibleAttributes.map((attr, idx) => (
            <span
              key={`${attr.code || attr.name}-${idx}`}
              className="rounded-md bg-surface-container-low px-2 py-0.5 text-[11px] text-on-surface-variant dark:bg-[var(--dark-bg-subbox)] dark:text-[#C6B5A7]"
            >
              {attr.name}
            </span>
          ))}
          {dimensions && (
            <span className="rounded-md bg-surface-container-low px-2 py-0.5 text-[11px] text-on-surface-variant dark:bg-[var(--dark-bg-subbox)] dark:text-[#C6B5A7]">
              {dimensions} cm
            </span>
          )}
        </div>
      )}

      {productUrl && (
        <div className="mt-3 border-t border-outline-variant/20 pt-2.5 dark:border-[var(--dark-border)]">
          <Link
            to={productUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary dark:bg-primary/20 dark:text-[#E9AD75] dark:hover:bg-[var(--dark-primary)] dark:hover:text-[var(--dark-on-primary)]"
          >
            <span>Xem sản phẩm</span>
            <span className="material-symbols-outlined text-[14px]">open_in_new</span>
          </Link>
        </div>
      )}
    </div>
  );
}
