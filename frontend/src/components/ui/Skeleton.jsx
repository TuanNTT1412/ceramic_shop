import React from 'react';

/**
 * Sahara Skeleton Loader Primitive
 * Dùng tông màu cát ấm: bg-[#e8ded2]/65 hoặc bg-sahara-sand/50
 */
export const Skeleton = ({ className = '', ...props }) => {
  return (
    <div
      className={`animate-pulse bg-[#e8ded2]/65 dark:bg-[var(--dark-bg-card)] rounded-sm ${className}`}
      {...props}
    />
  );
};

/**
 * Skeleton mẫu sẵn cho Thẻ sản phẩm bình gốm (khớp kích thước thẻ thật trên CollectionPage)
 * Đúng chuẩn tỉ lệ ảnh 4:5 + phân loại + tiêu đề + mô tả + giá tiền
 */
export const ProductCardSkeleton = () => {
  return (
    <div className="bg-white dark:bg-[var(--dark-bg-card)] border border-[#ebdcd0] dark:border-[var(--dark-border)] rounded-2xl overflow-hidden flex flex-col shadow-[0_2px_12px_rgba(194,101,42,0.04)]">
      {/* Khung ảnh bình gốm tỉ lệ 4:5 */}
      <Skeleton className="w-full aspect-[4/5] rounded-none bg-[#e8ded2]/60 dark:bg-[var(--dark-bg-card-elevated)]" />

      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div>
          {/* Phân loại phụ */}
          <Skeleton className="w-2/5 h-3 rounded-full mb-2" />
          {/* Tên sản phẩm */}
          <Skeleton className="w-4/5 h-4 rounded-sm mb-2" />
          {/* Mô tả 2 dòng */}
          <Skeleton className="w-full h-3 rounded-sm mb-1.5" />
          <Skeleton className="w-2/3 h-3 rounded-sm" />
        </div>

        {/* Chân card */}
        <div className="pt-3 border-t border-[#f2e7db] dark:border-[var(--dark-border)] flex items-center justify-between">
          <div className="space-y-1.5 w-1/2">
            <Skeleton className="w-16 h-2.5 rounded-sm" />
            <Skeleton className="w-24 h-4 rounded-sm" />
          </div>
          <Skeleton className="w-9 h-9 rounded-xl" />
        </div>
      </div>
    </div>
  );
};

/**
 * Skeleton 2 cột giữ nguyên chiều cao cho trang Chi tiết Sản phẩm
 */
export const ProductDetailSkeleton = () => {
  return (
    <div
      role="status"
      aria-label="Đang tải chi tiết tác phẩm gốm sứ nghệ thuật"
      className="w-full bg-[#faf5ee] dark:bg-[var(--dark-bg-page)] min-h-screen pb-24"
    >
      <span className="sr-only">Đang tải chi tiết tác phẩm gốm sứ nghệ thuật...</span>
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 pt-8">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-8">
          <Skeleton className="w-20 h-3.5 rounded-sm" />
          <Skeleton className="w-32 h-3.5 rounded-sm" />
          <Skeleton className="w-44 h-3.5 rounded-sm" />
        </div>

        {/* Lưới 12 cột 7/5 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Cột Trái: Thumbnails + Ảnh 4:5 */}
          <div className="lg:col-span-7 flex flex-col-reverse md:flex-row gap-5">
            <div className="flex md:flex-col gap-3 shrink-0">
              {[0, 1, 2, 3].map((slot) => (
                <Skeleton key={slot} className="w-16 h-20 md:w-20 md:h-24 rounded-xl shrink-0" />
              ))}
            </div>
            <div className="flex-1 space-y-4">
              <Skeleton className="w-full aspect-[4/5] rounded-2xl" />
              <Skeleton className="w-full h-14 rounded-xl" />
            </div>
          </div>

          {/* Cột Phải: Thông tin, Giá, Biến thể, Nút hành động */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <Skeleton className="w-28 h-5 rounded-full" />
              <Skeleton className="w-4/5 h-9 rounded-md" />
              <Skeleton className="w-1/2 h-4 rounded-sm" />
            </div>
            <Skeleton className="w-full h-24 rounded-2xl" />
            <div className="space-y-2.5">
              <Skeleton className="w-full h-3.5 rounded-sm" />
              <Skeleton className="w-11/12 h-3.5 rounded-sm" />
              <Skeleton className="w-3/4 h-3.5 rounded-sm" />
            </div>
            <div className="space-y-3 pt-2">
              <Skeleton className="w-32 h-4 rounded-sm" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-14 rounded-xl" />
                <Skeleton className="h-14 rounded-xl" />
              </div>
            </div>
            <div className="flex gap-3 pt-2">
              <Skeleton className="w-32 h-12 rounded-xl" />
              <Skeleton className="flex-1 h-12 rounded-xl" />
            </div>
            <Skeleton className="w-full h-12 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Skeleton các dòng cho bảng dữ liệu Admin (giữ nguyên chiều cao bảng khi tải)
 */
export const TableSkeletonRows = ({
  rows = 6,
  cols = 6,
  hasThumbnail = false,
  loadingLabel = 'Đang tải dữ liệu từ máy chủ...',
}) => {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={rowIdx} className="border-b border-outline-variant/15">
          {Array.from({ length: cols }).map((__, colIdx) => (
            <td key={colIdx} className="py-4 px-4 align-middle">
              {colIdx === 0 && rowIdx === 0 && (
                <span className="sr-only">{loadingLabel}</span>
              )}
              {hasThumbnail && colIdx === 1 ? (
                <div className="flex items-center gap-3">
                  <Skeleton className="w-11 h-11 rounded-md shrink-0" />
                  <div className="flex-1 space-y-2 min-w-0">
                    <Skeleton className="w-3/4 h-3.5 rounded-sm" />
                    <Skeleton className="w-1/2 h-2.5 rounded-sm" />
                  </div>
                </div>
              ) : colIdx === cols - 1 ? (
                <div className="flex justify-end gap-2">
                  <Skeleton className="w-8 h-8 rounded-md" />
                  <Skeleton className="w-8 h-8 rounded-md" />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Skeleton className={`${colIdx === 0 ? 'w-14' : 'w-4/5'} h-3.5 rounded-sm`} />
                  {colIdx > 0 && colIdx < cols - 1 && (
                    <Skeleton className="w-1/2 h-2.5 rounded-sm opacity-70" />
                  )}
                </div>
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
};

/**
 * Skeleton cho danh sách món trong Giỏ hàng
 */
export const CartListSkeleton = ({ rows = 3 }) => {
  return (
    <div role="status" aria-label="Đang tải giỏ hàng của quý khách" className="flex flex-col gap-3.5">
      <span className="sr-only">Đang tải giỏ hàng của quý khách...</span>
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 sm:p-5 rounded-xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] gap-4"
        >
          <div className="flex items-center gap-4 w-full sm:w-auto flex-1">
            <Skeleton className="w-4 h-4 rounded-sm shrink-0" />
            <Skeleton className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="w-24 h-3 rounded-sm" />
              <Skeleton className="w-3/5 h-5 rounded-sm" />
              <Skeleton className="w-2/5 h-3.5 rounded-sm" />
            </div>
          </div>
          <div className="flex items-center gap-4 shrink-0 self-end sm:self-center">
            <Skeleton className="w-24 h-9 rounded-lg" />
            <Skeleton className="w-24 h-5 rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  );
};

export default Skeleton;
