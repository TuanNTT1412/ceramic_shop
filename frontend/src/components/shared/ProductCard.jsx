import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../ui';
import { SmoothImage } from './SmoothImage';
import { useToast } from '../../context';
import { formatCurrency } from '../../utils/format';
import { ROUTES } from '../../constants';

/**
 * Sahara Product Card (Thẻ Sản Phẩm Gốm Nghệ Thuật)
 * Tái sử dụng linh hoạt giữa HomePage, ProductListPage và Related Products
 */
export const ProductCard = React.memo(function ProductCard({
  product,
  onQuickAdd,
  className = '',
}) {
  const toast = useToast();
  const [isFavorite, setIsFavorite] = useState(false);

  if (!product) return null;

  const {
    id,
    code = `ML-${product.id?.slice(0, 4) || '2401'}`,
    name,
    spec,
    price,
    image,
    primaryImage,
    badge = 'Độc bản nung củi',
    badgeVariant = 'primary',
    has3D = false,
  } = product;

  const displayImage = primaryImage || image;
  const displayPrice = typeof price === 'number' ? formatCurrency(price) : price;

  const handleFavoriteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isFavorite;
    setIsFavorite(next);
    if (next) {
      toast.success(`Đã thêm "${name}" vào danh sách yêu thích!`);
    } else {
      toast.info(`Đã bỏ "${name}" khỏi danh sách yêu thích.`);
    }
  };

  const handleAddToCartClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onQuickAdd) {
      onQuickAdd(product);
    } else {
      toast.success(`Đã thêm "${name}" vào giỏ hàng!`);
    }
  };

  const detailUrl = `${ROUTES.PRODUCTS}/${id}`;

  return (
    <div
      className={`group flex flex-col rounded-2xl bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] dark:hover:bg-[var(--dark-bg-card-elevated)] p-4 shadow-xs hover:shadow-xl dark:hover:shadow-[0_8px_24px_rgba(0,0,0,0.24)] transition-[background-color,border-color,box-shadow] duration-300 ease-in-out border border-outline-variant/30 dark:border-[var(--dark-border)] ${className}`}
    >
      {/* Khung Ảnh Tác Phẩm */}
      <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-surface-container dark:bg-[var(--dark-bg-card-elevated)] mb-4 transition-colors duration-300 ease-in-out">
        <Link to={detailUrl} className="relative block w-full h-full">
          <SmoothImage
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            alt={name}
            src={displayImage}
            loading="lazy"
          />
        </Link>

        {/* Badge phân loại tác phẩm */}
        {badge && (
          <div className="absolute top-3 left-3 pointer-events-none">
            <Badge variant={badgeVariant} shape="pill" size="sm">
              {badge}
            </Badge>
          </div>
        )}

        {/* Badge 3D / AR */}
        {has3D && (
          <div className="absolute top-3 right-3 pointer-events-none">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider bg-black/70 text-white backdrop-blur-xs border border-white/15">
              3D / AR
            </span>
          </div>
        )}
      </div>

      {/* Thông Tin Tác Phẩm */}
      <div className="flex flex-col flex-1">
        {code && (
          <span className="text-[11px] font-mono text-outline dark:text-[#C6B5A7] uppercase tracking-wider mb-1">
            MÃ: {code}
          </span>
        )}

        <Link
          to={detailUrl}
          className="font-headline text-lg font-medium text-on-surface dark:text-[#FAF3EA] hover:text-primary dark:hover:text-[#E9AD75] transition-colors mb-1 line-clamp-1"
        >
          {name}
        </Link>

        {spec && (
          <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mb-4 line-clamp-1">
            {spec}
          </p>
        )}

        {/* Thanh Giá Tiền & Nút Thêm Giỏ Hàng */}
        <div className="mt-auto flex items-center justify-between pt-2 border-t border-outline-variant/20 dark:border-[var(--dark-border)]">
          <span className="font-headline text-lg font-bold text-primary dark:text-[#E9AD75]">
            {displayPrice}
          </span>

          <button
            onClick={handleAddToCartClick}
            className="w-9 h-9 rounded-lg bg-surface-container dark:bg-[var(--dark-bg-card-elevated)] hover:bg-primary dark:hover:bg-[var(--dark-primary-hover)] hover:text-on-primary dark:hover:text-[var(--dark-on-primary)] text-on-surface dark:text-[#FAF3EA] flex items-center justify-center transition-all duration-200 shadow-xs active:scale-95 cursor-pointer"
            title="Thêm vào giỏ hàng"
            aria-label="Thêm vào giỏ hàng"
          >
            <span className="material-symbols-outlined text-[18px]">
              add_shopping_cart
            </span>
          </button>
        </div>
      </div>
    </div>
  );
});

export default ProductCard;
