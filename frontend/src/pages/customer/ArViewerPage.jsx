import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { productApi } from '../../api';
import { ROUTES } from '../../constants';

export const ArViewerPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const viewerRef = useRef(null);

  const [product, setProduct] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    import('@google/model-viewer').catch((err) => {
      console.warn('Không thể tải trình xem 3D/AR:', err?.message);
    });
  }, []);

  useEffect(() => {
    if (!id) {
      setErrorMsg('Không tìm thấy mã tác phẩm.');
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const loadProduct = async () => {
      try {
        setIsLoading(true);
        setErrorMsg('');
        const res = await productApi.getProductDetail(id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const p = res?.data?.product || res?.data?.data || res?.data || null;
        if (!p || !p.id) {
          setProduct(null);
          setErrorMsg('Tác phẩm không tồn tại hoặc đã ngừng hiển thị.');
        } else {
          setProduct(p);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setProduct(null);
        setErrorMsg(
          err?.response?.data?.message || 'Không thể tải thông tin mô hình 3D của tác phẩm.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    loadProduct();
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !product?.glbUrl) return;

    const applyRealScale = () => {
      try {
        const current = viewer.getDimensions?.();
        const heightCm = Number(product?.dimensions?.height);
        if (heightCm > 0 && current?.y > 0) {
          const targetHeightM = heightCm / 100;
          const s = (targetHeightM / current.y).toFixed(4);
          viewer.scale = `${s} ${s} ${s}`;
          viewer.setAttribute('ar-scale', 'auto');
          viewer.updateFraming?.();
          viewer.jumpCameraToGoal?.();
        }
      } catch (err) {
        console.warn('Không thể áp dụng tỉ lệ thực tế 1:1:', err?.message);
      }
    };

    viewer.addEventListener('load', applyRealScale);
    if (viewer.loaded) {
      applyRealScale();
    }

    return () => {
      viewer.removeEventListener('load', applyRealScale);
    };
  }, [product?.glbUrl, product?.dimensions]);

  const handleBack = () => {
    if (id) {
      navigate(`/products/${id}`);
    } else {
      navigate(ROUTES.PRODUCTS);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] font-body">
      {/* Header gọn cho mobile & desktop */}
      <header className="sticky top-0 z-20 bg-surface-container-lowest/95 dark:bg-[var(--dark-bg-card)]/95 backdrop-blur-md border-b border-outline-variant/40 dark:border-[var(--dark-border)] px-4 sm:px-6 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container dark:bg-[var(--dark-bg-section-alt)] hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-elevated)] text-xs font-semibold text-on-surface dark:text-[#FAF3EA] transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Quay lại tác phẩm</span>
          </button>

          <div className="min-w-0 text-right">
            <span className="block text-[10px] uppercase tracking-widest text-primary font-semibold">
              Gốm Sứ Hữu Nhật
            </span>
            <p className="text-xs sm:text-sm font-headline font-semibold truncate">
              {product?.name || 'Trình xem AR 1:1'}
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col gap-4">
        {isLoading ? (
          <div className="flex-1 min-h-[60vh] rounded-2xl bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col items-center justify-center gap-3 p-8">
            <span className="material-symbols-outlined text-4xl text-primary animate-spin">
              progress_activity
            </span>
            <p className="text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA]/80">
              Đang tải mô hình 3D và thông số kích thước thực tế...
            </p>
          </div>
        ) : !product || !product.glbUrl ? (
          <div className="flex-1 min-h-[60vh] rounded-2xl bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col items-center justify-center text-center gap-4 p-8">
            <div className="w-16 h-16 rounded-full bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-[#c2652a] dark:text-[#d97736] flex items-center justify-center">
              <span className="material-symbols-outlined text-3xl">view_in_ar</span>
            </div>
            <div className="space-y-1.5 max-w-md">
              <h1 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA]">
                {errorMsg || 'Tác phẩm chưa có mô hình 3D / AR'}
              </h1>
              <p className="text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA]/80">
                Hiện tại tác phẩm này chưa được gắn dữ liệu mô hình 3D để chiếu thử AR vào không gian thực tế.
              </p>
            </div>
            <button
              type="button"
              onClick={handleBack}
              className="px-5 py-2.5 rounded-xl bg-[#c2652a] dark:bg-[#d97736] hover:bg-[#aa541e] text-white text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Quay lại trang sản phẩm</span>
            </button>
          </div>
        ) : (
          <section className="relative flex-1 w-full min-h-[75vh] rounded-2xl overflow-hidden bg-[#f2ece4] dark:bg-[var(--dark-bg-banner)] border border-[#e6e0d6] dark:border-[var(--dark-border)] shadow-sm">
            <model-viewer
              ref={viewerRef}
              src={product.glbUrl}
              alt={product.name || 'Mô hình gốm sứ 3D'}
              ar
              ar-modes="webxr scene-viewer quick-look"
              ar-placement={product.arPlacement || 'floor'}
              ar-scale="auto"
              bounds="tight"
              field-of-view="24deg"
              min-field-of-view="12deg"
              camera-orbit="0deg 75deg 80%"
              camera-controls
              auto-rotate
              shadow-intensity="1.2"
              style={{ width: '100%', height: '100%', minHeight: '75vh' }}
            >
              <button
                slot="ar-button"
                type="button"
                className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 px-5 py-3 rounded-xl bg-[#c2652a] dark:bg-[#d97736] hover:bg-[#aa541e] dark:hover:bg-[#c2652a] text-white text-xs sm:text-sm font-semibold shadow-lg transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">view_in_ar</span>
                <span>Xem trong phòng thực tế (AR)</span>
              </button>
            </model-viewer>
          </section>
        )}
      </main>
    </div>
  );
};

export default ArViewerPage;
