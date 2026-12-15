const prisma = require("../../config/db")
const { randomUUID } = require('node:crypto')
const { prepareAssignments, applyAssignments, selectAssignments, withAttributes } = require('../attribute/attribute.service')
const { allocateProductVersion, recordProductChange } = require('./product-outbox')
const { queueInitialStock, withStock } = require('./catalog-inventory')
const { serviceRequest } = require('../../clients/service-client')
const cloudinaryClient = require('../../clients/cloudinary.client')
const { findNewsletterProducts, newsletterMonth } = require('./newsletter-products')

const variantInclude = { images: true, attributeAssignments: selectAssignments() }
const productInclude = {
    category: { select: { id: true, name: true } },
    variants: { include: variantInclude },
    attributeAssignments: selectAssignments()
}

const withModelAvailability = product => ({ ...product, has3D: Boolean(product.glbUrl) })

function getWebArBaseUrl() {
    try {
        const url = new URL(process.env.WEBAR_BASE_URL?.trim())
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null
    } catch {
        return null
    }
}

function notFound(message) {
    return Object.assign(new Error(message), { status: 404 })
}

async function requireCategory(tx, id) {
    if (!await tx.category.findUnique({ where: { id }, select: { id: true } })) {
        throw notFound('Danh mục không tồn tại')
    }
}

async function requireProduct(tx, id) {
    const product = await tx.product.findUnique({ where: { id } })
    if (!product) throw notFound('Không tìm thấy sản phẩm')
    return product
}

function variantData({ variantName, price, initialImage }, primaryDefault = false) {
    return {
        variantName, price,
        ...(initialImage ? { images: { create: {
            ...initialImage,
            isPrimary: initialImage.isPrimary ?? primaryDefault,
            displayOrder: initialImage.displayOrder ?? 0
        } } } : {})
    }
}

const createProduct = async ({ attributes, initialVariant, ...data }) => prisma.$transaction(async tx => {
    await requireCategory(tx, data.categoryId)
    const productGroups = await prepareAssignments(tx, 'PRODUCT', attributes, { creating: true })
    const variantGroups = await prepareAssignments(tx, 'VARIANT', initialVariant.attributes, { creating: true })
    const productId = randomUUID()
    const variantId = randomUUID()
    const version = await allocateProductVersion(tx, productId)
    await tx.product.create({
        data: {
            ...data, id: productId,
            aiProductCode: data.aiProductCode || null,
            variants: { create: { ...variantData(initialVariant, true), id: variantId } }
        }
    })
    await applyAssignments(tx, 'PRODUCT', productId, productGroups)
    await applyAssignments(tx, 'VARIANT', variantId, variantGroups)
    await queueInitialStock(tx, variantId, initialVariant.stockQuantity)
    await recordProductChange(tx, productId, version)
    const created = await tx.product.findUniqueOrThrow({
        where: { id: productId },
        include: { attributeAssignments: selectAssignments(), variants: { include: variantInclude } }
    })
    return withModelAvailability(withAttributes(created))
})

const updateProduct = async (id, { attributes, ...data }) => prisma.$transaction(async tx => {
    const groups = await prepareAssignments(tx, 'PRODUCT', attributes)
    const version = await allocateProductVersion(tx, id)
    const current = await requireProduct(tx, id)
    if (data.categoryId) await requireCategory(tx, data.categoryId)
    const attributesChanged = await applyAssignments(tx, 'PRODUCT', id, groups)
    const updated = await tx.product.update({ where: { id }, data, include: productInclude })
    if (attributesChanged || Object.keys(data).some(key => current[key] !== updated[key])) {
        await recordProductChange(tx, id, version)
    }
    return withModelAvailability(withAttributes(updated))
})

