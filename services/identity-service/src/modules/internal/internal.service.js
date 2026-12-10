const jwt = require('jsonwebtoken');
const prisma = require('../../config/db');

const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatar: true,
  isActive: true,
  emailVerified: true,
  createdAt: true,
};

async function verifyAccessToken(token) {
  if (!token || typeof token !== 'string') {
    const err = new Error('Thiếu access token');
    err.status = 401;
    throw err;
  }
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
  } catch {
    const err = new Error('Token không hợp lệ hoặc đã hết hạn');
    err.status = 401;
    throw err;
  }
  if (typeof payload?.userId !== 'string' || typeof payload.role !== 'string') {
    const err = new Error('Phiên đăng nhập không hợp lệ');
    err.status = 401;
    throw err;
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      emailVerified: true,
      sessionVersion: true,
    },
  });
  if (!user?.isActive || !user.emailVerified || user.sessionVersion !== (payload.version ?? 0)) {
    const err = new Error('Phiên đăng nhập không còn hiệu lực');
    err.status = 401;
    throw err;
  }
  return {
    valid: true,
    user: {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      version: user.sessionVersion,
    },
  };
}

async function getUserById(userId) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: PUBLIC_USER_SELECT,
  });
}

async function getUsersByIds(ids) {
  const uniqueIds = [...new Set((ids || []).filter((x) => typeof x === 'string' && x.trim()))].slice(0, 200);
  if (uniqueIds.length === 0) return [];
  return prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: PUBLIC_USER_SELECT,
  });
}

async function getUserAddressById(userId, addressId) {
  return prisma.userAddress.findFirst({
    where: { id: addressId, userId },
  });
}

async function getUserStats() {
  const rows = await prisma.user.groupBy({ by: ['role', 'isActive'], _count: { _all: true } });
  const stats = { totalUsers: 0, totalCustomers: 0, totalStaff: 0, activeCustomers: 0, lockedCount: 0 };
  for (const row of rows) {
    const count = row._count._all;
    stats.totalUsers += count;
    if (!row.isActive) stats.lockedCount += count;
    if (row.role === 'CUSTOMER') {
      stats.totalCustomers += count;
      if (row.isActive) stats.activeCustomers += count;
    } else {
      stats.totalStaff += count;
    }
  }
  return stats;
}

module.exports = {
  getUserStats,
  verifyAccessToken,
  getUserById,
  getUsersByIds,
  getUserAddressById,
};
