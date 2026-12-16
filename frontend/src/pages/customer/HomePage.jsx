import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Button, Badge } from '../../components/ui';
import { ProductCard, CategoryCard } from '../../components/shared';
import { ProductCardSkeleton, Skeleton } from '../../components/ui/Skeleton';
import { getStockLabel, hasVariantPrice, productImage } from '../../utils/catalogDisplay';
import { useAddToCart } from '../../context';
import { ROUTES } from '../../constants';
import { categoryApi, productApi } from '../../api';

const FEATURED_QUERY = { limit: 4, sort: 'sold_desc' };

function formatHomeCategories(response) {
  if (!Array.isArray(response?.data)) return [];
  return response.data
    .filter((category) => Boolean(category.imageUrl))
    .slice(0, 4)
    .map((category) => ({
      title: category.name,
      subtitle: 'Gốm Sứ Nghệ Thuật',
      description: category.description,
      image: productImage(category.imageUrl),
      link: `${ROUTES.PRODUCTS}?categoryId=${encodeURIComponent(category.id)}`,
    }));
}

function formatFeaturedProducts(response) {
  const data = response?.data;
  const products = Array.isArray(data) ? data : data?.products;
  if (!Array.isArray(products)) return [];

  return products.slice(0, FEATURED_QUERY.limit).map((product) => {
    const primaryVariant = product.variants?.[0] || {};
    const image = primaryVariant.images?.find((item) => item.isPrimary)?.imageUrl ||
      primaryVariant.images?.[0]?.imageUrl;
    return {
      id: product.id,
      code: `HN-${product.id.slice(-4).toUpperCase()}`,
      name: product.name,
      spec: primaryVariant.variantName || product.category?.name,
      price: hasVariantPrice(primaryVariant.price) ? primaryVariant.price : 'Chưa có giá bán',
      badge: getStockLabel(primaryVariant.stockQuantity),
      badgeVariant: 'primary',
      image: productImage(image),
      canPurchase: Boolean(primaryVariant.id) && hasVariantPrice(primaryVariant.price) && Number.isInteger(primaryVariant.stockQuantity) && primaryVariant.stockQuantity > 0,
      variantId: primaryVariant.id,
      has3D: Boolean(product.has3D ?? product.glbUrl),
    };
  });
}

