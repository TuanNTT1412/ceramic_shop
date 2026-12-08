import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useCart, useAuth, useToast } from '../../context';
import { Modal, CartListSkeleton } from '../../components/ui';
import { SmoothImage } from '../../components/shared';
import { formatCurrency } from '../../utils/format';
import { ROUTES } from '../../constants';

const CART_SELECTED_IDS_KEY = 'cart_selected_ids';

const readStoredSelectedIds = () => {
  try {
    const raw = localStorage.getItem(CART_SELECTED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const CartPage = () => {
  const {
    items,
    totalItems,
    totalPrice,
    isLoading,
    hasLoaded,
    updateQuantity,
    removeItem,
    clearCart,
    clearUnavailable,
  } = useCart();
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const [selectedIds, setSelectedIds] = useState(readStoredSelectedIds);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);

  // Chỉ giữ lại các ID còn khả dụng trong giỏ sau khi API tải xong, không tự động tick sản phẩm mới
  useEffect(() => {
    if (!hasLoaded || isLoading) return;
    const availIds = (items || []).filter((i) => i.isAvailable).map((i) => i.id);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => availIds.includes(id));
      return next.length === prev.length ? prev : next;
    });
  }, [items, isLoading, hasLoaded]);

  // Lưu trạng thái các sản phẩm đã tick vào localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CART_SELECTED_IDS_KEY, JSON.stringify(selectedIds));
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }, [selectedIds]);

  // Nhóm 1: Sản phẩm có sẵn (Khả dụng)
  const availableItems = useMemo(() => {
    return (items || [])
      .filter((item) => item.isAvailable)
      .map((item) => ({
        id: item.id,
        variantId: item.variantId,
        productId: item.productId,
        name: item.productName || 'Tác phẩm Gốm Sứ Nghệ Thuật Hữu Nhật',
        badge: 'Sứ Thấu Quang',
        spec: item.variantName || 'Quy cách chuẩn Hữu Nhật',
        price: item.price || 0,
        quantity: item.quantity,
        stockQuantity: item.stockQuantity,
        image: item.primaryImage || '/images/product-1.jpg',
        selected: selectedIds.includes(item.id),
      }));
  }, [items, selectedIds]);

  // Nhóm 2: Sản phẩm tạm thời không khả dụng (hết hàng / vượt tồn kho)
  const unavailableItems = useMemo(() => {
    return (items || [])
      .filter((item) => !item.isAvailable)
      .map((item) => {
        let typeBadge = 'Không khả dụng';
        let desc = 'Sản phẩm tạm thời không thể đặt hàng';
        if (item.unavailableReason === 'OUT_OF_STOCK') {
          typeBadge = 'Hết hàng trong kho';
          desc = 'Xưởng đang trong chu kỳ chế tác mẻ mới';
        } else if (item.unavailableReason === 'EXCEEDS_STOCK') {
          typeBadge = `Vượt quá tồn kho (Còn ${item.stockQuantity})`;
          desc = `Bạn yêu cầu: ${item.quantity} chiếc — Xưởng hiện chỉ còn giữ: ${item.stockQuantity} chiếc`;
        } else if (item.unavailableReason === 'INACTIVE') {
          typeBadge = 'Tạm ngừng kinh doanh';
          desc = 'Tác phẩm đã dừng lưu hành';
        }
        return {
          id: item.id,
          variantId: item.variantId,
          productId: item.productId,
          name: item.productName || 'Tác phẩm Gốm Sứ Nghệ Thuật Hữu Nhật',
          type: item.unavailableReason,
          typeBadge,
          desc,
          note: 'Dự kiến hoàn thiện sau 12 ngày',
          maxStock: item.stockQuantity || 0,
          price: item.price || 0,
          image: item.primaryImage || '/images/cat-tra-dao.jpg',
        };
      });
  }, [items]);

  // Xử lý tăng / giảm số lượng
  const handleUpdateQuantity = async (id, delta) => {
    const item = (items || []).find((i) => i.id === id);
    if (!item) return;
    const newQty = item.quantity + delta;
    if (newQty <= 0) {
      await removeItem(id);
    } else {
      await updateQuantity(id, newQty);
    }
  };

  // Chọn / bỏ chọn từng món
  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const isAllSelected =
    availableItems.length > 0 && availableItems.every((item) => item.selected);

  // Chọn / bỏ chọn tất cả món khả dụng
  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(availableItems.map((item) => item.id));
    }
  };

  // Xóa từng món khả dụng
  const handleRemoveAvailableItem = async (id, name) => {
    await removeItem(id);
    toast.info(`Đã bỏ "${name}" khỏi giỏ hàng.`);
  };

  // Xóa từng món không khả dụng
  const handleRemoveUnavailableItem = async (id, name) => {
    await removeItem(id);
    toast.info(`Đã gỡ "${name}".`);
  };

  // Xóa tất cả món không khả dụng
  const handleClearUnavailable = async () => {
    await clearUnavailable();
    toast.success('Đã xóa tất cả các món không khả dụng.');
  };

  // Nút "Về tối đa" chuyển món vượt quá tồn kho sang nhóm khả dụng
  const handleFixExceedsStock = async (unavailItem) => {
    if (unavailItem.maxStock > 0) {
      await updateQuantity(unavailItem.id, unavailItem.maxStock);
      toast.success(`Đã điều chỉnh "${unavailItem.name}" về ${unavailItem.maxStock} chiếc khả dụng.`);
    } else {
      await removeItem(unavailItem.id);
      toast.info(`Đã gỡ "${unavailItem.name}" do hết hàng.`);
    }
  };

  // Mở hộp thoại nổi (Modal) xác nhận xóa sạch giỏ hàng
  const handleOpenClearModal = () => {
    setIsClearModalOpen(true);
  };

  // Xác nhận làm rỗng giỏ hàng từ Modal
  const handleConfirmClearCart = async () => {
    setIsClearModalOpen(false);
    await clearCart();
    toast.success('Đã làm trống toàn bộ giỏ hàng.');
  };

  // Tính toán tổng tiền & tổng số lượng
  const selectedItems = useMemo(() => {
    return availableItems.filter((item) => item.selected);
  }, [availableItems]);

  const totalAvailableQuantity = useMemo(() => {
    return availableItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
  }, [availableItems]);

  const totalUnavailableQuantity = useMemo(() => {
    return unavailableItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
  }, [unavailableItems]);

  const selectedTotalQuantity = useMemo(() => {
    return selectedItems.reduce((acc, item) => acc + (item.quantity || 1), 0);
  }, [selectedItems]);

  const subtotal = useMemo(() => {
    return selectedItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  }, [selectedItems]);

  const total = subtotal;

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-screen">
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-12 py-8 lg:py-14">
        {/* ========================================================= */}
        {/* 1. HEADER SECTION                                         */}
        {/* ========================================================= */}
        <div className="flex flex-col md:flex-row md:items-end justify-between pb-8 border-b border-outline-variant/30 dark:border-[var(--dark-border)] gap-6">
          <div className="space-y-2">
            <h1 className="font-headline text-3xl sm:text-4xl lg:text-5xl text-on-surface dark:text-[#FAF3EA] font-normal tracking-tight">
              Giỏ Hàng Của Bạn
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA] font-body">
              {unavailableItems.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 text-primary font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  Tổng số:{' '}
                  <strong className="text-on-surface dark:text-[#FAF3EA] font-semibold">
                    {totalAvailableQuantity} sản phẩm
                    {availableItems.length > 0 && availableItems.length !== totalAvailableQuantity && (
                      <span className="font-normal text-on-surface-variant dark:text-[#FAF3EA] text-xs ml-1">
                        ({availableItems.length} loại)
                      </span>
                    )}
                  </strong>
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-primary font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                    Sản phẩm có sẵn:{' '}
                    <strong className="text-on-surface dark:text-[#FAF3EA] font-semibold">
                      {totalAvailableQuantity} món
                    </strong>
                  </span>
                  <span className="text-outline-variant">•</span>
                  <span className="inline-flex items-center gap-1.5 text-error font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                    Tạm hết hàng:{' '}
                    <strong className="text-on-surface dark:text-[#FAF3EA] font-semibold">
                      {totalUnavailableQuantity} món
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {(availableItems.length > 0 || unavailableItems.length > 0) && (
            <button
              onClick={handleOpenClearModal}
              type="button"
              className="self-start md:self-auto px-4 py-2 text-xs font-semibold text-on-surface-variant dark:text-[#FAF3EA] hover:text-error bg-surface-container dark:bg-[var(--dark-bg-card)] hover:bg-error-container/40 rounded-lg transition-all"
            >
              Xóa tất cả
            </button>
          )}
        </div>

        {/* Thông báo đăng nhập nếu là khách vãng lai */}
        {!isAuthenticated && (
          <div className="mt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-primary/10 border border-primary/20 text-on-surface dark:text-[#FAF3EA]">
            <p className="text-xs sm:text-sm">
              Quý khách chưa đăng nhập. Vui lòng đăng nhập để lưu trữ và đồng bộ các tác phẩm trong giỏ hàng.
            </p>
            <Link
              to={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.CART)}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary/90 transition-all shadow-sm shrink-0"
            >
              <span>Đăng nhập ngay</span>
            </Link>
          </div>
        )}

        {/* ========================================================= */}
        {/* 2. MAIN GRID LAYOUT (12 CỘT)                              */}
        {/* ========================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 pt-10">
          {/* CỘT TRÁI (8 Cột): DANH SÁCH MÓN HÀNG */}
          <div className="lg:col-span-8 flex flex-col gap-10">
            {/* Nhóm 1: Sản phẩm có sẵn */}
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between pb-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-medium">
                    Sản phẩm trong giỏ
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed text-on-primary-fixed">
                    {totalAvailableQuantity}
                  </span>
                </div>
                {availableItems.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-on-surface-variant dark:text-[#FAF3EA] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isAllSelected}
                      onChange={handleToggleSelectAll}
                      aria-label="Chọn tất cả sản phẩm khả dụng"
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                    <span>Chọn tất cả</span>
                  </label>
                )}
              </div>

              {isAuthenticated && (!hasLoaded || isLoading) && availableItems.length === 0 ? (
                <CartListSkeleton rows={3} />
              ) : availableItems.length === 0 ? (
                <div className="p-8 rounded-xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-center space-y-3">
                  <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                    Giỏ hàng của quý khách đang trống.
                  </p>
                  <Link
                    to={ROUTES.COLLECTION}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                  >
                    <span>Khám phá bộ sưu tập tác phẩm</span>
                  </Link>
                </div>
              ) : (
                <div className="flex flex-col gap-3.5">
                  {availableItems.map((item) => (
                    <article
                      key={item.id}
                      className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 sm:p-5 rounded-xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] shadow-xs gap-4 transition-all hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)]"
                    >
                      <div className="flex items-start sm:items-center gap-4 w-full sm:w-auto">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={() => handleToggleSelect(item.id)}
                          aria-label={`Chọn mua ${item.name}`}
                          className="mt-1 sm:mt-0 w-4 h-4 accent-primary rounded cursor-pointer"
                        />
                        <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden shrink-0 bg-surface-container-highest dark:bg-[var(--dark-bg-card-elevated)]">
                          <SmoothImage
                            src={item.image}
                            alt={item.name}
                            imageSize="card"
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                            {item.badge}
                          </span>
                          <h3 className="font-headline text-lg sm:text-xl text-on-surface dark:text-[#FAF3EA] font-medium leading-snug line-clamp-1">
                            {item.name}
                          </h3>
                          <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mt-0.5 line-clamp-1">
                            {item.spec}
                          </p>
                          <p className="font-body text-sm font-semibold text-primary mt-1.5 sm:hidden">
                            {formatCurrency(item.price)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto pt-2 sm:pt-0 border-t border-outline-variant/30 dark:border-[var(--dark-border)] sm:border-0">
                        <div className="hidden sm:flex flex-col items-end text-right min-w-[110px]">
                          <span className="font-body text-sm font-semibold text-on-surface dark:text-[#FAF3EA]">
                            {formatCurrency(item.price * item.quantity)}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-[#C6B5A7]">
                            {formatCurrency(item.price)} / sp
                          </span>
                        </div>

                        {/* Bộ điều khiển số lượng */}
                        <div className="inline-flex items-center rounded-lg bg-surface-container-highest dark:bg-[var(--dark-bg-card-elevated)] px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, -1)}
                            disabled={item.quantity <= 1}
                            className={`w-7 h-7 flex items-center justify-center transition-colors ${
                              item.quantity <= 1
                                ? 'opacity-30 cursor-not-allowed'
                                : 'text-on-surface-variant dark:text-[#FAF3EA] hover:text-on-surface dark:hover:text-[#FAF3EA]'
                            }`}
                            aria-label="Giảm số lượng"
                          >
                            <span className="material-symbols-outlined text-[16px]">remove</span>
                          </button>
                          <span className="w-8 text-center text-xs font-semibold text-on-surface dark:text-[#FAF3EA]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, 1)}
                            className="w-7 h-7 flex items-center justify-center text-on-surface-variant dark:text-[#FAF3EA] hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors"
                            aria-label="Tăng số lượng"
                          >
                            <span className="material-symbols-outlined text-[16px]">add</span>
                          </button>
                        </div>

                        {/* Nút xóa món */}
                        <button
                          type="button"
                          onClick={() => handleRemoveAvailableItem(item.id, item.name)}
                          className="p-2 text-on-surface-variant dark:text-[#FAF3EA] hover:text-error transition-colors"
                          title="Xóa món"
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            delete_outline
                          </span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Nhóm 2: Sản phẩm tạm thời không khả dụng */}
            {unavailableItems.length > 0 && (
              <section className="flex flex-col gap-4">
                <div className="flex items-center justify-between pb-2">
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-medium">
                      Sản phẩm tạm hết hàng
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-tertiary-fixed text-on-tertiary-fixed">
                      {unavailableItems.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearUnavailable}
                    className="text-xs font-semibold text-tertiary hover:underline inline-flex items-center gap-1"
                  >
                    <span>Xóa tất cả món không khả dụng</span>
                  </button>
                </div>

                <div className="flex flex-col gap-3.5">
                  {unavailableItems.map((item) => {
                    const isOutOfStock = item.type === 'OUT_OF_STOCK';

                    return (
                      <article
                        key={item.id}
                        className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 sm:p-5 rounded-xl bg-surface-container-high/60 dark:bg-[var(--dark-bg-card-elevated)] gap-4"
                      >
                        <div
                          className={`flex items-start sm:items-center gap-4 w-full sm:w-auto ${
                            isOutOfStock ? 'opacity-70' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled
                            aria-label="Món không thể chọn"
                            className="mt-1 sm:mt-0 w-4 h-4 accent-outline cursor-not-allowed"
                          />
                          <div
                            className={`relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden shrink-0 bg-surface-dim dark:bg-[var(--dark-bg-banner)] ${
                              isOutOfStock ? 'grayscale' : ''
                            }`}
                          >
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div
                              className={`inline-flex items-center gap-1.5 self-start px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isOutOfStock
                                  ? 'bg-error-container text-on-error-container'
                                  : 'bg-primary-fixed text-on-primary-fixed-variant'
                              }`}
                            >
                              {isOutOfStock ? (
                                <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                              ) : (
                                <span className="material-symbols-outlined text-[13px]">
                                  warning
                                </span>
                              )}
                              <span>{item.typeBadge}</span>
                            </div>

                            <h3 className="font-headline text-lg text-on-surface dark:text-[#FAF3EA] font-medium mt-1 leading-snug line-clamp-1">
                              {item.name}
                            </h3>
                            <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mt-0.5">{item.desc}</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-2 sm:pt-0 border-t border-outline-variant/30 dark:border-[var(--dark-border)] sm:border-0">
                          {isOutOfStock ? (
                            <span className="text-xs font-medium text-on-surface-variant dark:text-[#FAF3EA] italic">
                              {item.note}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleFixExceedsStock(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-sm transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]">
                                auto_fix_high
                              </span>
                              <span>Về tối đa: {item.maxStock}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveUnavailableItem(item.id, item.name)}
                            className="p-2 text-on-surface-variant dark:text-[#FAF3EA] hover:text-error transition-colors"
                            title="Xóa món"
                          >
                            <span className="material-symbols-outlined text-[20px]">
                              delete_outline
                            </span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Banner Quy chuẩn đóng gói 5 lớp */}
            <div className="flex flex-col sm:flex-row items-center gap-4 p-5 rounded-xl bg-secondary-fixed/50 text-on-secondary-fixed">
              <div className="flex flex-col text-center sm:text-left">
                <span className="text-sm font-semibold tracking-wide">
                  Quy chuẩn đóng gói gốm sứ nghệ thuật 5 lớp
                </span>
                <p className="text-xs text-on-secondary-fixed-variant leading-relaxed mt-0.5">
                  Tất cả tác phẩm gốm sứ nghệ thuật Hữu Nhật được chèn mút xốp đúc, bóng khí hữu cơ và thùng carton
                  nẹp góc gỗ. Bảo hiểm đền bù nếu phát sinh nứt vỡ trong quá trình vận chuyển.
                </p>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI (4 Cột): TÓM TẮT ĐƠN HÀNG (STICKY SIDEBAR) */}
          <aside className="lg:col-span-4">
            <div className="sticky top-24 flex flex-col gap-6 p-6 sm:p-7 rounded-2xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] shadow-sm">
              <div className="flex items-center justify-between pb-4 border-b border-outline-variant/40 dark:border-[var(--dark-border)]">
                <h2 className="font-headline text-2xl text-on-surface dark:text-[#FAF3EA] font-medium">
                  Tóm Tắt Đơn Hàng
                </h2>
              </div>

              {/* Bảng tính chi phí */}
              <div className="flex flex-col gap-3.5 text-sm">
                <div className="flex items-center justify-between text-on-surface-variant dark:text-[#FAF3EA]">
                  <span>Tạm tính ({selectedTotalQuantity} sản phẩm chọn mua)</span>
                  <span className="font-semibold text-on-surface dark:text-[#FAF3EA]">
                    {formatCurrency(subtotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-on-surface-variant dark:text-[#FAF3EA] pb-3 border-b border-outline-variant/40 dark:border-[var(--dark-border)]">
                  <span>Phí vận chuyển</span>
                  <span className="text-xs italic text-on-surface-variant dark:text-[#FAF3EA]">
                    Tính tại bước kế tiếp
                  </span>
                </div>

                <div className="flex flex-col gap-1 pt-1">
                  <div className="flex items-baseline justify-between">
                    <span className="font-headline text-xl text-on-surface dark:text-[#FAF3EA] font-semibold">
                      Tổng Thanh Toán
                    </span>
                    <span className="font-headline text-2xl sm:text-3xl text-primary font-bold">
                      {formatCurrency(total)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Nút Đặt Hàng */}
              <div className="flex flex-col gap-3 pt-2">
                {selectedItems.length > 0 ? (
                  <Link
                    to={ROUTES.CHECKOUT}
                    state={{ selectedIds }}
                    className="group relative w-full flex items-center justify-center gap-3 py-4 px-6 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm uppercase tracking-wider transition-all shadow-md active:scale-[0.99] text-center"
                  >
                    <span>TIẾN HÀNH ĐẶT HÀNG</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full py-4 px-6 rounded-lg bg-surface-container-highest dark:bg-[var(--dark-bg-card-elevated)] text-on-surface-variant dark:text-[#FAF3EA] opacity-60 font-semibold text-sm uppercase tracking-wider cursor-not-allowed text-center"
                  >
                    Chọn ít nhất 1 món để đặt
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. MODAL XÁC NHẬN LÀM RỖNG GIỎ HÀNG (HỘP THOẠI NỔI TÙY CHỈNH) */}
      {/* ========================================================= */}
      <Modal
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        title="Làm Trống Giỏ Hàng"
        subtitle="Xác nhận gỡ bỏ toàn bộ tác phẩm khỏi giỏ hàng"
        maxWidth="sm"
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-start gap-3.5 p-4 rounded-xl bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] border border-[#e8d5c4] dark:border-[var(--dark-border)] text-[#26201b] dark:text-[#FAF3EA]">
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-semibold text-[#c2652a] dark:text-[#E9AD75]">Thao tác không thể hoàn tác</p>
              <p className="text-[#735e4d] dark:text-[#FAF3EA] leading-relaxed">
                Quý khách có chắc chắn muốn xóa toàn bộ tác phẩm trong giỏ hàng không? Tất cả sản phẩm sẽ bị loại bỏ khỏi danh sách đặt mua.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsClearModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-[#f0e7dc] dark:bg-[var(--dark-bg-card)] hover:bg-[#e4d6c5] dark:hover:bg-[var(--dark-bg-card-elevated)] text-[#524337] dark:text-[#FAF3EA] text-xs font-semibold transition-colors"
            >
              Hủy bỏ
            </button>
            <button
              type="button"
              onClick={handleConfirmClearCart}
              className="px-4 py-2 rounded-lg bg-[#c2652a] hover:bg-[#aa541e] text-white text-xs font-semibold shadow-sm transition-all"
            >
              Xác nhận xóa
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default CartPage;

