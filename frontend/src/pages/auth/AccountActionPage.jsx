import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../../api';
import { ROUTES } from '../../constants';
import { useAuth, useToast } from '../../context';
import { getErrorMessage } from '../../utils/format';

const actions = {
  forgot: { title: 'Quên mật khẩu', button: 'Gửi liên kết', submit: authApi.forgotPassword },
  verify: { title: 'Xác thực email', button: 'Xác thực email', submit: authApi.verifyEmail, check: authApi.checkVerifyEmail },
  resend: { title: 'Gửi lại email xác thực', button: 'Gửi liên kết', submit: authApi.resendVerification },
  reset: { title: 'Đặt lại mật khẩu', button: 'Đặt lại mật khẩu', submit: authApi.resetPassword, check: authApi.checkResetPassword },
  change: { title: 'Xác nhận đổi mật khẩu', button: 'Đổi mật khẩu', submit: authApi.confirmPasswordChange, check: authApi.checkPasswordChange },
};
const inputClass = 'w-full rounded-xl border border-outline-variant/40 bg-surface dark:bg-[var(--dark-bg-page)] px-4 py-3';

function getLinkError(error) {
  const { status, data } = error.response ?? {};
  if (status === 410 && data?.code === 'EXPIRED_LINK') {
    return 'Liên kết đã hết hạn. Vui lòng yêu cầu liên kết mới.';
  }
  if (status === 400 && data?.code === 'INVALID_LINK') {
    return 'Liên kết không hợp lệ hoặc đã được sử dụng.';
  }
  return '';
}

export function AccountActionPage({ mode }) {
  const location = useLocation();
  const hasLinkCheck = Boolean(actions[mode].check);
  const formKey = hasLinkCheck ? `${location.key}:${location.hash}` : mode;
  return <AccountActionForm key={formKey} mode={mode} location={location} />;
}