const createVariant = async (productId, data) => prisma.$transaction(async tx => {
    const groups = await prepareAssignments(tx, 'VARIANT', data.attributes, { creating: true })
    const version = await allocateProductVersion(tx, productId)
    await requireProduct(tx, productId)
    const { id } = await tx.productVariant.create({ data: { ...variantData(data), productId } })
    await applyAssignments(tx, 'VARIANT', id, groups)
    await queueInitialStock(tx, id, data.stockQuantity ?? 0)
    await recordProductChange(tx, productId, version)
    return withAttributes(await tx.productVariant.findUniqueOrThrow({ where: { id }, include: variantInclude }))
})

const updateVariant = async (variantId, { attributes, ...data }) => prisma.$transaction(async tx => {
    const current = await tx.productVariant.findUnique({ where: { id: variantId } })
    if (!current) throw notFound('Không tìm thấy phân loại sản phẩm')
    const groups = await prepareAssignments(tx, 'VARIANT', attributes)
    const version = groups.length || data.variantName !== undefined
        ? await allocateProductVersion(tx, current.productId) : null
    const before = version === null ? current : await tx.productVariant.findUniqueOrThrow({ where: { id: variantId } })
    const attributesChanged = await applyAssignments(tx, 'VARIANT', variantId, groups)
    const updated = await tx.productVariant.update({ where: { id: variantId }, data, include: variantInclude })
    if (attributesChanged || (data.variantName !== undefined && before.variantName !== updated.variantName)) {
        await recordProductChange(tx, current.productId, version)
    }
    return withAttributes(updated)
})

// 5.Thêm mới ảnh cho phân loại sản phẩm
const createVariantImage = async (variantId, data) => {
    const variant = await prisma.productVariant.findUnique({ where: { id: variantId } })
    if (!variant) {
        const error = new Error('Không tìm thấy phân loại sản phẩm')
        error.status = 404
        throw error
    }

    // Nếu ảnh mới là ảnh chính, cập nhật các ảnh khác cùng variant này về false
    if (data.isPrimary) {
        await prisma.variantImage.updateMany({
            where: { variantId },
            data: { isPrimary: false }
        })
    }

    const newImage = await prisma.variantImage.create({
        data: {
            variantId,
            imageUrl: data.imageUrl,
            isPrimary: data.isPrimary ?? false,
            displayOrder: data.displayOrder ?? 0
        }
    })

    return newImage
}

// 6.Thay thế ảnh cho phân loại
const updateVariantImage = async (imageId, data) => {
    const existing = await prisma.variantImage.findUnique({ where: { id: imageId } })
    if (!existing) {
        const error = new Error('Không tìm thấy hình ảnh')
        error.status = 404
        throw error
    }

    // Nếu cập nhật thành ảnh chính, chuyển các ảnh khác cùng variant về false
    if (data.isPrimary) {
        await prisma.variantImage.updateMany({
            where: { variantId: existing.variantId },
            data: { isPrimary: false }
        })
    }

    const updated = await prisma.variantImage.update({
        where: { id: imageId },
        data
    })

    return updated
}

// 6b. Xóa ảnh của phân loại (tự đôn ảnh kế tiếp làm ảnh chính & dọn Cloudinary nếu là ảnh upload)
const deleteVariantImage = async (imageId) => {
    const existing = await prisma.variantImage.findUnique({ where: { id: imageId } })
    if (!existing) {
        const error = new Error('Không tìm thấy hình ảnh')
        error.status = 404
        throw error
    }

    const promotedImage = await prisma.$transaction(async (tx) => {
        await tx.variantImage.delete({ where: { id: imageId } })
        if (!existing.isPrimary) return null

        const nextPrimary = await tx.variantImage.findFirst({
            where: { variantId: existing.variantId },
            orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }]
        })
        if (!nextPrimary) return null

        return tx.variantImage.update({
            where: { id: nextPrimary.id },
            data: { isPrimary: true }
        })
    })

    await cloudinaryClient.deleteImageByUrl(existing.imageUrl)

    return {
        deletedImageId: existing.id,
        variantId: existing.variantId,
        promotedImage
    }
}

