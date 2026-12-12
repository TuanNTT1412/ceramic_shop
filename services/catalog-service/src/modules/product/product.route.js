const express = require('express')
const multer = require('multer')
const productController = require('./product.controller')
const validate = require('../../middlewares/validate.middleware')
const productValidation = require('./product.validation')
const { authenticate, authorize } = require('../../middlewares/auth.middleware')

const router = express.Router()

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
            const err = new Error('Chỉ hỗ trợ tệp hình ảnh JPG, PNG, WEBP hoặc GIF')
            err.status = 400
            return cb(err)
        }
        return cb(null, true)
    }
})

const handleSingleImageUpload = (req, res, next) => {
    imageUpload.single('file')(req, res, (err) => {
        if (!err) return next()
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ success: false, message: 'Dung lượng ảnh tối đa là 5MB' })
        }
        return res.status(err.status || 400).json({
            success: false,
            message: err.message || 'Tệp hình ảnh không hợp lệ'
        })
    })
}

// ==========================================
// NHÓM: DÀNH CHO ADMIN & STAFF
// ==========================================
const adminAuth = [authenticate, authorize('STAFF', 'ADMIN')]

// ==========================================
// 1. PUBLIC ROUTES (DÀNH CHO KHÁCH HÀNG & TẤT CẢ MỌI NGƯỜI)
// ==========================================
// Khách hàng chỉ xem sản phẩm đang kinh doanh
router.get('/', productController.getProducts)
// ==========================================
// 2. PROTECTED ROUTES (DÀNH CHO ADMIN & STAFF)
// ==========================================
// Admin & Staff xem toàn bộ sản phẩm (kèm bộ lọc trạng thái ẩn/hiện)
router.get('/admin', adminAuth, productController.getProductsForAdmin)

// Admin & Staff tải ảnh trực tiếp lên Cloudinary
router.post(
    '/admin/upload-image',
    adminAuth,
    handleSingleImageUpload,
    productController.uploadProductImage
)

router.get('/variants/:variantId', productController.getVariantDetail)
router.get('/:id', productController.getProductDetail)

router.post(
    '/',
    adminAuth,
    validate(productValidation.createProductSchema),
    productController.createProduct
)

router.patch(
    '/:id',
    adminAuth,
    validate(productValidation.updateProductSchema),
    productController.updateProduct
)

router.post(
    '/:id/variants',
    adminAuth,
    validate(productValidation.createVariantSchema),
    productController.createVariant
)

router.patch(
    '/variants/:variantId',
    adminAuth,
    validate(productValidation.updateVariantSchema),
    productController.updateVariant
)

router.post(
    '/variants/:variantId/images',
    adminAuth,
    validate(productValidation.createImageSchema),
    productController.createVariantImage
)

router.patch(
    '/images/:imageId',
    adminAuth,
    validate(productValidation.updateImageSchema),
    productController.updateVariantImage
)

router.delete(
    '/images/:imageId',
    adminAuth,
    productController.deleteVariantImage
)

module.exports = router
