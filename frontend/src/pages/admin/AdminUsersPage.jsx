import React, { useState, useEffect, useMemo } from 'react';
import { userApi } from '../../api';
import { useToast, useAdminFilter } from '../../context';
import { AdminButton } from '../../components/layout';
import { TableSkeletonRows } from '../../components/ui';
import { formatDate, formatPhoneNumber } from '../../utils/format';

const getInitials = (name) => {
  if (!name) return 'GM';
  const parts = name.trim().split(' ');
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const formatAdminUsers = (rawList) => {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  return rawList.map((u) => ({
    id: u.id,
    code: u.id.startsWith('USR-') ? u.id : `#${u.id.slice(-4).toUpperCase()}`,
    name: u.name || 'Người dùng',
    email: u.email,
    phone: u.phone ? formatPhoneNumber(u.phone) : null,
    role: u.role || 'CUSTOMER',
    avatar: u.avatar || null,
    isActive: u.isActive !== false,
    tier:
      u.role === 'ADMIN'
        ? 'Ban Quản Trị'
        : u.role === 'STAFF'
        ? 'Nhân Viên'
        : 'Hội Viên',
    accumulatedSpend: u.accumulatedSpend ?? null,
    createdAt: u.createdAt || new Date().toISOString(),
    address: u.address || null,
    _count: {
      orders: u._count?.orders ?? null,
      reviews: u._count?.reviews ?? null,
      addresses: u._count?.addresses ?? null,
    },
    recentOrder: u.recentOrder || null,
    recentReview: u.recentReview || null,
  }));
};

export const AdminUsersPage = () => {
  const toast = useToast();

  // Danh sách người dùng trong hệ thống từ máy chủ
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Bộ lọc tìm kiếm & Vai trò & Trạng thái từ AdminFilterContext
  const {
    searchQuery = '',
    setSearchQuery,
    userFilters,
    setUserFilters,
  } = useAdminFilter();

  const selectedRole = userFilters?.role || '';
  const selectedStatus = userFilters?.status || '';


  // Phân trang
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [totalUsers, setTotalUsers] = useState(0);
  const [reload, setReload] = useState(0);

  // Drawer xem chi tiết hồ sơ người dùng
  const [selectedUserForDrawer, setSelectedUserForDrawer] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Modal xác nhận khóa / mở khóa tài khoản
  const [selectedUserForStatus, setSelectedUserForStatus] = useState(null);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const search = searchQuery.trim();
  const isActive = selectedStatus === '' ? undefined : selectedStatus === 'ACTIVE';
  const filters = useMemo(() => ({
    search: search || undefined,
    role: selectedRole || undefined,
    isActive,
  }), [search, selectedRole, isActive]);

  useEffect(() => { setCurrentPage(1); }, [filters]);

  useEffect(() => {
    let active = true;
    setIsRefreshing(true);
    const timer = setTimeout(async () => {
      try {
        const response = await userApi.adminGetUsers({ ...filters, page: currentPage, limit: itemsPerPage });
        if (!response.success || !Array.isArray(response.data) || !response.pagination) {
          throw new Error('Phản hồi danh sách tài khoản không hợp lệ');
        }
        if (!active) return;
        const lastPage = Math.max(1, response.pagination.totalPages);
        if (currentPage > lastPage) {
          setCurrentPage(lastPage);
          return;
        }
        setUsers(formatAdminUsers(response.data));
        setTotalUsers(response.pagination.total);
      } catch (error) {
        if (active) {
          setUsers([]);
          setTotalUsers(0);
          toast.error(error.response?.data?.message || 'Không thể tải danh sách tài khoản.');
        }
      } finally {
        if (active) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [filters, currentPage, reload, toast]);

  const totalPages = Math.max(1, Math.ceil(totalUsers / itemsPerPage));
  const paginatedUsers = users;

  const paginationPages = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (currentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (currentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
  }, [totalPages, currentPage]);

  const handleResetFilters = () => {
    if (setSearchQuery) setSearchQuery('');
    setUserFilters({
      role: '',
      status: '',
    });
    setCurrentPage(1);
    setReload(value => value + 1);
    toast.info('Đã làm mới bộ lọc và khôi phục danh sách khách hàng.');
  };

  // ==========================================================================
  // MỞ DRAWER CHI TIẾT HỒ SƠ KHÁCH HÀNG
  // ==========================================================================
  const handleOpenDrawer = (user) => {
    setSelectedUserForDrawer(user);
    setIsDrawerOpen(true);
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
  };

  // ==========================================================================
  // XỬ LÝ KHÓA / MỞ KHÓA TÀI KHOẢN (PATCH /api/users/admin/:id/status)
  // ==========================================================================
  const handlePromptToggleStatus = (user) => {
    // Ràng buộc bảo mật: Không được phép khóa tài khoản ADMIN
    if (user.role === 'ADMIN' && user.isActive) {
      toast.warning('Quy tắc bảo mật: Không được phép khóa tài khoản Quản trị viên (ADMIN)!');
      return;
    }
    setSelectedUserForStatus(user);
    setIsStatusModalOpen(true);
  };

  const applyConfirmedUserChange = (data) => {
    setSelectedUserForDrawer((user) => {
      if (user?.id !== data.id) return user;
      const [updated] = formatAdminUsers([{ ...user, ...data, phone: null }]);
      return { ...updated, phone: user.phone };
    });
    setReload(value => value + 1);
  };

  const handleConfirmToggleStatus = async () => {
    if (!selectedUserForStatus || isUpdatingStatus) return;
    const { id, isActive } = selectedUserForStatus;
    setIsUpdatingStatus(true);
    try {
      const result = await userApi.adminUpdateUserStatus(id, !isActive);
      if (!result.success || result.data?.id !== id || result.data.isActive !== !isActive) {
        throw new Error('Phản hồi cập nhật tài khoản không hợp lệ.');
      }
      applyConfirmedUserChange(result.data);
      toast.success(isActive ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
      setIsStatusModalOpen(false);
      setSelectedUserForStatus(null);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Cập nhật tài khoản thất bại.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleExportExcel = async () => {
    const exported = [];
    try {
      let totalPages;
      for (let page = 1; page === 1 || page <= totalPages; page++) {
        const result = await userApi.adminGetUsers({ ...filters, page, limit: 100 });
        if (!result.success || !Array.isArray(result.data) || !result.pagination) {
          throw new Error('Phản hồi danh sách tài khoản không hợp lệ');
        }
        exported.push(...formatAdminUsers(result.data));
        totalPages = result.pagination.totalPages;
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Không thể xuất danh sách tài khoản.');
      return;
    }
    if (exported.length === 0) {
      toast.warning('Không có dữ liệu tài khoản phù hợp để xuất.');
      return;
    }

    const headers = [
      'Mã Tài Khoản',
      'Họ Và Tên',
      'Email',
      'Số Điện Thoại',
      'Vai Trò',
      'Hạng Thành Viên',
      'Trạng Thái',
      'Số Đơn Hàng',
      'Số Đánh Giá',
      'Địa Chỉ',
      'Ngày Tham Gia',
    ];

    const rows = exported.map((u) => [
      u.code,
      `"${u.name}"`,
      u.email,
      u.phone,
      u.role,
      `"${u.tier}"`,
      u.isActive ? 'Đang hoạt động' : 'Đã khóa',
      u._count.orders,
      u._count.reviews,
      `"${u.address.replace(/"/g, '""')}"`,
      formatDate(u.createdAt, false),
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `Huu_Nhat_KhachHang_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success(`Đã xuất danh sách ${exported.length} tài khoản hội viên (.csv) thành công!`);
  };

  return (
    <div className="flex flex-col w-full pb-16 font-body text-on-background animate-fadeIn">
      {/* ========================================================= */}
      {/* 1. PAGE HEADER & BREADCRUMB                              */}
      {/* ========================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pt-2 pb-8 border-b border-outline-variant/30">
        <div>
          <h1 className="text-3xl lg:text-4xl font-headline font-bold text-on-surface tracking-tight">
            Quản Lý Khách Hàng &amp; Tài Khoản
          </h1>
          <p className="max-w-2xl text-xs md:text-sm text-on-surface-variant font-body mt-1 leading-relaxed">
            Xem hồ sơ hội viên, nghệ nhân và quản lý trạng thái tài khoản.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 shrink-0">
          <AdminButton
            variant="secondary"
            icon="file_download"
            onClick={handleExportExcel}
            title="Xuất file danh sách tài khoản định dạng Excel/CSV"
          >
            Xuất Excel
          </AdminButton>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 4. USERS MASTER DATA TABLE                                */}
      {/* ========================================================= */}
      <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-xs overflow-hidden w-full mt-8">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left text-xs font-body">
            <thead className="bg-surface-container-low text-on-surface-variant font-label uppercase tracking-wider text-[11px] border-b border-outline-variant/30 select-none">
              <tr>
                <th className="py-3.5 px-5 font-semibold">Thành Viên</th>
                <th className="py-3.5 px-4 font-semibold">Email &amp; Liên Hệ</th>
                <th className="py-3.5 px-4 font-semibold">Vai Trò</th>
                <th className="py-3.5 px-4 font-semibold">Ngày Tham Gia</th>
                <th className="py-3.5 px-5 font-semibold text-right">Thao Tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20 font-body">
              {isLoading || isRefreshing ? (
                <TableSkeletonRows
                  rows={5}
                  cols={5}
                  loadingLabel="Đang tải danh sách tài khoản từ máy chủ..."
                />
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-4xl text-outline mb-2">
                      person_off
                    </span>
                    <p className="text-sm font-medium">
                      Không tìm thấy tài khoản phù hợp với điều kiện lọc.
                    </p>
                    <button
                      onClick={handleResetFilters}
                      className="mt-3 text-xs text-primary font-semibold hover:underline"
                    >
                      Xóa bộ lọc để xem toàn bộ
                    </button>
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((user) => {
                  const roleName =
                    user.role === 'ADMIN'
                      ? 'Quản Trị Viên'
                      : user.role === 'STAFF'
                      ? 'Nghệ Nhân'
                      : 'Khách Hàng';

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-surface-container-low/40 transition-colors group"
                    >
                      {/* Cột 1: Thông tin thành viên */}
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary font-bold flex items-center justify-center shrink-0 text-xs border border-primary/20">
                            {getInitials(user.name)}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-semibold text-on-surface truncate">
                              {user.name}
                            </span>
                            <span className="text-[11px] text-on-surface-variant/70">
                              {user.code}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Cột 2: Email & Sổ địa chỉ */}
                      <td className="py-4 px-4">
                        <div className="flex flex-col">
                          <span className="text-xs text-on-surface truncate max-w-[210px]">
                            {user.email}
                          </span>
                          <span className="text-[11px] text-on-surface-variant inline-flex items-center gap-1 mt-0.5">
                            <span className="material-symbols-outlined text-[13px] text-outline">
                              location_on
                            </span>
                            {user._count?.addresses || 1} địa chỉ nhận gốm
                          </span>
                        </div>
                      </td>

                      {/* Cột 3: Vai trò */}
                      <td className="py-4 px-4 text-xs font-medium text-on-surface">
                        {roleName}
                      </td>

                      {/* Cột 4: Ngày tham gia */}
                      <td className="py-4 px-4 text-on-surface-variant text-[11px]">
                        {formatDate(user.createdAt, false) || '15/03/2024'}
                      </td>

                      {/* Cột 5: Thao tác */}
                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => handleOpenDrawer(user)}
                            title="Xem chi tiết hồ sơ hội viên"
                            aria-label="Xem chi tiết hồ sơ hội viên"
                            className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[17px]">
                              visibility
                            </span>
                          </button>


                          {user.isActive ? (
                            <button
                              type="button"
                              onClick={() => handlePromptToggleStatus(user)}
                              title="Khóa tài khoản"
                              aria-label="Khóa tài khoản"
                              className="w-8 h-8 rounded-lg hover:bg-error-container text-on-surface-variant hover:text-error transition-colors inline-flex items-center justify-center cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[17px]">
                                lock
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handlePromptToggleStatus(user)}
                              title="Mở khóa tài khoản"
                              aria-label="Mở khóa tài khoản"
                              className="w-8 h-8 rounded-lg hover:bg-emerald-50 text-emerald-700 hover:text-emerald-800 transition-colors inline-flex items-center justify-center cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[17px]">
                                lock_open
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ========================================================= */}
        {/* TABLE FOOTER & PHÂN TRANG (PAGINATION)                    */}
        {/* ========================================================= */}
        <div className="px-5 py-3.5 bg-surface-container-lowest border-t border-outline-variant/30 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 text-xs text-on-surface-variant">
          <div className="shrink-0 whitespace-nowrap">
            Hiển thị{' '}
            <span className="font-semibold text-on-surface">
              {totalUsers === 0
                ? '0'
                : `${((currentPage - 1) * itemsPerPage + 1).toLocaleString('vi-VN')} - ${Math.min(
                    currentPage * itemsPerPage,
                    totalUsers
                  ).toLocaleString('vi-VN')}`}
            </span>{' '}
            trong tổng số{' '}
            <span className="font-semibold text-on-surface">{totalUsers.toLocaleString('vi-VN')}</span> tài khoản
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                setCurrentPage((p) => Math.max(1, p - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container transition-colors text-on-surface disabled:opacity-40 disabled:cursor-not-allowed border border-outline-variant/30 cursor-pointer"
              title="Trang trước"
            >
              <span className="material-symbols-outlined text-[16px]">chevron_left</span>
            </button>

            {paginationPages.map((pageNum, idx) =>
              pageNum === '...' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="w-8 h-8 flex items-center justify-center text-xs text-on-surface-variant font-medium select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => {
                    setCurrentPage(pageNum);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`min-w-[32px] h-8 px-2 rounded-lg flex items-center justify-center text-xs font-semibold transition-all cursor-pointer ${
                    pageNum === currentPage
                      ? 'bg-primary text-on-primary shadow-sm shadow-primary/20'
                      : 'hover:bg-surface-container text-on-surface border border-transparent'
                  }`}
                >
                  {pageNum}
                </button>
              )
            )}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => {
                setCurrentPage((p) => Math.min(totalPages, p + 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-surface-container-low hover:bg-surface-container transition-colors text-on-surface disabled:opacity-40 disabled:cursor-not-allowed border border-outline-variant/30 cursor-pointer"
              title="Trang sau"
            >
              <span className="material-symbols-outlined text-[16px]">chevron_right</span>
            </button>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 5. ARTISANAL EDITORIAL BANNER                             */}
      {/* ========================================================= */}
      <section className="mt-8 bg-surface-container-low p-6 rounded-2xl border border-outline-variant/30 flex flex-col md:flex-row items-center justify-between gap-6 shadow-[0_2px_16px_rgba(58,48,42,0.02)]">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 shrink-0 rounded-2xl overflow-hidden shadow-sm border border-outline-variant/40">
            <div
              className="w-full h-full bg-cover bg-center"
              style={{
                backgroundImage:
                  "url('https://lh3.googleusercontent.com/aida-public/AB6AXuBR5cgeP5TN8_iNsW-8qzgQIRE6W7h1Zla5XCfj2UpJgdO2kBzux7kbb0EPgY0NxnVMEGDqBhTQseCyeAVw2j2gf1aQCQS30181NIjL_nUyG8KizdcwfRS1sZYY-IAwepCECLKGqDDdMymon4uGVVl9aLpfhSLLkTegwdlrIAGJjOB1_YKUSraFr1SeBX6r_4xs2qdULSrQmBLYpYUhwcUxCt0MTwcdTozgwG2vdN8K')",
              }}
            />
          </div>
          <div>
            <h4 className="font-headline text-lg font-semibold text-on-surface">
              Chính Sách Khách Hàng Thân Thiết Hữu Nhật
            </h4>
            <p className="text-xs text-on-surface-variant max-w-xl mt-0.5 leading-relaxed font-light">
              Khách hàng đạt tổng doanh thu từ 10.000.000₫ được tự động nâng hạng{' '}
              <strong className="font-semibold text-on-surface">Hội Viên Thấu Quang</strong> với đặc
              quyền đặt trước các tác phẩm gốm sứ nghệ thuật giới hạn và tham quan xưởng chế tác Bát Tràng.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono px-3 py-1.5 rounded-lg bg-surface-container-lowest text-outline border border-outline-variant/40">
            Role Auth: STRICT_RBAC_ENABLED
          </span>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 6. SLIDE-OVER DRAWER: CHI TIẾT HỒ SƠ NGƯỜI DÙNG          */}
      {/* ========================================================= */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          {/* Backdrop mờ */}
          <div
            className="fixed inset-0 bg-inverse-surface/30 backdrop-blur-xs transition-opacity duration-300 animate-fadeIn"
            onClick={handleCloseDrawer}
          />

          <aside className="fixed top-0 right-0 h-full w-full max-w-md bg-surface-container-lowest shadow-2xl z-50 flex flex-col border-l border-outline-variant/30 animate-slideInRight">
            {/* Drawer Header */}
            <div className="p-6 bg-surface-container-low flex items-center justify-between border-b border-outline-variant/30">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase font-label tracking-widest text-primary font-bold">
                  Hồ Sơ Chi Tiết
                </span>
                <h3 className="font-headline text-2xl font-bold text-on-surface">
                  {selectedUserForDrawer?.name}
                </h3>
                <span className="text-xs font-mono text-on-surface-variant">
                  {selectedUserForDrawer?.code}
                </span>
              </div>
              <button
                onClick={handleCloseDrawer}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
                title="Đóng hồ sơ"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              {/* Thống kê đơn & chi tiêu của người dùng */}
              <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between border border-outline-variant/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-headline font-bold">
                    <span className="material-symbols-outlined text-[20px]">receipt_long</span>
                  </div>
                  <div>
                    <span className="text-xs font-bold text-on-surface block">
                      {selectedUserForDrawer?.role === 'ADMIN'
                        ? 'Ban Quản Trị Hệ Thống'
                        : selectedUserForDrawer?.role === 'STAFF'
                        ? 'Nhân Viên Điều Vận'
                        : 'Khách Hàng'}
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      Tổng chi tiêu:{' '}
                      {selectedUserForDrawer?.accumulatedSpend !== null
                        ? new Intl.NumberFormat('vi-VN', {
                            style: 'currency',
                            currency: 'VND',
                          }).format(selectedUserForDrawer.accumulatedSpend)
                        : '0 ₫'}{' '}
                      • {selectedUserForDrawer?._count?.orders ?? 0} đơn thành công
                    </span>
                  </div>
                </div>
              </div>

              {/* Contact & Addresses */}
              <div className="space-y-3">
                <span className="text-xs font-bold text-on-surface tracking-wide uppercase text-[11px] block">
                  Thông Tin Liên Hệ &amp; Giao Gốm
                </span>
                <div className="bg-surface-container-low p-4 rounded-xl space-y-2.5 border border-outline-variant/30">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-primary">mail</span>
                    <span className="font-mono text-on-surface font-medium">
                      {selectedUserForDrawer?.email}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-primary">phone</span>
                    <span className="text-on-surface font-medium font-mono">
                      {selectedUserForDrawer?.phone ? formatPhoneNumber(selectedUserForDrawer.phone) : 'Chưa có'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2 pt-1">
                    <span className="material-symbols-outlined text-[16px] text-primary mt-0.5">
                      location_on
                    </span>
                    <div className="flex-1">
                      <span className="font-medium text-on-surface block">Địa chỉ mặc định:</span>
                      <span className="text-on-surface-variant leading-relaxed">
                        {selectedUserForDrawer?.address || 'Chưa cập nhật địa chỉ'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent Order Snapshot */}
              {selectedUserForDrawer?.recentOrder && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-on-surface tracking-wide uppercase text-[11px]">
                      Đơn Tác Phẩm Gần Nhất
                    </span>
                    <span
                      onClick={() =>
                        toast.info(
                          `Xem toàn bộ ${selectedUserForDrawer._count.orders} đơn hàng của ${selectedUserForDrawer.name}`
                        )
                      }
                      className="text-[11px] text-primary hover:underline cursor-pointer font-medium"
                    >
                      Xem tất cả ({selectedUserForDrawer?._count?.orders || 0})
                    </span>
                  </div>
                  <div className="bg-surface-container-low p-4 rounded-xl space-y-3 border border-outline-variant/30">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-on-surface">
                        {selectedUserForDrawer.recentOrder.code}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-100 text-amber-800">
                        {selectedUserForDrawer.recentOrder.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <img
                        src={selectedUserForDrawer.recentOrder.image}
                        alt="Tác phẩm"
                        className="w-12 h-12 rounded-lg object-cover shrink-0 border border-outline-variant/40"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-on-surface truncate">
                          {selectedUserForDrawer.recentOrder.productName}
                        </p>
                        <p className="text-[11px] text-on-surface-variant">
                          {selectedUserForDrawer.recentOrder.spec}
                        </p>
                      </div>
                      <span className="font-semibold text-primary">
                        {new Intl.NumberFormat('vi-VN', {
                          style: 'currency',
                          currency: 'VND',
                        }).format(selectedUserForDrawer.recentOrder.amount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Recent Review Snapshot */}
              {selectedUserForDrawer?.recentReview && (
                <div className="space-y-3">
                  <span className="text-xs font-bold text-on-surface tracking-wide uppercase text-[11px]">
                    Đánh Giá Gần Nhất
                  </span>
                  <div className="bg-surface-container-low p-4 rounded-xl space-y-2 border border-outline-variant/30">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: selectedUserForDrawer.recentReview.rating || 5 }).map(
                          (_, i) => (
                            <span
                              key={i}
                              className="material-symbols-outlined text-[15px]"
                              style={{ fontVariationSettings: "'FILL' 1" }}
                            >
                              star
                            </span>
                          )
                        )}
                      </div>
                      <span className="text-[11px] text-outline font-mono">
                        {selectedUserForDrawer.recentReview.date}
                      </span>
                    </div>
                    <p className="italic text-on-surface text-[12px] leading-relaxed">
                      "{selectedUserForDrawer.recentReview.comment}"
                    </p>
                    <span className="text-[11px] text-on-surface-variant block font-medium">
                      Tác phẩm: {selectedUserForDrawer.recentReview.productName}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Drawer Footer Actions */}
            <div className="p-4 bg-surface-container-low border-t border-outline-variant/30 flex items-center gap-3">
              <button
                onClick={handleCloseDrawer}
                className="flex-1 py-2.5 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold tracking-wide transition-colors shadow-sm"
              >
                Đóng Hồ Sơ
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ========================================================= */}
      {/* 7. MODAL: XÁC NHẬN KHÓA / MỞ KHÓA TÀI KHOẢN              */}
      {/* ========================================================= */}
      {isStatusModalOpen && selectedUserForStatus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-xs transition-opacity animate-fadeIn"
            onClick={() => !isUpdatingStatus && setIsStatusModalOpen(false)}
          />

          <div className="relative bg-surface-container-lowest max-w-md w-full rounded-2xl p-6 shadow-2xl space-y-4 z-10 border border-outline-variant/40 animate-scaleUp">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                selectedUserForStatus.isActive
                  ? 'bg-error-container text-error'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              <span className="material-symbols-outlined text-[24px]">
                {selectedUserForStatus.isActive ? 'warning' : 'lock_open'}
              </span>
            </div>

            <div>
              <h3 className="font-headline text-xl font-bold text-on-surface">
                {selectedUserForStatus.isActive
                  ? 'Xác nhận khóa tài khoản?'
                  : 'Xác nhận mở khóa tài khoản?'}
              </h3>
              <p className="text-xs text-on-surface-variant mt-2 leading-relaxed">
                {selectedUserForStatus.isActive
                  ? `Tài khoản của ${selectedUserForStatus.name} (${selectedUserForStatus.email}) sẽ bị khóa ngay lập tức. Người dùng sẽ bị chấm dứt phiên làm việc và không thể đặt gốm sứ nghệ thuật.`
                  : `Khôi phục quyền truy cập cho ${selectedUserForStatus.name}. Khách hàng sẽ có thể đăng nhập và tiếp tục trải nghiệm không gian Gốm Sứ Nghệ Thuật Hữu Nhật.`}
              </p>
            </div>

            {/* Thông tin nhanh của user */}
            <div className="p-3 bg-surface-container-low rounded-xl text-xs flex items-center gap-3 border border-outline-variant/30">
              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">
                {getInitials(selectedUserForStatus.name)}
              </div>
              <div>
                <span className="font-bold text-on-surface block">
                  {selectedUserForStatus.name}
                </span>
                <span className="text-[11px] font-mono text-on-surface-variant">
                  {selectedUserForStatus.email}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={() => setIsStatusModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-on-surface bg-surface-container-low hover:bg-surface-container transition-colors border border-outline-variant/30 disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isUpdatingStatus}
                onClick={handleConfirmToggleStatus}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-on-primary transition-colors shadow-sm disabled:opacity-50 ${
                  selectedUserForStatus.isActive
                    ? 'bg-error hover:bg-tertiary'
                    : 'bg-primary hover:bg-primary-container'
                }`}
              >
                {isUpdatingStatus
                  ? 'Đang thực thi...'
                  : selectedUserForStatus.isActive
                  ? 'Khóa tài khoản ngay (PATCH /status)'
                  : 'Mở khóa tài khoản (PATCH /status)'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default AdminUsersPage;