// 7.Dành cho khách hàng: Chỉ xem sản phẩm đang kinh doanh
const getProducts = async (query) => {
    const { search, categoryId } = query
    const page = Math.max(1, parseInt(query.page, 10) || 1)
    const limit = Math.max(1, parseInt(query.limit, 10) || 10)
    const skip = (page - 1) * limit

    const where = {
        isActive: true
    }

    // Tìm kiếm theo tên hoặc mã sản phẩm 
    if (search && search.trim() !== '') {
        where.OR = [
            { name: { contains: search.trim(), mode: 'insensitive' } },
            { id: { equals: search.trim() } }
        ]
    }

    // Lọc theo danh mục
    if (categoryId && categoryId.trim() !== '') {
        where.categoryId = categoryId.trim()
    }

    const sort = query.sort === 'sold_desc' ? 'sold_desc' : 'newest'
    const orderUrl = process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006'
    const productIncludeForList = {
        category: {
            select: { id: true, name: true }
        },
        variants: {
            include: {
                images: {
                    where: { isPrimary: true },
                    take: 1
                }
            }
        }
    }

    if (sort === 'sold_desc') {
        const candidates = await prisma.product.findMany({
            where,
            select: { id: true, createdAt: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
        })
        const total = candidates.length
        const soldRes = total > 0
            ? await serviceRequest(orderUrl, '/internal/products/sold-batch', {
                method: 'POST',
                body: { productIds: candidates.map((c) => c.id) }
            }).catch(() => null)
            : null
        const soldMap = soldRes?.soldByProductId || {}
        const sortedIds = [...candidates]
            .sort((a, b) => (soldMap[b.id] || 0) - (soldMap[a.id] || 0))
            .slice(skip, skip + limit)
            .map((c) => c.id)

        const rawPage = sortedIds.length > 0
            ? await prisma.product.findMany({
                where: { id: { in: sortedIds } },
                include: productIncludeForList
            })
            : []
        const byId = new Map(rawPage.map((p) => [p.id, p]))
        const orderedProducts = sortedIds.map((id) => byId.get(id)).filter(Boolean)
        const stockedProducts = await withStock(orderedProducts)

        return {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            products: stockedProducts
                .map(withModelAvailability)
                .map((p) => ({ ...p, soldCount: soldMap[p.id] ?? 0 }))
        }
    }

    const [total, products] = await Promise.all([
        prisma.product.count({ where }),
        prisma.product.findMany({
            where,
            skip,
            take: limit,
            include: productIncludeForList,
            orderBy: { createdAt: 'desc' }
        })
    ])

    const productIds = products.map((p) => p.id)
    const [stockedProducts, soldRes] = await Promise.all([
        withStock(products),
        productIds.length > 0
            ? serviceRequest(orderUrl, '/internal/products/sold-batch', {
                method: 'POST',
                body: { productIds }
            }).catch(() => null)
            : null
    ])
    const soldMap = soldRes?.soldByProductId || {}

    return {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        products: stockedProducts
            .map(withModelAvailability)
            .map((p) => ({ ...p, soldCount: soldMap[p.id] ?? 0 }))
    }
}

const getProductDetail = async (productId) => {
    const product = await prisma.product.findFirst({
        where: { 
            id: productId,
            isActive: true
         },

         select: {
            id: true,
            name: true,
            description: true,
            isReturnable: true,
            aiProductCode: true,
            glbUrl: true,
            widthCm: true,
            heightCm: true,
            depthCm: true,
            attributeAssignments: selectAssignments(true),
            category: {
                select: { id: true, name: true }
            },
            variants: {
                select: {
                    id: true,
                    variantName: true,
                    price: true,
                    attributeAssignments: selectAssignments(true),
                    images: {
                        select: {
                            id: true,
                            imageUrl: true,
                            isPrimary: true,
                        },
                        orderBy: { displayOrder: 'asc' }
                    }
                }
            }
        }
    }); 

    if (!product) {
        const error = new Error('Không tìm thấy sản phẩm hoặc sản phẩm không còn kinh doanh')
        error.status = 404
        throw error;
    }

    const orderUrl = process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5006'
    const reviewUrl = process.env.CATALOG_REVIEW_SERVICE_URL
    const [[withAvailability], sold, reviews] = await Promise.all([
        withStock([product]),
        serviceRequest(orderUrl, '/internal/products/' + encodeURIComponent(productId) + '/sold').catch(() => null),
        reviewUrl ? serviceRequest(reviewUrl, '/internal/reviews/products/' + encodeURIComponent(productId) + '/stats')
            .catch(() => null) : null,
    ])

    return {
        ...withModelAvailability(withAttributes(withAvailability)),
        aiProductCode: product.aiProductCode || null,
        webarUrl: getWebArBaseUrl(),
        arPlacement: 'floor',
        dimensions: (product.widthCm && product.heightCm)
            ? {
                width: product.widthCm,
                height: product.heightCm,
                depth: product.depthCm || product.widthCm,
            }
            : null,
        reviewsCount: reviews?.reviewsCount ?? null,
        rating: reviews?.rating ?? null,
        soldCount: sold?.soldCount ?? null
    };
};
const getVariantDetail = async (variantId) => {
    const variant = await prisma.productVariant.findFirst({
        where: { id: variantId, product: { isActive: true } },
        include: {
            images: { orderBy: { displayOrder: 'asc' } },
            attributeAssignments: selectAssignments(true)
        }
    })
    if (!variant) throw notFound('Không tìm thấy phân loại sản phẩm đang kinh doanh')
    const [{ variants }] = await withStock([{ variants: [withAttributes(variant)] }])
    return variants[0]
}
// 8.Dành cho admin và staff: Xem tất cả sản phẩm 
const getProductsForAdmin = async (query) => {
    const { search, categoryId, isActive } = query
    const page = Math.max(1, parseInt(query.page, 10) || 1)
    const limit = Math.max(1, parseInt(query.limit, 10) || 10)
    const skip = (page - 1) * limit

    const where = {}

    // Tìm kiếm theo tên hoặc mã sản phẩm 
    if (search && search.trim() !== '') {
        const keyword = search.trim()
        where.OR = [
            { name: { contains: keyword, mode: 'insensitive' } },
            { id: { contains: keyword, mode: 'insensitive' } },
            { variants: { some: { OR: [
                { variantName: { contains: keyword, mode: 'insensitive' } },
                { id: { contains: keyword, mode: 'insensitive' } },
            ] } } },
        ]
    }

    // Lọc theo danh mục
    if (categoryId && categoryId.trim() !== '') {
        where.categoryId = categoryId.trim()
    }

    // Admin có thể chọn lọc theo trạng thái hoặc bỏ trống để xem tất cả
    if (isActive !== undefined && isActive !== '') {
        where.isActive = isActive === 'true' || isActive === true
    }

    if (query.newsletter === 'true') {
        const products = await findNewsletterProducts(where, newsletterMonth())
        return { page, limit, total: products.length, totalPages: Math.ceil(products.length / limit),
            products: products.slice(skip, skip + limit) }
    }

    const [total, products] = await Promise.all([
        prisma.product.count({ where }),
        prisma.product.findMany({
            where,
            skip,
            take: limit,
            include: {
                attributeAssignments: selectAssignments(),
                category: {
                    select: { id: true, name: true }
                },
                variants: {
                    include: {
                        attributeAssignments: selectAssignments(),
                        images: {
                            orderBy: { displayOrder: 'asc' }
                        }
                    }
                }
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
        })
    ])

    return {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        products: (await withStock(products.map(withAttributes))).map(withModelAvailability)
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
    getProducts,
    getProductDetail,
    getVariantDetail,
    getProductsForAdmin
}
