import React, { useState, useEffect } from 'react';
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAddToCart, useToast, useAuth } from '../../context';
import { ProductCard, SmoothImage } from '../../components/shared';
import { Modal, ProductDetailSkeleton } from '../../components/ui';
import { formatCurrency } from '../../utils/format';
import { ROUTES } from '../../constants';
import { productApi, reviewApi } from '../../api';
import { getStockLabel, hasVariantPrice, productImage } from '../../utils/catalogDisplay';

const formatProductDetail = (p) => {
  if (!p) return null;
  const variants = (p.variants || []).map((v) => ({
    id: v.id,
    name: v.variantName,
    spec: getStockLabel(v.stockQuantity),
    price: v.price,
    stock: v.stockQuantity,
  }));

  const allImages = (p.variants || []).flatMap((v) =>
    (v.images || []).map((img) => ({
      src: productImage(img.imageUrl),
      alt: productImage(img.imageUrl) === img.imageUrl ? `${p.name} - ${v.variantName}` : 'Chưa có ảnh sản phẩm',
      variantId: v.id,
    }))
  );

  return {
    id: p.id,
    code: `HN-${p.id.slice(0, 6).toUpperCase()}`,
    collection: p.category?.name || 'Gốm Sứ Nghệ Thuật Hữu Nhật',
    title: p.name,
    description: p.description,
    badgePrimary: p.category?.name,
    rating: p.rating ?? null,
    reviewsCount: p.reviewsCount || 0,
    soldCount: p.soldCount || 0,
    images: allImages.length ? allImages : [{ src: productImage(), alt: 'Chưa có ảnh sản phẩm' }],
    variants,
    glbUrl: p.glbUrl || null,
    webarUrl: p.webarUrl || null,
    arPlacement: p.arPlacement || 'floor',
    dimensions: p.dimensions || null,
    has3D: Boolean(p.has3D ?? p.glbUrl),
  };
};

