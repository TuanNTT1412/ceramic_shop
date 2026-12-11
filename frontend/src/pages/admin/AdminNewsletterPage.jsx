import React, { useEffect, useMemo, useState } from 'react';
import { newsletterApi, productApi } from '../../api';
import { useToast } from '../../context';
import { AdminButton } from '../../components/layout';
import { Pagination } from '../../components/shared';
import { Skeleton } from '../../components/ui';
import { formatCurrency, formatDate, getErrorMessage } from '../../utils/format';

const noMonthlyProducts = 'Không có sản phẩm mới đủ điều kiện quảng bá trong tháng này.';

export const AdminNewsletterPage = () => {
  const toast = useToast();

  const [subscribers, setSubscribers] = useState(() => {
    const cached = newsletterApi.getCachedSubscribers();
    return Array.isArray(cached?.data) ? cached.data : [];
  });
  const [isLoading, setIsLoading] = useState(() => !newsletterApi.getCachedSubscribers());
  const [subscriberError, setSubscriberError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [isSending, setIsSending] = useState(false);

  const [selectedSubscriberIds, setSelectedSubscriberIds] = useState([]);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [productKeyword, setProductKeyword] = useState('');
  const [productPage, setProductPage] = useState(1);
  const [productResult, setProductResult] = useState(null);
  const [productErrorKey, setProductErrorKey] = useState(null);
  const [productRetryCount, setProductRetryCount] = useState(0);
  const [hasMonthlyProducts, setHasMonthlyProducts] = useState(null);
  const productParams = useMemo(() => ({
    page: productPage,
    limit: 10,
    search: productKeyword || undefined,
  }), [productPage, productKeyword]);
  const productQueryKey = JSON.stringify(productParams);
  const productData = productResult?.key === productQueryKey
    ? productResult.data
    : null;
  const products = Array.isArray(productData?.products) ? productData.products : null;

  const reloadSubscribers = () => {
    setIsLoading(true);
    setSubscriberError(null);
    setReloadCount((count) => count + 1);
  };

  useEffect(() => {
    let active = true;
    newsletterApi.adminGetSubscribers()
      .then((response) => {
        if (!active) return;
        const list = Array.isArray(response?.data) ? response.data : [];
        setSubscribers(list);
        const validIds = new Set(list.map((subscriber) => subscriber.id));
        setSelectedSubscriberIds((previous) => previous.filter((id) => validIds.has(id)));
      })
      .catch((err) => {
        if (active) setSubscriberError(getErrorMessage(err, 'Không thể tải danh sách người nhận.'));
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [reloadCount]);

  useEffect(() => {
    if (!isProductPickerOpen) return;
    const timer = setTimeout(() => {
      const keyword = productSearch.trim();
      if (keyword === productKeyword) return;
      setProductKeyword(keyword);
      setProductPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [isProductPickerOpen, productSearch, productKeyword]);

  useEffect(() => {
    const request = new AbortController();
    productApi.adminGetProducts({ ...productParams, newsletter: true }, { signal: request.signal })
      .then((response) => {
        if (request.signal.aborted) return;
        const page = response?.data;
        if (!Array.isArray(page?.products) || !Number.isInteger(page.totalPages)) {
          throw new Error('Dữ liệu sản phẩm không hợp lệ');
        }
        const lastPage = Math.max(page.totalPages, 1);
        if (!productParams.search) {
          setHasMonthlyProducts(page.totalPages > 0);
          if (page.totalPages === 0) setSelectedProductIds([]);
        }
        if (productParams.page > lastPage) {
          setProductPage(lastPage);
          return;
        }
        setProductResult({ key: productQueryKey, data: page });
        setProductErrorKey(null);
      })
      .catch(() => {
        if (request.signal.aborted) return;
        setProductResult(null);
        setProductErrorKey(productQueryKey);
        if (!productParams.search) setHasMonthlyProducts(null);
      });
    return () => request.abort();
  }, [isProductPickerOpen, productParams, productQueryKey, productRetryCount]);

  const allSubscribersSelected = useMemo(
    () => subscribers.length > 0 && selectedSubscriberIds.length === subscribers.length,
    [subscribers.length, selectedSubscriberIds.length]
  );

  const toggleAllSubscribers = () => {
    if (allSubscribersSelected) {
      setSelectedSubscriberIds([]);
    } else {
      setSelectedSubscriberIds(subscribers.map((s) => s.id));
    }
  };

  const toggleSubscriber = (id) => {
    setSelectedSubscriberIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleProduct = (id) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const getProductPreview = (product) => {
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const prices = variants.map((v) => v.price).filter((p) => typeof p === 'number');
    const minPrice = prices.length > 0 ? Math.min(...prices) : 0;

    let imageUrl = '/images/product-1.jpg';
    for (const v of variants) {
      const img = v.images?.[0]?.imageUrl;
      if (img) {
        imageUrl = img;
        break;
      }
    }

    return { minPrice, imageUrl };
  };

  const handleSendNewsletter = async (e) => {
    e.preventDefault();
    if (hasMonthlyProducts !== true) return;
    if (selectedSubscriberIds.length === 0) {
      toast.warning('Vui lòng chọn ít nhất 1 người nhận.');
      return;
    }
    if (selectedProductIds.length === 0) {
      toast.warning('Vui lòng chọn ít nhất 1 sản phẩm giới thiệu.');
      return;
    }
    if (!subject.trim()) {
      toast.warning('Vui lòng nhập tiêu đề thiệp thông báo.');
      return;
    }

    setIsSending(true);
    try {
      const res = await newsletterApi.adminSendNewsletter({
        subscriberIds: selectedSubscriberIds,
        productIds: selectedProductIds,
        subject: subject.trim(),
        ...(message.trim() ? { message: message.trim() } : {}),
      });

      if (res?.data?.deliveryStatus === 'partial') {
        toast.warning(res.message);
      } else if (res?.data?.deliveryStatus === 'sent') {
        toast.success(res.message);
      } else {
        toast.error('Không xác nhận được kết quả gửi thông báo.');
      }
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === 'NEWSLETTER_PRODUCTS_INELIGIBLE' || code === 'NO_PRODUCTS_FOUND') {
        setSelectedProductIds([]);
        setHasMonthlyProducts(null);
        setProductResult(null);
        setProductSearch('');
        setProductKeyword('');
        setProductPage(1);
        setProductRetryCount((count) => count + 1);
      }
      toast.error(getErrorMessage(err, 'Gửi thiệp mở lò thất bại. Vui lòng thử lại.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col w-full pb-16 font-body text-on-background animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-outline-variant/30">
        <div>
          <span className="text-[11px] uppercase tracking-widest font-semibold text-primary font-label">
            Truyền Thông Mẻ Lò
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface tracking-tight mt-1">
            Sổ Mở Mẻ Lò
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
            Quản lý danh sách khách hàng ghi danh và gửi thiệp thông báo tác phẩm mới xuất lò.
          </p>
        </div>

        <AdminButton
          variant="secondary"
          icon="refresh"
          onClick={reloadSubscribers}
          disabled={isLoading || isSending}
        >
          Làm mới người nhận
        </AdminButton>
      </div>

      {isLoading ? (
        <div
          role="status"
          aria-label="Đang tải danh sách Sổ Mở Mẻ Lò"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start"
        >
          <span className="sr-only">Đang tải danh sách Sổ Mở Mẻ Lò...</span>
          <div className="lg:col-span-5 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-xs overflow-hidden">
            <div className="px-5 py-4 bg-surface-container-low border-b border-outline-variant/30 flex items-center justify-between">
              <div className="space-y-1.5">
                <Skeleton className="w-36 h-4 rounded-sm" />
                <Skeleton className="w-28 h-3 rounded-sm" />
              </div>
              <Skeleton className="w-20 h-4 rounded-sm" />
            </div>
            <div className="divide-y divide-outline-variant/20">
              {[0, 1, 2, 3, 4, 5, 6].map((slot) => (
                <div key={slot} className="px-5 py-3.5 flex items-center gap-3">
                  <Skeleton className="w-4 h-4 rounded-sm shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="w-3/4 h-3.5 rounded-sm" />
                    <Skeleton className="w-1/2 h-2.5 rounded-sm" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-xs p-6 space-y-5 min-h-[480px]">
            <Skeleton className="w-48 h-5 rounded-sm" />
            <Skeleton className="w-full h-11 rounded-lg" />
            <Skeleton className="w-full h-36 rounded-lg" />
            <div className="flex items-center justify-between pt-2">
              <Skeleton className="w-36 h-10 rounded-lg" />
              <Skeleton className="w-40 h-10 rounded-lg" />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 items-start">
          {/* Cột 1: Danh sách người nhận */}
          <section className="lg:col-span-5 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-xs overflow-hidden">
            <div className="px-5 py-4 bg-surface-container-low border-b border-outline-variant/30 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-base font-bold text-on-surface">
                  Danh Sách Người Nhận
                </h2>
                <p className="text-[11px] text-on-surface-variant">
                  Đã chọn {selectedSubscriberIds.length}/{subscribers.length} email đang hoạt động
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-primary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSubscribersSelected}
                  onChange={toggleAllSubscribers}
                  disabled={subscribers.length === 0}
                  className="h-4 w-4 rounded accent-primary cursor-pointer"
                />
                <span>Chọn tất cả</span>
              </label>
            </div>

            {subscriberError ? (
              <p role="status" className="p-8 text-center text-xs text-on-surface-variant">{subscriberError}</p>
            ) : subscribers.length === 0 ? (
              <div className="p-8 text-center text-xs text-on-surface-variant space-y-2">
                <span className="material-symbols-outlined text-3xl text-outline">mail_off</span>
                <p className="font-semibold text-on-surface">Chưa có người ghi danh</p>
                <p>Khách hàng có thể đăng ký nhận tin tại mục Sổ Mở Mẻ Lò ở Footer.</p>
              </div>
            ) : (
              <ul className="divide-y divide-outline-variant/20 max-h-[540px] overflow-y-auto">
                {subscribers.map((sub) => {
                  const isChecked = selectedSubscriberIds.includes(sub.id);
                  return (
                    <li key={sub.id}>
                      <label
                        className={`flex items-center justify-between gap-3 px-5 py-3.5 cursor-pointer transition-colors ${
                          isChecked ? 'bg-primary/5' : 'hover:bg-surface-container-low/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSubscriber(sub.id)}
                            className="h-4 w-4 rounded accent-primary shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-on-surface truncate">
                              {sub.email}
                            </p>
                            <p className="text-[11px] text-on-surface-variant">
                              Ghi danh: {formatDate(sub.createdAt, true)}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Hoạt động
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Cột 2: Soạn thiệp mở lò */}
          <section className="lg:col-span-7 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-xs overflow-hidden">
            <div className="px-6 py-4 bg-surface-container-low border-b border-outline-variant/30">
              <h2 className="font-headline text-base font-bold text-on-surface">
                Soạn Thiệp Mở Lò
              </h2>
              <p className="text-[11px] text-on-surface-variant">
                Chọn tác phẩm gốm sứ và gửi thông báo trực tiếp tới các khách hàng đã chọn.
              </p>
            </div>

            <form onSubmit={handleSendNewsletter} className="p-6 space-y-5">
              {/* Tiêu đề */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-on-surface block">
                  Tiêu đề thiệp thông báo <span className="text-primary">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ví dụ: Khai Hỏa Mẻ Lò 06 — Tuyển Tập Bình Men Tro Mới"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-surface border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              {/* Lời nhắn */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-on-surface block">
                  Lời nhắn gửi kèm <span className="text-on-surface-variant font-normal">(tùy chọn)</span>
                </label>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Chia sẻ câu chuyện mẻ lò hoặc ưu đãi dành riêng cho khách hàng ghi danh..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-surface border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40 resize-y"
                />
              </div>

              {/* Chọn sản phẩm */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-on-surface">
                    Chọn sản phẩm giới thiệu <span className="text-primary">*</span>
                  </label>
                  <span className="text-[11px] text-primary font-semibold">
                    Đã chọn {selectedProductIds.length} tác phẩm
                  </span>
                </div>

                <AdminButton
                  type="button"
                  variant="secondary"
                  aria-expanded={isProductPickerOpen}
                  aria-controls="newsletter-product-picker"
                  onClick={() => setIsProductPickerOpen((open) => !open)}
                >
                  {isProductPickerOpen ? 'Đóng bộ chọn' : 'Chọn sản phẩm'}
                </AdminButton>
                <div id="newsletter-product-picker" hidden={!isProductPickerOpen}>
                  {isProductPickerOpen && <div className="space-y-2">
                    <input
                      type="search"
                      aria-label="Tìm sản phẩm giới thiệu"
                      placeholder="Tìm theo tên hoặc mã sản phẩm"
                      value={productSearch}
                      onChange={(event) => setProductSearch(event.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-surface border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    {products === null && productErrorKey === productQueryKey ? (
                      <div role="status" className="flex items-center justify-between gap-3 text-xs text-on-surface-variant">
                        <span>Chưa thể tải danh sách sản phẩm.</span>
                        <AdminButton type="button" variant="secondary" onClick={() => {
                          setProductErrorKey(null);
                          setProductRetryCount((count) => count + 1);
                        }}>
                          Thử lại
                        </AdminButton>
                      </div>
                    ) : products === null ? (
                      <p role="status" className="p-6 text-center text-xs text-on-surface-variant">Đang tải sản phẩm…</p>
                    ) : products.length === 0 ? (
                      <div className="p-6 rounded-xl border border-outline-variant/30 bg-surface-container-low text-center text-xs text-on-surface-variant">
                        {hasMonthlyProducts === false || !productKeyword ? noMonthlyProducts : 'Không tìm thấy sản phẩm phù hợp.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                        {products.map((product) => {
                          const isSelected = selectedProductIds.includes(product.id);
                          const { minPrice, imageUrl } = getProductPreview(product);

                          return (
                            <label
                              key={product.id}
                              className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-all ${
                                isSelected
                                  ? 'border-primary bg-primary/5 shadow-2xs'
                                  : 'border-outline-variant/30 hover:border-primary/40 bg-surface'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleProduct(product.id)}
                                className="h-4 w-4 rounded accent-primary shrink-0 cursor-pointer"
                              />
                              <img
                                src={imageUrl}
                                alt={product.name}
                                loading="lazy"
                                className="w-11 h-11 rounded-lg object-cover shrink-0 bg-surface-container"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-on-surface truncate">
                                  {product.name}
                                </p>
                                <p className="text-[11px] text-primary font-medium">
                                  {formatCurrency(minPrice)}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    <Pagination
                      currentPage={productPage}
                      totalPages={productData?.totalPages ?? 0}
                      onPageChange={setProductPage}
                      className="pt-2"
                    />
                  </div>}
                </div>
              </div>

              {/* Nút gửi */}
              <div className="pt-2 flex items-center justify-end gap-3">
                {hasMonthlyProducts === false && !isProductPickerOpen && (
                  <p role="status" className="text-xs text-on-surface-variant">{noMonthlyProducts}</p>
                )}
                <AdminButton
                  type="submit"
                  variant="primary"
                  icon="send"
                  disabled={isSending || Boolean(subscriberError) || hasMonthlyProducts !== true || selectedProductIds.length === 0}
                >
                  {isSending ? 'Đang gửi thông báo...' : 'Gửi thông báo'}
                </AdminButton>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminNewsletterPage;
