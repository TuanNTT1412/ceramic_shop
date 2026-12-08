import React, { useState, useCallback, useMemo } from 'react';
import { optimizeCloudinaryUrl } from '../../utils/format';

const IMAGE_PRESETS = {
  thumb: { width: 200, quality: 'auto', crop: 'limit' },
  card: { width: 600, quality: 'auto', crop: 'limit' },
  detail: { width: 1200, quality: 'auto:good', crop: 'limit' },
};

/**
 * Hiển thị ảnh kèm lớp phủ Skeleton màu cát ấm mờ dần khi tải xong,
 * tự tối ưu URL Cloudinary theo kích thước khung và tự lùi về URL gốc nếu có lỗi,
 * giữ nguyên 100% kích thước, class và hiệu ứng hover của thẻ <img> gốc.
 */
export const SmoothImage = ({
  src,
  alt = '',
  className = '',
  decoding = 'async',
  imageSize = 'card',
  overlayClassName = '',
  onLoad,
  onError,
  ...rest
}) => {
  const [settledUrl, setSettledUrl] = useState(null);
  const [fallbackFromUrl, setFallbackFromUrl] = useState(null);

  const optimizedSrc = useMemo(() => {
    if (!src || imageSize === 'original' || imageSize === false) return src;
    const preset = IMAGE_PRESETS[imageSize] || IMAGE_PRESETS.card;
    return optimizeCloudinaryUrl(src, preset);
  }, [src, imageSize]);

  const activeSrc =
    optimizedSrc && optimizedSrc !== src && fallbackFromUrl === optimizedSrc
      ? src
      : optimizedSrc;

  const imgSrc = activeSrc || undefined;
  const isLoaded = !imgSrc || settledUrl === imgSrc;

  const handleImgRef = useCallback(
    (node) => {
      if (node && imgSrc && node.complete && node.naturalWidth > 0) {
        setSettledUrl((prev) => (prev === imgSrc ? prev : imgSrc));
      }
    },
    [imgSrc]
  );

  const handleLoad = (e) => {
    if (imgSrc) setSettledUrl(imgSrc);
    onLoad?.(e);
  };

  const handleError = (e) => {
    if (optimizedSrc && optimizedSrc !== src && fallbackFromUrl !== optimizedSrc) {
      setFallbackFromUrl(optimizedSrc);
      return;
    }
    if (imgSrc) setSettledUrl(imgSrc);
    onError?.(e);
  };

  return (
    <>
      <img
        ref={handleImgRef}
        src={imgSrc}
        alt={alt}
        decoding={decoding}
        className={className}
        onLoad={handleLoad}
        onError={handleError}
        {...rest}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#eee4d8] dark:bg-[#231d19] transition-opacity duration-300 ease-out ${
          isLoaded ? 'opacity-0' : 'opacity-100'
        } ${overlayClassName}`}
      >
        {!isLoaded && (
          <span className="block w-full h-full bg-[#e4d5c3]/70 dark:bg-[#2e251f]/70 animate-pulse" />
        )}
      </div>
    </>
  );
};

export default SmoothImage;
