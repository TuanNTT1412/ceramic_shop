import React, { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react';
import { Link } from 'react-router-dom';
import { productApi, categoryApi, attributeApi } from '../../api';
import { useToast, useAdminFilter } from '../../context';
import { AdminButton } from '../../components/layout';
import { TableSkeletonRows } from '../../components/ui';
import { SmoothImage } from '../../components/shared';
import { AttributeSelectorSection } from '../../components/admin/AttributeSelectorSection';
import { ROUTES } from '../../constants';
import {
  buildAttributeSelectionMap,
  buildAttributesPayload,
  extractApiErrorMessage,
  requireSavedRecord,
  findMissingRequiredAttributeGroup,
} from '../../utils/attributeHelpers';
import { formatCurrency } from '../../utils/format';

function CatalogThumbnail({ src, alt, className }) {
  if (src) return <SmoothImage src={src} alt={alt} className={className} imageSize="thumb" loading="lazy" />;
  return (
    <span role="img" aria-label="Chưa có ảnh" className={`${className} inline-grid place-items-center text-secondary`}>
      <span className="material-symbols-outlined" aria-hidden="true">image_not_supported</span>
    </span>
  );
}

/**
 * Tự động nén và tối ưu hóa ảnh bằng HTML5 Canvas:
 * Giữ nguyên độ sắc nét cao nhưng giảm dung lượng về ~35KB - 65KB,
 * hoàn toàn an toàn và không bao giờ bị lỗi quá tải (PayloadTooLarge 413) khi gửi qua API.
 */
const compressImageToWebSafe = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 960;
        const maxHeight = 960;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        // Nén định dạng JPEG chất lượng cao 0.78 gọn nhẹ
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve(compressedDataUrl);
      };
      img.onerror = () => reject(new Error('Không thể giải mã tệp ảnh'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh'));
    reader.readAsDataURL(file);
  });
};

/**
 * Component Chọn ảnh trực quan từ Thiết bị / Thư mục máy tính kèm xem trước tức thì
 */
