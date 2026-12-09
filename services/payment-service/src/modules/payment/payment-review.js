const PENDING = 'PENDING_CONFIRMATION';
const TERMINAL_NONPAYMENT = new Set(['FAILED', 'CANCELED', 'EXPIRED']);
const reviewAttemptSelect = { status: true, providerResponseCode: true, providerTransactionStatus: true };

function isConfirmedNonpayment(attempt) {
  return (
    TERMINAL_NONPAYMENT.has(attempt.status) &&
    attempt.providerTransactionStatus === '02' &&
    attempt.providerResponseCode !== '07'
  );
}

function requiresReview(order, attempts, now = new Date()) {
  if (order.paymentMethod !== 'VNPAY') return false;
  const expiresAt = order.paymentExpiresAt ? new Date(order.paymentExpiresAt) : null;
  const succeeded = attempts.filter((attempt) => attempt.status === 'SUCCEEDED').length;
  const risky = attempts.some(
    (attempt) =>
      attempt.status === PENDING &&
      (attempt.providerResponseCode === '07' ||
        ['04', '05', '06', '07', '09'].includes(attempt.providerTransactionStatus))
  );
  const expiredUnresolved =
    order.paymentStatus === 'UNPAID' &&
    ['PENDING', 'PROCESSING'].includes(order.orderStatus) &&
    expiresAt &&
    expiresAt <= now &&
    attempts.length > 0;
  const canceledUnresolved =
    order.orderStatus === 'CANCELED' && attempts.some((attempt) => !isConfirmedNonpayment(attempt));
  const multiplePending = attempts.filter((attempt) => attempt.status === PENDING).length > 1;
  return Boolean(
    order.paymentRequiresReview ||
      order.requiresReview ||
      risky ||
      multiplePending ||
      expiredUnresolved ||
      canceledUnresolved ||
      succeeded > 1 ||
      (succeeded > 0 && order.paymentStatus !== 'PAID')
  );
}

module.exports = { PENDING, TERMINAL_NONPAYMENT, reviewAttemptSelect, requiresReview, isConfirmedNonpayment };
