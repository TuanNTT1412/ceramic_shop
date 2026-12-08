import React from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../../constants';
import { SmoothImage } from './SmoothImage';

/**
 * Sahara Category Card (Thẻ Danh Mục Gốm Tuyển Chọn)
 * Hiển thị theo tỉ lệ 4:5 chuẩn nghệ thuật gốm sứ
 */
export const CategoryCard = ({
  category,
  className = '',
}) => {
  if (!category) return null;

  const {
    title,
    subtitle,
    description,
    image,
    link = ROUTES.PRODUCTS,
  } = category;

  return (
    <Link
      to={link}
      className={`group flex flex-col rounded-2xl overflow-hidden bg-surface-container-low dark:bg-[var(--dark-bg-card)] hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-elevated)] transition-[background-color,border-color,box-shadow] duration-300 ease-in-out shadow-xs hover:shadow-md dark:hover:shadow-[0_8px_24px_rgba(0,0,0,0.24)] border border-outline-variant/30 dark:border-[var(--dark-border)] ${className}`}
    >
      {/* Khung Ảnh Tỉ Lệ 4:5 */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-surface-container dark:bg-[var(--dark-bg-card-elevated)] transition-colors duration-300 ease-in-out">
        <SmoothImage
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
          alt={title}
          src={image}
          loading="lazy"
        />
      </div>

      {/* Phần Nội Dung */}
      <div className="p-6 flex flex-col flex-1">
        {subtitle && (
          <span className="text-[11px] font-label text-primary dark:text-[#E9AD75] font-semibold uppercase tracking-wider mb-1">
            {subtitle}
          </span>
        )}

        <h3 className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-medium mb-2 group-hover:text-primary dark:group-hover:text-[#f0a878] transition-colors">
          {title}
        </h3>

        {description && (
          <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed line-clamp-2">
            {description}
          </p>
        )}
      </div>
    </Link>
  );
};

export default CategoryCard;
