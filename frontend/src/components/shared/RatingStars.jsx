import React from 'react';

/**
 * Sahara Rating Stars Primitive
 * Hiển thị điểm số đánh giá bằng hệ thống sao vàng gốm sứ
 */
export const RatingStars = ({
  rating = 5,
  max = 5,
  className = '',
}) => {
  return (
    <div className={`flex text-amber-500 dark:text-amber-400 items-center gap-0.5 ${className}`}>
      {Array.from({ length: max }).map((_, index) => {
        const isFilled = index < Math.round(rating);
        return (
          <span
            key={index}
            style={{ fontVariationSettings: isFilled ? "'FILL' 1" : "'FILL' 0" }}
            className={`material-symbols-outlined text-[18px] select-none ${
              isFilled ? 'text-amber-500 dark:text-amber-400' : 'text-outline-variant'
            }`}
          >
            star
          </span>
        );
      })}
    </div>
  );
};

export default RatingStars;