const ImagePickerField = ({
  id,
  label = 'Hình ảnh tác phẩm / biến thể',
  value,
  onChange,
  required = false,
  helpText = 'Hỗ trợ JPG, PNG, WEBP, GIF (tối đa 5MB). Ảnh sẽ tự động tải lên Cloudinary.',
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef(null);

  const handleProcessFile = async (file) => {
    if (!file) return;
    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('Vui lòng chỉ chọn tệp hình ảnh (JPG, PNG, WEBP, GIF).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Dung lượng tệp vượt quá 5MB. Vui lòng chọn ảnh nhẹ hơn.');
      return;
    }

    try {
      setIsUploading(true);
      const res = await productApi.adminUploadImage(file);
      const uploadedUrl = res?.data?.imageUrl || res?.imageUrl;
      if (!uploadedUrl) {
        throw new Error('Máy chủ không trả về đường dẫn ảnh sau khi tải lên.');
      }
      onChange(uploadedUrl);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể tải ảnh lên Cloudinary.';
      setUploadError(msg);
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    handleProcessFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    handleProcessFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant font-label">
          {label} {required && <span className="text-error">*</span>}
        </label>
        <button
          type="button"
          onClick={() => setShowUrlInput(!showUrlInput)}
          className="text-[11px] font-medium text-primary hover:underline font-label cursor-pointer flex items-center gap-1"
        >
          <span className="material-symbols-outlined text-[13px]">{showUrlInput ? 'upload_file' : 'link'}</span>
          <span>{showUrlInput ? 'Chọn tệp từ thiết bị' : 'Hoặc dán URL online'}</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        id={id}
        type="file"
        accept="image/*"
        disabled={isUploading}
        onChange={handleFileInputChange}
        className="hidden"
      />

      {uploadError && (
        <p className="text-[11px] text-error font-medium">{uploadError}</p>
      )}

      {showUrlInput ? (
        <div className="flex gap-2">
          <input
            type="text"
            value={value || ''}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Dán link ảnh đầy đủ (https://...)"
            className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/40 rounded-md text-xs text-on-surface outline-none focus:border-primary font-body"
          />
        </div>
      ) : isUploading ? (
        <div className="border-2 border-dashed border-primary/50 rounded-md p-4 sm:p-5 flex items-center justify-center gap-2.5 bg-primary/5 text-primary">
          <span className="material-symbols-outlined text-[20px] animate-spin">progress_activity</span>
          <span className="text-xs font-semibold font-label">Đang tải ảnh lên Cloudinary...</span>
        </div>
      ) : (
        <div>
          {value ? (
            <div className="relative group p-2.5 bg-surface-container-low/70 border border-outline-variant/40 rounded-md flex items-center gap-3.5 transition-all">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-md overflow-hidden bg-surface-container-lowest border border-outline-variant/30 flex-shrink-0 relative shadow-xs">
                <img
                  src={value}
                  alt="Ảnh xem trước"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-on-surface font-label">
                  <span className="material-symbols-outlined text-primary text-[16px]">check_circle</span>
                  <span>Đã chọn ảnh thành công</span>
                </div>
                <p className="text-[11px] text-secondary truncate font-mono">
                  {value.startsWith('data:image') ? 'Ảnh từ thiết bị / máy tính cá nhân' : value}
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-[11px] font-semibold text-on-surface font-label transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[13px]">folder_open</span>
                    <span>Đổi ảnh từ máy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange('')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-error/10 text-[11px] font-semibold text-error font-label transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[13px]">delete</span>
                    <span>Xóa ảnh</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-md p-4 sm:p-5 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                isDragOver
                  ? 'border-primary bg-primary/5 text-primary scale-[0.99]'
                  : 'border-outline-variant/60 hover:border-primary/80 bg-surface-container-low/40 hover:bg-surface-container-low'
              }`}
            >
              <div className="w-9 h-9 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]">add_photo_alternate</span>
              </div>
              <div className="text-center">
                <span className="text-xs font-semibold text-on-surface font-label hover:text-primary transition-colors">
                  Nhấp để duyệt thư mục máy tính hoặc kéo thả ảnh vào đây
                </span>
                <p className="text-[11px] text-secondary mt-0.5 font-body">
                  {helpText}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const normalizeVariantFromApi = (v) => ({
  id: v.id,
  variantName: v.variantName,
  price: v.price || 0,
  stockQuantity: v.stockQuantity || 0,
  imageUrl:
    v.images?.find((img) => img.isPrimary)?.imageUrl ||
    v.images?.[0]?.imageUrl ||
    null,
  images: Array.isArray(v.images) ? v.images : [],
  attributes: Array.isArray(v.attributes) ? v.attributes : [],
});

const normalizeProductFromApi = (p) => {
  const variants = (p.variants || []).map((v) => normalizeVariantFromApi(v));
  return {
    id: p.id,
    name: p.name,
    categoryId: p.categoryId,
    categoryName: p.category?.name || 'Tác phẩm gốm sứ nghệ thuật',
    description: p.description ?? '',
    isActive: p.isActive !== false,
    isReturnable: p.isReturnable ?? true,
    glbUrl: p.glbUrl || '',
    widthCm: p.widthCm ?? '',
    heightCm: p.heightCm ?? '',
    depthCm: p.depthCm ?? '',
    has3D: Boolean(p.has3D ?? p.glbUrl),

    primaryImage: variants[0]?.imageUrl ?? null,
    attributes: Array.isArray(p.attributes) ? p.attributes : [],
    variants,
  };
};

export const AdminProductsPage = () => {
  const toast = useToast();
  const {
    searchQuery,
    productFilters,
  } = useAdminFilter();

  const selectedCategory = productFilters.category;
  const statusFilter = productFilters.status;





  // State danh sách sản phẩm & danh mục
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [products, setProducts] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const itemsPerPage = 8;
  const totalPages = Math.max(1, Math.ceil(totalProducts / itemsPerPage));
  const [categories, setCategories] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(true);

  // Điều khiển mở rộng/thu gọn danh sách biến thể từng sản phẩm
  const [expandedProducts, setExpandedProducts] = useState([]);

  // ==========================================
  // MODAL / DRAWER 1: FORM SẢN PHẨM (THÊM / SỬA)
  // ==========================================
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null); // null = tạo mới, object = chỉnh sửa
  const [productFormName, setProductFormName] = useState('');
  const [productFormCategory, setProductFormCategory] = useState('');
  const [productFormDesc, setProductFormDesc] = useState('');
  const [productFormActive, setProductFormActive] = useState(true);
  const [productFormIsReturnable, setProductFormIsReturnable] = useState(true);
  const [productFormInitialPrice, setProductFormInitialPrice] = useState('');
  const [productFormInitialStock, setProductFormInitialStock] = useState(0);
  const [productFormImage, setProductFormImage] = useState('');
  const [productFormGlbUrl, setProductFormGlbUrl] = useState('');
  const [productFormWidthCm, setProductFormWidthCm] = useState('');
  const [productFormHeightCm, setProductFormHeightCm] = useState('');
  const [productFormDepthCm, setProductFormDepthCm] = useState('');
  const [productAttrSelection, setProductAttrSelection] = useState({});
  const [productInitialVariantAttrSelection, setProductInitialVariantAttrSelection] = useState({});
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  // Danh mục thuộc tính từ Backend (scope PRODUCT & VARIANT)
  const [productAttrTypes, setProductAttrTypes] = useState([]);
  const [variantAttrTypes, setVariantAttrTypes] = useState([]);
  const [isLoadingAttrTypes, setIsLoadingAttrTypes] = useState(false);
  const [attrTypesError, setAttrTypesError] = useState(null);

  // ==========================================
  // MODAL / DRAWER 2: FORM BIẾN THỂ (THÊM / SỬA)
  // ==========================================
  const [isVariantDrawerOpen, setIsVariantDrawerOpen] = useState(false);
  const [parentProductForVariant, setParentProductForVariant] = useState(null);
  const [editingVariant, setEditingVariant] = useState(null); // null = thêm mới, object = sửa
  const [variantNameInput, setVariantNameInput] = useState('');
  const [variantPriceInput, setVariantPriceInput] = useState('');
  const [variantStockInput, setVariantStockInput] = useState(0);
  const [variantInventory, setVariantInventory] = useState(null);
  const [stockReadError, setStockReadError] = useState('');
  const [stockReload, setStockReload] = useState(0);
  const [isSavingStock, setIsSavingStock] = useState(false);
  const [variantImageInput, setVariantImageInput] = useState('');
  const [variantAttrSelection, setVariantAttrSelection] = useState({});
  const [isSavingVariant, setIsSavingVariant] = useState(false);

  // ==========================================
  // MODAL 3: BỘ SƯU TẬP ẢNH BIẾN THỂ (Variant Images Manager)
  // Kết nối Backend: createVariantImage & updateVariantImage
  // ==========================================
  const [isImagesModalOpen, setIsImagesModalOpen] = useState(false);
  const [selectedVariantForImages, setSelectedVariantForImages] = useState(null); // { product, variant }
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newImageIsPrimary, setNewImageIsPrimary] = useState(false);
  const [newImageOrder, setNewImageOrder] = useState(0);
  const [isSubmittingImage, setIsSubmittingImage] = useState(false);

  // ==========================================
  // DRAWER 4: XEM CHI TIẾT SẢN PHẨM (Slide-over Drawer)
  // ==========================================
  const [selectedProductForDetail, setSelectedProductForDetail] = useState(null);
  const [isProductDetailDrawerOpen, setIsProductDetailDrawerOpen] = useState(false);

  const handleOpenProductDetail = (product) => {
    setSelectedProductForDetail(product);
    setIsProductDetailDrawerOpen(true);
  };

  const handleCloseProductDetail = () => {
    setIsProductDetailDrawerOpen(false);
    setSelectedProductForDetail(null);
  };

  useEffect(() => {
    if (isProductDetailDrawerOpen && selectedProductForDetail?.glbUrl) {
      import('@google/model-viewer').catch((err) => {
        console.warn('Không thể tải trình xem 3D:', err?.message);
      });
    }
  }, [isProductDetailDrawerOpen, selectedProductForDetail?.glbUrl]);

  // ==========================================
  // DRAWER 5: XEM CHI TIẾT BIẾN THỂ SKU
  // ==========================================
  const [selectedVariantForDetail, setSelectedVariantForDetail] = useState(null);
  const [isVariantDetailDrawerOpen, setIsVariantDetailDrawerOpen] = useState(false);

  const handleOpenVariantDetail = (product, variant) => {
    setSelectedVariantForDetail({ product, variant });
    setIsVariantDetailDrawerOpen(true);
  };

  const handleCloseVariantDetail = () => {
    setIsVariantDetailDrawerOpen(false);
    setSelectedVariantForDetail(null);
  };

  const loadAttributeTypes = async () => {
    setIsLoadingAttrTypes(true);
    setAttrTypesError(null);
    try {
      const [prodAttrRes, varAttrRes] = await Promise.all([
        attributeApi.getTypes({ scope: 'PRODUCT' }),
        attributeApi.getTypes({ scope: 'VARIANT' }),
      ]);
      if (!prodAttrRes?.success || !Array.isArray(prodAttrRes.data)
        || !varAttrRes?.success || !Array.isArray(varAttrRes.data)) {
        throw new Error('Không thể tải danh mục thuộc tính sản phẩm.');
      }
      setProductAttrTypes(prodAttrRes.data);
      setVariantAttrTypes(varAttrRes.data);
    } catch (err) {
      setAttrTypesError(extractApiErrorMessage(err, 'Không thể tải danh mục thuộc tính sản phẩm.'));
    } finally {
      setIsLoadingAttrTypes(false);
    }
  };

  // Tải sản phẩm & danh mục từ Backend API
  useEffect(() => {
    let active = true;
    categoryApi.getCategories().then(({ success, data }) => {
      if (!success || !Array.isArray(data)) throw new Error('Không thể tải danh mục.');
      if (active) setCategories(data);
    }).catch(() => {
      if (active) toast.error('Không thể tải danh mục.');
    });
    loadAttributeTypes();
    return () => { active = false; };
  }, [toast]);

  const search = deferredSearchQuery.trim();
  const categoryId = selectedCategory === 'ALL' ? undefined : selectedCategory;
  const isActive = statusFilter === 'ACTIVE' ? true : statusFilter === 'DRAFT' ? false : undefined;
  useEffect(() => { setCurrentPage(1); }, [search, categoryId, isActive]);

  useEffect(() => {
    let active = true;
    setIsRefreshing(true);
    productApi.adminGetProducts({ page: currentPage, limit: itemsPerPage, search: search || undefined, categoryId, isActive })
      .then(({ success, data }) => {
        if (!success || !Array.isArray(data?.products) || !Number.isInteger(data.total)) {
          throw new Error('Không thể tải danh sách sản phẩm.');
        }
        if (!active) return;
        const lastPage = Math.max(1, data.totalPages);
        if (currentPage > lastPage) {
          setCurrentPage(lastPage);
          return;
        }
        setProducts(data.products.map(normalizeProductFromApi));
        setTotalProducts(data.total);
      }).catch((error) => {
        if (!active) return;
        setProducts([]);
        setTotalProducts(0);
        toast.error(extractApiErrorMessage(error, 'Không thể tải danh sách sản phẩm.'));
      }).finally(() => {
        if (active) setIsRefreshing(false);
      });
    return () => { active = false; };
  }, [currentPage, search, categoryId, isActive, catalogRevision, toast]);

  const paginationPages = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  }, [totalPages, currentPage]);


  // Toggle mở/đóng xem biến thể của một sản phẩm
  const toggleExpand = (productId) => {
    setExpandedProducts((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  // Toggle bật/tắt bán tác phẩm (isActive)
  const toggleProductActive = async (product) => {
    const nextActive = !product.isActive;
    try {
      const res = await productApi.adminUpdateProduct(product.id, { isActive: nextActive });
      const serverActive = requireSavedRecord(res, product.id).isActive;
      setCatalogRevision(value => value + 1);
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isActive: serverActive } : p))
      );
      toast.success(
        serverActive
          ? `Đã kích hoạt hiển thị tác phẩm "${product.name}" lên gian hàng!`
          : `Đã tạm ẩn tác phẩm "${product.name}" khỏi storefront.`
      );
    } catch (err) {
      toast.error(
        extractApiErrorMessage(err, `Không thể cập nhật trạng thái bán cho "${product.name}".`)
      );
    }
  };

  // ==========================================
  // XỬ LÝ MỞ / ĐÓNG FORM SẢN PHẨM (PRODUCT)
  // ==========================================
  const openCreateProductModal = () => {
    setEditingProduct(null);
    setProductFormName('');
    setProductFormCategory(categories[0]?.id || '');
    setProductFormDesc('');
    setProductFormActive(true);
    setProductFormIsReturnable(true);
    setProductFormInitialPrice('');
    setProductFormInitialStock(0);
    setProductFormImage('');
    setProductFormGlbUrl('');
    setProductFormWidthCm('');
    setProductFormHeightCm('');
    setProductFormDepthCm('');
    setProductAttrSelection({});
    setProductInitialVariantAttrSelection({});
    if (attrTypesError || (productAttrTypes.length === 0 && variantAttrTypes.length === 0)) {
      loadAttributeTypes();
    }
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (product) => {
    setEditingProduct(product);
    setProductFormName(product.name);
    setProductFormCategory(product.categoryId);
    setProductFormDesc(product.description || '');
    setProductFormActive(product.isActive);
    setProductFormIsReturnable(product.isReturnable !== false);
    setProductFormGlbUrl(product.glbUrl || '');
    setProductFormWidthCm(product.widthCm ?? '');
    setProductFormHeightCm(product.heightCm ?? '');
    setProductFormDepthCm(product.depthCm ?? '');
    setProductAttrSelection(buildAttributeSelectionMap(product.attributes));
    setProductInitialVariantAttrSelection({});
    if (attrTypesError || productAttrTypes.length === 0) {
      loadAttributeTypes();
    }
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (isSavingProduct) return;
    if (!productFormName.trim()) {
      toast.warning('Vui lòng nhập tên tác phẩm gốm sứ nghệ thuật!');
      return;
    }
    if (!productFormCategory || (!editingProduct && !productFormImage.trim())) {
      toast.warning('Vui lòng chọn danh mục và cung cấp ảnh ban đầu khi tạo sản phẩm.');
      return;
    }

    const missingProductAttr = findMissingRequiredAttributeGroup(
      productAttrTypes,
      productAttrSelection
    );
    if (missingProductAttr) {
      toast.warning(`Vui lòng chọn thuộc tính bắt buộc: ${missingProductAttr.displayName}.`);
      return;
    }

    if (!editingProduct) {
      const missingVariantAttr = findMissingRequiredAttributeGroup(
        variantAttrTypes,
        productInitialVariantAttrSelection
      );
      if (missingVariantAttr) {
        toast.warning(
          `Vui lòng chọn thuộc tính biến thể bắt buộc: ${missingVariantAttr.displayName}.`
        );
        return;
      }
    }

    const normalizedGlbUrl = productFormGlbUrl.trim() || null;
    const normalizedWidthCm = productFormWidthCm !== '' && Number(productFormWidthCm) > 0 ? Number(productFormWidthCm) : null;
    const normalizedHeightCm = productFormHeightCm !== '' && Number(productFormHeightCm) > 0 ? Number(productFormHeightCm) : null;
    const normalizedDepthCm = productFormDepthCm !== '' && Number(productFormDepthCm) > 0 ? Number(productFormDepthCm) : null;

    setIsSavingProduct(true);
    try {
      if (editingProduct) {
        const updatePayload = {
          name: productFormName.trim(),
          categoryId: productFormCategory,
          description: productFormDesc.trim(),
          isActive: productFormActive,
          isReturnable: productFormIsReturnable,
          glbUrl: normalizedGlbUrl,
          widthCm: normalizedWidthCm,
          heightCm: normalizedHeightCm,
          depthCm: normalizedDepthCm,
        };

        if (!attrTypesError && (productAttrTypes.length > 0 || editingProduct.attributes?.length > 0)) {
          updatePayload.attributes = buildAttributesPayload({
            types: productAttrTypes,
            selectionMap: productAttrSelection,
            existingAttributes: editingProduct.attributes,
            isCreating: false,
          });
          if (!updatePayload.attributes.length) delete updatePayload.attributes;
        }

        const res = await productApi.adminUpdateProduct(editingProduct.id, updatePayload);
        const savedProduct = normalizeProductFromApi(requireSavedRecord(res, editingProduct.id));
        setCatalogRevision(value => value + 1);
        setProducts(prev => prev.map(p => p.id === savedProduct.id ? savedProduct : p));
        toast.success(`Đã cập nhật tác phẩm "${productFormName.trim()}"!`);
        setIsProductModalOpen(false);
      } else {
        const createPayload = {
          name: productFormName.trim(),
          categoryId: productFormCategory,
          description: productFormDesc.trim(),
          isReturnable: productFormIsReturnable,
          glbUrl: normalizedGlbUrl,
          widthCm: normalizedWidthCm,
          heightCm: normalizedHeightCm,
          depthCm: normalizedDepthCm,
          initialVariant: {
            variantName: 'Mặc định',
            price: Number(productFormInitialPrice),
            stockQuantity: Number(productFormInitialStock),
            initialImage: { imageUrl: productFormImage.trim(), isPrimary: true, displayOrder: 0 },
          },
        };
        const attributes = buildAttributesPayload({ types: productAttrTypes, selectionMap: productAttrSelection, isCreating: true });
        const variantAttributes = buildAttributesPayload({ types: variantAttrTypes, selectionMap: productInitialVariantAttrSelection, isCreating: true });
        if (attributes.length) createPayload.attributes = attributes;
        if (variantAttributes.length) createPayload.initialVariant.attributes = variantAttributes;
        const created = requireSavedRecord(await productApi.adminCreateProduct(createPayload));
        setCatalogRevision(value => value + 1);
        setCurrentPage(1);
        setExpandedProducts(prev => [created.id, ...prev]);
        toast.success('Đã tạo sản phẩm thành công.');
        setIsProductModalOpen(false);
      }
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể lưu sản phẩm.'));
    } finally {
      setIsSavingProduct(false);
    }
  };

  const openCreateVariantDrawer = (product) => {
    setParentProductForVariant(product);
    setEditingVariant(null);
    setVariantNameInput('');
    setVariantPriceInput('');
    setVariantStockInput(0);
    setVariantImageInput('');
    setVariantAttrSelection({});
    if (attrTypesError || variantAttrTypes.length === 0) loadAttributeTypes();
    setIsVariantDrawerOpen(true);
  };

  const openEditVariantDrawer = (product, variant) => {
    setParentProductForVariant(product);
    setEditingVariant(variant);
    setVariantNameInput(variant.variantName);
    setVariantPriceInput(variant.price);
    setVariantStockInput('');
    setVariantInventory(null);
    setStockReadError('');
    setVariantImageInput('');
    setVariantAttrSelection(buildAttributeSelectionMap(variant.attributes));
    if (attrTypesError || variantAttrTypes.length === 0) loadAttributeTypes();
    setIsVariantDrawerOpen(true);
  };

  const editingVariantId = editingVariant?.id;
  useEffect(() => {
    if (!isVariantDrawerOpen || !editingVariantId) return;

    const controller = new AbortController();
    productApi.adminGetVariantStock(editingVariantId, { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setVariantInventory(data);
        setVariantStockInput(data.quantity);
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setStockReadError(extractApiErrorMessage(error, 'Không thể tải tồn kho.'));
        }
      });
    return () => controller.abort();
  }, [editingVariantId, isVariantDrawerOpen, stockReload]);

  const handleSaveVariantStock = async () => {
    if (!variantInventory || !editingVariantId || isSavingStock || isSavingVariant) return;
    const quantity = Number(variantStockInput);
    if (variantStockInput === '' || !Number.isInteger(quantity) || quantity < 0 || quantity > 2_147_483_647) {
      toast.warning('Vui lòng nhập số lượng tồn hợp lệ.');
      return;
    }
    if (quantity === variantInventory.quantity) return;

    const showStock = (data) => {
      setVariantInventory(data);
      setVariantStockInput(data.quantity);
      setProducts(prev => prev.map(product => product.id !== parentProductForVariant.id ? product : {
        ...product,
        variants: product.variants.map(variant => variant.id === editingVariantId
          ? { ...variant, stockQuantity: data.quantity }
          : variant),
      }));
    };

    setIsSavingStock(true);
    try {
      const { data } = await productApi.adminUpdateVariantStock(editingVariantId, {
        quantity, stockVersion: variantInventory.stockVersion,
      });
      showStock(data);
      toast.success('Đã lưu số tồn kho.');
    } catch (error) {
      const payload = error.response?.data;
      if (error.response?.status === 409 && payload?.code === 'INVENTORY_STALE' && payload.data) {
        showStock(payload.data);
        toast.warning(payload.message);
      } else {
        toast.error(extractApiErrorMessage(error, 'Không thể lưu tồn kho.'));
      }
    } finally {
      setIsSavingStock(false);
    }
  };

  const handleSaveVariant = async (e) => {
    e.preventDefault();
    if (!parentProductForVariant || isSavingVariant || isSavingStock) return;
    if (!variantNameInput.trim()) {
      toast.warning('Vui lòng nhập tên biến thể.');
      return;
    }
    const missing = findMissingRequiredAttributeGroup(variantAttrTypes, variantAttrSelection);
    if (missing) {
      toast.warning(`Vui lòng chọn thuộc tính bắt buộc: ${missing.displayName}.`);
      return;
    }
    const payload = {
      variantName: variantNameInput.trim(),
      price: Number(variantPriceInput),
      ...(!editingVariant ? { stockQuantity: Number(variantStockInput) } : {}),
    };
    if (!attrTypesError) {
      const attributes = buildAttributesPayload({
        types: variantAttrTypes,
        selectionMap: variantAttrSelection,
        existingAttributes: editingVariant?.attributes,
        isCreating: !editingVariant,
      });
      if (attributes.length) payload.attributes = attributes;
    }
    if (!editingVariant && variantImageInput.trim()) {
      payload.initialImage = { imageUrl: variantImageInput.trim(), isPrimary: true, displayOrder: 0 };
    }
    setIsSavingVariant(true);
    try {
      const result = editingVariant
        ? await productApi.adminUpdateVariant(editingVariant.id, payload)
        : await productApi.adminCreateVariant(parentProductForVariant.id, payload);
      const saved = normalizeVariantFromApi(requireSavedRecord(result, editingVariant?.id));
      setCatalogRevision(value => value + 1);
      setProducts(prev => prev.map(p => p.id !== parentProductForVariant.id ? p : {
        ...p,
        variants: editingVariant
          ? p.variants.map(v => v.id === saved.id ? { ...saved, stockQuantity: v.stockQuantity } : v)
          : [...p.variants, saved],
      }));
      toast.success(editingVariant ? 'Đã cập nhật biến thể.' : 'Đã thêm biến thể.');
      const hasUnsavedStock = editingVariant && variantInventory &&
        Number(variantStockInput) !== variantInventory.quantity;
      if (!hasUnsavedStock) setIsVariantDrawerOpen(false);
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể lưu biến thể.'));
    } finally {
      setIsSavingVariant(false);
    }
  };

  const openVariantImagesModal = (product, variant) => {
    const realImages = Array.isArray(variant.images) ? variant.images : [];
    const enrichedVariant = {
      ...variant,
      images: realImages,
    };
    setSelectedVariantForImages({ product, variant: enrichedVariant });
    setNewImageUrl('');
    setNewImageIsPrimary(realImages.length === 0);
    setNewImageOrder(realImages.length);
    setIsImagesModalOpen(true);
  };

  const handleCreateVariantImage = async (e) => {
    e.preventDefault();
    if (!selectedVariantForImages || isSubmittingImage) return;
    if (!newImageUrl || !newImageUrl.trim()) {
      toast.warning('Vui lòng chọn hoặc nạp hình ảnh từ thiết bị trước khi lưu!');
      return;
    }

    setIsSubmittingImage(true);
    const { product, variant } = selectedVariantForImages;

    const newImgData = {
      imageUrl: newImageUrl.trim(),
      isPrimary: newImageIsPrimary,
      displayOrder: Number(newImageOrder) || 0,
    };

    try {
      const res = await productApi.adminCreateImage(variant.id, newImgData);
      const savedImage = requireSavedRecord(res);
      toast.success('Đã lưu ảnh mới vào CSDL PostgreSQL thành công!');

      const existingImages = savedImage.isPrimary
        ? variant.images.map((img) => ({ ...img, isPrimary: false }))
        : variant.images;
      const updatedImages = [...existingImages, savedImage].sort((a, b) => a.displayOrder - b.displayOrder);

      const updatedVariant = {
        ...variant,
        imageUrl: savedImage.isPrimary || !variant.images.length ? savedImage.imageUrl : variant.imageUrl,
        images: updatedImages,
      };

      setSelectedVariantForImages({ product, variant: updatedVariant });

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== product.id) return p;
          return {
            ...p,
            primaryImage: p.variants[0]?.id === variant.id ? updatedVariant.imageUrl : p.primaryImage,
            variants: p.variants.map((v) => (v.id === variant.id ? updatedVariant : v)),
          };
        })
      );

      setNewImageUrl('');
      setNewImageIsPrimary(false);
      setNewImageOrder(updatedImages.length);

      // Tải lại ngầm để CSDL và FE đồng bộ tuyệt đối
      setCatalogRevision(value => value + 1);
    } catch (err) {
      console.error('Lỗi khi thêm ảnh biến thể vào CSDL:', err);
      let errorMsg = 'Không thể lưu ảnh vào máy chủ.';
      if (err?.response?.status === 413) {
        errorMsg = 'Ảnh quá lớn vượt quá giới hạn của máy chủ. Vui lòng chọn ảnh nhẹ hơn.';
      } else if (err?.response?.status === 401 || err?.response?.status === 403) {
        errorMsg = 'Tài khoản hiện tại không có quyền quản lý ảnh biến thể.';
      } else if (err?.response?.status === 404) {
        errorMsg = 'Không tìm thấy phân loại sản phẩm này trong CSDL!';
      } else if (err?.response?.data?.message) {
        errorMsg = err.response.data.message;
      }
      toast.error(`Lỗi: ${errorMsg}`);
    } finally {
      setIsSubmittingImage(false);
    }
  };

  const handleSetPrimaryImage = async (image) => {
    if (!selectedVariantForImages) return;
    const { product, variant } = selectedVariantForImages;

    try {
      const savedImage = requireSavedRecord(await productApi.adminUpdateImage(image.id, { isPrimary: true }), image.id);
      toast.success('Đã cập nhật ảnh chính trong CSDL thành công!');

      const updatedImages = variant.images.map((img) => (
        img.id === savedImage.id ? { ...img, ...savedImage } : { ...img, isPrimary: false }
      ));

      const updatedVariant = {
        ...variant,
        imageUrl: savedImage.imageUrl,
        images: updatedImages,
      };

      setSelectedVariantForImages({ product, variant: updatedVariant });

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== product.id) return p;
          return {
            ...p,
            primaryImage: p.variants[0]?.id === variant.id ? savedImage.imageUrl : p.primaryImage,
            variants: p.variants.map((v) => (v.id === variant.id ? updatedVariant : v)),
          };
        })
      );
    } catch (err) {
      const errorMsg = err?.response?.data?.message || 'Không thể cập nhật ảnh chính trên máy chủ';
      toast.error(errorMsg);
    }
  };

  const handleDeleteImage = async (image) => {
    if (!selectedVariantForImages) return;
    if (!window.confirm('Bạn có chắc muốn xóa hình ảnh này khỏi biến thể?')) return;
    const { product, variant } = selectedVariantForImages;

    try {
      const res = await productApi.adminDeleteImage(image.id);
      const promoted = res?.data?.promotedImage || null;
      const updatedImages = (variant.images || [])
        .filter((img) => img.id !== image.id)
        .map((img) => (promoted && img.id === promoted.id ? { ...img, ...promoted, isPrimary: true } : img));

      const nextPrimaryUrl =
        updatedImages.find((img) => img.isPrimary)?.imageUrl ||
        updatedImages[0]?.imageUrl ||
        null;

      const updatedVariant = {
        ...variant,
        imageUrl: nextPrimaryUrl,
        images: updatedImages,
      };

      setSelectedVariantForImages({ product, variant: updatedVariant });
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== product.id) return p;
          return {
            ...p,
            primaryImage: p.variants[0]?.id === variant.id ? nextPrimaryUrl : p.primaryImage,
            variants: p.variants.map((v) => (v.id === variant.id ? updatedVariant : v)),
          };
        })
      );
      toast.success('Đã xóa hình ảnh thành công!');
    } catch (err) {
      const errorMsg = err?.response?.data?.message || 'Không thể xóa hình ảnh trên máy chủ';
      toast.error(errorMsg);
    }
  };

  const handleUpdateImageOrder = async (image, input) => {
    if (!selectedVariantForImages) return;
    const { product, variant } = selectedVariantForImages;
    const orderNum = input.valueAsNumber;
    if (orderNum === image.displayOrder) return;
    if (!Number.isInteger(orderNum) || orderNum < 0) {
      input.value = image.displayOrder;
      toast.warning('Thứ tự ảnh phải là số nguyên không âm.');
      return;
    }

    try {
      const savedImage = requireSavedRecord(await productApi.adminUpdateImage(image.id, { displayOrder: orderNum }), image.id);
      toast.success(`Đã cập nhật thứ tự hiển thị #${orderNum} trong CSDL!`);

      const updatedImages = variant.images.map((img) =>
        img.id === image.id ? { ...img, ...savedImage } : img
      ).sort((a, b) => a.displayOrder - b.displayOrder);

      const updatedVariant = {
        ...variant,
        images: updatedImages,
      };

      setSelectedVariantForImages({ product, variant: updatedVariant });

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== product.id) return p;
          return {
            ...p,
            variants: p.variants.map((v) => (v.id === variant.id ? updatedVariant : v)),
          };
        })
      );
    } catch (err) {
      input.value = image.displayOrder;
      const errorMsg = err?.response?.data?.message || 'Không thể cập nhật thứ tự ảnh trên máy chủ';
      toast.error(errorMsg);
    }
  };

  return (
    <div className="flex flex-col w-full pb-16 font-body text-on-background animate-fadeIn">
      {/* ========================================================= */}
      {/* 0. HEADER CONTEXT & TITLE                                 */}
      {/* ========================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pt-2 pb-8 border-b border-outline-variant/30">
        <div>
          <h1 className="text-3xl lg:text-4xl font-headline font-bold text-on-surface tracking-tight">
            Quản Lý Sản Phẩm
          </h1>
          <p className="max-w-2xl text-xs md:text-sm text-on-surface-variant font-body mt-1 leading-relaxed">
            Quản lý danh mục tác phẩm, chuẩn hóa bộ ảnh 4 góc chụp, chi tiết vi sai, video 360° và số lượng tồn kho từng biến thể SKU.
          </p>
        </div>

        {/* Nút Thao Tác Header Chuẩn Hóa */}
        <div className="flex items-center gap-3 shrink-0">
          <Link to={ROUTES.ADMIN.ATTRIBUTES}>
            <AdminButton
              variant="secondary"
              icon="tune"
              title="Quản lý giá trị thuộc tính sản phẩm"
            >
              Quản Lý Thuộc Tính
            </AdminButton>
          </Link>
          <AdminButton
            icon="add"
            onClick={openCreateProductModal}
            title="Thêm sản phẩm mới"
          >
            Thêm Mới Sản Phẩm
          </AdminButton>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. BẢNG MASTER DATA TABLE TÁC PHẨM (ĐỒNG BỘ 100% QUY CHUẨN)*/}
      {/* ========================================================= */}
      <div className="w-full bg-surface-container-lowest rounded-lg border border-outline-variant/30 shadow-xs overflow-hidden mt-8">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left text-xs font-body">
            <thead className="bg-surface-container-low text-on-surface-variant font-label uppercase tracking-wider text-[11px] border-b border-outline-variant/30 select-none">
              <tr>
                <th className="py-3.5 px-3 font-semibold w-12 text-center">STT</th>
                <th className="py-3.5 px-4 font-semibold min-w-[260px]">Tác Phẩm &amp; Mã</th>
                <th className="py-3.5 px-4 font-semibold min-w-[130px]">Danh Mục</th>
                <th className="py-3.5 px-4 font-semibold">Khoảng Giá</th>
                <th className="py-3.5 px-4 font-semibold text-center">SKU / Tồn Kho</th>
                <th className="py-3.5 px-4 font-semibold text-center">Mở Bán</th>
                <th className="py-3.5 px-5 font-semibold text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20 font-body">
              {isRefreshing ? (
                <TableSkeletonRows rows={itemsPerPage} cols={7} hasThumbnail />
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-on-surface-variant">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <span className="material-symbols-outlined text-4xl text-outline">
                        search_off
                      </span>
                      <h3 className="font-headline text-base font-bold text-on-surface">
                        Không tìm thấy tác phẩm phù hợp
                      </h3>
                      <p className="text-xs text-on-surface-variant max-w-md">
                        Vui lòng điều chỉnh lại từ khóa tìm kiếm hoặc bộ lọc danh mục phía trên.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                products.map((product, index) => {
                  const isExpanded = expandedProducts.includes(product.id);
                  const variantPrices = (product.variants || []).map((v) => v.price);
                  const minPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : 0;
                  const maxPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : 0;
                  const totalStock = (product.variants || []).reduce(
                    (sum, v) => sum + (v.stockQuantity || 0),
                    0
                  );

                  return (
                    <React.Fragment key={product.id}>
                      {/* Dòng chính sản phẩm cha */}
                      <tr className="hover:bg-surface-container-low/40 transition-colors group">
                        {/* Cột 1: STT */}
                        <td className="py-4 px-3 text-center font-label text-on-surface-variant font-medium text-xs">
                          {String((currentPage - 1) * itemsPerPage + index + 1).padStart(2, '0')}
                        </td>

                        {/* Tác phẩm & Mã */}
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-3">
                            <CatalogThumbnail
                              src={product.primaryImage}
                              alt={product.name}
                              className="w-12 h-12 rounded-md object-cover border border-outline-variant/40 shadow-xs shrink-0"
                            />
                            <div className="flex flex-col min-w-0">
                              <span
                                onClick={() => handleOpenProductDetail(product)}
                                className="font-sans text-sm font-semibold text-on-surface group-hover:text-primary transition-colors block cursor-pointer truncate max-w-[240px]"
                              >
                                {product.name}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-on-surface-variant">
                                <span className="font-mono bg-surface-container px-1.5 py-0.2 rounded text-[10px]">
                                  <span title={product.id}>#{product.id.slice(-6)}</span>
                                </span>
                                {product.isReturnable && (
                                  <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1 rounded font-medium">
                                    Đổi trả
                                  </span>
                                )}
                                {product.has3D && (
                                  <span className="text-[10px] text-indigo-700 bg-indigo-50 px-1 rounded font-medium">
                                    3D / AR
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Danh mục */}
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-surface-container text-on-surface-variant">
                            {product.categoryName}
                          </span>
                        </td>

                        {/* Khoảng giá */}
                        <td className="py-4 px-4 whitespace-nowrap font-medium text-on-surface">
                          {minPrice === maxPrice
                            ? formatCurrency(minPrice)
                            : `${formatCurrency(minPrice)} - ${formatCurrency(maxPrice)}`}
                        </td>

                        {/* SKU / Tồn kho */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center">
                            <span className="font-semibold text-on-surface">
                              {totalStock} cái
                            </span>
                            <span className="text-[10px] text-on-surface-variant">
                            <button type="button" onClick={() => toggleExpand(product.id)} className="mt-0.5 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer" title={isExpanded ? 'Thu gọn danh sách biến thể' : 'Mở danh sách biến thể'}><span>{product.variants?.length || 0} SKU</span><span className="material-symbols-outlined text-[12px]">{isExpanded ? 'expand_less' : 'expand_more'}</span></button>
                            </span>
                          </div>
                        </td>

                        {/* Toggle switch Mở bán */}
                        <td className="py-4 px-4 text-center whitespace-nowrap">
                          <label
                            className="inline-flex items-center justify-center gap-1.5 cursor-pointer select-none"
                            title={product.isActive ? 'Đang mở bán (Click để tạm dừng)' : 'Đã tạm dừng (Click để mở bán)'}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(product.isActive)}
                              onChange={() => toggleProductActive(product)}
                              className="sr-only peer"
                            />
                            <div className="relative w-9 h-5 bg-stone-300 rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all after:shadow-sm peer-checked:after:translate-x-4"></div>
                            <span className={`text-[11px] font-semibold min-w-[24px] text-left ${product.isActive ? 'text-primary' : 'text-stone-400'}`}>
                              {product.isActive ? 'Bán' : 'Ẩn'}
                            </span>
                          </label>
                        </td>

                        {/* Thao tác (Thứ tự: Xem chi tiết -> Sửa -> Xem biến thể) */}
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* 1. Xem chi tiết */}
                            <button
                              type="button"
                              onClick={() => handleOpenProductDetail(product)}
                              className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer"
                              title="Xem chi tiết tác phẩm"
                            >
                              <span className="material-symbols-outlined text-[17px]">visibility</span>
                            </button>

                            {/* 2. Sửa */}
                            <button
                              type="button"
                              onClick={() => openEditProductModal(product)}
                              className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer"
                              title="Chỉnh sửa tác phẩm"
                            >
                              <span className="material-symbols-outlined text-[17px]">edit</span>
                            </button>

                            {/* 3. Xem biến thể */}
                            <button
                              type="button"
                              onClick={() => toggleExpand(product.id)}
                              className={`w-8 h-8 rounded-lg transition-colors inline-flex items-center justify-center cursor-pointer ${
                                isExpanded
                                  ? 'bg-primary/10 text-primary font-bold'
                                  : 'hover:bg-surface-container text-on-surface-variant hover:text-primary'
                              }`}
                              title={isExpanded ? 'Thu gọn danh sách biến thể SKU' : 'Xem danh sách biến thể SKU'}
                            >
                              <span className="material-symbols-outlined text-[17px]">
                                {isExpanded ? 'expand_less' : 'expand_more'}
                              </span>
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Dòng mở rộng hiển thị các biến thể SKU con */}
                      {isExpanded && (
                        <tr className="bg-surface-container-low/20 border-b border-outline-variant/30">
                          <td colSpan={7} className="p-4 pl-12 pr-6">
                            <div className="rounded-md border border-outline-variant/30 overflow-hidden bg-surface-container-lowest shadow-2xs">
                              <div className="px-4 py-2.5 bg-surface-container-low/60 flex items-center justify-between border-b border-outline-variant/20">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-secondary font-label">
                                    Chi tiết biến thể SKU ({product.variants?.length || 0})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openCreateVariantDrawer(product)}
                                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer font-label"
                                >
                                  <span className="material-symbols-outlined text-[15px]">add_circle</span>
                                  <span>Thêm biến thể</span>
                                </button>
                              </div>

                              <div className="overflow-x-auto w-full">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-surface-container-low/40 text-on-surface-variant font-label uppercase text-[10px] tracking-wider border-b border-outline-variant/20">
                                    <tr>
                                      <th className="py-2.5 px-3 font-semibold">Tên Biến Thể</th>
                                      <th className="py-2.5 px-3 font-semibold">ID biến thể</th>
                                      <th className="py-2.5 px-3 font-semibold">Thuộc Tính</th>
                                      <th className="py-2.5 px-3 font-semibold text-right">Đơn Giá</th>
                                      <th className="py-2.5 px-3 font-semibold text-center">Tồn Kho</th>
                                      <th className="py-2.5 px-3 font-semibold text-right">Thao Tác</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-outline-variant/15 font-body">
                                    {product.variants?.map((variant) => (
                                      <tr
                                        key={variant.id}
                                        className="hover:bg-surface-container-low/30 transition-colors"
                                      >
                                        <td className="py-2.5 px-3">
                                          <div className="flex items-center gap-2.5">
                                            <CatalogThumbnail
                                              src={variant.imageUrl}
                                              alt={variant.variantName}
                                              className="w-8 h-8 rounded-lg object-cover border border-outline-variant/40 shrink-0"
                                            />
                                            <span className="font-medium text-on-surface">
                                              {variant.variantName}
                                            </span>
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 font-mono text-[11px] text-on-surface-variant">
                                          <span title={variant.id}>#{variant.id.slice(-6)}</span>
                                        </td>
                                        <td className="py-2.5 px-3 text-[11px] text-on-surface-variant">
                                          {Array.isArray(variant.attributes) && variant.attributes.length > 0 ? (
                                            <div className="flex flex-wrap gap-1 max-w-[260px]">
                                              {variant.attributes.flatMap((grp) =>
                                                (grp.values || []).map((val) => (
                                                  <span
                                                    key={`${grp.typeCode}-${val.id}`}
                                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                                      val.isActive === false
                                                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                                                        : 'bg-surface-container-low border-outline-variant/40 text-on-surface'
                                                    }`}
                                                  >
                                                    {val.displayName}
                                                  </span>
                                                ))
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-on-surface-variant/60 italic">—</span>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-medium text-on-surface">
                                          {formatCurrency(variant.price)}
                                        </td>
                                        <td className="py-2.5 px-3 text-center">
                                          {variant.stockQuantity <= 0 ? (
                                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-error-container text-on-error-container">
                                              Cạn kho
                                            </span>
                                          ) : (
                                            <span className="font-semibold text-on-surface text-xs">
                                              {variant.stockQuantity} cái
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                          <div className="flex items-center justify-end gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => handleOpenVariantDetail(product, variant)}
                                              className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer"
                                              title="Xem chi tiết biến thể"
                                            >
                                              <span className="material-symbols-outlined text-[17px]">visibility</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => openVariantImagesModal(product, variant)} className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer" title="Quản lý ảnh biến thể"><span className="material-symbols-outlined text-[17px]">photo_library</span></button>
                                            <button
                                              type="button"
                                              onClick={() => openEditVariantDrawer(product, variant)}
                                              className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer"
                                              title="Chỉnh sửa biến thể"
                                            >
                                              <span className="material-symbols-outlined text-[17px]">edit</span>
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Chân Bảng: Phân Trang Chuẩn Master Data Table */}
        <div className="px-5 py-3.5 bg-surface-container-lowest border-t border-outline-variant/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
          <div className="shrink-0 whitespace-nowrap text-on-surface-variant">
            Hiển thị{' '}
            <strong className="text-on-surface font-semibold">
              {products.length === 0
                ? 0
                : `${((currentPage - 1) * itemsPerPage + 1).toLocaleString('vi-VN')} - ${Math.min(
                    currentPage * itemsPerPage,
                    totalProducts
                  ).toLocaleString('vi-VN')}`}
            </strong>{' '}
            trên <strong className="text-on-surface font-semibold">{totalProducts.toLocaleString('vi-VN')}</strong>{' '}
            tác phẩm gốm sứ nghệ thuật Hữu Nhật
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                setCurrentPage((p) => Math.max(1, p - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container transition-colors text-on-surface disabled:opacity-40 disabled:cursor-not-allowed border border-outline-variant/30 cursor-pointer"
              title="Trang trước"
            >
              <span className="material-symbols-outlined text-[16px]">chevron_left</span>
            </button>

            {paginationPages.map((pageNum, idx) =>
              pageNum === '...' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="w-8 h-8 flex items-center justify-center text-xs text-on-surface-variant font-medium select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => {
                    setCurrentPage(pageNum);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                    pageNum === currentPage
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'bg-surface-container-low hover:bg-surface-container text-on-surface border border-outline-variant/30'
                  }`}
                >
                  {pageNum}
                </button>
              )
            )}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => {
                setCurrentPage((p) => Math.min(totalPages, p + 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container transition-colors text-on-surface disabled:opacity-40 disabled:cursor-not-allowed border border-outline-variant/30 cursor-pointer"
              title="Trang tiếp theo"
            >
              <span className="material-symbols-outlined text-[16px]">chevron_right</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL 1: FORM THÊM / SỬA SẢN PHẨM (OVERLAY MODAL)         */}
      {/* ========================================================= */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-surface-container-lowest w-full max-w-2xl rounded-xl border border-outline-variant/30 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header Form */}
            <div className="px-6 py-4 bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  {editingProduct ? 'Chỉnh Sửa Tác Phẩm Gốm' : 'Khai Hỏa Tác Phẩm Mới'}
                </h3>
                <p className="text-xs text-on-surface-variant font-body">
                  {editingProduct ? editingProduct.code : 'Khởi tạo mã tác phẩm gốc vào cơ sở dữ liệu'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Body Form */}
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Tên sản phẩm */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Tên Tác Phẩm Gốm Sứ Nghệ Thuật *
                </label>
                <input
                  type="text"
                  required
                  value={productFormName}
                  onChange={(e) => setProductFormName(e.target.value)}
                  placeholder="Ví dụ: Bộ Ấm Trà Mộc Men Tro Củi"
                  className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-sm text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:border-primary font-medium transition-colors"
                />
              </div>

              {/* Danh mục */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Danh Mục Tác Phẩm *
                </label>
                <select
                  value={productFormCategory}
                  onChange={(e) => setProductFormCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-xs text-on-surface focus:outline-none focus:border-primary font-medium cursor-pointer"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mô tả */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Mô Tả Triết Lý Chế Tác
                </label>
                <textarea
                  rows={3}
                  value={productFormDesc}
                  onChange={(e) => setProductFormDesc(e.target.value)}
                  placeholder="Nung nhiệt độ cao 1300°C bằng củi tự nhiên, phù sa sông Thu Bồn..."
                  className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-xs text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:border-primary transition-colors resize-none"
                />
              </div>

              {/* Nếu là tạo mới, cấu hình biến thể đầu tiên */}
              {!editingProduct && (
                <div className="p-4 rounded-md bg-surface-container-low/50 border border-outline-variant/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary font-label">
                      Biến Thể Quy Cách Ban Đầu (Khởi Tạo)
                    </span>
                    <span className="text-[10px] text-secondary font-mono">Prisma InitialVariant</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Giá Bán (VNĐ)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={productFormInitialPrice}
                        onChange={(e) => setProductFormInitialPrice(e.target.value)}
                        className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/60 rounded-md text-xs font-mono font-semibold focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Tồn Kho Ban Đầu
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={productFormInitialStock}
                        onChange={(e) => setProductFormInitialStock(e.target.value)}
                        className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/60 rounded-md text-xs font-mono font-semibold focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                  <ImagePickerField
                    id="product-form-image-picker"
                    label="Ảnh Đại Diện Tác Phẩm (Chọn từ thiết bị / thư mục)"
                    value={productFormImage}
                    onChange={setProductFormImage}
                    helpText="Ảnh sẽ làm đại diện chính của mẻ tác phẩm gốm sứ nghệ thuật."
                  />
                  <AttributeSelectorSection
                    title="Thuộc tính biến thể ban đầu"
                    subtitle="Các thuộc tính cấp biến thể (VARIANT) cho phiên bản đầu tiên"
                    types={variantAttrTypes}
                    selectionMap={productInitialVariantAttrSelection}
                    onChange={setProductInitialVariantAttrSelection}
                    isLoading={isLoadingAttrTypes}
                    error={attrTypesError}
                    onRetry={loadAttributeTypes}
                    compact
                  />
                </div>
              )}

              {/* Thuộc tính sản phẩm (scope PRODUCT) */}
              <AttributeSelectorSection
                title="Thuộc tính sản phẩm"
                subtitle="Chỉ hiển thị các nhóm thuộc tính cấp PRODUCT từ hệ thống"
                types={productAttrTypes}
                selectionMap={productAttrSelection}
                onChange={setProductAttrSelection}
                existingAttributes={editingProduct?.attributes || []}
                isLoading={isLoadingAttrTypes}
                error={attrTypesError}
                onRetry={loadAttributeTypes}
              />

              {/* Kích hoạt bán */}
              {editingProduct && <div className="p-3.5 rounded-md bg-surface-container-low/50 border border-outline-variant/40 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-on-surface font-label">
                    Mở bán ngay trên Storefront
                  </span>
                  <p className="text-[11px] text-secondary">
                    Cho phép khách hàng thưởng lãm và đặt mua ngay tại xưởng
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={productFormActive}
                    onChange={(e) => setProductFormActive(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-surface peer-checked:bg-primary after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface after:rounded-full after:h-4 after:w-4 after:transition-all"></div>
                </label>
              </div>}

              {/* Chính sách đổi trả hàng */}
              <div className="p-3.5 rounded-md bg-surface-container-low/50 border border-outline-variant/40 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-on-surface font-label">
                    Hỗ trợ Đổi Trả Tác Phẩm
                  </span>
                  <p className="text-[11px] text-secondary font-body">
                    Cho phép khách hàng yêu cầu đổi trả hoặc thẩm định lại mẻ gốm
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={productFormIsReturnable}
                    onChange={(e) => setProductFormIsReturnable(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-surface peer-checked:bg-primary after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-surface after:rounded-full after:h-4 after:w-4 after:transition-all"></div>
                </label>
              </div>

              {/* Mô hình 3D & WebAR */}
              <div className="p-4 rounded-md bg-surface-container-low/40 border border-outline-variant/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-label">
                    Mô hình 3D &amp; WebAR (Tùy chọn)
                  </span>
                  <span className="text-[10px] text-secondary font-body">
                    Để trống nếu tác phẩm chưa có model 3D
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1 font-label">
                      Link file .GLB (Web 3D / Android &amp; iOS AR)
                    </label>
                    <input
                      type="url"
                      value={productFormGlbUrl}
                      onChange={(e) => setProductFormGlbUrl(e.target.value)}
                      placeholder="https://.../model.glb"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none text-xs text-on-surface font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1 font-label">
                      Rộng (cm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={productFormWidthCm}
                      onChange={(e) => setProductFormWidthCm(e.target.value)}
                      placeholder="VD: 18"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 focus:border-primary outline-none text-xs text-on-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1 font-label">
                      Cao (cm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={productFormHeightCm}
                      onChange={(e) => setProductFormHeightCm(e.target.value)}
                      placeholder="VD: 30.5"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 focus:border-primary outline-none text-xs text-on-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1 font-label">
                      Sâu (cm)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={productFormDepthCm}
                      onChange={(e) => setProductFormDepthCm(e.target.value)}
                      placeholder="VD: 18"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 focus:border-primary outline-none text-xs text-on-surface"
                    />
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/30">
                <button
                  type="button"
                  disabled={isSavingProduct}
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 text-on-surface-variant hover:bg-surface-container text-xs font-semibold font-label cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="px-5 py-2 rounded-md bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold font-label shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSavingProduct ? 'Đang lưu...' : editingProduct ? 'Lưu' : 'Tạo mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: FORM THÊM / SỬA BIẾN THỂ (ĐỒNG BỘ VỚI MODAL 1)   */}
      {/* ========================================================= */}
      {isVariantDrawerOpen && parentProductForVariant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-surface-container-lowest w-full max-w-2xl rounded-xl shadow-2xl border border-outline-variant/30 overflow-hidden">
            {/* Header Modal */}
            <div className="px-6 py-4 bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div className="min-w-0">
                <h3 className="font-headline font-bold text-lg text-on-surface truncate">
                  {editingVariant ? 'Chỉnh Sửa Biến Thể' : 'Thêm Biến Thể Mới'}
                </h3>
                <p className="text-xs text-on-surface-variant font-body truncate">
                  {parentProductForVariant.name}
                  {editingVariant && <span className="font-mono" title={editingVariant.id}> • #{editingVariant.id.slice(-6)}</span>}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingStock}
                onClick={() => setIsVariantDrawerOpen(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0 ml-3"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Body Form */}
            <form onSubmit={handleSaveVariant} id="variantDrawerForm" className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* Tên biến thể */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Tên Biến Thể Quy Cách *
                </label>
                <input
                  type="text"
                  required
                  value={variantNameInput}
                  onChange={(e) => setVariantNameInput(e.target.value)}
                  placeholder="Ví dụ: Men tro củi • Size M"
                  className="w-full px-3.5 py-2.5 rounded-md bg-surface-container-low border border-outline-variant/40 focus:border-primary focus:ring-1 focus:ring-primary/20 outline-none text-sm text-on-surface font-medium transition-colors"
                />
              </div>

                  {/* Giá & Tồn kho Grid */}
                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-on-surface mb-1.5 font-body">
                        Đơn giá bán (VNĐ) *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={variantPriceInput}
                        onChange={(e) => setVariantPriceInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-sm text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:border-primary font-body font-semibold transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-on-surface mb-1.5 font-body">
                        Tồn kho khả dụng
                      </label>
                      <input
                        type="number"
                        min={editingVariant ? undefined : 0}
                        step={editingVariant ? 'any' : 1}
                        max={editingVariant ? undefined : 2_147_483_647}
                        disabled={Boolean(editingVariant && (!variantInventory || isSavingStock))}
                        value={variantStockInput}
                        onChange={(e) => setVariantStockInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (editingVariant && e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveVariantStock();
                          }
                        }}
                        className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-sm text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:border-primary font-body font-semibold transition-colors"
                      />
                      {editingVariant && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                          {variantInventory ? (
                            <button
                              type="button"
                              disabled={isSavingStock || isSavingVariant || Number(variantStockInput) === variantInventory.quantity}
                              onClick={handleSaveVariantStock}
                              className="rounded-md border border-outline-variant px-3 py-1.5 font-medium text-primary disabled:opacity-50"
                            >
                              {isSavingStock ? 'Đang lưu tồn…' : 'Lưu tồn kho'}
                            </button>
                          ) : stockReadError ? (
                            <>
                              <span role="status" className="text-error">{stockReadError}</span>
                              <button
                                type="button"
                                onClick={() => { setStockReadError(''); setStockReload(value => value + 1); }}
                                className="font-medium text-primary"
                              >
                                Tải lại tồn kho
                              </button>
                            </>
                          ) : (
                            <span role="status" className="text-on-surface-variant">Đang tải tồn kho…</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Hình ảnh biến thể */}
                  {!editingVariant ? (
                    <ImagePickerField
                      id="variant-initial-image-picker"
                      label="Ảnh Ban Đầu Biến Thể (Tùy chọn)"
                      value={variantImageInput}
                      onChange={setVariantImageInput}
                      helpText="Ảnh đại diện ban đầu lưu cùng biến thể mới. Sau khi tạo có thể thêm nhiều ảnh trong Album Ảnh Biến Thể."
                    />
                  ) : (
                    <div className="p-3.5 rounded-md bg-surface-container-low/60 border border-outline-variant/40 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-on-surface font-label">
                          Album Ảnh Biến Thể ({editingVariant.images?.length || 0} ảnh)
                        </span>
                        <p className="text-[11px] text-on-surface-variant font-body">
                          Thêm ảnh, đổi ảnh đại diện chính và sắp xếp thứ tự hiển thị trực tiếp với CSDL.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const prod = parentProductForVariant;
                          const vari = editingVariant;
                          setIsVariantDrawerOpen(false);
                          openVariantImagesModal(prod, vari);
                        }}
                        className="px-3 py-1.5 rounded-md bg-surface-container-lowest border border-outline-variant/50 hover:border-primary text-xs font-semibold text-primary inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">photo_library</span>
                        <span>Quản lý ảnh</span>
                      </button>
                    </div>
                  )}

                  {/* Thuộc tính biến thể (scope VARIANT) */}
                  <AttributeSelectorSection
                    title="Thuộc tính biến thể"
                    subtitle="Chỉ hiển thị các nhóm thuộc tính cấp VARIANT từ hệ thống"
                    types={variantAttrTypes}
                    selectionMap={variantAttrSelection}
                    onChange={setVariantAttrSelection}
                    existingAttributes={editingVariant?.attributes || []}
                    isLoading={isLoadingAttrTypes}
                    error={attrTypesError}
                    onRetry={loadAttributeTypes}
                  />

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/30">
                <button
                  type="button"
                  disabled={isSavingVariant || isSavingStock}
                  onClick={() => setIsVariantDrawerOpen(false)}
                  className="px-4 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 text-on-surface-variant hover:bg-surface-container text-xs font-semibold font-label cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingVariant || isSavingStock}
                  className="px-5 py-2 rounded-md bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold font-label shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSavingVariant ? 'Đang lưu...' : editingVariant ? 'Lưu thông tin biến thể' : 'Tạo mới'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 3: BỘ SƯU TẬP ẢNH BIẾN THỂ (VARIANT IMAGES MODAL)     */}
      {/* Kết nối: productApi.adminCreateImage & adminUpdateImage   */}
      {/* ========================================================= */}
      {isImagesModalOpen && selectedVariantForImages && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn">
          <div
            className="fixed inset-0"
            onClick={() => !isSubmittingImage && setIsImagesModalOpen(false)}
          />

          <div className="relative bg-surface-container-lowest max-w-2xl w-full rounded-lg shadow-2xl p-6 lg:p-7 z-10 border border-outline-variant/50 space-y-6 max-h-[90vh] overflow-y-auto animate-scaleUp">
            {/* Header */}
            <div className="flex items-start justify-between pb-4 border-b border-outline-variant/30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-primary flex items-center justify-center text-on-primary font-headline text-lg font-bold shadow-sm">
                  <span className="material-symbols-outlined text-[18px]">photo_library</span>
                </div>
                <div>
                  <h3 className="text-lg font-headline font-bold text-on-surface">
                    Bộ Sưu Tập Ảnh Biến Thể (Variant Images)
                  </h3>
                  <p className="text-xs text-on-surface-variant font-body">
                    Tác phẩm:{' '}
                    <strong className="text-on-surface font-semibold">
                      {selectedVariantForImages.product.name}
                    </strong>{' '}
                    • {selectedVariantForImages.variant.variantName} (
                    <span className="font-mono text-primary font-semibold" title={selectedVariantForImages.variant.id}>#{selectedVariantForImages.variant.id.slice(-6)}</span>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsImagesModalOpen(false)}
                className="text-secondary hover:text-on-surface p-1 rounded-md cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Section 1: Danh sách ảnh hiện tại */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-secondary font-label">
                  Danh sách ảnh trong biến thể ({selectedVariantForImages.variant.images?.length || 0})
                </span>
                <span className="text-[11px] text-on-surface-variant font-body">
                  Click vào ngôi sao để đổi ảnh đại diện chính (isPrimary)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {selectedVariantForImages.variant.images?.map((img, idx) => (
                  <div
                    key={img.id || idx}
                    className={`relative p-2.5 rounded-md border transition-all flex flex-col justify-between ${
                      img.isPrimary
                        ? 'bg-primary/5 border-primary shadow-xs'
                        : 'bg-surface-container-low/50 border-outline-variant/40 hover:border-outline-variant'
                    }`}
                  >
                    <div className="aspect-square w-full rounded-md overflow-hidden bg-surface-variant relative mb-2 border border-outline-variant/30">
                      <img
                        src={img.imageUrl}
                        alt="Ảnh biến thể"
                        className="w-full h-full object-cover"
                      />
                      {img.isPrimary && (
                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-primary text-on-primary text-[10px] font-bold shadow-xs font-label">
                          ★ Ảnh chính
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-outline-variant/20">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-secondary font-mono">Thứ tự:</span>
                        <input
                          type="number"
                          min={0}
                          defaultValue={img.displayOrder ?? idx}
                          onBlur={(e) => handleUpdateImageOrder(img, e.currentTarget)}
                          className="w-10 px-1 py-0.5 text-center text-[11px] font-mono bg-surface-container-lowest border border-outline-variant/40 rounded"
                          title="Sửa thứ tự hiển thị (displayOrder)"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        {!img.isPrimary && (
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryImage(img)}
                            className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-0.5 font-label cursor-pointer"
                            title="Đặt làm ảnh chính (isPrimary = true)"
                          >
                            <span className="material-symbols-outlined text-[14px]">star</span>
                            <span>Đặt chính</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteImage(img)}
                          className="text-[11px] font-semibold text-error hover:underline flex items-center gap-0.5 font-label cursor-pointer"
                          title="Xóa ảnh khỏi biến thể"
                        >
                          <span className="material-symbols-outlined text-[14px]">delete</span>
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section 2: Form Thêm Ảnh Mới (POST /variants/:variantId/images) */}
            <div className="p-4 rounded-md bg-surface-container-low/70 border border-outline-variant/40 space-y-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[18px]">add_photo_alternate</span>
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-label">
                  Thêm ảnh mới vào biến thể (POST /products/variants/:id/images)
                </span>
              </div>

              <form onSubmit={handleCreateVariantImage} className="space-y-3">
                <ImagePickerField
                  id="album-new-image-picker"
                  label="Chọn ảnh thêm vào album biến thể (Từ thiết bị / thư mục máy tính)"
                  value={newImageUrl}
                  onChange={setNewImageUrl}
                  required
                  helpText="Chọn hoặc kéo thả ảnh chụp góc khác, chi tiết men nứt hỏa biến từ máy tính của bạn."
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-on-surface font-medium">
                      <input
                        type="checkbox"
                        checked={newImageIsPrimary}
                        onChange={(e) => setNewImageIsPrimary(e.target.checked)}
                        className="w-4 h-4 rounded text-primary focus:ring-0 focus:ring-offset-0 bg-surface-container-lowest"
                      />
                      <span>Đặt làm ảnh chính ngay</span>
                    </label>

                    <div className="flex items-center gap-1.5 text-xs text-secondary font-body">
                      <span>Thứ tự:</span>
                      <input
                        type="number"
                        min={0}
                        value={newImageOrder}
                        onChange={(e) => setNewImageOrder(e.target.value)}
                        className="w-14 px-2 py-1 text-xs bg-surface-container-lowest border border-outline-variant/40 rounded-md text-center font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingImage}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold rounded-md shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    <span>{isSubmittingImage ? 'Đang lưu...' : 'Thêm Vào Album'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end pt-3 border-t border-outline-variant/30">
              <button
                type="button"
                onClick={() => setIsImagesModalOpen(false)}
                className="px-5 py-2 rounded-md bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface border border-outline-variant/40 transition-colors cursor-pointer"
              >
                Đóng Album Ảnh
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 4: XEM CHI TIẾT TÁC PHẨM (CENTERED MODAL)           */}
      {/* ========================================================= */}
      {isProductDetailDrawerOpen && selectedProductForDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={handleCloseProductDetail}
        >
          <div
            className="bg-surface-container-lowest w-full max-w-2xl rounded-xl shadow-2xl border border-outline-variant/30 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 bg-surface-container border-b border-outline-variant/30 flex items-center justify-between shrink-0">
              <div>
                <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-primary">
                  Chi Tiết Tác Phẩm #{selectedProductForDetail.code || selectedProductForDetail.id.slice(-6).toUpperCase()}
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface mt-0.5">
                  {selectedProductForDetail.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseProductDetail}
                className="w-8 h-8 rounded-md hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1">
                {/* Ảnh đại diện & Thông tin nhanh */}
                <div className="flex gap-4 items-start p-4 bg-surface-container-low rounded-lg border border-outline-variant/40">
                  <CatalogThumbnail
                    src={selectedProductForDetail.primaryImage}
                    alt={selectedProductForDetail.name}
                    className="w-24 h-24 rounded-md object-cover border border-outline-variant/40 shadow-xs shrink-0"
                  />
                  <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-primary/10 text-primary">
                        {selectedProductForDetail.categoryName}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${selectedProductForDetail.isActive ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300' : 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300'}`}>
                        {selectedProductForDetail.isActive ? 'Đang mở bán' : 'Tạm dừng bán'}
                      </span>
                      {selectedProductForDetail.isReturnable && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">
                          Được đổi trả
                        </span>
                      )}
                      {selectedProductForDetail.has3D && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700">
                          Có 3D / AR
                        </span>
                      )}
                    </div>
                    <div className="text-on-surface-variant">
                      <span className="font-medium">ID tác phẩm:</span> <span className="font-mono">{selectedProductForDetail.id}</span>
                    </div>
                    <div className="text-on-surface-variant">
                      <span className="font-medium">Tổng biến thể:</span> {selectedProductForDetail.variants?.length || 0} SKU
                    </div>
                    {(selectedProductForDetail.widthCm || selectedProductForDetail.heightCm || selectedProductForDetail.depthCm) && (
                      <div className="text-on-surface-variant">
                        <span className="font-medium">Kích thước AR:</span>{' '}
                        {selectedProductForDetail.widthCm || '—'} × {selectedProductForDetail.heightCm || '—'} × {selectedProductForDetail.depthCm || '—'} cm
                      </div>
                    )}
                  </div>
                </div>

                {/* Mô tả tác phẩm */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label mb-2">
                    Mô Tả &amp; Đặc Tính Nghệ Thuật
                  </h4>
                  <div className="p-4 bg-surface-container-lowest rounded-md border border-outline-variant/40 text-xs text-on-surface-variant leading-relaxed">
                    {selectedProductForDetail.description || 'Chưa có thông tin mô tả chi tiết cho tác phẩm gốm sứ nghệ thuật này.'}
                  </div>
                </div>

                {/* Thuộc tính ngữ nghĩa của sản phẩm */}
                {Array.isArray(selectedProductForDetail.attributes) &&
                  selectedProductForDetail.attributes.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label mb-2">
                        Thuộc Tính Sản Phẩm
                      </h4>
                      <div className="p-3.5 bg-surface-container-lowest rounded-md border border-outline-variant/40 space-y-2 text-xs">
                        {selectedProductForDetail.attributes.map((group) => (
                          <div key={group.typeCode} className="flex items-start gap-2 flex-wrap">
                            <span className="font-semibold text-on-surface min-w-[130px]">
                              {group.displayName}:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(group.values || []).map((val) => (
                                <span
                                  key={val.id}
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                    val.isActive === false
                                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                                      : 'bg-surface-container-low border-outline-variant/50 text-on-surface'
                                  }`}
                                >
                                  {val.displayName}
                                  {val.isActive === false ? ' (Ngừng dùng)' : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Mô hình 3D & WebAR */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label mb-2">
                    Mô Hình 3D &amp; WebAR
                  </h4>
                  {selectedProductForDetail.glbUrl ? (
                    <div className="p-4 bg-surface-container-lowest rounded-md border border-outline-variant/40 space-y-3">
                      <div className="w-full h-[260px] rounded-lg bg-surface-container-low border border-outline-variant/30 overflow-hidden">
                        <model-viewer
                          src={selectedProductForDetail.glbUrl}
                          ar-placement="floor"
                          camera-controls
                          auto-rotate
                          shadow-intensity="1"
                          style={{ width: '100%', height: '260px' }}
                        />
                      </div>
                      <div className="space-y-1.5 text-[11px] text-on-surface-variant">
                        <div className="flex items-start gap-2">
                          <span className="font-semibold text-on-surface shrink-0">GLB:</span>
                          <a
                            href={selectedProductForDetail.glbUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-primary hover:underline break-all"
                          >
                            {selectedProductForDetail.glbUrl}
                          </a>
                        </div>
                        <div className="flex items-center gap-4 pt-1">
                          {(selectedProductForDetail.widthCm || selectedProductForDetail.heightCm || selectedProductForDetail.depthCm) && (
                            <span>
                              <strong className="text-on-surface">Kích thước:</strong>{' '}
                              {selectedProductForDetail.widthCm || '—'} × {selectedProductForDetail.heightCm || '—'} × {selectedProductForDetail.depthCm || '—'} cm
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-surface-container-lowest rounded-md border border-outline-variant/40 text-xs text-on-surface-variant flex items-center justify-between">
                      <span>Tác phẩm này chưa được gắn mô hình 3D (.glb).</span>
                      <button
                        type="button"
                        onClick={() => {
                          const prod = selectedProductForDetail;
                          handleCloseProductDetail();
                          openEditProductModal(prod);
                        }}
                        className="text-primary font-semibold hover:underline cursor-pointer shrink-0 ml-3"
                      >
                        Thêm ngay
                      </button>
                    </div>
                  )}
                </div>

                {/* Danh sách biến thể SKU */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label">
                      Danh Sách Quy Cách &amp; Dòng Men ({selectedProductForDetail.variants?.length || 0})
                    </h4>
                  </div>
                  <div className="space-y-2">
                    {(selectedProductForDetail.variants || []).map((v) => (
                      <div key={v.id} className="p-3 bg-surface-container-low rounded-md border border-outline-variant/40 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3">
                          <CatalogThumbnail
                            src={v.imageUrl}
                            alt={v.variantName}
                            className="w-10 h-10 rounded-md object-cover border border-outline-variant/40 shrink-0"
                          />
                          <div>
                            <div className="font-semibold text-on-surface">{v.variantName}</div>
                            <div className="text-[11px] text-on-surface-variant">
                              ID: <span className="font-mono" title={v.id}>#{v.id.slice(-6)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-primary font-mono">{formatCurrency(v.price)}</div>
                          <div className="text-[11px] text-on-surface-variant">Tồn kho: {v.stockQuantity}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-surface-container border-t border-outline-variant/30 flex items-center justify-between shrink-0">
              <a
                href={`/products/${selectedProductForDetail.id}`}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-md bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface border border-outline-variant/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                <span>Xem trên Storefront</span>
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const prod = selectedProductForDetail;
                    handleCloseProductDetail();
                    openEditProductModal(prod);
                  }}
                  className="px-4 py-2 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-2xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">edit</span>
                  <span>Chỉnh Sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseProductDetail}
                  className="px-4 py-2 rounded-md bg-surface-container-high hover:bg-surface-container text-xs font-semibold text-on-surface transition-colors cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 5: XEM CHI TIẾT BIẾN THỂ SKU (CENTERED MODAL)       */}
      {/* ========================================================= */}
      {isVariantDetailDrawerOpen && selectedVariantForDetail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn"
          onClick={handleCloseVariantDetail}
        >
          <div
            className="bg-surface-container-lowest w-full max-w-2xl rounded-xl shadow-2xl border border-outline-variant/30 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 bg-surface-container border-b border-outline-variant/30 flex items-center justify-between shrink-0">
              <div>
                <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-primary">
                  Chi Tiết Biến Thể #{selectedVariantForDetail.variant.id.slice(-6)}
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface mt-0.5">
                  {selectedVariantForDetail.variant.variantName}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseVariantDetail}
                className="w-8 h-8 rounded-md hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1">
                {/* Thông tin tóm tắt biến thể */}
                <div className="flex gap-4 items-start p-4 bg-surface-container-low rounded-lg border border-outline-variant/40">
                  <CatalogThumbnail
                    src={selectedVariantForDetail.variant.imageUrl}
                    alt={selectedVariantForDetail.variant.variantName}
                    className="w-24 h-24 rounded-md object-cover border border-outline-variant/40 shadow-xs shrink-0"
                  />
                  <div className="space-y-1.5 min-w-0 flex-1 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-primary/10 text-primary">
                        {selectedVariantForDetail.product.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          selectedVariantForDetail.variant.stockQuantity > 0
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {selectedVariantForDetail.variant.stockQuantity > 0
                          ? `Còn ${selectedVariantForDetail.variant.stockQuantity} cái`
                          : 'Cạn kho'}
                      </span>
                    </div>
                    <div className="text-on-surface-variant">
                      <span className="font-medium">ID biến thể:</span>{' '}
                      <span className="font-mono">{selectedVariantForDetail.variant.id}</span>
                    </div>
                    <div className="text-on-surface-variant">
                      <span className="font-medium">Đơn giá:</span>{' '}
                      <span className="font-bold text-primary font-mono text-sm">
                        {formatCurrency(selectedVariantForDetail.variant.price)}
                      </span>
                    </div>
                    <div className="text-on-surface-variant">
                      <span className="font-medium">Số ảnh hiện có:</span> {selectedVariantForDetail.variant.images?.length || 0} ảnh
                    </div>
                  </div>
                </div>

                {/* Bộ ảnh & video biến thể (Đồng bộ 3 tab với form Chỉnh sửa) */}
                {Array.isArray(selectedVariantForDetail.variant.attributes) &&
                  selectedVariantForDetail.variant.attributes.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label mb-2">
                        Thuộc Tính Biến Thể
                      </h4>
                      <div className="p-3.5 bg-surface-container-lowest rounded-md border border-outline-variant/40 space-y-2 text-xs">
                        {selectedVariantForDetail.variant.attributes.map((group) => (
                          <div key={group.typeCode} className="flex items-start gap-2 flex-wrap">
                            <span className="font-semibold text-on-surface min-w-[130px]">
                              {group.displayName}:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(group.values || []).map((val) => (
                                <span
                                  key={val.id}
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                    val.isActive === false
                                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                                      : 'bg-surface-container-low border-outline-variant/50 text-on-surface'
                                  }`}
                                >
                                  {val.displayName}
                                  {val.isActive === false ? ' (Ngừng dùng)' : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-secondary font-label">
                      Album Ảnh Biến Thể ({selectedVariantForDetail.variant.images?.length || 0})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const { product, variant } = selectedVariantForDetail;
                        handleCloseVariantDetail();
                        openVariantImagesModal(product, variant);
                      }}
                      className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">photo_library</span>
                      <span>Quản lý ảnh</span>
                    </button>
                  </div>
                  {Array.isArray(selectedVariantForDetail.variant.images) &&
                  selectedVariantForDetail.variant.images.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {[...selectedVariantForDetail.variant.images]
                        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
                        .map((img, idx) => (
                          <div
                            key={img.id || idx}
                            className={`p-2 rounded-md border ${
                              img.isPrimary
                                ? 'bg-primary/5 border-primary'
                                : 'bg-surface-container-low/50 border-outline-variant/40'
                            }`}
                          >
                            <div className="aspect-square rounded overflow-hidden bg-surface-variant relative">
                              <img
                                src={img.imageUrl}
                                alt={`Ảnh biến thể ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              {img.isPrimary && (
                                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-primary text-on-primary text-[10px] font-bold">
                                  ★ Ảnh chính
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-on-surface-variant mt-1.5">
                              Thứ tự: #{img.displayOrder ?? idx}
                            </div>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-md bg-surface-container-low/40 border border-outline-variant/40 text-xs text-on-surface-variant italic">
                      Biến thể này chưa có ảnh nào trong CSDL.
                    </div>
                  )}
                </div>
              </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-surface-container border-t border-outline-variant/30 flex items-center justify-between shrink-0">
              <a
                href={`/products/${selectedVariantForDetail.product.id}`}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-md bg-surface-container-lowest hover:bg-surface-container text-xs font-semibold text-on-surface border border-outline-variant/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                <span>Xem trên Storefront</span>
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const { product, variant } = selectedVariantForDetail;
                    handleCloseVariantDetail();
                    openEditVariantDrawer(product, variant);
                  }}
                  className="px-4 py-2 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-2xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">edit</span>
                  <span>Chỉnh Sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseVariantDetail}
                  className="px-4 py-2 rounded-md bg-surface-container-high hover:bg-surface-container text-xs font-semibold text-on-surface transition-colors cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminProductsPage;
