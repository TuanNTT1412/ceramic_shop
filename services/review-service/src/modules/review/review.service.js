const prisma = require('../../config/db');
const logger = require('../../config/logger');
const { getOrderDetail, getAuthors } = require('../../clients/review-dependencies');

const reviewError = (status, message) => Object.assign(new Error(message), { status });
const missingReview = () => reviewError(404, 'Không tìm thấy đánh giá');

function publicReview({ classification, ...review }) {
  return review;
}

async function withAuthors(reviews) {
  const ids = [...new Set(reviews.map(review => review.userId))];
  const authors = await getAuthors(ids).catch(() => {
    logger.warn('Review author lookup unavailable');
    return [];
  });
  const users = new Map(authors.map(({ id, name, avatar }) => [id, { id, name, avatar }]));
  return reviews.map(row => ({
    ...publicReview(row),
    user: users.get(row.userId) || null,
    orderDetail: { classification: row.classification },
  }));
}

async function createMyReview(userId, { orderDetailId, rating, comment, images = [] }) {
  const detail = await getOrderDetail(orderDetailId);
  if (detail.customerId !== userId) throw reviewError(403, 'Bạn không có quyền đánh giá món hàng này');
  if (detail.orderStatus !== 'COMPLETED') {
    throw reviewError(400, 'Bạn chỉ có thể đánh giá sau khi đơn hàng đã hoàn thành');
  }

  let created;
  try {
    created = await prisma.review.create({
      data: { userId, productId: detail.productId, orderDetailId, rating, comment, images,
        classification: detail.classification },
    });
  } catch (error) {
    if (error.code === 'P2002') throw reviewError(409, 'Bạn đã đánh giá món hàng này rồi');
    throw error;
  }
  return (await withAuthors([created]))[0];
}

async function getReviews(productId, query = {}) {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.max(parseInt(query.limit, 10) || 10, 1);
  const skip = (page - 1) * limit;
  const rating = query.rating === undefined ? undefined : Number(query.rating);
  if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw reviewError(400, 'Số sao phải từ 1 đến 5');
  }
  const where = { productId, rating };
  const [reviews, total] = await prisma.$transaction([
    prisma.review.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take: limit }),
    prisma.review.count({ where }),
  ]);
  return {
    reviews: await withAuthors(reviews),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

async function replyReviewForAdmin(id, adminReply) {
  try {
    return publicReview(await prisma.review.update({ where: { id }, data: { adminReply, replyAt: new Date() } }));
  } catch (error) {
    if (error.code === 'P2025') throw missingReview();
    throw error;
  }
}

async function updateMyReview(userId, id, { rating, comment, images }) {
  const existing = await prisma.review.findUnique({ where: { id }, select: { userId: true } });
  if (!existing) throw missingReview();
  if (existing.userId !== userId) throw reviewError(403, 'Bạn không có quyền chỉnh sửa đánh giá này');
  const updated = await prisma.review.update({
    where: { id, userId }, data: { rating, comment, images, updatedAt: new Date() },
  });
  return (await withAuthors([updated]))[0];
}

async function getProductStats(productId) {
  const result = await prisma.review.aggregate({ where: { productId }, _count: { id: true }, _avg: { rating: true } });
  return { reviewsCount: result._count.id, rating: Number((result._avg.rating ?? 0).toFixed(1)) };
}

const getByOrderDetails = async ids => (
  await prisma.review.findMany({ where: { orderDetailId: { in: ids } } })
).map(publicReview);

async function getReviewStats() {
  const [summary, pendingReplyReviews] = await Promise.all([
    prisma.review.aggregate({ _count: { _all: true }, _avg: { rating: true } }),
    prisma.review.count({ where: { OR: [{ adminReply: null }, { adminReply: '' }] } }),
  ]);
  return { totalReviews: summary._count._all, averageRating: summary._avg.rating, pendingReplyReviews };
}

async function getUserReviewCounts(userIds) {
  const rows = await prisma.review.groupBy({
    by: ['userId'],
    where: { userId: { in: userIds } },
    _count: { _all: true },
  });
  return rows.map((row) => ({ userId: row.userId, reviewCount: row._count._all }));
}

module.exports = { createMyReview, getReviews, replyReviewForAdmin, updateMyReview, getProductStats, getByOrderDetails, getReviewStats, getUserReviewCounts };