export const HomePage = () => {
  const addToCart = useAddToCart();
  const currentYear = new Date().getFullYear();
  const [categoriesList, setCategoriesList] = useState(() => formatHomeCategories(categoryApi.getCachedCategories()));
  const [featuredProductsList, setFeaturedProductsList] = useState(
    () => formatFeaturedProducts(productApi.getCachedProducts(FEATURED_QUERY))
  );

  const [categoriesStatus, setCategoriesStatus] = useState(() => categoryApi.getCachedCategories() ? 'ready' : 'loading');
  const [featuredProductsStatus, setFeaturedProductsStatus] = useState(() => productApi.getCachedProducts(FEATURED_QUERY) ? 'ready' : 'loading');

  useEffect(() => {
    let active = true;
    categoryApi.getCategories()
      .then((response) => {
        if (!active) return;
        if (!Array.isArray(response?.data)) throw new Error('Invalid category response');
        setCategoriesList(formatHomeCategories(response));
        setCategoriesStatus('ready');
      })
      .catch(() => { if (active) setCategoriesStatus('error'); });
    productApi.getProducts(FEATURED_QUERY)
      .then((response) => {
        if (!active) return;
        if (!Array.isArray(response?.data) && !Array.isArray(response?.data?.products)) throw new Error('Invalid product response');
        setFeaturedProductsList(formatFeaturedProducts(response));
        setFeaturedProductsStatus('ready');
      })
      .catch(() => { if (active) setFeaturedProductsStatus('error'); });
    return () => { active = false; };
  }, []);

  const handleQuickAdd = useCallback(async (product) => {
    if (product.canPurchase) await addToCart(product.variantId, 1);
  }, [addToCart]);

  return (
    <div className="flex flex-col w-full bg-surface dark:bg-[var(--dark-bg-page)] font-sans transition-colors duration-300 ease-in-out">
      {/* ========================================================= */}
      {/* 1. HERO SECTION                                            */}
      {/* ========================================================= */}
      <section
        id="section-hero"
        className="relative w-full overflow-hidden bg-surface dark:bg-[var(--dark-bg-page)] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(217,119,54,0.035),rgba(23,19,16,0))] pt-6 pb-12 md:pt-8 md:pb-16 lg:pt-8 lg:pb-16 px-6 lg:px-12 transition-colors duration-300 ease-in-out"
      >
        {/* Ambient atmospheric kiln glow (nhẹ nhàng, khuếch tán êm dịu) */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 max-w-4xl h-80 bg-primary/[0.02] dark:bg-primary/[0.03] rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -top-20 -right-20 w-96 h-96 bg-primary/[0.015] dark:bg-primary/[0.02] rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center w-full relative z-10">
          {/* Cột Trái: Thông điệp nghệ thuật */}
          <div className="lg:col-span-7 flex flex-col items-start z-10">
            <div className="mb-6">
              <Badge variant="sand" shape="pill" dot size="sm">
                Khai Hỏa Mùa Lò Sa Thạch {currentYear}
              </Badge>
            </div>

            <h1 className="font-headline text-5xl sm:text-6xl lg:text-7xl font-normal text-on-surface dark:text-[#f6f0e8] tracking-normal leading-[1.15] mb-6">
              Hồn Đất Nung<br />
              Khơi Sắc Lửa Củi
            </h1>

            <p className="font-body text-base sm:text-lg text-on-surface-variant dark:text-[#ded5c8] font-normal leading-relaxed max-w-xl mb-8">
              Chưng cất tinh hoa gốm thủ công nung củi sa thạch nhiệt độ cao 1.300°C. Nơi vệt tro phong hóa tự nhiên và bàn tay nghệ nhân kiến tạo nên vẻ đẹp tĩnh tại, thô mộc vĩnh cửu.
            </p>

            <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
              <Link to={ROUTES.PRODUCTS}>
                <Button variant="primary" size="lg" className="shadow-lg">
                  <span>Khám Phá Bộ Sưu Tập Mùa Lò</span>
                  <span className="material-symbols-outlined text-[18px]">east</span>
                </Button>
              </Link>

              <a href="#section-philosophy">
                <Button variant="outline" size="lg">
                  <span className="material-symbols-outlined text-[18px] text-primary dark:text-[#d97736]">local_fire_department</span>
                  <span>Câu Chuyện Xưởng Gốm</span>
                </Button>
              </a>
            </div>
          </div>

          {/* Cột Phải: Bức Tranh Mosaic Tác Phẩm */}
          <div className="lg:col-span-5 relative">
            <div className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden shadow-2xl bg-surface-container dark:bg-[var(--dark-bg-card)] border border-outline-variant/20 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
              <img
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                alt="Bình Gốm Họa Vũ Điệp Hoa"
                src="/images/hero-vase-800.webp"
                srcSet="/images/hero-vase-480.webp 480w, /images/hero-vase-800.webp 800w, /images/hero-vase-1024.webp 1024w"
                sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
                width={1024}
                height={1024}
                fetchPriority="high"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
            </div>

            {/* Thẻ phụ nổi bật góc dưới */}
            <div className="hidden sm:block absolute -bottom-6 -left-8 w-44 rounded-xl p-3 bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] shadow-xl text-left border border-outline-variant/30 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
              <div className="w-full aspect-square rounded-lg overflow-hidden mb-2 bg-surface-container dark:bg-[var(--dark-bg-page)]">
                <img
                  className="w-full h-full object-contain"
                  alt="Bình Hút Lộc Chùa Một Cột"
                  src="/images/hero-cup-384.webp"
                  width={384}
                  height={384}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <p className="font-headline text-sm font-semibold text-on-surface dark:text-[#f6f0e8] truncate">
                Bình Hút Lộc Chùa Một Cột
              </p>
              <p className="text-[11px] text-on-surface-variant dark:text-[#ded5c8] font-medium">Gốm sứ Bát Tràng</p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 2. CURATED CATEGORIES                                      */}
      {/* ========================================================= */}
      <section
        id="section-categories"
        className="w-full py-20 px-6 lg:px-12 bg-surface dark:bg-[var(--dark-bg-page)] transition-colors duration-300 ease-in-out"
      >
        <div className="max-w-7xl mx-auto w-full">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-14 gap-6">
            <div>
              <span className="font-label text-xs uppercase tracking-widest text-[#8a705b] dark:text-[#d97736] font-semibold block mb-2">
                02 • Danh Mục Tuyển Chọn
              </span>
              <h2 className="font-headline text-3xl sm:text-4xl lg:text-5xl font-normal text-on-surface dark:text-[#f6f0e8] tracking-normal">
                Nghệ Thuật Cho Từng Không Gian
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {categoriesStatus === 'loading' && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/5] rounded-xl" />)}
            {categoriesList.map((category) => (
              <CategoryCard key={category.title} category={category} />
            ))}
          </div>
          {categoriesStatus === 'error' && <p role="status">Chưa thể tải danh mục.</p>}
          {categoriesStatus === 'ready' && !categoriesList.length && <p>Chưa có danh mục.</p>}
        </div>
      </section>

      {/* ========================================================= */}
      {/* 3. FEATURED MASTERPIECES                                   */}
      {/* ========================================================= */}
      <section
        id="section-featured"
        className="w-full py-20 px-6 lg:px-12 bg-surface-container-low dark:bg-gradient-to-b dark:from-[#171310] dark:via-[#191512] dark:to-[#171310] transition-colors duration-300 ease-in-out"
      >
        <div className="max-w-7xl mx-auto w-full">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-12 gap-4">
            <div>
              <span className="font-label text-xs uppercase tracking-widest text-[#8a705b] dark:text-[#d97736] font-semibold block mb-2">
                03 • Sản Phẩm Độc Bản
              </span>
              <h2 className="font-headline text-3xl sm:text-4xl font-normal text-on-surface dark:text-[#f6f0e8]">
                Tác Phẩm Tiêu Biểu Xuất Lò
              </h2>
            </div>
            <Link
              to={ROUTES.PRODUCTS}
              className="text-xs font-semibold text-primary dark:text-[#d97736] hover:text-on-primary-fixed-variant dark:hover:text-[#ea8a4b] transition-colors flex items-center gap-1 group"
            >
              <span>Xem Toàn Bộ Tác Phẩm</span>
              <span className="material-symbols-outlined text-[16px] transition-transform group-hover:translate-x-1">
                arrow_forward
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {featuredProductsStatus === 'loading' && Array.from({ length: 4 }, (_, i) => <ProductCardSkeleton key={i} />)}
            {featuredProductsList.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickAdd={product.canPurchase ? handleQuickAdd : undefined}
              />
            ))}
          {featuredProductsStatus === 'error' && <p role="status">Chưa thể tải sản phẩm.</p>}
          {featuredProductsStatus === 'ready' && !featuredProductsList.length && <p>Chưa có sản phẩm.</p>}
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 4. STUDIO PHILOSOPHY                                       */}
      {/* ========================================================= */}
      <section
        id="section-philosophy"
        className="w-full py-12 lg:py-16 px-6 lg:px-12 bg-surface dark:bg-[var(--dark-bg-page)] transition-colors duration-300 ease-in-out"
      >
        <div className="max-w-7xl mx-auto w-full">
          <div className="rounded-3xl bg-surface-container dark:bg-gradient-to-br dark:from-[#211c18] dark:to-[#1c1814] p-8 lg:p-16 relative overflow-hidden shadow-xs border border-outline-variant/30 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
            {/* Subtle kiln ember ambient flare (dịu nhẹ) */}
            <div className="absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-primary/[0.025] blur-3xl pointer-events-none" />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center relative z-10">
              <div className="lg:col-span-6 space-y-6">
                <span className="font-label text-xs uppercase tracking-widest text-[#8a705b] dark:text-[#d97736] font-bold">
                  04 • Triết Lý Lò Nung Mộc
                </span>
                <h2 className="font-headline text-3xl sm:text-4xl lg:text-5xl font-normal text-on-surface dark:text-[#f6f0e8] leading-tight tracking-normal">
                  Khi Đất, Nước & Lửa<br />
                  <span className="italic font-medium text-on-surface dark:text-[#f6f0e8] tracking-wide">Giao Hòa Thành Kiệt Tác</span>
                </h2>
                <p className="text-sm sm:text-base text-on-surface-variant dark:text-[#ded5c8] leading-relaxed font-light">
                  Chúng tôi không tìm kiếm sự bóng bẩy nhân tạo của các hợp chất hóa học. Tại xưởng Gốm Sứ Nghệ Thuật Hữu Nhật, cốt đất cao lanh được tuyển chọn tinh khiết và nhào luyện công phu, tạo nên độ thấu quang và phẩm cấp tuyệt mỹ.
                </p>
                <p className="text-sm sm:text-base text-on-surface-variant dark:text-[#ded5c8] leading-relaxed font-light">
                  Ngọn lửa củi đượm từ gỗ nhãn rừng nung liên tục 72 giờ không ngắt quãng ở 1.300°C. Lớp men không phải do con người vẽ lên, mà là tàn tro tự nhiên bay phủ lên bề mặt đất đỏ, hóa thành lớp áo thủy tinh tự nhiên mang sắc thái độc nhất vô nhị.
                </p>

                <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-surface/70 dark:bg-[var(--dark-bg-subbox)] border border-outline-variant/30 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
                    <h4 className="font-headline text-base font-semibold text-on-surface dark:text-[#f6f0e8]">
                      Vuốt Tay 100%
                    </h4>
                    <p className="text-xs text-on-surface-variant dark:text-[#ded5c8]">
                      Không dập khuôn công nghiệp, mỗi góc cạnh là dấu ấn vân tay nghệ nhân.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface/70 dark:bg-[var(--dark-bg-subbox)] border border-outline-variant/30 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
                    <h4 className="font-headline text-base font-semibold text-on-surface dark:text-[#f6f0e8]">
                      Triện Son Chứng Chỉ
                    </h4>
                    <p className="text-xs text-on-surface-variant dark:text-[#ded5c8]">
                      Tất cả tác phẩm đều có triện khắc đáy và chứng chỉ giấy dó xuất xưởng.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 relative">
                <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] shadow-lg border border-outline-variant/20 dark:border-[var(--dark-border)]">
                  <img
                    className="w-full h-full object-cover"
                    alt="Nghệ nhân vuốt gốm"
                    src="/images/craftsman.jpg"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 6. AI ASSISTANT BANNER (MỞ TRONG TAB MỚI)                  */}
      {/* ========================================================= */}
      <section
        id="section-ai-assistant"
        className="w-full py-16 px-6 lg:px-12 bg-surface dark:bg-[var(--dark-bg-page)] transition-colors duration-300 ease-in-out"
      >
        <div className="max-w-7xl mx-auto rounded-3xl border border-outline-variant/40 dark:border-[var(--dark-border)] bg-surface-container-low dark:bg-[var(--dark-bg-card)] p-8 sm:p-12 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-2xl space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 dark:bg-primary/20 px-3 py-1 text-xs font-semibold text-primary dark:text-[#E9AD75]">
                <span className="material-symbols-outlined text-[15px]">smart_toy</span>
                Trợ lý Tư vấn AI Hữu Nhật
              </span>
              <h2 className="font-headline text-2xl sm:text-3xl font-normal text-on-surface dark:text-[#FAF3EA]">
                Khám phá món gốm phù hợp với bạn
              </h2>
              <p className="text-sm leading-relaxed text-on-surface-variant dark:text-[#C6B5A7]">
                Tìm kiếm sản phẩm, tìm hiểu cách bảo quản, lựa chọn quà tặng và nhận tư vấn
                phong cách cùng trợ lý AI Gốm sứ Hữu Nhật.
              </p>
            </div>

            <div className="shrink-0">
              <a
                href={ROUTES.CHAT}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-primary hover:bg-primary/90 dark:bg-[var(--dark-primary)] dark:hover:bg-[var(--dark-primary-hover)] px-7 py-3.5 text-sm font-semibold text-on-primary dark:text-[var(--dark-on-primary)] shadow-sm transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">chat</span>
                <span>Trò chuyện ngay</span>
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