const getExternalArUrl = (product) => {
  if (!product?.webarUrl) return null;
  try {
    const url = new URL(product.webarUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.searchParams.set('productId', product.id);
    return url.href;
  } catch {
    return null;
  }
};

const formatProductReviews = (response) => {
  const fetchedList = response?.data?.data?.reviews || response?.data?.reviews || [];
  if (!Array.isArray(fetchedList)) return [];
  return fetchedList.map((review) => ({
    id: review.id,
    author: review.user?.name || 'Khách thỉnh gốm',
    location: review.orderDetail?.classification || 'Tác phẩm độc bản',
    rating: review.rating ?? 0,
    date: review.createdAt ? new Date(review.createdAt).toLocaleDateString('vi-VN') : 'Gần đây',
    badge: 'Đã xác thực thỉnh gốm',
    content: review.comment || '',
    images: review.images || [],
    adminReply: review.adminReply,
    replyAt: review.replyAt,
  }));
};

const formatRelatedProducts = (rawProducts, currentId) => {
  if (!Array.isArray(rawProducts)) return [];
  return rawProducts
    .filter((item) => item.id !== currentId)
    .map((item) => {
      const image = item.variants?.[0]?.images?.[0]?.imageUrl;
      return {
        id: item.id,
        name: item.name,
        spec: item.category?.name || 'Tác phẩm gốm sứ nghệ thuật',
        price: hasVariantPrice(item.variants?.[0]?.price) ? item.variants[0].price : 'Chưa có giá bán',
        image: productImage(image),
        has3D: Boolean(item.has3D ?? item.glbUrl),
        link: `${ROUTES.PRODUCTS}/${item.id}`,
      };
    });
};

export const ProductDetailPage = () => {
  const { id } = useParams();
  const variantId = new URLSearchParams(useLocation().search).get('variantId');
  return <ProductDetailContent key={`${id}:${variantId || ''}`} id={id} variantId={variantId} />;
};

const ProductDetailContent = ({ id, variantId }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const addToCart = useAddToCart();
  const toast = useToast();

  // Dữ liệu sản phẩm hiển thị theo ID từ Backend (đọc cache tức thì nếu vừa xem)
  const [product, setProduct] = useState(() =>
    formatProductDetail(productApi.getCachedProductDetail(id)?.data)
  );
  const [isLoading, setIsLoading] = useState(
    () => Boolean(id) && !productApi.getCachedProductDetail(id)?.data
  );

  // States thao tác tương tác
  const [selectedImageIndex, setSelectedImageIndex] = useState(() =>
    Math.max(0, product?.images.findIndex((image) => image.variantId === variantId) ?? 0)
  );
  const [selectedVariant, setSelectedVariant] = useState(
    () => product?.variants.find((variant) => variant.id === variantId) ?? product?.variants[0] ?? null
  );
  const [quantity, setQuantity] = useState(1);
  const [activeZoomImage, setActiveZoomImage] = useState(null); // { src, alt }

  // Danh sách đánh giá & bình luận (hỗ trợ hiển thị và thêm mới kèm ảnh)
  const [reviewsList, setReviewsList] = useState(() => {
    const cachedReviews = reviewApi.getCachedReviewsByProduct(id);
    return cachedReviews ? formatProductReviews(cachedReviews) : [];
  });
  const [reviewsStatus, setReviewsStatus] = useState(() =>
    reviewApi.getCachedReviewsByProduct(id) ? 'ready' : 'loading'
  );
  const [relatedProducts, setRelatedProducts] = useState(() =>
    formatRelatedProducts(productApi.getCachedProducts({ limit: 4 })?.data?.products, id)
  );

  // Tính năng xem 3D 360° & WebAR ướm thử vào phòng
  const [is3DModalOpen, setIs3DModalOpen] = useState(false);
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const externalArUrl = getExternalArUrl(product);

  useEffect(() => {
    const checkMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    setIsMobileDevice(checkMobile);
  }, []);

  useEffect(() => {
    if (is3DModalOpen && product?.glbUrl) {
      import('@google/model-viewer').catch((err) => {
        console.warn('Không thể tải trình xem 3D:', err?.message);
      });
    }
  }, [is3DModalOpen, product?.glbUrl]);

  // Tải chi tiết sản phẩm thật từ Backend khi có ID
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    const loadDetail = async () => {
      try {
        const res = await productApi.getProductDetail(id, { signal });
        if (signal.aborted) return;
        if (res?.data) {
          const p = res.data;
          const formatted = formatProductDetail(p);
          setProduct(formatted);
          setSelectedVariant((previous) =>
            formatted.variants.find((variant) => variant.id === previous?.id) ??
            formatted.variants.find((variant) => variant.id === variantId) ??
             formatted.variants[0] ?? null
          );
          if (variantId) {
            const imageIndex = formatted.images.findIndex((image) => image.variantId === variantId);
            if (imageIndex >= 0) setSelectedImageIndex((previous) => previous || imageIndex);
          }

          void productApi.getProducts({ limit: 4 })
            .then((response) => {
              if (signal.aborted || !Array.isArray(response?.data?.products)) return;
              setRelatedProducts(formatRelatedProducts(response.data.products, p.id));
            })
            .catch((err) => {
              if (!signal.aborted) console.warn('Lỗi tải sản phẩm liên quan:', err?.message);
            });
        } else {
          setProduct(null);
        }
      } catch (err) {
        if (!signal.aborted) {
          console.warn('Không tải được chi tiết sản phẩm từ server:', err?.message);
          setProduct((prev) => prev || null);
        }
      } finally {
        if (!signal.aborted) setIsLoading(false);
      }
    };

    void loadDetail();
    void reviewApi.getReviewsByProduct(id, undefined, { signal })
      .then((response) => {
        if (signal.aborted) return;
        setReviewsList(formatProductReviews(response));
        setReviewsStatus('ready');
      })
      .catch((err) => {
        if (!signal.aborted) {
          console.warn('Lỗi tải đánh giá sản phẩm:', err?.message);
          setReviewsStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
        }
      });
    return () => controller.abort();
  }, [id, variantId]);


  // Đổi ảnh chính khi click thumbnail
  const handleSwitchImage = (index) => {
    setSelectedImageIndex(index);
  };

  const stockLimit = selectedVariant?.stock;
  const canPurchase = Boolean(selectedVariant?.id) && hasVariantPrice(selectedVariant?.price) && Number.isInteger(stockLimit) && stockLimit > 0;

  const handleSelectVariant = (variant) => {
    setSelectedVariant(variant);
    setQuantity((previous) => variant.stock > 0 ? Math.min(previous, variant.stock) : 1);
  };

  const handleUpdateQty = (delta) => {
    if (!canPurchase) return;
    setQuantity((previous) => Math.max(1, Math.min(previous + delta, stockLimit)));
  };

  // Thêm vào giỏ hàng
  const handleAddToCart = async () => {
    if (!canPurchase || quantity > stockLimit) return false;
    if (!isAuthenticated) {
      toast.warning('Vui lòng đăng nhập để thêm tác phẩm vào giỏ hàng');
      navigate(`${ROUTES.LOGIN}?redirect=${encodeURIComponent(location.pathname)}`);
      return false;
    }
    try {
      if (addToCart) {
        const success = await addToCart(selectedVariant.id, quantity);
        return success;
      }
      return false;
    } catch (err) {
      toast.error('Có lỗi xảy ra khi thêm vào giỏ hàng.');
      return false;
    }
  };

  const handleBuyNow = async () => {
    if (await handleAddToCart()) {
      navigate(ROUTES.CHECKOUT, { state: { variantId: selectedVariant.id } });
    }
  };

  // Cuộn mượt lên đầu trang khi mở
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [id]);

  if (isLoading) {
    return <ProductDetailSkeleton />;
  }

  if (!product) {
    return (
      <div className="w-full bg-[#faf5ee] dark:bg-[var(--dark-bg-page)] min-h-[60vh] flex flex-col items-center justify-center p-8 text-center font-sans">
        <div className="max-w-md p-8 rounded-2xl bg-white dark:bg-[var(--dark-bg-card)] border border-[#ebdcd0] dark:border-[var(--dark-border)] shadow-sm space-y-4">
          <span className="material-symbols-outlined text-4xl text-[#c2652a] dark:text-[#E9AD75]">search_off</span>
          <h2 className="font-serif text-2xl font-bold text-[#26201b] dark:text-[#FAF3EA]">Không tìm thấy tác phẩm</h2>
          <p className="text-xs text-[#735e4d] dark:text-[#FAF3EA] leading-relaxed">
            Tác phẩm gốm sứ nghệ thuật này có thể đã xuất xưởng hoặc không còn lưu hành tại xưởng.
          </p>
          <Link
            to={ROUTES.COLLECTION}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c2652a] text-white text-xs font-semibold hover:bg-[#a8521d] transition-all"
          >
            <span>Khám phá Bộ Sưu Tập</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-[#faf5ee] dark:bg-[var(--dark-bg-page)] min-h-screen text-[#3a302a] dark:text-[#FAF3EA] pb-24">
      <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 pt-8">
        
        {/* ========================================================= */}
        {/* 1. THANH ĐIỀU HƯỚNG VỤN BÁNH MÌ & CHỈ SỐ TRẠNG THÁI XƯỞNG */}
        {/* ========================================================= */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 text-xs font-sans">
          <nav className="flex items-center gap-2 text-[#78706a] dark:text-[#FAF3EA]" aria-label="Breadcrumb">
            <Link to={ROUTES.HOME} className="hover:text-[#c2652a] transition-colors">
              Trang Chủ
            </Link>
            <span className="text-[#cec6be]">/</span>
            <Link to={ROUTES.COLLECTION} className="hover:text-[#c2652a] transition-colors">
              Bộ Sưu Tập Tác Phẩm
            </Link>
            <span className="text-[#cec6be]">/</span>
            <span className="text-[#3a302a] dark:text-[#FAF3EA] font-medium truncate max-w-xs sm:max-w-md">
              {product.title}
            </span>
          </nav>
        </div>

        {/* ========================================================= */}
        {/* 2. KHU VỰC TRƯNG BÀY TÁC PHẨM CHÍNH (2 CỘT BẤT ĐỐI XỨNG) */}
        {/* ========================================================= */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          
          {/* CỘT TRÁI: DÃY ẢNH CHI TIẾT & BỨC HỌA TÁC PHẨM (7 CỘT) */}
          <div className="lg:col-span-7 flex flex-col-reverse md:flex-row gap-5">
            
            {/* Cột ảnh thu nhỏ (Thumbnails Strip) */}
            <div
              className="flex md:flex-col gap-3 overflow-x-auto md:overflow-visible shrink-0 pb-2 md:pb-0"
              id="gallery-thumbs"
            >
              {product.images.map((img, index) => {
                const isActive = selectedImageIndex === index;
                return (
                  <button
                    key={index}
                   onClick={() => handleSwitchImage(index)}
                    type="button"
                    className={`group relative w-16 h-20 md:w-20 md:h-24 rounded-xl overflow-hidden bg-[#e6e0d6] dark:bg-[var(--dark-bg-card-elevated)] shrink-0 focus:outline-none transition-all duration-200 shadow-xs ${
                      isActive
                        ? 'ring-2 ring-[#c2652a] opacity-100 shadow-md scale-102'
                        : 'opacity-70 hover:opacity-100 hover:border-[#c2652a]/40'
                    }`}
                    title={img.alt}
                    aria-label={`Xem ảnh ${index + 1}`}
                  >
                    <SmoothImage
                      src={img.src}
                      alt={img.alt}
                      imageSize="thumb"
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                    <span
                      className={`absolute inset-0 transition-colors ${
                        isActive ? 'bg-transparent' : 'bg-[#c2652a]/10 group-hover:bg-transparent'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Khung hiển thị ảnh nghệ thuật chính (Main Hero Image) */}
            <div className="relative flex-1 group">
              <div className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden bg-[#f2ece4] dark:bg-[var(--dark-bg-banner)] shadow-md border border-[#e6e0d6] dark:border-[var(--dark-border)]">
                <SmoothImage
                  src={product.images[selectedImageIndex].src}
                  alt={product.images[selectedImageIndex].alt}
                  id="main-product-img"
                  imageSize="detail"
                  fetchPriority="high"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 cursor-zoom-in"
                 onClick={() =>
                    setActiveZoomImage({
                      src: product.images[selectedImageIndex].src,
                      alt: product.images[selectedImageIndex].alt,
                    })
                  }
                />

                {/* Các huy hiệu hỏa biến góc trên trái */}
                <div className="absolute top-4 left-4 flex flex-col gap-2 pointer-events-none">
                  <span className="px-3 py-1 rounded-full text-[11px] font-sans font-semibold tracking-wider uppercase bg-white/90 dark:bg-[var(--dark-bg-card)] backdrop-blur-md text-[#c2652a] dark:text-[#E9AD75] shadow-xs border border-[#ebdcd0] dark:border-[var(--dark-border)]">
                    {product.badgePrimary}
                  </span>
                </div>

                {/* NÚT XEM 3D / AR NẰM TRÊN KHUNG ẢNH CHÍNH */}
                {product.has3D && (
                  <button
                    type="button"
                   onClick={() => setIs3DModalOpen(true)}
                    className="absolute bottom-4 left-4 h-10 px-4 rounded-full bg-white/95 dark:bg-[var(--dark-bg-card)] backdrop-blur-md text-[#3a302a] dark:text-[#FAF3EA] flex items-center gap-2 shadow-md hover:bg-[#c2652a] hover:text-white transition-all cursor-pointer border border-[#ebdcd0] dark:border-[var(--dark-border)] text-xs font-semibold group"
                    title="Xem 3D 360° & Đặt thử vào phòng"
                  >
                    {/* Icon 3D Cube */}
                    <svg className="w-4 h-4 text-[#c2652a] dark:text-[#E9AD75] group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                    </svg>
                    <span>Xem 3D & Thử vào phòng</span>
                  </button>
                )}

                {/* Nút phóng to ảnh chi tiết men góc dưới phải */}
                <button
                  type="button"
                 onClick={() =>
                    setActiveZoomImage({
                      src: product.images[selectedImageIndex].src,
                      alt: product.images[selectedImageIndex].alt,
                    })
                  }
                  className="absolute bottom-4 right-4 w-10 h-10 rounded-full bg-white/90 dark:bg-[var(--dark-bg-card)] backdrop-blur-md text-[#3a302a] dark:text-[#FAF3EA] flex items-center justify-center shadow-md hover:bg-[#c2652a] hover:text-white transition-all cursor-pointer"
                  title="Phóng to chi tiết men tro"
                  aria-label="Phóng to ảnh"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
                    />
                  </svg>
                </button>
              </div>

            </div>
          </div>

          {/* CỘT PHẢI: THÔNG ĐIỆP, ĐỊNH GIÁ, PHÂN LOẠI & THAO TÁC (5 CỘT) */}
          <div className="lg:col-span-5 flex flex-col">
            
            {/* Bộ sưu tập tác phẩm */}
            <div className="flex items-center text-xs text-[#78706a] dark:text-[#FAF3EA] mb-2 font-sans">
              <span className="tracking-widest uppercase font-semibold text-[#c2652a] dark:text-[#E9AD75]">
                {product.collection}
              </span>
            </div>

            {/* Tiêu đề tác phẩm */}
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-[38px] leading-tight font-medium text-[#3a302a] dark:text-[#FAF3EA] tracking-tight mb-3">
              {product.title}
            </h1>

            {/* Đánh giá sao & xác thực giám tuyển */}
            <div className="flex items-center gap-3 mb-5 text-xs text-[#605850] dark:text-[#FAF3EA] flex-wrap">
              <div className="flex items-center text-amber-500">
                {[...Array(5)].map((_, i) => (
                  <svg
                    key={i}
                    className={`w-4 h-4 ${
                      product.rating > 0 && i < Math.round(product.rating)
                        ? 'fill-current'
                        : 'text-[#d8d0c8] fill-current'
                    }`}
                    viewBox="0 0 20 20"
                  >
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                ))}
                <span className="ml-1.5 font-bold text-[#3a302a] dark:text-[#FAF3EA]">
                  {product.rating > 0 ? product.rating.toFixed(1) : 'Chưa có đánh giá'}
                </span>
              </div>
              {product.reviewsCount > 0 && (
                <>
                  <span className="text-[#d8d0c8]">•</span>
                  <span className="text-[#78706a] dark:text-[#FAF3EA]">({product.reviewsCount} lời thẩm định)</span>
                </>
              )}
              {product.soldCount > 0 && (
                <>
                  <span className="text-[#d8d0c8]">•</span>
                  <span className="text-[#c2652a] dark:text-[#E9AD75] font-medium flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#c2652a]"></span>
                    Đã thỉnh {product.soldCount} bản
                  </span>
                </>
              )}
            </div>

            {product.description && <p className="mb-4 text-sm">{product.description}</p>}

            {/* Thông số kích thước sản phẩm */}
            {product.dimensions && (
              <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 rounded-xl bg-[#f6f0e8]/70 dark:bg-[var(--dark-bg-section-alt)] border border-[#e6e0d6] dark:border-[var(--dark-border)] text-xs text-[#605850] dark:text-[#FAF3EA]">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-[#8a705b] dark:text-[#E9AD75]">
                  Kích thước:
                </span>
                <span>
                  Cao <strong className="text-[#3a302a] dark:text-[#FAF3EA] font-mono">{product.dimensions.height} cm</strong>
                </span>
                <span className="text-[#cec6be] dark:text-[var(--dark-border)]">×</span>
                <span>
                  Rộng <strong className="text-[#3a302a] dark:text-[#FAF3EA] font-mono">{product.dimensions.width} cm</strong>
                </span>
                {product.dimensions.depth != null && (
                  <>
                    <span className="text-[#cec6be] dark:text-[var(--dark-border)]">×</span>
                    <span>
                      Sâu <strong className="text-[#3a302a] dark:text-[#FAF3EA] font-mono">{product.dimensions.depth} cm</strong>
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Giá bán */}
            <div className="p-5 rounded-2xl bg-[#f6f0e8] dark:bg-[var(--dark-bg-section-alt)] border border-[#e6e0d6] dark:border-[var(--dark-border)] mb-6 shadow-2xs">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="font-serif text-3xl sm:text-4xl font-semibold text-[#c2652a] dark:text-[#E9AD75]">
                  {hasVariantPrice(selectedVariant?.price) ? formatCurrency(selectedVariant.price) : 'Chưa có giá bán'}
                </span>
              </div>
            </div>

            {/* Bộ chọn phân loại sản phẩm (Variant Selector) */}
            <div className="space-y-3 mb-6">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#3a302a] dark:text-[#FAF3EA] uppercase tracking-wider">
                  Chọn Phân Loại Dáng Bình
                </span>
                <span className="text-[#c2652a] dark:text-[#E9AD75] font-medium">
                  Đang chọn: {selectedVariant?.name || 'Chưa có biến thể'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5" id="variant-group">
                {product.variants.map((v) => {
                  const isSelected = selectedVariant?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                     onClick={() => handleSelectVariant(v)}
                      className={`p-3 rounded-xl text-left transition-all duration-200 shadow-2xs ${
                        isSelected
                          ? 'ring-2 ring-[#c2652a] bg-white dark:bg-[var(--dark-bg-card)] border border-[#c2652a]/20 shadow-xs'
                          : 'bg-[#f6f0e8] dark:bg-[var(--dark-bg-section-alt)] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] border border-[#e6e0d6] dark:border-[var(--dark-border)]'
                      }`}
                    >
                      <span className="block text-xs font-semibold text-[#3a302a] dark:text-[#FAF3EA] truncate">
                        {v.name}
                      </span>
                      <span className="block text-[11px] text-[#78706a] dark:text-[#FAF3EA] mt-0.5 truncate">
                        {v.spec}
                      </span>
                      <span
                        className={`block text-[11px] font-bold mt-1.5 ${
                          isSelected ? 'text-[#c2652a] dark:text-[#E9AD75]' : 'text-[#605850] dark:text-[#FAF3EA]'
                        }`}
                      >
                         {hasVariantPrice(v.price) ? formatCurrency(v.price) : 'Chưa có giá bán'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>



            {/* Khối chọn số lượng & Các nút hành động CTA */}
            <div className="flex flex-col sm:flex-row items-stretch gap-3 mb-8">
              
              {/* Bộ đếm số lượng */}
              <div className="flex items-center bg-[#f2ece4] dark:bg-[var(--dark-bg-banner)] rounded-xl p-1 shrink-0 justify-between sm:justify-start border border-[#e6e0d6] dark:border-[var(--dark-border)]">
                <button
                  type="button"
                 onClick={() => handleUpdateQty(-1)}
                   disabled={!canPurchase || quantity <= 1}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#605850] dark:text-[#FAF3EA] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                  aria-label="Giảm số lượng"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4" />
                  </svg>
                </button>
                <span
                  id="qty-val"
                  className="w-9 text-center text-xs font-bold text-[#3a302a] dark:text-[#FAF3EA] font-mono"
                >
                   {canPurchase ? quantity : '—'}
                </span>
                <button
                  type="button"
                 onClick={() => handleUpdateQty(1)}
                   disabled={!canPurchase || quantity >= stockLimit}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#605850] dark:text-[#FAF3EA] hover:bg-white dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-[#c2652a] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                  aria-label="Tăng số lượng"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                </button>
              </div>

              {/* Nút Thêm Vào Giỏ Hàng */}
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={!canPurchase || quantity > stockLimit}
                className="disabled:opacity-50 disabled:cursor-not-allowed flex-1 py-3.5 px-5 rounded-xl bg-[#e6e0d6] dark:bg-[var(--dark-bg-card-elevated)] hover:bg-[#dcd6cc] dark:hover:bg-[var(--dark-bg-card-hover)] text-[#3a302a] dark:text-[#FAF3EA] text-xs font-semibold tracking-wide transition-all shadow-2xs flex items-center justify-center cursor-pointer active:scale-98"
              >
                <span>Thêm Vào Giỏ Hàng</span>
              </button>

              {/* Nút Mua ngay */}
              <button
                type="button"
                onClick={handleBuyNow}
                disabled={!canPurchase || quantity > stockLimit}
                className="disabled:opacity-50 disabled:cursor-not-allowed flex-1 py-3.5 px-5 rounded-xl bg-[#c2652a] hover:bg-[#aa541e] text-white text-xs font-semibold tracking-wide transition-all shadow-sm flex items-center justify-center cursor-pointer active:scale-98"
              >
                <span>Mua ngay</span>
              </button>
            </div>
          </div>
        </section>

        {/* ========================================================= */}
        {/* 3. KHU VỰC ĐÁNH GIÁ - BÌNH LUẬN */}
        {/* ========================================================= */}
        <section className="mt-16 sm:mt-24 pt-10 border-t border-[#e6dcce] dark:border-[var(--dark-border)]">
          <div className="mb-6">
            <h2 className="font-serif text-2xl sm:text-3xl font-medium text-[#3a302a] dark:text-[#FAF3EA]">
              Đánh Giá - Bình Luận
            </h2>
            <p className="text-xs text-[#78706a] dark:text-[#FAF3EA] mt-1">
              Ý kiến đánh giá và cảm nhận thực tế từ những khách hàng đã sở hữu tác phẩm.
            </p>
          </div>

          {/* Khối thống kê điểm đánh giá */}
          <div className="p-6 bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] mb-6 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-2xs">
            <div className="flex items-center gap-4">
              <div className="text-center sm:text-left">
                <span className="font-serif text-4xl sm:text-5xl font-bold text-[#c2652a] dark:text-[#E9AD75]">
                  {product.rating > 0 ? product.rating.toFixed(1) : 'Chưa có đánh giá'}
                </span>
                <div className="flex text-amber-500 mt-1">
                  {[...Array(5)].map((_, i) => (
                    <svg
                      key={i}
                      className={`w-4 h-4 ${
                        product.rating > 0 && i < Math.round(product.rating)
                          ? 'fill-current'
                          : 'text-[#d8d0c8] fill-current'
                      }`}
                      viewBox="0 0 20 20"
                    >
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>
                <span className="text-[11px] text-[#78706a] dark:text-[#FAF3EA] block mt-1">
                  {product.reviewsCount > 0
                    ? `Dựa trên ${product.reviewsCount} lời thẩm định và bình luận thực tế`
                    : 'Chưa có lượt đánh giá nào'}
                </span>
              </div>
            </div>

          </div>

          {/* Danh sách bình luận */}
          <div className="space-y-4">
            {reviewsList.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#78706a] dark:text-[#FAF3EA] bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)]">
                {reviewsStatus === 'loading' && 'Đang tải đánh giá…'}
                {reviewsStatus === 'error' && 'Chưa thể tải đánh giá lúc này.'}
                {reviewsStatus === 'ready' && 'Chưa có lời thẩm định nào cho tác phẩm này. Quý khách sở hữu tác phẩm có thể để lại cảm nhận sau khi hoàn tất đơn hàng.'}
              </div>
            ) : (
              reviewsList.map((rev) => (
              <div
                key={rev.id}
                className="p-5 bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] shadow-2xs space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-[#3a302a] dark:text-[#FAF3EA]">{rev.author}</span>
                    <span className="text-[10px] text-[#78706a] dark:text-[#FAF3EA]">({rev.location})</span>
                    <span className="text-[10px] bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] px-2 py-0.5 rounded-full font-medium">
                      {rev.badge}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#9a9088] dark:text-[#C6B5A7] font-mono">{rev.date}</span>
                </div>

                <div className="flex text-amber-500">
                  {[...Array(rev.rating)].map((_, i) => (
                    <svg key={i} className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                  ))}
                </div>

                <p className="text-xs text-[#605850] dark:text-[#FAF3EA] leading-relaxed">
                  {rev.content}
                </p>

                {/* HÀNG HÌNH ẢNH ĐÍNH KÈM THỰC TẾ CỦA KHÁCH HÀNG (VUÔNG VỨC, KHÔNG BO GÓC) */}
                {rev.images && rev.images.length > 0 && (
                  <div className="pt-1.5 flex flex-wrap gap-2.5">
                    {rev.images.map((imgUrl, imgIdx) => (
                      <button
                        key={imgIdx}
                        type="button"
                       onClick={() =>
                          setActiveZoomImage({
                            src: imgUrl,
                            alt: `Hình ảnh thực tế từ ${rev.author} - Ảnh ${imgIdx + 1}`,
                          })
                        }
                        className="relative w-16 h-16 sm:w-20 sm:h-20 overflow-hidden border border-[#ebdcd0] dark:border-[var(--dark-border)] hover:border-[#c2652a] hover:opacity-95 transition-all shadow-2xs group cursor-zoom-in"
                        title="Bấm để xem ảnh phóng to"
                      >
                        <SmoothImage
                          src={imgUrl}
                          alt={`Đánh giá từ ${rev.author}`}
                          imageSize="thumb"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                        <span className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                          <svg
                            className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-md"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
                            />
                          </svg>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* LỜI HỒI ĐÁP TỪ XƯỞNG GỐM (SHOP ADMIN REPLY) */}
                {rev.adminReply && (
                  <div className="mt-3 p-3.5 sm:p-4 rounded-xl bg-[#f7f2eb] dark:bg-[var(--dark-bg-card)] border border-[#e8ded2] dark:border-[var(--dark-border-subtle)] space-y-1.5 transition-colors">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#c2652a] dark:text-[#E9AD75]">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                          />
                        </svg>
                        <span>Phản hồi từ Xưởng Hữu Nhật</span>
                      </div>
                      {rev.replyAt && (
                        <span className="text-[10px] text-[#8a7a6c] dark:text-[#FAF3EA] font-mono">
                          {new Date(rev.replyAt).toLocaleDateString('vi-VN')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#524337] dark:text-[#FAF3EA] leading-relaxed italic">
                      “{rev.adminReply}”
                    </p>
                  </div>
                )}
              </div>
            )))}
          </div>
        </section>

        {/* ========================================================= */}
        {/* 4. SẢN PHẨM LIÊN QUAN */}
        {/* ========================================================= */}
        <section className="mt-16 sm:mt-24 pt-12 border-t border-[#e6dcce] dark:border-[var(--dark-border)]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-sans font-bold uppercase tracking-wider text-[#c2652a] dark:text-[#E9AD75]">
                Gợi ý cho bạn
              </span>
              <h2 className="font-serif text-2xl sm:text-3xl font-medium text-[#3a302a] dark:text-[#FAF3EA] mt-1">
                Sản Phẩm Liên Quan
              </h2>
              <p className="text-xs text-[#78706a] dark:text-[#FAF3EA] mt-1">
                Các tác phẩm gốm sứ nghệ thuật liên quan, dễ dàng kết hợp và bài trí đồng điệu.
              </p>
            </div>

            <Link
              to={ROUTES.COLLECTION}
              className="text-xs font-semibold text-[#c2652a] dark:text-[#E9AD75] hover:text-[#aa541e] flex items-center gap-1 transition-colors self-start sm:self-auto"
            >
              <span>Xem Tất Cả Sản Phẩm</span>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((rel) => (
              <ProductCard key={rel.id} product={rel} />
            ))}
          </div>
        </section>
      </div>

      {/* ========================================================= */}
      {/* 6. HỘP THOẠI PHÓNG TO ẢNH CHI TIẾT (LIGHTBOX MODAL) */}
      {/* ========================================================= */}
      {activeZoomImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setActiveZoomImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] overflow-hidden rounded-2xl bg-transparent"
            onClick={(e) => e.stopPropagation()}
          >
            <SmoothImage
              src={activeZoomImage.src}
              alt={activeZoomImage.alt}
              imageSize="detail"
              className="max-h-[85vh] w-auto object-contain rounded-xl shadow-2xl mx-auto"
            />
            <div className="absolute top-4 right-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveZoomImage(null)}
                className="w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/90 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Đóng ảnh"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="mt-3 text-center text-xs text-white/80 font-sans">
              {activeZoomImage.alt}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* 7. MODAL TRẢI NGHIỆM 3D VÀ WEBAR TÁC PHẨM GỐM            */}
      {/* ========================================================= */}
      <Modal
        isOpen={is3DModalOpen}
        onClose={() => setIs3DModalOpen(false)}
        title={`Trải nghiệm 3D - ${product?.title || 'Tác phẩm gốm'}`}
        subtitle="Xoay 360° ngắm men gốm và ướm thử vào không gian thực tế"
        maxWidth="xl"
      >
        <div className="flex flex-col md:flex-row gap-6 p-4 sm:p-6">
          {/* CỘT 1: KHUNG XEM 3D */}
          <div className="flex-1 h-[380px] sm:h-[420px] bg-[#f2ece4] dark:bg-[var(--dark-bg-banner)] rounded-2xl border border-[#e6e0d6] dark:border-[var(--dark-border)] flex flex-col items-center justify-center relative overflow-hidden">
            {product?.glbUrl ? (
              <model-viewer
                src={product.glbUrl}
                ar-placement={product.arPlacement || 'floor'}
                camera-controls
                auto-rotate
                shadow-intensity="1"
                style={{ width: '100%', height: '100%', minHeight: '380px' }}
              />
            ) : (
              /* KHUNG CHỜ KHI SẢN PHẨM CHƯA CÓ FILE 3D */
              <div className="flex flex-col items-center text-center p-6">
                <div className="w-16 h-16 rounded-full bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#E9AD75] flex items-center justify-center mb-3">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                  </svg>
                </div>
                <p className="font-serif font-medium text-lg text-[#3a302a] dark:text-[#FAF3EA] mb-1">
                  Chưa có mô hình 3D tương tác
                </p>
                <p className="text-xs text-[#78706a] dark:text-[#FAF3EA] max-w-xs">
                  Tác phẩm này hiện chưa được dựng bản quét 3D. Quý khách vui lòng xem ảnh chi tiết các góc chụp.
                </p>
              </div>
            )}
            <span className="absolute bottom-3 left-3 text-[11px] bg-black/40 text-white px-2.5 py-1 rounded-md backdrop-blur-xs">
              Giữ chuột trái để xoay 360°
            </span>
          </div>

          {/* CỘT 2: KHU VỰC CHIẾU THỬ AR VÀO PHÒNG */}
          <div className="w-full md:w-80 flex flex-col justify-between p-5 rounded-2xl bg-[#f6f0e8] dark:bg-[var(--dark-bg-section-alt)] border border-[#e6e0d6] dark:border-[var(--dark-border)]">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <h4 className="font-serif font-semibold text-base text-[#3a302a] dark:text-[#FAF3EA]">
                  Ướm thử vào phòng (AR)
                </h4>
              </div>
              <p className="text-xs text-[#605850] dark:text-[#FAF3EA] leading-relaxed mb-4">
                Đặt thử mô hình lên bàn hoặc sàn nhà qua camera.
              </p>

              {/* LOGIC PHÂN BIỆT THIẾT BỊ (CHỈ DÙNG WEBAR): */}
              {!externalArUrl ? (
                <div className="p-4 rounded-xl bg-white/80 dark:bg-[var(--dark-bg-card)] border border-[#e6e0d6] dark:border-[var(--dark-border)] text-xs text-center text-[#78706a] dark:text-[#FAF3EA]">
                  Dịch vụ WebAR hiện chưa được cấu hình.
                </div>
              ) : isMobileDevice ? (
                <button
                  type="button"
                 onClick={() => {
                    setIs3DModalOpen(false);
                    window.location.assign(externalArUrl);
                  }}
                  className="w-full py-3.5 px-4 rounded-xl bg-[#c2652a] hover:bg-[#aa541e] text-white text-xs font-semibold tracking-wide transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                >
                  <span>Bật Camera chiếu vào phòng ngay</span>
                </button>
              ) : (
                /* TRƯỜNG HỢP 2: NẾU ĐANG TRÊN MÁY TÍNH -> HIỆN MÃ QR CODE */
                <div className="flex flex-col items-center p-4 bg-white dark:bg-[var(--dark-bg-card)] rounded-xl border border-[#e6e0d6] dark:border-[var(--dark-border)] shadow-2xs">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(
                      externalArUrl
                    )}`}
                    alt="Mã QR xem AR"
                    className="w-36 h-36 bg-white p-1 object-contain mb-3 rounded-none"
                  />
                  <p className="text-[11px] text-center text-[#78706a] dark:text-[#FAF3EA] leading-tight">
                    Dùng camera điện thoại quét mã này để bật camera chiếu vào nhà bạn.
                  </p>
                </div>
              )}
            </div>

            {/* Thông số kích thước chuẩn để khách ướm thử */}
            <div className="mt-4 pt-3 border-t border-[#e6e0d6]/80 text-[11px] text-[#78706a] dark:text-[#FAF3EA] flex justify-between">
              <span>Tỉ lệ thực tế:</span>
              <span className="font-medium text-[#3a302a] dark:text-[#FAF3EA]">
                {product?.dimensions
                  ? `Cao ${product.dimensions.height}cm × Rộng ${product.dimensions.width}cm`
                  : 'Chưa khai báo kích thước'}
              </span>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ProductDetailPage;
