const prisma = require('../../config/db')
const { getAdminUserStats } = require('../../clients/admin-user.client')

const getProfileUser = async (userId) => {
    return await prisma.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            avatar: true,
            createdAt: true,
        }
    });
};

const updateProfileUser = async (userId, data) => {
    return await prisma.user.update({
        where: { id: userId },
        data: {
            name: data.name,
            avatar: data.avatar,
        },
        select: { 
            id: true,
            name: true, 
            email: true,
            avatar: true, 
            createdAt: true }
    });
};

const getUserAddresses = async (userId) => {
    return await prisma.userAddress.findMany({
        where: { userId },
        orderBy: [
            { isDefault: 'desc' },
            { createdAt: 'desc' }
        ]
    });
}   

const createUserAddress = async (userId, data) => {
    const count = await prisma.userAddress.count({
        where: { userId }
    });

    const isDefault = count === 0 ? true : data.isDefault || false;

    if (isDefault) {
        await prisma.userAddress.updateMany({
            where: { userId },
            data: { isDefault: false }
        });
    }

    return await prisma.userAddress.create({
        data: {
            userId,
            receiverName: data.receiverName,
            receiverPhone: data.receiverPhone,
            addressDetail: data.addressDetail,
            isDefault
        }
    });
}

const updateUserAddress = async (userId, addressId, data) => {
    const existingAddress = await prisma.userAddress.findFirst({
        where: { id: addressId , userId }
    });

    if (!existingAddress) {
        const error = new Error('Địa chỉ không tồn tại');
        error.status = 404;
        throw error;
    }

    if (data.isDefault) {
        await prisma.userAddress.updateMany({
            where: { userId },
            data: { isDefault: false }
        });
    }

    return await prisma.userAddress.update({
        where: { id: addressId },
        data
    });

};

const deleteUserAddress = async (userId, addressId) => {
    const existingAddress = await prisma.userAddress.findFirst({
        where: { id: addressId, userId }
    });

    if (!existingAddress) {
        const error = new Error('Địa chỉ không tồn tại');
        error.status = 404;
        throw error;
    }

    return await prisma.userAddress.delete({
        where: { id: addressId }
    });
};

const setDefaultUserAddress = async (userId, addressId) => {
    return await updateUserAddress(userId, addressId, { isDefault: true });
}

// ==========================================
// DÀNH CHO ADMIN
// ==========================================

// 1. Tra cứu danh sách người dùng quản trị (Hỗ trợ phân trang, tìm kiếm và thống kê thực tế)
const getUsersForAdmin = async (query = {}) => {
    const { search, role, isActive } = query;

    const hasSearch = search && search.trim() !== "";
    const hasRole = Boolean(role);
    const hasStatus = isActive !== undefined && isActive !== null && isActive !== "";

    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const limit = Math.max(parseInt(query.limit, 10) || 10, 1);
    const skip = (page - 1) * limit;

    const where = {};

    if (hasRole) {
        where.role = role;
    }

    if (hasStatus) {
        where.isActive = isActive === "true" || isActive === true;
    }

    if (hasSearch) {
        const keyword = search.trim();
        where.OR = [
            { name: { contains: keyword, mode: "insensitive" } },
            { email: { contains: keyword, mode: "insensitive" } },
            ...(keyword === "#" ? [] : [{ id: { contains: keyword.replace(/^#/, ""), mode: "insensitive" } }]),
        ];
    }

    const [users, total] = await prisma.$transaction([
        prisma.user.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip,
            take: limit,
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                avatar: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
                addresses: {
                    select: {
                        receiverPhone: true,
                        addressDetail: true,
                        isDefault: true,
                    },
                    orderBy: { isDefault: "desc" },
                    take: 1,
                },
                _count: { select: { addresses: true } },
            },
        }),
        prisma.user.count({ where }),
    ]);

    const { orders, reviews } = await getAdminUserStats(users.map((user) => user.id));
    const formattedUsers = users.map((u) => {
        const primaryAddress = u.addresses?.[0] || null;
        const orderStats = orders.get(u.id);
        const recentOrderRaw = orderStats?.recentOrder;

        let recentOrder = null;
        if (recentOrderRaw) {
            recentOrder = {
                code: `#ORD-${recentOrderRaw.id.slice(-6).toUpperCase()}`,
                status: recentOrderRaw.orderStatus === "COMPLETED" ? "Đã hoàn tất" : recentOrderRaw.orderStatus,
                productName: recentOrderRaw.productName || "Tác phẩm gốm sứ nghệ thuật",
                spec: recentOrderRaw.spec || "Tiêu chuẩn",
                amount: recentOrderRaw.totalAmount,
                image: recentOrderRaw.image || "/images/hero-vase.jpg",
            };
        }

        return {
            id: u.id,
            name: u.name,
            email: u.email,
            phone: primaryAddress?.receiverPhone || null,
            role: u.role,
            avatar: u.avatar,
            isActive: u.isActive,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
            address: primaryAddress?.addressDetail || null,
            accumulatedSpend: orderStats?.accumulatedSpend ?? 0,
            recentOrder,
            _count: {
                addresses: u._count.addresses,
                orders: orderStats?.orderCount ?? 0,
                reviews: reviews.get(u.id) ?? 0,
            },
        };
    });

    return {
        users: formattedUsers,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const adminUserSelect = { id: true, name: true, email: true, role: true, isActive: true, updatedAt: true };

const updateUserStatus = async (adminId, targetUserId, isActive) => {
    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId }, select: adminUserSelect });
    if (!targetUser) {
        throw Object.assign(new Error("Người dùng không tồn tại"), { status: 404 });
    }

    // Ràng buộc 1: Admin không được tự khóa chính mình
    if (adminId === targetUserId && isActive === false) {
        const error = new Error("Bạn không thể tự khóa tài khoản của chính mình");
        error.status = 400;
        throw error;
    }

    // Ràng buộc 2: Không được phép khóa tài khoản Admin khác
    if (targetUser.role === "ADMIN" && isActive === false) {
        const error = new Error("Không được phép khóa tài khoản Quản trị viên (ADMIN)");
        error.status = 400;
        throw error;
    }

    if (targetUser.isActive === isActive) return targetUser;
    try {
        return await prisma.user.update({
            where: { id: targetUserId, role: targetUser.role, isActive: targetUser.isActive, updatedAt: targetUser.updatedAt },
            data: { isActive, sessionVersion: { increment: 1 } },
            select: adminUserSelect,
        });
    } catch (error) {
        if (error.code !== 'P2025') throw error;
        throw Object.assign(new Error("Tài khoản vừa thay đổi. Vui lòng tải lại danh sách."), { status: 409 });
    }
};

module.exports = {
    // Customer
    getProfileUser,
    updateProfileUser,
    getUserAddresses,
    createUserAddress,
    updateUserAddress,
    deleteUserAddress,
    setDefaultUserAddress,
    // Admin
    getUsersForAdmin,
    updateUserStatus,
};
