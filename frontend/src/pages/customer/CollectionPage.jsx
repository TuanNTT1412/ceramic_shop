import React, { useState, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAddToCart, useToast } from '../../context';
import { Pagination, SmoothImage } from '../../components/shared';
import { ProductCardSkeleton } from '../../components/ui/Skeleton';
import { ROUTES } from '../../constants';
import { categoryApi, productApi } from '../../api';
import { getStockLabel, hasVariantPrice, productImage } from '../../utils/catalogDisplay';
function formatCollectionPage(res) {
  if (!Array.isArray(res?.data?.products) || !Number.isInteger(res.data.totalPages)) {
    return null;
  }
  const products = res.data.products.map((p) => {
    const primaryVariant = p.variants?.[0] || {};
    const imgFromDb =
      primaryVariant.images?.find((img) => img.isPrimary)?.imageUrl ||
      primaryVariant.images?.[0]?.imageUrl;

    return {
      id: p.id,
      tag: getStockLabel(primaryVariant.stockQuantity).toUpperCase(),
      category1: p.category?.name?.toUpperCase() || 'GỐM SỨ NGHỆ THUẬT',
      category2: primaryVariant.variantName?.toUpperCase() || 'TIÊU CHUẨN',
      title: p.name,
      desc: p.description,
      price: hasVariantPrice(primaryVariant.price) ? primaryVariant.price.toLocaleString('vi-VN') + '₫' : 'Chưa có giá bán',
      image: productImage(imgFromDb),
      canPurchase: Boolean(primaryVariant.id) && hasVariantPrice(primaryVariant.price) && Number.isInteger(primaryVariant.stockQuantity) && primaryVariant.stockQuantity > 0,
      has3D: Boolean(p.has3D ?? p.glbUrl),
      soldCount: p.soldCount || 0,
      variantId: primaryVariant.id,
    };
  });
  return { products, totalPages: res.data.totalPages };
}

