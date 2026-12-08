import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../../context';
import { userApi } from '../../api';
import { ROUTES } from '../../constants';
import { formatPhoneNumber, validateVietnamesePhone } from '../../utils/format';

export const ProfilePage = () => {
  const { user, isAuthenticated, updateProfile: authUpdateProfile, refreshProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  // Tab điều hướng: 'profile' | 'addresses' | 'security'
  const [activeTab, setActiveTab] = useState('profile');

  // Trạng thái Form Hồ sơ cá nhân
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [avatar, setAvatar] = useState(user?.avatar || '/images/craftsman.jpg');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const fileInputRef = useRef(null);

  // Trạng thái Sổ địa chỉ (đọc cache TTL 60s nếu có)
  const [addresses, setAddresses] = useState(() => {
    const cached = userApi.getCachedAddresses();
    return Array.isArray(cached?.data) ? cached.data : [];
  });
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(
    () => Boolean(isAuthenticated) && !userApi.getCachedAddresses()
  );

  // Trạng thái Modal Thêm/Sửa địa chỉ
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null); // null = thêm mới, object = sửa
  const [addressToDelete, setAddressToDelete] = useState(null);
  const [modalReceiverName, setModalReceiverName] = useState('');
  const [modalReceiverPhone, setModalReceiverPhone] = useState('');
  const [modalAddressDetail, setModalAddressDetail] = useState('');
  const [modalIsDefault, setModalIsDefault] = useState(false);
  const [isSubmittingAddress, setIsSubmittingAddress] = useState(false);

  // Trạng thái Form Đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [isChangingPass, setIsChangingPass] = useState(false);

  // Ngày tham gia xưởng & năm tạo tài khoản
  const createdDate = user?.createdAt ? new Date(user.createdAt) : null;
  const hasValidCreatedAt = Boolean(createdDate && !Number.isNaN(createdDate.getTime()));
  const joinDate = hasValidCreatedAt
    ? createdDate.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
  const memberYear = hasValidCreatedAt ? createdDate.getFullYear() : null;

  // Đồng bộ dữ liệu khi user đăng nhập & đảm bảo có createdAt từ profile API
  useEffect(() => {
    if (isAuthenticated && !user?.createdAt && typeof refreshProfile === 'function') {
      refreshProfile();
    }
  }, [isAuthenticated, user?.createdAt, refreshProfile]);

  useEffect(() => {
    if (user) {
      if (user.name) setName(user.name);
      if (user.email) setEmail(user.email);
      if (user.avatar) setAvatar(user.avatar);
    }
  }, [user]);

  // Tải danh sách địa chỉ từ Backend nếu đã đăng nhập
  useEffect(() => {
    const fetchAddresses = async () => {
      if (!isAuthenticated) return;
      if (!userApi.getCachedAddresses()) {
        setIsLoadingAddresses(true);
      }
      try {
        const res = await userApi.getAddresses();
        if (res?.data && Array.isArray(res.data)) {
          setAddresses(res.data);
        } else {
          setAddresses([]);
        }
      } catch (err) {
        console.warn('Chưa thể tải sổ địa chỉ từ API:', err?.message);
        setAddresses([]);
      } finally {
        setIsLoadingAddresses(false);
      }
    };

    fetchAddresses();
  }, [isAuthenticated]);

  // Xử lý đổi Avatar
  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.warning('Dung lượng ảnh đại diện không được vượt quá 2MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64Url = event.target?.result;
      if (base64Url) {
        setAvatar(base64Url);
        if (isAuthenticated && authUpdateProfile) {
          try {
            await authUpdateProfile({ avatar: base64Url });
            toast.success('Đã cập nhật ảnh đại diện thành công!');
          } catch (err) {
            console.warn('Lỗi lưu avatar lên server:', err?.message);
            toast.info('Đã cập nhật ảnh đại diện xem trước.');
          }
        } else {
          toast.info('Đã cập nhật ảnh đại diện xem trước.');
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Lưu thông tin cá nhân (Profile)
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 3) {
      toast.warning('Tên người dùng phải có ít nhất 3 ký tự');
      return;
    }

    setIsSavingProfile(true);
    try {
      if (isAuthenticated && authUpdateProfile) {
        await authUpdateProfile({ name: name.trim(), avatar });
        toast.success('Thông tin hồ sơ đã được lưu thành công trên hệ thống Hữu Nhật!');
      } else {
        toast.success('Đã lưu thông tin hồ sơ thành công!');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể lưu hồ sơ, vui lòng thử lại');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Mở modal Thêm/Sửa địa chỉ
  const handleOpenAddressModal = (addr = null) => {
    if (addr) {
      setEditingAddress(addr);
      setModalReceiverName(addr.receiverName || '');
      setModalReceiverPhone(formatPhoneNumber(addr.receiverPhone || ''));
      setModalAddressDetail(addr.addressDetail || '');
      setModalIsDefault(Boolean(addr.isDefault));
    } else {
      setEditingAddress(null);
      setModalReceiverName(name || '');
      setModalReceiverPhone(formatPhoneNumber(addresses[0]?.receiverPhone || ''));
      setModalAddressDetail('');
      setModalIsDefault(addresses.length === 0);
    }
    setIsModalOpen(true);
  };

  const handleCloseAddressModal = () => {
    setIsModalOpen(false);
    setEditingAddress(null);
  };

  // Lưu địa chỉ (Thêm mới hoặc Cập nhật)
  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (!modalReceiverName.trim() || modalReceiverName.trim().length < 2) {
      toast.warning('Tên người nhận phải có ít nhất 2 ký tự');
      return;
    }

    const { valid: isPhoneValid, phone: cleanPhone, error: phoneError } = validateVietnamesePhone(modalReceiverPhone);
    if (!isPhoneValid) {
      toast.warning(phoneError);
      return;
    }

    if (!modalAddressDetail.trim() || modalAddressDetail.trim().length < 5) {
      toast.warning('Địa chỉ chi tiết phải có ít nhất 5 ký tự');
      return;
    }

    setIsSubmittingAddress(true);
    const payload = {
      receiverName: modalReceiverName.trim(),
      receiverPhone: cleanPhone,
      addressDetail: modalAddressDetail.trim(),
      isDefault: modalIsDefault,
    };

    try {
      if (editingAddress) {
        // CẬP NHẬT ĐỊA CHỈ
        if (isAuthenticated) {
          const res = await userApi.updateAddress(editingAddress.id, payload);
          setAddresses((prev) =>
            prev.map((a) => {
              if (a.id === editingAddress.id) {
                return res?.data || { ...a, ...payload };
              }
              if (modalIsDefault) return { ...a, isDefault: false };
              return a;
            })
          );
        } else {
          setAddresses((prev) =>
            prev.map((a) => {
              if (a.id === editingAddress.id) {
                return { ...a, ...payload };
              }
              if (modalIsDefault) return { ...a, isDefault: false };
              return a;
            })
          );
        }
        toast.success('Đã cập nhật địa chỉ thành công!');
      } else {
        // THÊM ĐỊA CHỈ MỚI
        if (isAuthenticated) {
          const res = await userApi.createAddress(payload);
          const newAddr = res?.data || { id: 'addr-' + Date.now(), ...payload };
          setAddresses((prev) => {
            if (modalIsDefault) {
              return [newAddr, ...prev.map((a) => ({ ...a, isDefault: false }))];
            }
            return [...prev, newAddr];
          });
        } else {
          const newAddr = { id: 'addr-' + Date.now(), ...payload };
          setAddresses((prev) => {
            if (modalIsDefault) {
              return [newAddr, ...prev.map((a) => ({ ...a, isDefault: false }))];
            }
            return [...prev, newAddr];
          });
        }
        toast.success('Đã thêm địa chỉ nhận gốm mới thành công!');
      }
      handleCloseAddressModal();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể lưu địa chỉ, vui lòng kiểm tra lại');
    } finally {
      setIsSubmittingAddress(false);
    }
  };

  // Đặt làm địa chỉ mặc định
  const handleSetDefaultAddress = async (addrId) => {
    try {
      if (isAuthenticated) {
        await userApi.setDefaultAddress(addrId);
      }
      setAddresses((prev) =>
        prev.map((a) => ({
          ...a,
          isDefault: a.id === addrId,
        }))
      );
      toast.success('Đã thiết lập địa chỉ mặc định thành công!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể cập nhật địa chỉ mặc định');
    }
  };

  // Xóa địa chỉ
  const handleDeleteAddress = (addr) => {
    if (addr.isDefault) {
      toast.warning('Không thể xóa địa chỉ nhận hàng mặc định.');
      return;
    }
    setAddressToDelete(addr);
  };

  const handleConfirmDeleteAddress = async () => {
    if (!addressToDelete) return;
    const addr = addressToDelete;
    setAddressToDelete(null);

    try {
      if (isAuthenticated) {
        await userApi.deleteAddress(addr.id);
      }
      setAddresses((prev) => prev.filter((a) => a.id !== addr.id));
      toast.success('Đã xóa địa chỉ thành công.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể xóa địa chỉ');
    }
  };

  // Đổi mật khẩu
  const handleChangePassword = async (e) => {
    e.preventDefault();

    if (!currentPassword) {
      toast.warning('Vui lòng nhập mật khẩu hiện tại');
      return;
    }

    setIsChangingPass(true);
    try {
      if (isAuthenticated) {
        await userApi.changePassword({ currentPassword });
        toast.success('Hãy mở email để xác nhận và đặt mật khẩu mới.');
        setCurrentPassword('');
      } else {
        toast.info('Tính năng đổi mật khẩu yêu cầu đăng nhập tài khoản thực tế.');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Mật khẩu hiện tại không chính xác');
    } finally {
      setIsChangingPass(false);
    }
  };

  return (
    <div className="w-full bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background min-h-screen pb-20">
      <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-12">
        {/* ========================================================= */}
        {/* 1. BANNER PROFILE PHÍA TRÊN CÙNG (ATMOSPHERIC ATELIER GLOW) */}
        {/* ========================================================= */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#faf7f2] to-[#f4eee6] dark:from-[#1f1b17] dark:to-[#191512] p-6 sm:p-8 lg:p-10 shadow-[0_4px_24px_rgba(58,48,42,0.05)] mb-10 border border-outline-variant/30 dark:border-[var(--dark-border)]">
          {/* Decorative pottery wheel contours & ambient kiln glow (dịu nhẹ, tinh tế) */}
          <div className="absolute -right-16 -top-24 w-80 h-80 rounded-full bg-primary/[0.02] dark:bg-primary/[0.03] pointer-events-none blur-3xl" />
          <div className="absolute right-40 -bottom-20 w-60 h-60 rounded-full bg-secondary-fixed/20 dark:bg-primary/[0.02] pointer-events-none blur-2xl" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            {/* User Avatar & Identity Details */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
              {/* Dual-ringed Terra Cotta Avatar */}
              <div className="relative group">
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-surface-container-high dark:bg-[var(--dark-bg-card-elevated)] ring-2 ring-primary/40 ring-offset-4 ring-offset-[#faf7f2] dark:ring-offset-[#1f1b17] transition-transform duration-300 group-hover:scale-[1.02] overflow-hidden">
                  <img
                    alt={name}
                    src={avatar}
                    className="w-full h-full object-cover rounded-full shadow-inner"
                  />
                </div>
                {/* Nút bấm tải ảnh đại diện */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Đổi ảnh đại diện"
                  aria-label="Cập nhật ảnh chân dung"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-md hover:bg-primary-container transition-all hover:scale-110 active:scale-95 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleAvatarChange}
                  accept="image/*"
                  className="hidden"
                />
              </div>

              {/* Titles & Metadata */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-headline text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-on-surface dark:text-[#f6f0e8]">
                    {name}
                  </h1>
                  {memberYear && (
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#faefe4] dark:bg-[var(--dark-bg-card-elevated)] text-primary dark:text-[#d97736] border border-transparent dark:border-[var(--dark-border)] tracking-wide">
                      Thành viên từ {memberYear}
                    </span>
                  )}
                </div>
                <p className="text-sm text-on-surface-variant dark:text-[#ded5c8] flex items-center gap-2 font-label">
                  <span className="material-symbols-outlined text-[18px] text-primary">mail</span>
                  {email}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ========================================================= */}
        {/* 2. BỐ CỤC 2 CỘT (SIDEBAR & NỘI DUNG CHÍNH) */}
        {/* ========================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* CỘT TRÁI: SIDEBAR NAVIGATION */}
          <aside className="lg:col-span-4 xl:col-span-3 flex flex-col gap-6">
            {/* Danh mục Tab Điều Hướng */}
            <div className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-4 sm:p-5 shadow-[0_2px_16px_rgba(58,48,42,0.04)] border border-outline-variant/30 dark:border-[var(--dark-border)]">
              <p className="text-xs uppercase tracking-widest text-secondary font-label font-semibold mb-3 px-3">
                Hồ Sơ
              </p>
              <nav className="flex flex-col gap-1.5">
                {/* Tab 1: Profile */}
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm transition-all duration-200 text-left cursor-pointer ${
                    activeTab === 'profile'
                      ? 'font-semibold bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-primary shadow-sm'
                      : 'font-medium text-on-surface-variant dark:text-[#ded5c8] hover:bg-surface-container-low dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-on-surface dark:hover:text-[#f6f0e8]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        activeTab === 'profile' ? 'text-primary' : 'text-secondary'
                      }`}
                    >
                      person
                    </span>
                    <span>Thông tin cá nhân</span>
                  </div>
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </button>

                {/* Tab 2: Addresses */}
                <button
                  type="button"
                  onClick={() => setActiveTab('addresses')}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm transition-all duration-200 text-left cursor-pointer ${
                    activeTab === 'addresses'
                      ? 'font-semibold bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-primary shadow-sm'
                      : 'font-medium text-on-surface-variant dark:text-[#ded5c8] hover:bg-surface-container-low dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-on-surface dark:hover:text-[#f6f0e8]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        activeTab === 'addresses' ? 'text-primary' : 'text-secondary'
                      }`}
                    >
                      location_on
                    </span>
                    <span>Sổ địa chỉ nhận hàng</span>
                  </div>
                  <span className="inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-semibold rounded-full bg-secondary-fixed text-on-secondary-fixed">
                    {addresses.length}
                  </span>
                </button>

                {/* Tab 3: Security */}
                <button
                  type="button"
                  onClick={() => setActiveTab('security')}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm transition-all duration-200 text-left cursor-pointer ${
                    activeTab === 'security'
                      ? 'font-semibold bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-primary shadow-sm'
                      : 'font-medium text-on-surface-variant dark:text-[#ded5c8] hover:bg-surface-container-low dark:hover:bg-[var(--dark-bg-card-hover)] hover:text-on-surface dark:hover:text-[#f6f0e8]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        activeTab === 'security' ? 'text-primary' : 'text-secondary'
                      }`}
                    >
                      lock_reset
                    </span>
                    <span>Đổi mật khẩu</span>
                  </div>
                  <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                </button>
              </nav>

              <div className="my-4 h-px bg-surface-container dark:bg-[var(--dark-border)]" />

              {/* Lối tắt bổ trợ sang Lịch sử đơn hàng */}
              <Link
                to={ROUTES.MY_ORDERS}
                className="group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-secondary hover:text-primary transition-colors"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">inventory_2</span>
                  Xem lịch sử đơn hàng
                </span>
                <span className="material-symbols-outlined text-[16px] group-hover:translate-x-1 transition-transform">
                  arrow_forward
                </span>
              </Link>
            </div>
          </aside>

          {/* CỘT PHẢI: NỘI DUNG CHÍNH (Profile / Address / Security) */}
          <main className="lg:col-span-8 xl:col-span-9 flex flex-col gap-10">
            {/* ========================================================= */}
            {/* KHỐI TAB 1: THÔNG TIN CÁ NHÂN */}
            {/* ========================================================= */}
            {activeTab === 'profile' && (
              <section className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 sm:p-8 lg:p-10 shadow-[0_2px_20px_rgba(58,48,42,0.04)] flex flex-col gap-8 border border-outline-variant/30 dark:border-[var(--dark-border)] animate-fadeIn">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-primary text-xs uppercase tracking-widest font-semibold font-label">
                    <span className="material-symbols-outlined text-[16px]">badge</span>
                    Định Danh Khách Hàng
                  </div>
                  <h2 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#f6f0e8]">
                    Hồ Sơ Thành Viên
                  </h2>
                  <p className="text-sm text-on-surface-variant dark:text-[#ded5c8] font-body">
                    Cập nhật danh xưng và thông tin định danh trên hệ thống.
                  </p>
                </div>

                <form className="flex flex-col gap-6" onSubmit={handleSaveProfile}>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Họ và Tên */}
                    <div className="flex flex-col gap-2">
                      <label
                        className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                        htmlFor="fullName"
                      >
                        Họ và tên đầy đủ <span className="text-primary">*</span>
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-secondary">
                          <span className="material-symbols-outlined text-[18px]">person</span>
                        </span>
                        <input
                          id="fullName"
                          name="name"
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Nhập họ và tên đầy đủ"
                          required
                          className="w-full pl-10 pr-4 py-3 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl text-sm text-on-surface dark:text-[#f6f0e8] focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all font-body placeholder:text-outline border border-outline-variant/40 dark:border-[var(--dark-border)]"
                        />
                      </div>
                    </div>

                    {/* Địa chỉ Email (Read-only) */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <label
                          className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                          htmlFor="userEmail"
                        >
                          Địa chỉ Email
                        </label>
                        <span className="text-[11px] text-secondary font-label flex items-center gap-1">
                          <span className="material-symbols-outlined text-[14px]">lock</span>
                          Email định danh không thể thay đổi
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-secondary">
                          <span className="material-symbols-outlined text-[18px]">alternate_email</span>
                        </span>
                        <input
                          id="userEmail"
                          name="email"
                          type="email"
                          value={email}
                          disabled
                          className="w-full pl-10 pr-10 py-3 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-secondary rounded-xl text-sm font-body cursor-not-allowed select-none border border-outline-variant/30 dark:border-[var(--dark-border)]"
                        />
                        <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-emerald-700">
                          <span className="material-symbols-outlined text-[16px]">verified</span>
                        </span>
                      </div>
                    </div>

                    {/* Ngày Tạo Tài Khoản */}
                    <div className="flex flex-col gap-2">
                      <label className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]">
                        Ngày tạo tài khoản
                      </label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-secondary">
                          <span className="material-symbols-outlined text-[18px]">calendar_today</span>
                        </span>
                        <input
                          type="text"
                          value={joinDate}
                          disabled
                          className="w-full pl-10 pr-4 py-3 bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-secondary rounded-xl text-sm font-body cursor-not-allowed select-none border border-outline-variant/30 dark:border-[var(--dark-border)]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Actions CTA */}
                  <div className="flex items-center justify-end pt-3">
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="px-8 py-3.5 rounded-xl bg-primary text-on-primary font-medium text-sm shadow-[0_4px_16px_rgba(217,119,54,0.3)] hover:bg-[#ea8a4b] active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[18px]">save</span>
                      {isSavingProfile ? 'Đang lưu...' : 'Lưu thay đổi hồ sơ'}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* ========================================================= */}
            {/* KHỐI TAB 2: SỔ ĐỊA CHỈ NHẬN HÀNG */}
            {/* ========================================================= */}
            {activeTab === 'addresses' && (
              <section className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 sm:p-8 lg:p-10 shadow-[0_2px_20px_rgba(58,48,42,0.04)] flex flex-col gap-8 border border-outline-variant/30 dark:border-[var(--dark-border)] animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 text-primary text-xs uppercase tracking-widest font-semibold font-label">
                      <span className="material-symbols-outlined text-[16px]">home_pin</span>
                      Giao Nhận Tác Phẩm
                    </div>
                    <h2 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#f6f0e8]">
                      Danh Sách Địa Chỉ Nhận Tác Phẩm
                    </h2>
                    <p className="text-sm text-on-surface-variant dark:text-[#ded5c8] font-body">
                      Nơi những kiện tác phẩm gốm sứ nghệ thuật được đóng gói cẩn trọng trao tới tay quý khách.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenAddressModal()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white dark:bg-[var(--dark-bg-card)] text-primary dark:text-[#d97736] text-sm font-semibold shadow-sm hover:bg-[#faefe4] dark:hover:bg-[var(--dark-bg-card-hover)] active:scale-95 transition-all self-start sm:self-auto ring-1 ring-primary dark:ring-[#d97736] cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">add_circle</span>
                    Thêm địa chỉ mới
                  </button>
                </div>

                {/* Grid Thẻ Địa Chỉ (Address Cards) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {isLoadingAddresses ? (
                    <div className="col-span-full p-12 text-center text-xs text-secondary">
                      Đang tải sổ địa chỉ...
                    </div>
                  ) : addresses.length === 0 ? (
                    <div className="col-span-full p-10 rounded-2xl bg-surface-container-low dark:bg-[var(--dark-bg-section-alt)] text-center space-y-3 border border-outline-variant/30 dark:border-[var(--dark-border)]">
                      <span className="material-symbols-outlined text-3xl text-secondary">location_off</span>
                      <p className="text-sm font-semibold text-on-surface dark:text-[#f6f0e8]">Sổ địa chỉ của quý khách đang trống</p>
                      <p className="text-xs text-on-surface-variant dark:text-[#ded5c8]">
                        Vui lòng bấm nút "Thêm địa chỉ mới" để lưu trữ nơi nhận các tác phẩm gốm sứ nghệ thuật.
                      </p>
                    </div>
                  ) : (
                    addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`relative rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all shadow-[0_2px_12px_rgba(58,48,42,0.03)] hover:shadow-md border ${
                        addr.isDefault
                          ? 'bg-surface-container-low/70 dark:bg-[var(--dark-bg-section-alt)] border-primary/30'
                          : 'bg-surface dark:bg-[var(--dark-bg-page)] border-outline-variant/30 dark:border-[var(--dark-border)]'
                      }`}
                    >
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-headline text-lg font-bold text-on-surface dark:text-[#f6f0e8]">
                              {addr.receiverName}
                            </span>
                            {addr.tag && (
                              <span className="text-xs text-secondary font-mono">({addr.tag})</span>
                            )}
                          </div>
                          {addr.isDefault ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide uppercase bg-primary text-on-primary">
                              Mặc định
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetDefaultAddress(addr.id)}
                              className="text-xs font-semibold text-primary hover:underline underline-offset-4 cursor-pointer"
                            >
                              Đặt làm mặc định
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-on-surface-variant dark:text-[#ded5c8] font-medium">
                          <span className="material-symbols-outlined text-[16px] text-primary">
                            phone_iphone
                          </span>
                          <span className="font-mono">{formatPhoneNumber(addr.receiverPhone)}</span>
                        </div>

                        <div className="flex items-start gap-2 text-sm text-on-surface dark:text-[#f6f0e8] leading-relaxed pt-1">
                          <span className="material-symbols-outlined text-[18px] text-secondary mt-0.5 shrink-0">
                            place
                          </span>
                          <span>{addr.addressDetail}</span>
                        </div>
                      </div>

                      {/* Thao tác thẻ địa chỉ */}
                      <div className="flex items-center justify-between pt-4 bg-surface-container-lowest/60 dark:bg-[var(--dark-bg-card)] -mx-6 -mb-6 px-6 py-3.5 rounded-b-2xl border-t border-outline-variant/20 dark:border-[var(--dark-border)]">
                        <span className="text-xs text-secondary italic">
                          {addr.isDefault ? 'Địa chỉ giao chính' : 'Địa chỉ phụ'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenAddressModal(addr)}
                            title="Chỉnh sửa địa chỉ"
                            className="p-2 rounded-lg text-secondary hover:text-primary hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr)}
                            title={addr.isDefault ? 'Không thể xóa địa chỉ mặc định' : 'Xóa địa chỉ'}
                            disabled={addr.isDefault}
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              addr.isDefault
                                ? 'text-secondary/40 cursor-not-allowed'
                                : 'text-secondary hover:text-error hover:bg-error-container/40'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[18px]">delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

            {/* ========================================================= */}
            {/* KHỐI TAB 3: ĐỔI MẬT KHẨU & BẢO MẬT */}
            {/* ========================================================= */}
            {activeTab === 'security' && (
              <section className="bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl p-6 sm:p-8 lg:p-10 shadow-[0_2px_20px_rgba(58,48,42,0.04)] flex flex-col gap-8 border border-outline-variant/30 dark:border-[var(--dark-border)] animate-fadeIn">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-primary text-xs uppercase tracking-widest font-semibold font-label">
                    <span className="material-symbols-outlined text-[16px]">security</span>
                    An Toàn Tài Khoản
                  </div>
                  <h2 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#f6f0e8]">
                    Thiết Lập Mật Khẩu Bảo Mật
                  </h2>
                  <p className="text-sm text-on-surface-variant dark:text-[#ded5c8] font-body">
                    Quản lý mật khẩu định danh tài khoản để bảo đảm an toàn cho các tác phẩm và chứng thư quyền sở hữu gốm.
                  </p>
                </div>

                <form className="max-w-2xl flex flex-col gap-6" onSubmit={handleChangePassword}>
                  {/* Mật khẩu hiện tại */}
                  <div className="flex flex-col gap-2">
                    <label
                      className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                      htmlFor="currentPassword"
                    >
                      Mật khẩu hiện tại <span className="text-primary">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="currentPassword"
                        type={showCurrentPass ? 'text' : 'password'}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Nhập mật khẩu hiện tại của bạn"
                        required
                        className="w-full pl-4 pr-12 py-3 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl text-sm text-on-surface dark:text-[#f6f0e8] focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all font-body placeholder:text-outline border border-outline-variant/40 dark:border-[var(--dark-border)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPass(!showCurrentPass)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-secondary hover:text-on-surface dark:hover:text-[#f6f0e8] cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[20px]">
                          {showCurrentPass ? 'visibility_off' : 'visibility'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* CTA Cập nhật */}
                  <div className="flex items-center justify-start pt-2">
                    <button
                      type="submit"
                      disabled={isChangingPass}
                      className="px-8 py-3.5 rounded-xl bg-primary text-on-primary font-medium text-sm shadow-[0_4px_16px_rgba(217,119,54,0.3)] hover:bg-[#ea8a4b] active:scale-[0.98] transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[18px]">key</span>
                      {isChangingPass ? 'Đang gửi...' : 'Gửi email xác nhận'}
                    </button>
                  </div>
                </form>
              </section>
            )}
          </main>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL POPUP: THÊM / CHỈNH SỬA ĐỊA CHỈ NHẬN GỐM */}
      {/* ========================================================= */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fadeIn"
          onClick={handleCloseAddressModal}
        >
          <div
            className="relative w-full max-w-lg bg-surface-container-lowest dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-[0_16px_40px_rgba(58,48,42,0.18)] p-6 sm:p-8 flex flex-col gap-6 border border-outline-variant/40 dark:border-[var(--dark-border)] animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button Corner */}
            <button
              type="button"
              onClick={handleCloseAddressModal}
              className="absolute top-5 right-5 p-2 rounded-full text-secondary hover:text-on-surface dark:hover:text-[#FAF3EA] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>

            {/* Modal Header */}
            <div className="flex flex-col gap-1 pr-8">
              <span className="text-xs uppercase tracking-widest font-semibold text-primary font-label">
                Atelier Logistique
              </span>
              <h3 className="font-headline text-2xl font-bold text-on-surface dark:text-[#f6f0e8]">
                {editingAddress ? 'Chỉnh Sửa Địa Chỉ Nhận Gốm' : 'Thêm Địa Chỉ Nhận Gốm Mới'}
              </h3>
              <p className="text-xs text-on-surface-variant dark:text-[#ded5c8]">
                Địa chỉ giao nhận gốm an toàn, bọc lót chống vỡ bằng sáp &amp; mùn cưa thiên nhiên.
              </p>
            </div>

            {/* Modal Form */}
            <form className="flex flex-col gap-4" onSubmit={handleSaveAddress}>
              {/* Tên người nhận */}
              <div className="flex flex-col gap-1.5">
                <label
                  className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                  htmlFor="modalReceiverName"
                >
                  Tên người nhận <span className="text-primary">*</span>
                </label>
                <input
                  id="modalReceiverName"
                  type="text"
                  value={modalReceiverName}
                  onChange={(e) => setModalReceiverName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn Tuấn"
                  required
                  className="w-full px-4 py-2.5 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl text-sm text-on-surface dark:text-[#f6f0e8] focus:outline-none focus:ring-2 focus:ring-primary/40 font-body placeholder:text-outline border border-outline-variant/40 dark:border-[var(--dark-border)]"
                />
              </div>

              {/* Số điện thoại người nhận */}
              <div className="flex flex-col gap-1.5">
                <label
                  className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                  htmlFor="modalReceiverPhone"
                >
                  Số điện thoại nhận gốm <span className="text-primary">*</span>
                </label>
                <input
                  id="modalReceiverPhone"
                  type="tel"
                  value={modalReceiverPhone}
                  onChange={(e) => setModalReceiverPhone(formatPhoneNumber(e.target.value))}
                  placeholder="Ví dụ: 0911.111.111"
                  required
                  className="w-full px-4 py-2.5 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl text-sm text-on-surface dark:text-[#f6f0e8] focus:outline-none focus:ring-2 focus:ring-primary/40 font-body placeholder:text-outline border border-outline-variant/40 dark:border-[var(--dark-border)]"
                />
              </div>

              {/* Địa chỉ chi tiết */}
              <div className="flex flex-col gap-1.5">
                <label
                  className="text-xs font-label uppercase tracking-wider font-semibold text-on-surface dark:text-[#f6f0e8]"
                  htmlFor="modalAddressDetail"
                >
                  Địa chỉ chi tiết nhận hàng <span className="text-primary">*</span>
                </label>
                <textarea
                  id="modalAddressDetail"
                  rows="3"
                  value={modalAddressDetail}
                  onChange={(e) => setModalAddressDetail(e.target.value)}
                  placeholder="Số nhà, tên đường/ngõ, phường/xã, quận/huyện, tỉnh/thành phố..."
                  required
                  className="w-full p-3.5 bg-surface dark:bg-[var(--dark-bg-page)] rounded-xl text-sm text-on-surface dark:text-[#f6f0e8] focus:outline-none focus:ring-2 focus:ring-primary/40 font-body placeholder:text-outline border border-outline-variant/40 dark:border-[var(--dark-border)]"
                />
              </div>

              {/* Checkbox mặc định */}
              <label className="flex items-center gap-3 cursor-pointer py-1 select-none">
                <input
                  id="modalIsDefault"
                  type="checkbox"
                  checked={modalIsDefault}
                  onChange={(e) => setModalIsDefault(e.target.checked)}
                  className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                />
                <span className="text-xs text-on-surface dark:text-[#ded5c8] font-medium">
                  Đặt làm địa chỉ giao hàng mặc định cho các đơn gốm
                </span>
              </label>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container dark:border-[var(--dark-border)]">
                <button
                  type="button"
                  onClick={handleCloseAddressModal}
                  className="px-5 py-2.5 rounded-xl bg-surface-container dark:bg-[var(--dark-bg-card)] text-on-surface dark:text-[#ded5c8] text-sm font-medium hover:bg-surface-container-high dark:hover:bg-[var(--dark-bg-card-hover)] transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAddress}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold shadow-md hover:bg-[#ea8a4b] active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">check</span>
                  {isSubmittingAddress ? 'Đang lưu...' : 'Lưu địa chỉ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN XÓA ĐỊA CHỈ (HỘP THOẠI NỔI TÙY CHỈNH) */}
      {addressToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-stone-950/40 backdrop-blur-sm"
            onClick={() => setAddressToDelete(null)}
          />
          <div className="relative w-full max-w-md bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-[#ebdcd0] dark:border-[var(--dark-border)] p-6 shadow-2xl z-10 space-y-4 font-sans animate-scaleUp">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">delete</span>
              </div>
              <div className="space-y-1">
                <h3 className="font-serif text-lg font-bold text-[#26201b] dark:text-[#f6f0e8]">Xóa địa chỉ nhận hàng</h3>
                <p className="text-xs text-[#735e4d] dark:text-[#ded5c8] leading-relaxed">
                  Quý khách có chắc chắn muốn gỡ bỏ địa chỉ{' '}
                  <strong className="text-[#26201b] dark:text-[#f6f0e8]">"{addressToDelete.addressDetail}"</strong> khỏi sổ địa chỉ?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAddressToDelete(null)}
                className="px-4 py-2 rounded-lg bg-[#f0e7dc] dark:bg-[var(--dark-bg-card-elevated)] hover:bg-[#e4d6c5] dark:hover:bg-[var(--dark-bg-card-hover)] text-[#524337] dark:text-[#ded5c8] text-xs font-semibold transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAddress}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-all"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

