import React from 'react';

/**
 * Sahara Badge / Tag Primitive
 * Variants: 'primary' | 'sand' | 'success' | 'warning' | 'danger' | 'outline'
 * Shape: 'pill' (rounded-full) | 'soft' (rounded-sm)
 * Sizes: 'sm' | 'md'
 */
export const Badge = ({
  children,
  variant = 'primary',
  shape = 'pill',
  size = 'md',
  dot = false,
  className = '',
  ...props
}) => {
  // Kiểu bo góc
  const shapeStyles = {
    pill: 'rounded-full', // Hình viên thuốc
    soft: 'rounded-sm', // Vuông mềm (8px)
  };

  // Kích thước đệm và chữ
  const sizeStyles = {
    sm: 'text-[11px] px-2 py-0.5 tracking-wider font-semibold',
    md: 'text-xs px-2.5 py-1 tracking-wide font-medium',
  };

  // Bảng màu Pastel nhạt & Viền mảnh chuẩn sa thạch Sahara
  const variantStyles = {
    // Cam đất nung nhạt (Độc bản, nổi bật)
    primary: 'bg-sahara-primary-light dark:bg-[#342218] text-sahara-primary dark:text-[#E9AD75] border border-sahara-primary/20 dark:border-[var(--dark-border)]',

    // Cát ấm pastel (Men tro, gốm thô, metadata)
    sand: 'bg-[#f4eee7] dark:bg-[var(--dark-bg-card-elevated)] text-text-body dark:text-[#FAF3EA] border border-[#e8ded2] dark:border-[var(--dark-border)]',

    // Xanh men ngọc (Đã thanh toán, hoàn tất đơn)
    success: 'bg-[#edf7f0] dark:bg-[#1a2e22] text-[#3f784c] dark:text-[#86C6A0] border border-[#d2edd7] dark:border-[#2a4d38]',

    // Vàng hoàng thổ (Chờ xử lý, mẻ lò đang nung)
    warning: 'bg-[#fff8eb] dark:bg-[#2e2416] text-[#c27d14] dark:text-[#F1C27D] border border-[#fde8c2] dark:border-[#4d3c22]',

    // Đỏ gạch nhạt (Hết hàng, hủy đơn)
    danger: 'bg-[#fdf2f2] dark:bg-[#2e1816] text-[#b33939] dark:text-[#F0958C] border border-[#fadad9] dark:border-[#4d2622]',

    // Nền trắng viền mảnh tối giản
    outline: 'bg-white/90 dark:bg-[var(--dark-bg-banner)]/90 text-text-muted dark:text-[#C6B5A7] border border-sahara-border dark:border-[var(--dark-border)] backdrop-blur-xs',
  };

  // Màu chấm tròn báo trạng thái (status dot)
  const dotColor = {
    primary: 'bg-sahara-primary',
    sand: 'bg-[#857567]',
    success: 'bg-[#3f784c]',
    warning: 'bg-[#c27d14]',
    danger: 'bg-[#b33939]',
    outline: 'bg-text-muted',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-sans uppercase select-none transition-colors ${shapeStyles[shape]} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor[variant] || 'bg-current'}`}
        />
      )}
      {children}
    </span>
  );
};

export default Badge;