export const CollectionPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategoryId = searchParams.get('categoryId');
  const [catalogResult, setCatalogResult] = useState(null);
  const [dbCategories, setDbCategories] = useState(() => categoryApi.getCachedCategories()?.data ?? []);
  const [failedQuery, setFailedQuery] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [searchKeywords, setSearchKeywords] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (!initialCategoryId) return null;
    const cached = categoryApi.getCachedCategories()?.data ?? [];
    return cached.find((c) => c.id === initialCategoryId) || { id: initialCategoryId, name: '' };
  });
  const [sortBy, setSortBy] = useState('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const resultsRef = useRef(null);
  const scrollToPage = useRef(null);
  const categoryId = selectedCategory?.id;
  const hasFilters = Boolean(searchKeywords.trim() || categoryId || sortBy !== 'newest');
  const filterKey = JSON.stringify([search, categoryId, sortBy]);

  const addToCart = useAddToCart();
  const toast = useToast();
  const params = useMemo(() => ({
    page: currentPage,
    limit: 9,
    search: search || undefined,
    categoryId,
    sort: sortBy === 'sold_desc' ? 'sold_desc' : undefined,
  }), [currentPage, search, categoryId, sortBy]);
  const queryKey = JSON.stringify(params);
  const requestedResponse = catalogResult?.key === queryKey ? catalogResult.data : productApi.getCachedProducts(params);
  const previousPage = catalogResult?.filterKey === filterKey ? catalogResult : null;
  const catalogResponse = requestedResponse ?? previousPage?.data;
  const catalog = useMemo(() => formatCollectionPage(catalogResponse), [catalogResponse]);
  const displayedPage = requestedResponse ? currentPage : previousPage?.page ?? currentPage;
  const isChangingPage = catalog !== null && displayedPage !== currentPage;
  const hasLoadError = failedQuery === queryKey;
  const paginatedProducts = catalog?.products ?? [];
  const totalPages = catalog?.totalPages ?? 0;

  useLayoutEffect(() => {
    if (!catalog || isChangingPage || scrollToPage.current !== currentPage) return;
    scrollToPage.current = null;
    resultsRef.current?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }, [catalog, currentPage, isChangingPage]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const nextSearch = searchKeywords.trim();
      if (search === nextSearch) return;
      scrollToPage.current = null;
      setCurrentPage(1);
      setSearch(nextSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchKeywords, search]);

  useEffect(() => {
    let active = true;
    categoryApi.getCategories()
      .then((res) => {
        if (!active || !Array.isArray(res?.data)) return;
        setDbCategories(res.data);
        if (initialCategoryId) {
          const matched = res.data.find((c) => c.id === initialCategoryId);
          if (matched) setSelectedCategory(matched);
        }
      })
      .catch((err) => console.warn('Lỗi tải danh mục:', err?.message));
    return () => { active = false; };
  }, [retryCount, initialCategoryId]);

  useEffect(() => {
    let active = true;
    productApi.getProducts(params)
      .then((res) => {
        if (!active) return;
        if (!Array.isArray(res?.data?.products) || !Number.isInteger(res.data.totalPages)) {
          throw new Error('Dữ liệu sản phẩm không hợp lệ');
        }
        const lastPage = Math.max(res.data.totalPages, 1);
        if (currentPage > lastPage) {
          if (scrollToPage.current === currentPage) scrollToPage.current = lastPage;
          setCurrentPage(lastPage);
          return;
        }
        setCatalogResult({ key: queryKey, filterKey, page: currentPage, data: res });
        setFailedQuery(null);
      })
      .catch(() => { if (active) setFailedQuery(queryKey); });
    return () => { active = false; };
  }, [currentPage, filterKey, params, queryKey, retryCount]);

  const handleAddToCart = async (product) => {
    if (product.canPurchase) await addToCart(product.variantId, 1);
  };

  const selectCategory = (category) => {
    scrollToPage.current = null;
    setSelectedCategory(category);
    setCurrentPage(1);
  };

  const retryCatalog = () => {
    setFailedQuery(null);
    setRetryCount((count) => count + 1);
  };

  const handlePageChange = (page) => {
    if (page === currentPage) {
      if (hasLoadError) retryCatalog();
      return;
    }
    scrollToPage.current = page === displayedPage ? null : page;
    setFailedQuery(null);
    setCurrentPage(page);
  };

  const handleResetFilters = () => {
    setSearchKeywords('');
    setSearch('');
    setSortBy('newest');
    selectCategory(null);
    toast.info('Đã thiết lập lại toàn bộ bộ lọc.');
  };

  return (
    <div className="w-full bg-[#faf6f0] dark:bg-[var(--dark-bg-page)] text-[#2b241e] dark:text-[#FAF3EA] font-sans antialiased flex flex-col selection:bg-[#c2652a]/20 selection:text-[#c2652a] transition-colors duration-300 ease-in-out">
      {/* ========================================================= */}
      {/* 1. HERO SEARCH BANNER SECTION                             */}
      {/* ========================================================= */}
      <section className="bg-gradient-to-b from-[#f5ede2] via-[#faf6f0] to-[#faf6f0] dark:from-[var(--dark-bg-banner)] dark:via-[var(--dark-bg-page)] dark:to-[var(--dark-bg-page)] py-10 px-4 sm:px-6 lg:px-8 border-b border-[#ece2d5] dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
        <div className="max-w-7xl mx-auto">
          {/* Heading */}
          <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-[#26201b] dark:text-[#FAF3EA] font-normal leading-tight max-w-3xl">
            Bộ Sưu Tập <span className="italic font-serif text-[#c2652a] dark:text-[#E9AD75]">Gốm Sứ Nghệ Thuật</span> Hữu Nhật
          </h1>

          <p className="mt-3 text-sm text-[#735e4d] dark:text-[#FAF3EA] max-w-2xl leading-relaxed">
            Hội tụ 48 hiện vật nung mộc tự nhiên từ củi gỗ dầu ở nhiệt độ 1300°C. Mỗi vết tro bám, sắc hoả biến và đường chỉ vuốt tay đều giữ trọn vẹn nhịp thở của đất cằn duyên hải.
          </p>

          {/* Search Box Bar Lớn */}
          <form
            onSubmit={(e) => e.preventDefault()}
            className="mt-7 w-full bg-white dark:bg-[var(--dark-bg-card)] p-2.5 rounded-2xl shadow-[0_4px_20px_rgba(194,101,42,0.08)] dark:shadow-[0_4px_20px_rgba(0,0,0,0.4)] border border-[#e8ded2] dark:border-[var(--dark-border)] flex flex-col sm:flex-row items-center gap-3 transition-colors duration-300 ease-in-out"
          >
            <div className="flex items-center flex-1 w-full pl-3 gap-3">
              <svg
                className="w-5 h-5 text-[#9e8774] dark:text-[#C6B5A7] shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                value={searchKeywords}
                onChange={(e) => setSearchKeywords(e.target.value)}
                aria-label="Tìm kiếm tác phẩm"
                className="w-full text-xs text-[#26201b] dark:text-[#FAF3EA] placeholder-[#a69280] dark:placeholder-[var(--dark-text-muted)] outline-none bg-transparent py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto px-7 py-2.5 bg-[#c2652a] hover:bg-[#a8521d] text-white dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] dark:hover:bg-[var(--dark-primary-hover)] text-xs font-semibold rounded-xl transition-all duration-200 shadow-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <span>Tìm Kiếm</span>
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M14 5l7 7m0 0l-7 7m7-7H3"
                />
              </svg>
            </button>
          </form>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 2. MAIN CONTENT: SIDEBAR + PRODUCT GRID                   */}
      {/* ========================================================= */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* ======================================================= */}
          {/* CỘT TRÁI: BỘ LỌC TÁC PHẨM (SIDEBAR FILTERS)             */}
          {/* ======================================================= */}
          <aside className="space-y-6">
            {/* Header Bộ Lọc */}
            <div className="flex items-center justify-between pb-3 border-b border-[#e5d8cb] dark:border-[var(--dark-border)]">
              <div className="flex items-center gap-2">
                <svg
                  className="w-4 h-4 text-[#c2652a] dark:text-[#E9AD75]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"
                  />
                </svg>
                <h3 className="font-serif font-bold text-sm text-[#26201b] dark:text-[#FAF3EA]">
                  Bộ Lọc Tác Phẩm
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[11px] text-[#a69280] dark:text-[#C6B5A7] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors cursor-pointer"
              >
                Thiết lập lại
              </button>
            </div>

            {/* 2. Phân Loại Dáng Gốm */}
            <div className="bg-white dark:bg-[var(--dark-bg-card)] p-4 rounded-xl border border-[#ebe1d5] dark:border-[var(--dark-border)] shadow-xs space-y-2 transition-colors duration-300 ease-in-out">
              <h4 className="text-xs font-semibold text-[#26201b] dark:text-[#FAF3EA] pb-1">
                Phân Loại Dáng Gốm
              </h4>
              <button
                type="button"
                onClick={() => selectCategory(null)}
                className={`w-full flex items-center justify-between p-2 rounded-lg text-xs transition-all cursor-pointer ${
                  !categoryId
                    ? 'bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] font-semibold'
                    : 'text-[#524337] dark:text-[#FAF3EA] hover:bg-[#faf6f0] dark:hover:bg-[var(--dark-bg-card-hover)]'
                }`}
              >
                <span>Tất cả dáng gốm</span>
              </button>
              {dbCategories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectCategory(item)}
                  className={`w-full flex items-center justify-between p-2 rounded-lg text-xs transition-all cursor-pointer ${
                    categoryId === item.id
                      ? 'bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] font-semibold'
                      : 'text-[#524337] dark:text-[#FAF3EA] hover:bg-[#faf6f0] dark:hover:bg-[var(--dark-bg-card-hover)]'
                  }`}
                >
                  <span>{item.name}</span>
                </button>
              ))}
            </div>

          </aside>

          {/* ======================================================= */}
          {/* CỘT PHẢI: LƯỚI TÁC PHẨM (PRODUCT GRID - 3 CỘT)           */}
          {/* ======================================================= */}
          <section ref={resultsRef} className="lg:col-span-3 space-y-6 scroll-mt-32">
            {/* Header Lưới: Active Tags Filter & Đếm số lượng */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[var(--dark-bg-card)] p-3 rounded-xl border border-[#ebe1d5] dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-[#8a7260] dark:text-[#C6B5A7] font-medium">Lọc theo:</span>
                {!hasFilters && (
                  <span className="text-xs text-[#a08975] dark:text-[#C6B5A7] italic">Tất cả tác phẩm</span>
                )}

                {/* Tag từ khóa tìm kiếm */}
                {searchKeywords.trim() !== '' && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-[#f6eee4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] px-2.5 py-1 rounded-full border border-[#eddccc] dark:border-[var(--dark-border)]">
                    <span>Từ khóa: "{searchKeywords}"</span>
                    <button
                      type="button"
                      onClick={() => setSearchKeywords('')}
                      className="hover:text-black dark:hover:text-[#FAF3EA] font-bold cursor-pointer text-sm leading-none"
                      title="Xóa tìm kiếm"
                    >
                      ×
                    </button>
                  </span>
                )}

                {/* Tag dáng gốm */}
                {selectedCategory && (
                  <span className="inline-flex items-center gap-1.5 text-xs bg-[#f6eee4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] px-2.5 py-1 rounded-full border border-[#eddccc] dark:border-[var(--dark-border)]">
                    <span>Dáng: {selectedCategory.name}</span>
                    <button
                      type="button"
                      onClick={() => selectCategory(null)}
                      className="hover:text-black dark:hover:text-[#FAF3EA] font-bold cursor-pointer text-sm leading-none"
                      title="Bỏ chọn dáng"
                    >
                      ×
                    </button>
                  </span>
                )}

              </div>

              <div className="flex items-center gap-3 ml-auto">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#8a7260] dark:text-[#C6B5A7] font-medium whitespace-nowrap">
                    Sắp xếp:
                  </span>
                  <select
                    aria-label="Sắp xếp tác phẩm"
                    value={sortBy}
                    onChange={(e) => {
                      scrollToPage.current = null;
                      setSortBy(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="text-xs bg-[#fbf7f2] dark:bg-[var(--dark-bg-card-elevated)] text-[#26201b] dark:text-[#FAF3EA] border border-[#e5d6c8] dark:border-[var(--dark-border)] rounded-lg px-2.5 py-1.5 outline-none focus:border-[#c2652a] cursor-pointer"
                  >
                    <option value="newest">Mới nhất</option>
                    <option value="sold_desc">Bán chạy nhất</option>
                  </select>
                </div>

                {hasFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs text-[#a69280] dark:text-[#C6B5A7] hover:text-[#c2652a] dark:hover:text-[#E9AD75] transition-colors underline cursor-pointer whitespace-nowrap"
                  >
                    Xóa tất cả
                  </button>
                )}
              </div>
            </div>

            {/* LƯỚI SẢN PHẨM (3 Cột) */}
            {catalog === null && hasLoadError ? (
              <div role="status" className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] p-12 text-center space-y-3">
                <p className="font-serif text-lg text-[#26201b] dark:text-[#FAF3EA]">Chưa thể tải bộ sưu tập.</p>
                <button
                  type="button"
                  className="px-4 py-2 bg-[#c2652a] hover:bg-[#a8521d] text-white dark:bg-[var(--dark-accent)] rounded-xl text-xs font-semibold cursor-pointer"
                  onClick={retryCatalog}
                >
                  Thử lại
                </button>
              </div>
            ) : catalog === null ? (
              <div role="status" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                <span className="sr-only">Đang tải bộ sưu tập</span>
                {Array.from({ length: 9 }).map((_, slot) => <ProductCardSkeleton key={slot} />)}
              </div>
            ) : paginatedProducts.length === 0 ? (
              <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] p-12 text-center space-y-3 transition-colors duration-300 ease-in-out">
                <p className="font-serif text-lg text-[#26201b] dark:text-[#FAF3EA]">
                  Không tìm thấy tác phẩm phù hợp với bộ lọc
                </p>
                <p className="text-xs text-[#8a7260] dark:text-[#FAF3EA]">
                  Vui lòng thử đổi danh mục hoặc từ khóa tìm kiếm.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-4 py-2 bg-[#c2652a] hover:bg-[#a8521d] text-white dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] dark:hover:bg-[var(--dark-primary-hover)] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Xóa bộ lọc
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {paginatedProducts.map((item) => {
                  const detailUrl = `${ROUTES.PRODUCTS}/${item.id}`;

                  return (
                    <article
                      key={item.id}
                      className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] overflow-hidden shadow-[0_2px_12px_rgba(194,101,42,0.04)] hover:shadow-[0_8px_24px_rgba(194,101,42,0.12)] dark:hover:shadow-[0_12px_32px_rgba(0,0,0,0.5)] hover:border-[#c2652a]/40 dark:hover:border-[#E9AD75]/50 transition-[background-color,border-color,box-shadow] duration-300 ease-in-out flex flex-col group"
                    >
                      {/* Khung Ảnh Sản Phẩm */}
                      <div className="relative aspect-[4/5] bg-[#f3ece2] dark:bg-[var(--dark-bg-card-elevated)] overflow-hidden">
                        <Link to={detailUrl} className="relative block w-full h-full">
                          <SmoothImage
                            src={item.image}
                            alt={item.title}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        </Link>

                        {/* Tag góc trên trái */}
                        <div className="absolute top-3 left-3 bg-[#e8ded2]/90 dark:bg-[#2a221d]/90 backdrop-blur-xs text-[#5c493a] dark:text-[#FAF3EA] text-[10px] font-bold px-2.5 py-1 rounded-md tracking-wider border border-[#dfd2c4] dark:border-[var(--dark-border-subtle)]">
                          {item.tag}
                        </div>

                        {/* Badge 3D / AR góc trên phải */}
                        {item.has3D && (
                          <div className="absolute top-3 right-3 pointer-events-none bg-black/70 text-white text-[10px] font-bold px-2 py-1 rounded-md tracking-wider backdrop-blur-xs border border-white/15">
                            3D / AR
                          </div>
                        )}
                      </div>

                      {/* Nội Dung Thẻ */}
                      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                        <div>
                          {/* Phân loại phụ */}
                          <div className="flex items-center gap-1.5 text-[10px] text-[#9c8472] dark:text-[#c5a059] font-semibold tracking-wider uppercase mb-1">
                            <span>{item.category1}</span>
                            <span>•</span>
                            <span>{item.category2}</span>
                          </div>

                          {/* Tiêu đề */}
                          <Link to={detailUrl}>
                            <h4 className="font-serif font-bold text-sm text-[#26201b] dark:text-[#FAF3EA] group-hover:text-[#c2652a] dark:group-hover:text-[#d47a3e] transition-colors line-clamp-1">
                              {item.title}
                            </h4>
                          </Link>

                          {/* Mô tả tóm tắt */}
                          <p className="text-xs text-[#735e4d] dark:text-[#FAF3EA] mt-1.5 line-clamp-2 leading-relaxed">
                            {item.desc}
                          </p>
                        </div>

                        {/* Phần Chân Card: Giá & Thao tác */}
                        <div className="pt-3 border-t border-[#f2e7db] dark:border-[var(--dark-border)] flex items-center justify-between">
                          <div className="min-w-0">
                            <span className="block text-[9px] uppercase tracking-wider text-[#9c8472] dark:text-[#C6B5A7]">
                              Giá Niêm Yết Xưởng
                            </span>
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="text-sm font-bold text-[#26201b] dark:text-[#E9AD75] font-serif">
                                {item.price}
                              </span>
                              {item.soldCount > 0 && (
                                <span className="text-[11px] text-[#84796e] dark:text-[#C6B5A7] whitespace-nowrap">
                                  • Đã bán {item.soldCount}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {/* Nút Xem Chi Tiết */}
                            <Link
                              to={detailUrl}
                              className="w-8 h-8 rounded-lg border border-[#e5d6c8] dark:border-[var(--dark-border)] text-[#735e4d] dark:text-[#FAF3EA] hover:text-[#c2652a] dark:hover:text-[#E9AD75] hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)] flex items-center justify-center transition-colors"
                              title="Xem chi tiết"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                />
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                />
                              </svg>
                            </Link>

                            {/* Nút Thêm Vào Giỏ */}
                            <button
                              type="button"
                              onClick={() => handleAddToCart(item)}
                              disabled={!item.canPurchase}
                              className="disabled:opacity-50 disabled:cursor-not-allowed px-3 py-1.5 rounded-lg bg-[#c2652a] hover:bg-[#a8521d] text-white dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] dark:hover:bg-[var(--dark-primary-hover)] text-xs font-semibold flex items-center gap-1 transition-colors shadow-2xs active:scale-95 cursor-pointer"
                            >
                              <svg
                                className="w-3.5 h-3.5"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
                                />
                              </svg>
                              <span>Thêm</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* THANH PHÂN TRANG (Chỉ hiển thị khi tổng sản phẩm vượt quá 9) */}
            {totalPages > 1 && (
              <div className="relative">
                {isChangingPage && (
                  <div role="status" className="absolute inset-x-0 top-0 flex items-center justify-center gap-2 text-xs text-[#735e4d] dark:text-[#C6B5A7]">
                    <span>{hasLoadError ? `Chưa tải được trang ${currentPage}.` : `Đang tải trang ${currentPage}…`}</span>
                    {hasLoadError && (
                      <button type="button" onClick={retryCatalog} className="font-semibold underline cursor-pointer">
                        Thử lại
                      </button>
                    )}
                  </div>
                )}
                <Pagination
                  currentPage={displayedPage}
                  totalPages={totalPages}
                  onPageChange={handlePageChange}
                />
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default CollectionPage;