function AccountActionForm({ mode, location }) {
  const { pathname, search, hash } = location;
  const navigate = useNavigate();
  const toast = useToast();
  const { clearSession } = useAuth();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const isRequest = mode === 'forgot' || mode === 'resend';
  const isNewPassword = mode === 'reset' || mode === 'change';
  const missingToken = !isRequest && !/^[a-f0-9]{64}$/.test(token ?? '');
  const action = actions[mode];
  const check = action.check;
  const [linkStatus, setLinkStatus] = useState(check && !missingToken ? 'checking' : 'idle');
  const [linkMessage, setLinkMessage] = useState('');
  const [checkAttempt, setCheckAttempt] = useState(0);
  const canSubmit = !missingToken && !success && (!check || linkStatus === 'valid');
  const needsNewLink = Boolean(check && (missingToken || linkStatus === 'invalid'));

  useEffect(() => {
    if (!hash) return;
    if (check) {
      // Remove the token from the address bar without remounting the current form.
      if (window.location.hash === hash) {
        window.history.replaceState(window.history.state, '', pathname + search);
      }
    } else {
      navigate(pathname, { replace: true });
    }
  }, [check, hash, pathname, search, navigate]);

  useEffect(() => {
    if (!check || missingToken) return;
    const controller = new AbortController();
    async function checkLink() {
      try {
        const result = await check(token, controller.signal);
        if (result?.success !== true) throw new Error('Unexpected link check response');
        if (!controller.signal.aborted) setLinkStatus('valid');
      } catch (err) {
        if (controller.signal.aborted) return;
        const reason = getLinkError(err);
        const unavailable = mode === 'change'
          ? 'Hiện không thể kiểm tra liên kết với máy chủ. Vui lòng mở lại liên kết để thử lại.'
          : 'Hiện không thể kiểm tra liên kết với máy chủ. Vui lòng thử lại.';
        setLinkMessage(reason || (err.response?.status === 429
          ? 'Quá nhiều lần kiểm tra liên kết. Vui lòng thử lại sau.'
          : unavailable));
        setLinkStatus(reason ? 'invalid' : 'unavailable');
      }
    }
    void checkLink();
    return () => controller.abort();
  }, [check, missingToken, token, checkAttempt, mode]);

  function retryLinkCheck() {
    setLinkMessage('');
    setLinkStatus('checking');
    setCheckAttempt(attempt => attempt + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || !canSubmit) return;
    setError('');
    if (isNewPassword) {
      if (password !== confirmation) {
        setError('Hai mật khẩu không trùng khớp.');
        return;
      }
      if (new TextEncoder().encode(password).length > 72) {
        setError('Mật khẩu mới không được vượt quá 72 byte.');
        return;
      }
    }
    setBusy(true);
    try {
      const result = await action.submit(isRequest ? email : { token, password });
      if (isNewPassword) {
        clearSession();
        toast.success('Đã cập nhật mật khẩu. Vui lòng đăng nhập lại.');
        navigate(ROUTES.LOGIN, { replace: true });
      } else {
        setSuccess(isRequest ? result.message : 'Email đã được xác thực. Bạn có thể đăng nhập.');
        setPassword('');
      }
    } catch (err) {
      const reason = check ? getLinkError(err) : '';
      if (reason) {
        setLinkMessage(reason);
        setLinkStatus('invalid');
      } else {
        setError(getErrorMessage(err, 'Không thể xử lý yêu cầu. Vui lòng thử lại.'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-background dark:bg-[var(--dark-bg-page)] text-on-background dark:text-[#FAF3EA] flex items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-3xl bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 p-6 sm:p-10 shadow-sm">
        <p className="text-sm font-label text-primary mb-2">Gốm Sứ Hữu Nhật</p>
        <h1 className="font-serif text-3xl font-bold mb-6">{action.title}</h1>
        {success && <p role="status" className="mb-5 text-sm">{success}</p>}
        {linkStatus === 'checking' && <p role="status" className="mb-5 text-sm">Đang kiểm tra liên kết...</p>}
        {(missingToken || linkMessage || error) && (
          <p role="alert" className="mb-5 text-sm text-error dark:text-red-400">
            {missingToken ? 'Liên kết không hợp lệ. Hãy mở lại liên kết trong email.' : linkMessage || error}
          </p>
        )}
        {canSubmit && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRequest ? (
              <label className="block space-y-2">
                <span>Địa chỉ email của tài khoản</span>
                <input className={inputClass} type="email" autoComplete="email" maxLength={254}
                  value={email} onChange={(event) => setEmail(event.target.value)} required />
              </label>
            ) : (
              <label className="block space-y-2">
                <span>{isNewPassword ? 'Mật khẩu mới' : 'Mật khẩu đã dùng để đăng ký'}</span>
                <input className={inputClass} type="password"
                  autoComplete={isNewPassword ? 'new-password' : 'current-password'}
                  minLength={isNewPassword ? 6 : undefined} maxLength={isNewPassword ? 72 : 1024}
                  value={password} onChange={(event) => setPassword(event.target.value)} required />
              </label>
            )}
            {isNewPassword && (
              <label className="block space-y-2">
                <span>Nhập lại mật khẩu mới</span>
                <input className={inputClass} type="password" autoComplete="new-password" maxLength={72}
                  value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
              </label>
            )}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-primary py-3 font-semibold text-on-primary disabled:opacity-50">
              {busy ? 'Đang xử lý...' : action.button}
            </button>
          </form>
        )}
        <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold text-primary">
          <Link to={ROUTES.LOGIN} className="hover:underline">Về trang đăng nhập</Link>
          {linkStatus === 'unavailable' && mode !== 'change' && (
            <button type="button" onClick={retryLinkCheck} className="hover:underline">Thử kiểm tra lại</button>
          )}
          {needsNewLink && mode === 'reset' && (
            <Link to="/forgot-password" className="hover:underline">Nhận lại liên kết</Link>
          )}
          {needsNewLink && mode === 'verify' && (
            <Link to="/resend-verification" className="hover:underline">Nhận lại liên kết</Link>
          )}
        </div>
      </section>
    </main>
  );
}
