const prisma = require('../../config/db');
const orderClient = require('../../clients/order.client');
const { PENDING, TERMINAL_NONPAYMENT, reviewAttemptSelect, requiresReview } = require('./payment-review');
const { callbackSchema } = require('./payment.validation');
const {
  paymentError,
  merchantConfig,
  checkoutConfig,
  newReference,
  gatewayAmount,
  canonicalParams,
  verifySignature,
  formatDate,
  parseDate,
  buildCheckoutUrl,
} = require('./vnpay.util');

const notFound = () => paymentError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch hoặc đơn hàng.', '01');
const invalidCallback = () => paymentError(400, 'INVALID_CALLBACK', 'Thông tin trả về từ VNPay không hợp lệ.', '97');
const invalidAmount = () => paymentError(400, 'INVALID_AMOUNT', 'Số tiền VNPay không khớp với đơn hàng.', '04');

function availableOrder(order) {
  return (
    order?.paymentMethod === 'VNPAY' &&
    order.orderStatus === 'PENDING' &&
    order.paymentStatus === 'UNPAID' &&
    Boolean(order.paymentExpiresAt)
  );
}

async function lockOrderPayments(tx, orderId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))`;
}

async function startCheckout(customerId, orderId, ipAddress) {
  const config = checkoutConfig();
  const order = await orderClient.getOrderPaymentContext(orderId);
  if (!order || order.customerId !== customerId) throw notFound();
  if (!availableOrder(order) || order.totalAmount <= 0) {
    throw paymentError(409, 'ORDER_NOT_PAYABLE', 'Đơn hàng không thể thanh toán qua VNPay.');
  }

  const orderExpiresAt = new Date(order.paymentExpiresAt);

  return prisma.$transaction(async (tx) => {
    await lockOrderPayments(tx, orderId);

    // Recheck after waiting for the same lock used by the expiry snapshot.
    const createdAt = new Date();
    if (formatDate(orderExpiresAt) <= formatDate(createdAt)) {
      throw paymentError(409, 'PAYMENT_EXPIRED', 'Đơn hàng đã hết thời hạn thanh toán.');
    }

    const unresolved = await tx.paymentTransaction.findMany({
      where: { orderId, status: { in: [PENDING, 'SUCCEEDED'] } },
    });
    if (unresolved.length > 1 || unresolved.some((attempt) => attempt.status === 'SUCCEEDED')) {
      throw paymentError(409, 'PAYMENT_ALREADY_OPEN', 'Đơn đã có giao dịch cần đối soát trước khi thanh toán lại.');
    }

    const outstanding = unresolved[0];
    const attempt =
      outstanding ??
      (await tx.paymentTransaction.create({
        data: {
          orderId,
          customerId: order.customerId,
          provider: 'VNPAY',
          reference: newReference(),
          amount: order.totalAmount,
          createdAt,
          expiresAt: orderExpiresAt,
        },
      }));

    return {
      created: !outstanding,
      data: {
        reference: attempt.reference,
        status: attempt.status,
        expiresAt: attempt.expiresAt,
        checkoutUrl: attempt.providerTransactionStatus ? null : buildCheckoutUrl(config, attempt, ipAddress),
      },
    };
  });
}

function authenticateCallback(raw) {
  const checked = callbackSchema.safeParse(raw);
  if (!checked.success) throw invalidCallback();
  const params = checked.data;
  const config = merchantConfig();
  if (
    params.vnp_TmnCode !== config.tmnCode ||
    !verifySignature(canonicalParams(params), params.vnp_SecureHash, config.secret)
  ) {
    throw invalidCallback();
  }
  return params;
}

function verifyAmount(attempt, order, amount) {
  if (!amount || BigInt(amount) !== gatewayAmount(attempt.amount) || attempt.amount !== order.totalAmount) {
    throw invalidAmount();
  }
}

function gatewayResult(params) {
  const responseCode = params.vnp_ResponseCode;
  const transactionStatus = params.vnp_TransactionStatus;
  const providerId = params.vnp_TransactionNo;
  const providerTransactionId = providerId && !/^0+$/.test(providerId) ? providerId : null;
  const providerPaidAt = parseDate(params.vnp_PayDate);
  let status = PENDING;
  if (responseCode === '00' && transactionStatus === '00') {
    if (!providerTransactionId || (params.vnp_PayDate && !providerPaidAt)) throw invalidCallback();
    status = 'SUCCEEDED';
  } else if (transactionStatus === '02' && !['00', '07'].includes(responseCode)) {
    status = responseCode === '24' ? 'CANCELED' : responseCode === '11' ? 'EXPIRED' : 'FAILED';
  }
  return {
    status,
    responseCode,
    transactionStatus,
    providerTransactionId,
    providerPaidAt,
    bankCode: params.vnp_BankCode || null,
  };
}

async function describe(tx, attempt, order) {
  const attempts = await tx.paymentTransaction.findMany({
    where: { orderId: order.id },
    select: reviewAttemptSelect,
  });
  return {
    reference: attempt.reference,
    transactionStatus: attempt.status,
    paymentStatus: order.paymentStatus,
    requiresReview: requiresReview(order, attempts),
  };
}

async function settle(params) {
  const match = await prisma.paymentTransaction.findUnique({
    where: { reference: params.vnp_TxnRef },
    select: { id: true, orderId: true },
  });
  if (!match) throw notFound();

  const order = await orderClient.getOrderPaymentContext(match.orderId);
  if (order?.paymentMethod !== 'VNPAY') throw notFound();

  const txOutcome = await prisma.$transaction(async (tx) => {
    await lockOrderPayments(tx, match.orderId);

    const attempt = await tx.paymentTransaction.findUnique({ where: { id: match.id } });
    if (!attempt || attempt.provider !== 'VNPAY') throw notFound();
    verifyAmount(attempt, order, params.vnp_Amount);

    const result = gatewayResult(params);
    if (
      attempt.providerTransactionId &&
      result.providerTransactionId &&
      attempt.providerTransactionId !== result.providerTransactionId
    ) {
      throw paymentError(409, 'GATEWAY_TRANSACTION_CONFLICT', 'Mã giao dịch VNPay không khớp.');
    }

    const sameNonSuccessState =
      (TERMINAL_NONPAYMENT.has(attempt.status) &&
        TERMINAL_NONPAYMENT.has(result.status) &&
        attempt.providerTransactionStatus === result.transactionStatus &&
        attempt.providerResponseCode === result.responseCode) ||
      (attempt.status === PENDING &&
        result.status === PENDING &&
        attempt.providerTransactionStatus === result.transactionStatus &&
        attempt.providerResponseCode === result.responseCode);

    const alreadySyncedSuccess = attempt.status === 'SUCCEEDED' && Boolean(attempt.orderSyncedAt);
    if (alreadySyncedSuccess || sameNonSuccessState) {
      return {
        earlyDuplicate: true,
        needsOrderSync: false,
        description: await describe(tx, attempt, order),
      };
    }

    const updated =
      attempt.status === 'SUCCEEDED'
        ? attempt
        : await tx.paymentTransaction.update({
            where: { id: attempt.id },
            data: {
              status: result.status,
              providerTransactionId: result.providerTransactionId || attempt.providerTransactionId,
              providerResponseCode: result.responseCode,
              providerTransactionStatus: result.transactionStatus,
              bankCode: result.bankCode || attempt.bankCode,
              providerPaidAt: result.providerPaidAt || attempt.providerPaidAt,
            },
          });

    // updatedAt records the first observation of a successful IPN if VNPay omitted vnp_PayDate.
    const paidAt = updated.providerPaidAt ?? updated.updatedAt;
    // Order decides under its row lock whether to accept, replay or flag the capture.
    const needsOrderSync = updated.status === 'SUCCEEDED' && !updated.orderSyncedAt;

    return {
      earlyDuplicate: false,
      needsOrderSync,
      attempt: updated,
      paidAt,
      description: needsOrderSync ? null : await describe(tx, updated, order),
    };
  });

  if (txOutcome.earlyDuplicate) {
    return { duplicate: true, ...txOutcome.description };
  }

  if (!txOutcome.needsOrderSync) {
    return { duplicate: false, ...txOutcome.description };
  }

  // Dong bo sang Order Service:
  // - 2xx: cap nhat orderSyncedAt
  // - 409 (don da huy / qua han ben Order): khong throw '99' de VNPay khong retry vo ich; tra '00' + requiresReview=true
  // - 5xx / timeout: throw paymentError(..., '99') de VNPay retry IPN
  const syncResult = await orderClient.markOrderPaid(order.id, {
    paymentStatus: 'PAID',
    paidAt: txOutcome.paidAt.toISOString(),
    transactionReference: txOutcome.attempt.reference,
    attemptCreatedAt: txOutcome.attempt.createdAt.toISOString(),
    attemptExpiresAt: txOutcome.attempt.expiresAt.toISOString(),
  });

  let syncedAttempt = txOutcome.attempt;
  let effectiveOrder = order;
  if (syncResult.synced) {
    syncedAttempt = await prisma.paymentTransaction.update({
      where: { id: txOutcome.attempt.id },
      data: { orderSyncedAt: new Date() },
    });
    effectiveOrder = syncResult.order || { ...order, paymentStatus: 'PAID', paidAt: txOutcome.paidAt };
  } else if (syncResult.conflict && syncResult.order) {
    effectiveOrder = syncResult.order;
  }

  const finalDescription = await prisma.$transaction((tx) => describe(tx, syncedAttempt, effectiveOrder));
  return { duplicate: false, ...finalDescription };
}

async function acceptIpn(query) {
  return settle(authenticateCallback(query));
}

async function readReturn(query) {
  const params = authenticateCallback(query);
  return readState(params.vnp_TxnRef, { amount: params.vnp_Amount });
}

function resolveReturn(customerId, reference) {
  if (!customerId) throw notFound();
  return readState(reference, { customerId, includeOrder: true });
}

async function readState(reference, { customerId, amount, includeOrder = false }) {
  const attempt = await prisma.paymentTransaction.findFirst({
    where: {
      reference,
      provider: 'VNPAY',
      ...(customerId ? { customerId } : {}),
    },
  });
  if (!attempt) throw notFound();

  const order = await orderClient.getOrderPaymentContext(attempt.orderId);
  if (!order || order.paymentMethod !== 'VNPAY' || (customerId && order.customerId !== customerId)) {
    throw notFound();
  }
  if (amount !== undefined) verifyAmount(attempt, order, amount);

  const state = await prisma.$transaction((tx) => describe(tx, attempt, order), {
    isolationLevel: 'RepeatableRead',
  });

  if (!includeOrder) return state;
  return {
    ...state,
    orderId: order.id,
    orderStatus: order.orderStatus,
    paymentExpiresAt: order.paymentExpiresAt,
  };
}

async function getOrderPayment(customerId, orderId) {
  const order = await orderClient.getOrderPaymentContext(orderId);
  if (!order || order.customerId !== customerId || order.paymentMethod !== 'VNPAY') throw notFound();

  const attempts = await prisma.paymentTransaction.findMany({
    where: { orderId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      reference: true,
      status: true,
      createdAt: true,
      expiresAt: true,
      providerResponseCode: true,
      providerTransactionStatus: true,
    },
  });

  return {
    orderId,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    paidAt: order.paidAt,
    paymentExpiresAt: order.paymentExpiresAt,
    requiresReview: requiresReview(order, attempts),
    attempts: attempts.map(({ providerResponseCode, providerTransactionStatus, ...attempt }) => attempt),
  };
}

async function getInternalOrderAttempts(orderId) {
  return prisma.$transaction(async tx => {
    await lockOrderPayments(tx, orderId);
    return tx.paymentTransaction.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        orderId: true,
        customerId: true,
        provider: true,
        reference: true,
        amount: true,
        status: true,
        providerTransactionId: true,
        providerResponseCode: true,
        providerTransactionStatus: true,
        providerPaidAt: true,
        orderSyncedAt: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
      },
    });
  });
}

module.exports = {
  startCheckout,
  acceptIpn,
  readReturn,
  resolveReturn,
  getOrderPayment,
  getInternalOrderAttempts,
};
