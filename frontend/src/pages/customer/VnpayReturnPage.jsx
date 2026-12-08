import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { paymentApi } from '../../api';
import { useAuth, useToast } from '../../context';
import { ROUTES } from '../../constants';
import { formatDate, getErrorMessage } from '../../utils/format';

const STATUS_UI = {
  PAID: {
    icon: 'check_circle',
    iconBox: 'bg-emerald-500/10 border-emerald-600 text-emerald-700 dark:text-emerald-400',
    badge: 'Thanh toán thành công',
    badgeClass: 'text-emerald-700 dark:text-emerald-400',
    title: 'Thanh Toán VNPay Thành Công!',
    desc: 'Giao dịch của Quý khách đã được hệ thống xác thực qua VNPay Sandbox. Xưởng Gốm Sứ Nghệ Thuật Hữu Nhật sẽ tiến hành xử lý đơn hàng ngay.',
  },
  PENDING_CONFIRMATION: {
    icon: 'hourglass_top',
    iconBox: 'bg-amber-500/10 border-amber-600 text-amber-700 dark:text-amber-400',
    badge: 'Đang chờ xác nhận',
    badgeClass: 'text-amber-700 dark:text-amber-400',
    title: 'Giao Dịch Đang Chờ Xác Nhận',
    desc: 'Hệ thống đang chờ tín hiệu xác nhận cuối cùng từ VNPay. Quý khách có thể bấm "Cập nhật trạng thái" hoặc theo dõi trong mục Đơn Hàng Của Tôi.',
  },
  FAILED: {
    icon: 'error',
    iconBox: 'bg-rose-500/10 border-rose-600 text-rose-700 dark:text-rose-400',
    badge: 'Thanh toán thất bại',
    badgeClass: 'text-rose-700 dark:text-rose-400',
    title: 'Thanh Toán Không Thành Công',
    desc: 'Giao dịch VNPay chưa thể hoàn tất. Đơn hàng của Quý khách vẫn được giữ ở trạng thái chờ thanh toán nếu còn trong thời hạn.',
  },
  CANCELED: {
    icon: 'cancel',
    iconBox: 'bg-rose-500/10 border-rose-600 text-rose-700 dark:text-rose-400',
    badge: 'Đã hủy giao dịch',
    badgeClass: 'text-rose-700 dark:text-rose-400',
    title: 'Bạn Đã Hủy Thanh Toán VNPay',
    desc: 'Giao dịch trên cổng VNPay đã bị hủy. Đơn hàng của Quý khách vẫn chưa thanh toán và có thể thử thanh toán lại trong thời hạn hiệu lực.',
  },
  ORDER_CANCELED: {
    icon: 'cancel',
    iconBox: 'bg-rose-500/10 border-rose-600 text-rose-700 dark:text-rose-400',
    badge: 'Đơn hàng đã hủy',
    badgeClass: 'text-rose-700 dark:text-rose-400',
    title: 'Đơn Hàng Đã Được Hủy',
    desc: 'Đơn hàng gắn với giao dịch này hiện đang ở trạng thái đã hủy (CANCELED).',
  },
  EXPIRED: {
    icon: 'timer_off',
    iconBox: 'bg-amber-500/10 border-amber-600 text-amber-700 dark:text-amber-400',
    badge: 'Giao dịch hết hạn',
    badgeClass: 'text-amber-700 dark:text-amber-400',
    title: 'Giao Dịch VNPay Đã Hết Hạn',
    desc: 'Thời hạn thanh toán cho phiên giao dịch này đã kết thúc. Vui lòng kiểm tra trạng thái đơn hàng trong mục Đơn Hàng Của Tôi.',
  },
  ERROR: {
    icon: 'gpp_bad',
    iconBox: 'bg-rose-500/10 border-rose-600 text-rose-700 dark:text-rose-400',
    badge: 'Không thể xác thực',
    badgeClass: 'text-rose-700 dark:text-rose-400',
    title: 'Không Thể Xác Thực Kết Quả VNPay',
    desc: 'Thông tin trả về từ trình duyệt không hợp lệ hoặc không thể đối chiếu với máy chủ. Vui lòng kiểm tra trong mục Đơn Hàng Của Tôi.',
  },
};

