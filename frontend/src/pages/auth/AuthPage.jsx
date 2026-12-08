import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth, useToast, useTheme } from '../../context';
import { authApi } from '../../api';
import { ADMIN_PORTAL_ROLES, ROUTES } from '../../constants';
import { getErrorMessage } from '../../utils/format';

export const AuthPage = ({ initialTab = 'login' }) => {
  const [currentTab, setCurrentTab] = useState(initialTab);

  // Form states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null); // { type, icon, title, desc }

  const [activationEmail, setActivationEmail] = useState('');

  const { login, register } = useAuth();
  const { isDark } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const searchParams = new URLSearchParams(location.search);
  const rawRedirect = searchParams.get('redirect');
  const redirectTarget = rawRedirect || location.state?.from?.pathname;
  const redirectPath = redirectTarget?.split(/[?#]/, 1)[0];
  const returnsToChat = redirectPath === ROUTES.CHAT || redirectPath?.startsWith(`${ROUTES.CHAT}/`);

  // Đổi tab Đăng nhập / Đăng ký
  const handleSwitchTab = (tab) => {
    setCurrentTab(tab);
    setActivationEmail('');
    setStatusBanner(null);
  };

  // Submit Đăng nhập
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setStatusBanner(null);
    setActivationEmail('');

    try {
      // Thử gọi login thật từ AuthContext (đấu nối BE)
      const userData = await login({ email: loginEmail, password: loginPassword });
      toast.success(`Chào mừng ${userData?.name || 'Quý khách'} quay trở lại!`);

      setStatusBanner({
        type: 'success',
        icon: 'check_circle',
        title: 'Đăng nhập thành công',
        desc: `Chào mừng ${userData?.name || 'Quý khách'} đã quay trở lại. Đang chuyển hướng...`,
      });

      setTimeout(() => {
        if (!returnsToChat && ADMIN_PORTAL_ROLES.includes(userData?.role)) {
          navigate(ROUTES.ADMIN.DASHBOARD);
        } else if (redirectTarget) {
          navigate(redirectTarget);
        } else {
          navigate(ROUTES.HOME);
        }
      }, 800);
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_NOT_VERIFIED') {
        setActivationEmail(loginEmail);
      }
      setStatusBanner({
        type: 'error', icon: 'error', title: 'Đăng nhập thất bại',
        desc: getErrorMessage(err, 'Đăng nhập không thành công. Vui lòng thử lại.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setStatusBanner(null);
    setActivationEmail('');
    try {
      const result = await register({ name: regName, email: regEmail, password: regPassword });
      setRegPassword('');
      setActivationEmail(regEmail);
      setStatusBanner({
        type: result.emailSent ? 'success' : 'error',
        icon: result.emailSent ? 'mail' : 'error',
        title: 'Đã tạo tài khoản',
        desc: result.emailSent
          ? 'Hãy mở email để xác thực tài khoản trước khi đăng nhập.'
          : 'Chưa gửi được email xác thực. Vui lòng đợi 2 phút rồi yêu cầu gửi lại.',
      });
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_IN_USE') setActivationEmail(regEmail);
      setStatusBanner({
        type: 'error', icon: 'error', title: 'Đăng ký thất bại',
        desc: getErrorMessage(err, 'Đăng ký không thành công. Vui lòng thử lại.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendVerification = async () => {
    setIsSubmitting(true);
    try {
      const result = await authApi.resendVerification(activationEmail);
      setStatusBanner({ type: 'success', icon: 'mail', title: 'Đã nhận yêu cầu', desc: result.message });
    } catch (err) {
      setStatusBanner({
        type: 'error', icon: 'error', title: 'Chưa gửi được yêu cầu',
        desc: getErrorMessage(err, 'Vui lòng thử lại sau.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background dark:text-[#FAF3EA] min-h-screen flex items-center justify-center p-4 sm:p-6 selection:bg-primary-fixed selection:text-primary transition-colors duration-300 ease-in-out">
      <div className="w-full max-w-6xl mx-auto py-6 sm:py-10">
        {/* Nút lùi về trang chủ */}
        <div className="mb-6">
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface-variant dark:text-[#FAF3EA] hover:text-primary dark:hover:text-[#E9AD75] transition-colors group"
          >
            <span className="material-symbols-outlined text-sm transition-transform group-hover:-translate-x-1">
              arrow_back
            </span>
            <span>Quay lại Trang Chủ Hữu Nhật</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-start">
          {/* ======================================================= */}
          {/* CỘT TRÁI (5 CỘT): NGHỆ THUẬT SỨ THẤU QUANG             */}
          {/* ======================================================= */}
          <div className="lg:col-span-5 flex flex-col space-y-8">
            {/* Huy hiệu thương hiệu Hữu Nhật */}
            <div className="flex items-center space-x-2.5">
              <div className="relative h-12 w-12 shrink-0">
                <img
                  src="/images/logo_v1.png"
                  alt="Hữu Nhật Logo"
                  className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ease-in-out drop-shadow-[0_2px_8px_rgba(230,170,80,0.3)] ${
                    isDark ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                />
                <img
                  src="/images/logo_dark.png"
                  alt="Hữu Nhật Logo"
                  className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ease-in-out drop-shadow-[0_2px_8px_rgba(230,170,80,0.3)] ${
                    isDark ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              </div>
              <div>
                <span className="font-label text-xs uppercase tracking-widest text-primary dark:text-[#c5a059] font-semibold block">
                  Gốm Sứ Nghệ Thuật
                </span>
                <h2 className="font-serif text-2xl sm:text-3xl text-on-background dark:text-[#FAF3EA] font-bold tracking-tight">
                  Hữu Nhật
                </h2>
              </div>
            </div>

            {/* Khối diễn họa sản phẩm sứ thấu quang */}
            <div className="relative rounded-2xl overflow-hidden shadow-xs group border border-outline-variant/20 dark:border-[var(--dark-border)]">
              <div
                className="bg-cover bg-center w-full h-80 sm:h-96 transform duration-700 group-hover:scale-105"
                style={{ backgroundImage: `url('/images/hero-vase.jpg')` }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-on-background/85 via-on-background/30 to-transparent flex flex-col justify-end p-6 sm:p-8 text-inverse-on-surface">
                <span className="text-xs uppercase tracking-widest font-label text-primary-fixed-dim mb-2 font-medium">
                  Sứ Thấu Quang Bát Tràng
                </span>
                <p className="font-serif text-xl sm:text-2xl leading-snug text-[#f5efe6]">
                  “Ánh sáng xuyên thấu qua cốt sứ tinh khiết, đánh thức vẻ đẹp huyền diệu và tĩnh tại trong không gian.”
                </p>
                <div className="mt-4 flex items-center space-x-2 text-xs font-label text-primary-fixed">
                  <span className="w-2 h-2 rounded-full bg-primary dark:bg-primary"></span>
                  <span>Gốm Sứ Nghệ Thuật Hữu Nhật</span>
                </div>
              </div>
            </div>
          </div>

          {/* ======================================================= */}
          {/* CỘT PHẢI (7 CỘT): BIỂU MẪU XÁC THỰC TRUNG TÂM           */}
          {/* ======================================================= */}
          <div className="lg:col-span-7 flex flex-col">
            <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] p-6 sm:p-10 md:p-12 rounded-3xl shadow-sm dark:shadow-[0_20px_50px_rgba(0,0,0,0.45)] border border-outline-variant/30 dark:border-[var(--dark-border)] transition-colors duration-300 ease-in-out">
              {/* Đầu đề Biểu Mẫu */}
              <div className="text-center sm:text-left mb-8">
                <h1 className="font-serif text-3xl sm:text-4xl text-on-surface dark:text-[#FAF3EA] tracking-tight font-medium">
                  Không Gian Sứ Thấu Quang Hữu Nhật
                </h1>
                <p className="font-body text-sm sm:text-base text-on-surface-variant dark:text-[#FAF3EA] mt-2 font-light">
                  Khởi đầu hành trình thưởng lãm và sở hữu các tác phẩm gốm sứ nghệ thuật độc bản.
                </p>
              </div>

                <div className="flex items-center space-x-1 p-1 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] rounded-xl mb-8 border border-transparent dark:border-[var(--dark-border)]">
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('login')}
                    className={`flex-1 py-3 text-center rounded-lg font-label text-sm transition-all duration-200 cursor-pointer ${
                      currentTab === 'login'
                        ? 'bg-surface-container-lowest dark:bg-[var(--dark-bg-card-elevated)] text-on-surface dark:text-[#FAF3EA] font-semibold shadow-xs'
                        : 'text-on-surface-variant dark:text-[#C6B5A7] hover:text-on-surface dark:hover:text-[#FAF3EA] font-medium'
                    }`}
                  >
                    Đăng Nhập
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('register')}
                    className={`flex-1 py-3 text-center rounded-lg font-label text-sm transition-all duration-200 cursor-pointer ${
                      currentTab === 'register'
                        ? 'bg-surface-container-lowest dark:bg-[var(--dark-bg-card-elevated)] text-on-surface dark:text-[#FAF3EA] font-semibold shadow-xs'
                        : 'text-on-surface-variant dark:text-[#C6B5A7] hover:text-on-surface dark:hover:text-[#FAF3EA] font-medium'
                    }`}
                  >
                    Đăng Ký Thành Viên
                  </button>
                </div>

              {/* FORM ĐĂNG NHẬP */}
              {currentTab === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-6">
                  <div className="space-y-1.5">
                    <label className="font-label text-xs uppercase tracking-wider text-secondary dark:text-[#FAF3EA] font-semibold block">
                      Email Tài Khoản
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] text-xl pointer-events-none">
                        mail
                      </span>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="khachhang@huunhat.vn hoặc nhanvien@huunhat.vn"
                        className="w-full pl-12 pr-4 py-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] focus:bg-surface-container-lowest dark:focus:bg-[#221c17] rounded-xl font-body text-sm text-on-surface dark:text-[#FAF3EA] placeholder:text-outline dark:placeholder:text-[#A99586] focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-[#d47a3e] transition-all duration-200 shadow-inner border border-transparent dark:border-[var(--dark-border)] focus:border-primary dark:focus:border-[#E9AD75]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="font-label text-xs uppercase tracking-wider text-secondary dark:text-[#FAF3EA] font-semibold block">
                        Mật Khẩu Bảo Mật
                      </label>
                      <Link to="/forgot-password"
                        className="text-xs font-label text-primary dark:text-[#E9AD75] hover:underline transition-colors cursor-pointer"
                      >
                        Quên mật khẩu?
                      </Link>
                    </div>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] text-xl pointer-events-none">
                        lock
                      </span>
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Nhập mật khẩu an toàn..."
                        className="w-full pl-12 pr-12 py-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] focus:bg-surface-container-lowest dark:focus:bg-[#221c17] rounded-xl font-body text-sm text-on-surface dark:text-[#FAF3EA] placeholder:text-outline dark:placeholder:text-[#A99586] focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-[#d47a3e] transition-all duration-200 shadow-inner border border-transparent dark:border-[var(--dark-border)] focus:border-primary dark:focus:border-[#E9AD75]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors p-1 cursor-pointer"
                        aria-label="Ẩn hiện mật khẩu"
                      >
                        <span className="material-symbols-outlined text-xl">
                          {showLoginPassword ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Ghi nhớ phiên đăng nhập */}
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center space-x-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded text-primary focus:ring-0 accent-primary dark:accent-[var(--dark-primary)] cursor-pointer"
                      />
                      <span className="font-label text-xs text-on-surface-variant dark:text-[#FAF3EA] font-medium">
                        Ghi nhớ đăng nhập an toàn
                      </span>
                    </label>
                  </div>

                  {/* Nút bấm Đăng Nhập CTA */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-primary dark:bg-[var(--dark-primary)] hover:bg-surface-tint dark:hover:bg-[var(--dark-primary-hover)] active:scale-[0.99] text-on-primary dark:text-[var(--dark-on-primary)] py-4 px-6 rounded-xl font-label text-sm font-semibold tracking-wide flex items-center justify-center space-x-2 transition-all duration-200 shadow-md group disabled:opacity-50 cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Đang xác thực...' : 'Đăng Nhập Ngay'}</span>
                    <span className="material-symbols-outlined text-lg transition-transform group-hover:translate-x-1">
                      arrow_forward
                    </span>
                  </button>
                </form>
              )}

              {/* FORM ĐĂNG KÝ (DÀNH CHO KHÁCH HÀNG) */}
              {currentTab === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="font-label text-xs uppercase tracking-wider text-secondary dark:text-[#FAF3EA] font-semibold block">
                      Họ và Tên Khách Hàng
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] text-xl pointer-events-none">
                        badge
                      </span>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Văn An"
                        className="w-full pl-12 pr-4 py-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] focus:bg-surface-container-lowest dark:focus:bg-[#221c17] rounded-xl font-body text-sm text-on-surface dark:text-[#FAF3EA] placeholder:text-outline dark:placeholder:text-[#A99586] focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-[#d47a3e] transition-all duration-200 shadow-inner border border-transparent dark:border-[var(--dark-border)] focus:border-primary dark:focus:border-[#E9AD75]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-label text-xs uppercase tracking-wider text-secondary dark:text-[#FAF3EA] font-semibold block">
                      Email Liên Hệ Chính
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] text-xl pointer-events-none">
                        mail
                      </span>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="nguyenvanan@gmail.com"
                        className="w-full pl-12 pr-4 py-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] focus:bg-surface-container-lowest dark:focus:bg-[#221c17] rounded-xl font-body text-sm text-on-surface dark:text-[#FAF3EA] placeholder:text-outline dark:placeholder:text-[#A99586] focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-[#d47a3e] transition-all duration-200 shadow-inner border border-transparent dark:border-[var(--dark-border)] focus:border-primary dark:focus:border-[#E9AD75]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-label text-xs uppercase tracking-wider text-secondary dark:text-[#FAF3EA] font-semibold block">
                      Thiết Lập Mật Khẩu
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] text-xl pointer-events-none">
                        lock
                      </span>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Tối thiểu 6 ký tự kèm chữ và số..."
                        className="w-full pl-12 pr-12 py-3.5 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] focus:bg-surface-container-lowest dark:focus:bg-[#221c17] rounded-xl font-body text-sm text-on-surface dark:text-[#FAF3EA] placeholder:text-outline dark:placeholder:text-[#A99586] focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-[#d47a3e] transition-all duration-200 shadow-inner border border-transparent dark:border-[var(--dark-border)] focus:border-primary dark:focus:border-[#E9AD75]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-secondary dark:text-[#C6B5A7] hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors p-1 cursor-pointer"
                        aria-label="Ẩn hiện mật khẩu"
                      >
                        <span className="material-symbols-outlined text-xl">
                          {showRegPassword ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                  </div>


                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-primary dark:bg-[var(--dark-primary)] hover:bg-surface-tint dark:hover:bg-[var(--dark-primary-hover)] active:scale-[0.99] text-on-primary dark:text-[var(--dark-on-primary)] py-4 px-6 rounded-xl font-label text-sm font-semibold tracking-wide flex items-center justify-center space-x-2 transition-all duration-200 shadow-md group disabled:opacity-50 cursor-pointer"
                  >
                    <span>
                      {isSubmitting ? 'Đang khởi tạo tài khoản...' : 'Hoàn Tất Khởi Tạo Tài Khoản'}
                    </span>
                    <span className="material-symbols-outlined text-lg transition-transform group-hover:translate-x-1">
                      arrow_forward
                    </span>
                  </button>
                </form>
              )}

              {/* Banner Thông Báo Tình Trạng Phiên (Dynamic Feedback Banner) */}
              {activationEmail && (
                <button type="button" disabled={isSubmitting} onClick={resendVerification}
                  className="mt-4 text-sm font-semibold text-primary hover:underline disabled:opacity-50">
                  {isSubmitting ? 'Đang xử lý...' : 'Gửi lại email xác thực'}
                </button>
              )}

              {statusBanner && (
                <div
                  className={`mt-6 p-4 rounded-xl flex items-start space-x-3 transition-all duration-300 animate-slide-up ${
                    statusBanner.type === 'error'
                      ? 'bg-error-container/40 dark:bg-red-950/40 text-on-error-container dark:text-red-300 border border-error/20 dark:border-red-900/50'
                      : 'bg-primary/10 dark:bg-[var(--dark-bg-card-elevated)] text-on-surface dark:text-[#FAF3EA] border border-primary/20 dark:border-[#4d3524]'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-xl shrink-0 ${
                      statusBanner.type === 'error' ? 'text-error dark:text-red-400' : 'text-primary dark:text-[#E9AD75]'
                    }`}
                  >
                    {statusBanner.icon}
                  </span>
                  <div className="flex-1 font-label text-xs">
                    <span className="font-bold block text-sm">{statusBanner.title}</span>
                    <span className="opacity-90">{statusBanner.desc}</span>
                  </div>
                </div>
              )}

              {/* Footer của Hộp Đăng Nhập */}
              <div className="mt-8 pt-6 border-t border-outline-variant/30 dark:border-[var(--dark-border)] flex items-center justify-end text-xs font-label text-secondary dark:text-[#C6B5A7] gap-4">
                <div className="flex items-center space-x-4">
                  <button
                    type="button"
                    onClick={() =>
                      toast.info('Chính sách bảo mật thông tin khách hàng và tác phẩm nghệ thuật Hữu Nhật.')
                    }
                    className="hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors cursor-pointer"
                  >
                    Bảo Mật
                  </button>
                  <span className="opacity-30">•</span>
                  <button
                    type="button"
                    onClick={() =>
                      toast.info('Điều khoản dịch vụ và cam kết bảo hành tác phẩm sứ thấu quang.')
                    }
                    className="hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors cursor-pointer"
                  >
                    Điều Khoản
                  </button>
                  <span className="opacity-30">•</span>
                  <button
                    type="button"
                    onClick={() => toast.info('Đường dây nóng hỗ trợ Hữu Nhật: 0982.388.xxx.')}
                    className="hover:text-on-surface dark:hover:text-[#FAF3EA] transition-colors cursor-pointer"
                  >
                    Trợ Giúp
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthPage;

