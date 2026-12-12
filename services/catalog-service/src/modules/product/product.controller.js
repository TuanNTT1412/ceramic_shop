const productService = require('./product.service')
const cloudinaryClient = require('../../clients/cloudinary.client')

const createProduct = async (req, res, next) => {
    try {
        const product = await productService.createProduct(req.body)
        res.status(201).json({ success: true, data: product })
    } catch (err) {
        next(err)
    }
}

const updateProduct = async (req, res, next) => {
    try {
        const product = await productService.updateProduct(req.params.id, req.body)
        res.json({ success: true, data: product })
    } catch (err) {
        next(err)
    }
}

const createVariant = async (req, res, next) => {
    try {
        const variant = await productService.createVariant(req.params.id, req.body)
        res.status(201).json({ success: true, data: variant })
    } catch (err) {
        next(err)
    }
}

const updateVariant = async (req, res, next) => {
    try {
        const variant = await productService.updateVariant(req.params.variantId, req.body)
        res.json({ success: true, data: variant })
    } catch (err) {
        next(err)
    }
}

const createVariantImage = async (req, res, next) => {
    try {
        const image = await productService.createVariantImage(req.params.variantId, req.body)
        res.status(201).json({ success: true, data: image })
    } catch (err) {
        next(err)
    }
}

const updateVariantImage = async (req, res, next) => {
    try {
        const image = await productService.updateVariantImage(req.params.imageId, req.body)
        res.json({ success: true, data: image })
    } catch (err) {
        next(err)
    }
}

const deleteVariantImage = async (req, res, next) => {
    try {
        const result = await productService.deleteVariantImage(req.params.imageId)
        res.json({ success: true, data: result })
    } catch (err) {
        next(err)
    }
}

const uploadProductImage = async (req, res, next) => {
    try {
        if (!req.file?.buffer) {
            return res.status(400).json({ success: false, message: 'Vui lòng chọn tệp hình ảnh để tải lên' })
        }
        const uploaded = await cloudinaryClient.uploadProductImage(req.file.buffer)
        return res.status(201).json({ success: true, data: uploaded })
    } catch (err) {
        return next(err)
    }
}

const getProducts = async (req, res, next) => {
    try {
        const result = await productService.getProducts(req.query)
        res.json({ success: true, data: result })
    } catch (err) {
        next(err)
    }
}

const getProductDetail = async (req, res, next) => {
    try {
        const product = await productService.getProductDetail(req.params.id)
        res.json({ success: true, data: product })
    } catch (err) {
        next(err)
    }
}

const getProductsForAdmin = async (req, res, next) => {
    try {
        if (req.query.newsletter === 'true' && req.user.role !== 'ADMIN') {
            return res.status(403).json({ success: false, message: 'Chỉ quản trị viên được chọn sản phẩm Newsletter.' })
        }
        const result = await productService.getProductsForAdmin(req.query)
        res.json({ success: true, data: result })
    } catch (err) {
        next(err)
    }
}

module.exports = {
    createProduct,
    updateProduct,
    createVariant,
    updateVariant,
    createVariantImage,
    updateVariantImage,
    deleteVariantImage,
    uploadProductImage,
    getProducts,
    getProductDetail,
    getProductsForAdmin,
    async getVariantDetail(req, res, next) {
        try {
            const variant = await productService.getVariantDetail(req.params.variantId)
            res.json({ success: true, data: variant })
        } catch (err) {
            next(err)
        }
    }
}