export const VnpayReturnPage = () => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const queryObject = useMemo(() => {
    const result = {};
    for (const [key, value] of searchParams.entries()) {
      result[key] = value;
    }
    return result;
  }, [searchParams]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [verifyData, setVerifyData] = useState(null);
  const [resolvedOrder, setResolvedOrder] = useState(null);
  const [resolveAccessState, setResolveAccessState] = useState('idle'); // idle | resolved | unauthenticated | forbidden | error
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    const verifyAndResolve = async () => {
      if (!queryObject.vnp_TxnRef || !queryObject.vnp_SecureHash) {
        if (active) {
          setErrorMessage('Thiếu thông tin giao dịch hợp lệ từ VNPay.');
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(true);
      setErrorMessage('');
      setResolvedOrder(null);
      setResolveAccessState('idle');

      try {
        const res = await paymentApi.verifyVnpayReturn(queryObject);
        if (!active) return;
        const data = res?.data;
        setVerifyData(data || null);

        if (data?.paymentStatus === 'PAID') {
          sessionStorage.removeItem('vnpay_pending_order');
        }

        if (!data?.reference) return;

        if (!isAuthenticated) {
          setResolveAccessState('unauthenticated');
          return;
        }

        try {
          const resolveRes = await paymentApi.resolveVnpayReturn(data.reference);
          if (!active) return;
          if (resolveRes?.data) {
            setResolvedOrder(resolveRes.data);
            setVerifyData((prev) => ({ ...prev, ...resolveRes.data }));
            setResolveAccessState('resolved');
            if (resolveRes.data.paymentStatus === 'PAID') {
              sessionStorage.removeItem('vnpay_pending_order');
            }
          }
        } catch (resolveErr) {
          if (!active) return;
          const status = resolveErr?.response?.status;
          if (status === 401) {
            setResolveAccessState('unauthenticated');
          } else if (status === 404) {
            setResolveAccessState('forbidden');
          } else {
            setResolveAccessState('error');
          }
        }
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          getErrorMessage(err, 'Không thể xác thực kết quả thanh toán từ máy chủ.')
        );
      } finally {
        if (active) setIsLoading(false);
      }
    };

    verifyAndResolve();
    return () => {
      active = false;
    };
  }, [queryObject, isAuthenticated]);

  const displayKey = useMemo(() => {
    if (errorMessage || !verifyData) return 'ERROR';
    if (resolvedOrder?.orderStatus === 'CANCELED') return 'ORDER_CANCELED';
    if (verifyData.paymentStatus === 'PAID') return 'PAID';
    if (STATUS_UI[verifyData.transactionStatus]) return verifyData.transactionStatus;
    return 'PENDING_CONFIRMATION';
  }, [errorMessage, verifyData, resolvedOrder?.orderStatus]);

  const ui = STATUS_UI[displayKey] || STATUS_UI.ERROR;

  const isOrderExpired = resolvedOrder?.paymentExpiresAt
    ? new Date(resolvedOrder.paymentExpiresAt) <= new Date()
    : false;

  const canRetry =
    isAuthenticated &&
    resolveAccessState === 'resolved' &&
    Boolean(resolvedOrder?.orderId) &&
    resolvedOrder?.orderStatus === 'PENDING' &&
    verifyData?.paymentStatus !== 'PAID' &&
    !isOrderExpired &&
    ['FAILED', 'CANCELED'].includes(verifyData?.transactionStatus);

  const canRefreshStatus =
    Boolean(verifyData?.reference) &&
    verifyData?.paymentStatus !== 'PAID' &&
    resolvedOrder?.orderStatus !== 'CANCELED' &&
    (verifyData?.transactionStatus === 'PENDING_CONFIRMATION' || isOrderExpired);

  const handleRefreshStatus = async () => {
    if (!verifyData?.reference || isRefreshing) return;
    setIsRefreshing(true);
    try {
      if (isAuthenticated) {
        const res = await paymentApi.resolveVnpayReturn(verifyData.reference);
        if (res?.data) {
          setResolvedOrder(res.data);
          setVerifyData((prev) => ({ ...prev, ...res.data }));
          setResolveAccessState('resolved');
          if (res.data.paymentStatus === 'PAID') {
            sessionStorage.removeItem('vnpay_pending_order');
            toast.success('Đơn hàng đã được xác nhận thanh toán thành công!');
          } else {
            toast.info('Đã cập nhật trạng thái đơn hàng mới nhất.');
          }
        }
      } else {
        const res = await paymentApi.verifyVnpayReturn(queryObject);
        if (res?.data) {
          setVerifyData(res.data);
          toast.info('Đã cập nhật trạng thái giao dịch.');
        }
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Chưa thể cập nhật trạng thái đơn hàng lúc này.'));
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!resolvedOrder?.orderId || isRetrying) return;
    setIsRetrying(true);
    try {
      const res = await paymentApi.startVnpayCheckout(resolvedOrder.orderId);
      const checkoutUrl = res?.data?.checkoutUrl;
      if (!checkoutUrl) {
        throw new Error('Không nhận được liên kết thanh toán VNPay.');
      }
      window.location.assign(checkoutUrl);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể khởi tạo lại thanh toán VNPay.'));
      if (err?.response?.data?.code === 'PAYMENT_EXPIRED') {
        void handleRefreshStatus();
      }
    } finally {
      setIsRetrying(false);
    }
  };

  const loginRedirectUrl = `${ROUTES.LOGIN}?redirect=${encodeURIComponent(
    `${location.pathname}${location.search}`
  )}`;

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-[75vh] py-14 px-4 sm:px-6 flex items-center justify-center">
      <div className="max-w-2xl w-full bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-2xl p-8 sm:p-12 shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] text-center flex flex-col items-center gap-6 animate-fadeIn">
        {isLoading ? (
          <div className="py-10 flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
            <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] font-medium">
              Đang xác thực kết quả thanh toán với máy chủ...
            </p>
          </div>
        ) : (
          <>
            <div className={`w-20 h-20 rounded-full border-2 flex items-center justify-center shadow-md ${ui.iconBox}`}>
              <span className="material-symbols-outlined text-4xl">{ui.icon}</span>
            </div>

            <div className="flex flex-col gap-2">
              <span className={`text-xs uppercase tracking-widest font-semibold font-label ${ui.badgeClass}`}>
                {ui.badge}
              </span>
              <h1 className="font-headline text-3xl sm:text-4xl font-bold text-on-surface dark:text-[#FAF3EA]">
                {ui.title}
              </h1>
              <p className="text-sm text-on-surface-variant dark:text-[#FAF3EA] font-body max-w-md mx-auto leading-relaxed mt-1">
                {errorMessage || ui.desc}
              </p>
            </div>

            {verifyData && resolveAccessState === 'unauthenticated' && (
              <div className="w-full rounded-xl bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] border border-outline-variant/40 dark:border-[var(--dark-border)] p-4 text-left text-xs text-on-surface-variant dark:text-[#FAF3EA] flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5 text-primary">lock</span>
                <span>
                  Quý khách chưa đăng nhập hoặc phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại bằng tài khoản đặt hàng để xem chi tiết đơn hàng hoặc thanh toán lại.
                </span>
              </div>
            )}

            {verifyData && resolveAccessState === 'forbidden' && (
              <div className="w-full rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 p-4 text-left text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">gpp_maybe</span>
                <span>
                  Tài khoản hiện tại không có quyền truy cập đơn hàng gắn với giao dịch này. Vui lòng đăng nhập đúng tài khoản khách hàng đã tạo đơn.
                </span>
              </div>
            )}

            {verifyData && (
              <div className="w-full bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-xl p-5 border border-outline-variant/30 dark:border-[var(--dark-border)] flex flex-col gap-3 text-left text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-outline-variant/20 dark:border-[var(--dark-border)]">
                  <span className="text-on-surface-variant dark:text-[#FAF3EA]">Mã tham chiếu giao dịch:</span>
                  <span className="font-mono font-bold text-primary">{verifyData.reference}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant dark:text-[#FAF3EA]">Trạng thái giao dịch:</span>
                  <span className="font-semibold text-on-surface dark:text-[#FAF3EA]">{verifyData.transactionStatus}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant dark:text-[#FAF3EA]">Trạng thái thanh toán đơn:</span>
                  <span className={`font-semibold ${verifyData.paymentStatus === 'PAID' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {verifyData.paymentStatus === 'PAID' ? 'Đã thanh toán (PAID)' : 'Chưa thanh toán (UNPAID)'}
                  </span>
                </div>
                {resolvedOrder?.orderId && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant dark:text-[#FAF3EA]">Trạng thái đơn hàng:</span>
                      <span className="font-semibold text-on-surface dark:text-[#FAF3EA]">{resolvedOrder.orderStatus}</span>
                    </div>
                    {resolvedOrder.paymentExpiresAt && verifyData.paymentStatus !== 'PAID' && resolvedOrder.orderStatus === 'PENDING' && (
                      <div className="flex items-center justify-between">
                        <span className="text-on-surface-variant dark:text-[#FAF3EA]">Thời hạn thanh toán:</span>
                        <span className="font-medium text-on-surface dark:text-[#FAF3EA]">
                          {isOrderExpired
                            ? `Đã hết hạn (${formatDate(resolvedOrder.paymentExpiresAt, true)})`
                            : formatDate(resolvedOrder.paymentExpiresAt, true)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full pt-2">
              {canRetry && (
                <button
                  type="button"
                  disabled={isRetrying}
                  onClick={handleRetryPayment}
                  className="w-full sm:flex-1 py-3.5 px-5 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary text-sm font-semibold tracking-wide transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {isRetrying ? 'ĐANG MỞ VNPAY...' : 'THANH TOÁN LẠI'}
                </button>
              )}

              {canRefreshStatus && (
                <button
                  type="button"
                  disabled={isRefreshing}
                  onClick={handleRefreshStatus}
                  className="w-full sm:flex-1 py-3.5 px-5 rounded-lg border border-primary text-primary hover:bg-primary/5 text-sm font-semibold tracking-wide transition-all cursor-pointer disabled:opacity-50"
                >
                  {isRefreshing ? 'ĐANG CẬP NHẬT...' : 'CẬP NHẬT TRẠNG THÁI'}
                </button>
              )}

              {resolveAccessState === 'unauthenticated' ? (
                <Link
                  to={loginRedirectUrl}
                  className="w-full sm:flex-1 py-3.5 px-5 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary text-sm font-semibold tracking-wide transition-all shadow-md text-center flex items-center justify-center gap-2"
                >
                  <span>ĐĂNG NHẬP ĐỂ XEM ĐƠN</span>
                  <span className="material-symbols-outlined text-lg">login</span>
                </Link>
              ) : (
                <Link
                  to={ROUTES.MY_ORDERS}
                  className={`w-full sm:flex-1 py-3.5 px-5 rounded-lg text-sm font-semibold tracking-wide transition-all text-center flex items-center justify-center gap-2 ${
                    canRetry
                      ? 'border border-outline-variant dark:border-[var(--dark-border)] bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] hover:bg-surface-container'
                      : 'bg-primary hover:bg-[#a8531e] text-on-primary shadow-md'
                  }`}
                >
                  <span>XEM ĐƠN HÀNG CỦA TÔI</span>
                  <span className="material-symbols-outlined text-lg">arrow_forward</span>
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
