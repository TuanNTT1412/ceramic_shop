import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { newsletterApi } from '../../api';
import { ROUTES } from '../../constants';
import { getErrorMessage } from '../../utils/format';

export const UnsubscribePage = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';

  const [status, setStatus] = useState('loading'); // loading | success | error
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    let isMounted = true;

    const processUnsubscribe = async () => {
      if (!token) {
        if (isMounted) {
          setStatus('error');
          setMessage('Liên kết hủy đăng ký không hợp lệ hoặc bị thiếu mã xác nhận.');
        }
        return;
      }

      setStatus('loading');
      try {
        const res = await newsletterApi.unsubscribe(token);
        if (!isMounted) return;
        setStatus('success');
        setEmail(res?.data?.email || '');
        setMessage(res?.message || 'Bạn đã hủy đăng ký nhận thông báo Sổ Mở Mẻ Lò.');
      } catch (err) {
        if (!isMounted) return;
        setStatus('error');
        setMessage(
          getErrorMessage(err, 'Liên kết hủy đăng ký không hợp lệ hoặc đã hết hiệu lực.')
        );
      }
    };

    processUnsubscribe();
    return () => {
      isMounted = false;
    };
  }, [token]);

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-[70vh] py-16 px-4 sm:px-6 flex items-center justify-center">
      <div className="max-w-lg w-full bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-2xl p-8 sm:p-10 shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] text-center flex flex-col items-center gap-5 animate-fadeIn">
        {status === 'loading' && (
          <>
            <div className="w-12 h-12 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
            <div className="space-y-1.5">
              <h1 className="font-headline text-2xl font-bold text-on-surface dark:text-[#FAF3EA]">
                Đang Xử Lý Yêu Cầu
              </h1>
              <p className="text-sm text-on-surface-variant dark:text-[#C6B5A7]">
                Đang cập nhật trạng thái Sổ Mở Mẻ Lò của bạn...
              </p>
            </div>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-600/40 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <span className="material-symbols-outlined text-3xl">mark_email_read</span>
            </div>
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-widest font-semibold text-primary font-label">
                Sổ Mở Mẻ Lò
              </span>
              <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#FAF3EA]">
                Đã Hủy Đăng Ký Thành Công
              </h1>
              <p className="text-sm text-on-surface-variant dark:text-[#C6B5A7] leading-relaxed">
                {message}
              </p>
              {email && (
                <p className="text-xs font-mono text-on-surface dark:text-[#FAF3EA] pt-1">
                  Email: {email}
                </p>
              )}
            </div>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-600/40 flex items-center justify-center text-rose-700 dark:text-rose-400">
              <span className="material-symbols-outlined text-3xl">link_off</span>
            </div>
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-widest font-semibold text-rose-700 dark:text-rose-400 font-label">
                Không thể xác nhận
              </span>
              <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#FAF3EA]">
                Liên Kết Không Hợp Lệ
              </h1>
              <p className="text-sm text-on-surface-variant dark:text-[#C6B5A7] leading-relaxed">
                {message}
              </p>
            </div>
          </>
        )}

        <div className="pt-2 flex flex-col sm:flex-row items-center gap-3 w-full">
          <Link
            to={ROUTES.HOME}
            className="w-full sm:flex-1 py-3 px-5 rounded-lg bg-primary hover:bg-[#a8531e] text-on-primary text-xs font-semibold uppercase tracking-wider transition-all text-center"
          >
            Về Trang Chủ
          </Link>
          <Link
            to={ROUTES.PRODUCTS}
            className="w-full sm:flex-1 py-3 px-5 rounded-lg border border-outline-variant dark:border-[var(--dark-border)] bg-surface dark:bg-[var(--dark-bg-page)] text-on-surface dark:text-[#FAF3EA] hover:bg-surface-container text-xs font-semibold uppercase tracking-wider transition-all text-center"
          >
            Xem Bộ Sưu Tập
          </Link>
        </div>
      </div>
    </div>
  );
};
