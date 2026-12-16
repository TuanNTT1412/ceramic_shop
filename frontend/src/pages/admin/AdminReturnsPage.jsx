import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import { returnApi } from '../../api';
import { formatCurrency, formatDate } from '../../utils/format';
import { printReturnAiReport } from '../../utils/printReturnReport';
import { useToast } from '../../context';
import { TableSkeletonRows } from '../../components/ui';
import { RETURN_STATUS, RETURN_STATUS_MAP } from '../../constants';

const AI_ORIGIN = (import.meta.env.VITE_AI_URL || 'https://ai.gomsuhuunhat.io.vn').replace(/\/+$/, '');
const resolveAiImageUrl = (url) => {
  if (typeof url !== 'string' || !url.trim()) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${AI_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const AdminReturnsPage = () => {
  const toast = useToast();

  const [returnsList, setReturnsList] = useState(() => {
    const cached = returnApi.getCachedAdminReturns({ includeDrafts: true });
    const data = cached?.data?.data || cached?.data;
    return Array.isArray(data) ? data : [];
  });
  const [isLoading, setIsLoading] = useState(() => !returnApi.getCachedAdminReturns({ includeDrafts: true }));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL'); // ALL, TICKET_SUBMITTED, APPROVED, REJECTED, DRAFT_INSPECTING
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Modal Chi tiết & Phê duyệt
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [aiImageMode, setAiImageMode] = useState('raw'); // 'raw' | 'overlay'
  const [previewImage, setPreviewImage] = useState(null); // { url, label }

  // Tải danh sách ticket từ Backend (bao gồm cả phiếu đang chụp AI để tab Đang chụp AI hiển thị chính xác)
  const fetchReturns = async () => {
    try {
      setIsRefreshing(true);
      const res = await returnApi.adminGetAllReturns({ includeDrafts: true });
      const data = res.data?.data || res.data || [];
      setReturnsList(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Lỗi khi tải danh sách phiếu đổi trả:', err);
      toast.error('Không thể nạp danh sách yêu cầu đổi trả từ máy chủ');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, []);

  // Lọc theo Tab & Từ khóa tìm kiếm
  const filteredReturns = useMemo(() => {
    return returnsList.filter((item) => {
      const matchTab = activeTab === 'ALL' || item.status === activeTab;
      const q = deferredSearchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        item.returnCode?.toLowerCase().includes(q) ||
        item.order?.orderCode?.toLowerCase().includes(q) ||
        item.customer?.name?.toLowerCase().includes(q) ||
        item.customer?.email?.toLowerCase().includes(q) ||
        item.orderDetail?.productName?.toLowerCase().includes(q);

      return matchTab && matchSearch;
    });
  }, [returnsList, activeTab, deferredSearchQuery]);

  // Đếm theo trạng thái
  const counts = useMemo(() => {
    return {
      all: returnsList.length,
      submitted: returnsList.filter((r) => r.status === 'TICKET_SUBMITTED').length,
      approved: returnsList.filter((r) => r.status === 'APPROVED').length,
      rejected: returnsList.filter((r) => r.status === 'REJECTED').length,
      draft: returnsList.filter((r) => r.status === 'DRAFT_INSPECTING').length,
    };
  }, [returnsList]);

  // Mở modal xem chi tiết
  const handleOpenDetail = (ticket) => {
    setSelectedTicket(ticket);
    const defaultRefund =
      ticket.refund?.refundAmount ||
      ticket.aiInspection?.estimatedRefundAmount ||
      ticket.orderDetail?.subTotal ||
      (ticket.orderDetail?.unitPrice ? ticket.orderDetail.unitPrice * (ticket.orderDetail.quantity || 1) : 0);

    setRefundAmountInput(String(defaultRefund || ''));
    setAdminNoteInput(ticket.adminNote || '');
    setIsDetailModalOpen(true);
  };

  const handleExportPdf = async () => {
    if (!selectedTicket?.aiInspection || isExportingPdf) return;
    try {
      setIsExportingPdf(true);
      await printReturnAiReport(selectedTicket, resolveAiImageUrl);
    } catch (err) {
      console.error('Lỗi khi xuất báo cáo PDF:', err);
      toast.error(err?.message || 'Không thể mở bản in PDF cho biên bản này');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Xử lý Phê duyệt hoàn tiền (APPROVED)
  const handleApprove = async () => {
    if (!selectedTicket) return;

    try {
      setIsProcessingAction(true);
      const amount = Number(refundAmountInput) || 0;
      const res = await returnApi.adminApproveReturn(selectedTicket.id, {
        refundAmount: amount,
        adminNote: adminNoteInput.trim() || 'Đã duyệt yêu cầu hoàn trả',
      });

      toast.success(res.data?.message || 'Duyệt hoàn tiền thành công!');
      setIsDetailModalOpen(false);
      fetchReturns();
    } catch (err) {
      console.error('Lỗi khi duyệt hoàn tiền:', err);
      toast.error(err.response?.data?.message || 'Không thể duyệt yêu cầu hoàn tiền');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Xử lý Từ chối yêu cầu (REJECTED)
  const handleReject = async () => {
    if (!selectedTicket) return;

    try {
      setIsProcessingAction(true);
      const res = await returnApi.adminRejectReturn(selectedTicket.id, {
        adminNote: adminNoteInput.trim() || 'Từ chối yêu cầu đổi trả',
      });

      toast.success(res.data?.message || 'Đã từ chối yêu cầu trả hàng');
      setIsDetailModalOpen(false);
      fetchReturns();
    } catch (err) {
      console.error('Lỗi khi từ chối yêu cầu:', err);
      toast.error(err.response?.data?.message || 'Không thể từ chối yêu cầu');
    } finally {
      setIsProcessingAction(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* 1. Header Trang & Thao tác làm mới */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-outline-variant/40">
        <div>
          <span className="font-label text-xs uppercase tracking-widest text-primary font-bold">
            Kiểm Toán Hậu Mãi & Giám Định AI
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface mt-1">
            Quản Lý Đổi Trả & Sổ Cái Hoàn Tiền
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            Theo dõi các phiếu đổi trả từ khách hàng, soi kết quả phân tích nứt men của AI Module 4 và kích hoạt bút toán hoàn tiền.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchReturns}
            disabled={isRefreshing}
            className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/40 text-on-surface text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-[16px] ${isRefreshing ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span>{isRefreshing ? 'Đang làm mới...' : 'Làm mới'}</span>
          </button>
        </div>
      </div>

      {/* 2. Thẻ tóm tắt chỉ số nhanh */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[var(--dark-bg-card)] border border-outline-variant/40 dark:border-[var(--dark-border)] shadow-xs">
          <div className="text-xs text-on-surface-variant font-medium">Tổng Ticket</div>
          <div className="text-2xl font-bold font-headline text-on-surface mt-1">{counts.all}</div>
          <div className="text-[11px] text-on-surface-variant mt-0.5">Toàn bộ lịch sử</div>
        </div>

        <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 shadow-xs">
          <div className="text-xs text-blue-800 dark:text-blue-300 font-medium flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></span>
            Chờ Duyệt (Pending)
          </div>
          <div className="text-2xl font-bold font-headline text-blue-900 dark:text-blue-200 mt-1">{counts.submitted}</div>
          <div className="text-[11px] text-blue-700 dark:text-blue-400 mt-0.5">Khách đã nộp ảnh AI</div>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 shadow-xs">
          <div className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Đã Duyệt Hoàn Tiền</div>
          <div className="text-2xl font-bold font-headline text-emerald-900 dark:text-emerald-200 mt-1">{counts.approved}</div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">Đã ghi sổ Refund</div>
        </div>

        <div className="p-4 rounded-2xl bg-rose-50/60 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 shadow-xs">
          <div className="text-xs text-rose-800 dark:text-rose-300 font-medium">Đã Từ Chối</div>
          <div className="text-2xl font-bold font-headline text-rose-900 dark:text-rose-200 mt-1">{counts.rejected}</div>
          <div className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">Không đạt điều kiện</div>
        </div>
      </div>

      {/* 3. Thanh Lọc Trạng Thái & Ô Tìm Kiếm */}
      <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-outline-variant/40 dark:border-[var(--dark-border)] shadow-xs p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          {[
            { id: 'ALL', label: `Tất cả (${counts.all})` },
            { id: 'TICKET_SUBMITTED', label: `Chờ duyệt (${counts.submitted})` },
            { id: 'APPROVED', label: `Đã duyệt (${counts.approved})` },
            { id: 'REJECTED', label: `Đã từ chối (${counts.rejected})` },
            { id: 'DRAFT_INSPECTING', label: `Đang chụp AI (${counts.draft})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Input Tìm kiếm */}
        <div className="w-full md:w-72 relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm mã ticket, mã đơn, khách..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-outline-variant/40 dark:border-[var(--dark-border)] bg-surface dark:bg-[var(--dark-bg-card)] focus:bg-white dark:focus:bg-[var(--dark-bg-card-elevated)] dark:text-[#FAF3EA] focus:outline-none focus:border-primary transition-all"
          />
        </div>
      </div>

      {/* 4. Bảng Dữ Liệu Ticket */}
      <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl border border-outline-variant/40 dark:border-[var(--dark-border)] shadow-xs overflow-hidden">
        {!isLoading && filteredReturns.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-2xl">assignment_late</span>
            </div>
            <h4 className="font-headline text-base font-semibold text-on-surface">
              Không tìm thấy phiếu yêu cầu đổi trả nào
            </h4>
            <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
              {searchQuery
                ? 'Không có kết quả khớp với từ khóa tìm kiếm của bạn.'
                : 'Chưa có yêu cầu đổi trả hàng nào trong trạng thái này.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container border-b border-outline-variant/40 text-[11px] font-label uppercase tracking-wider text-on-surface-variant">
                  <th className="py-3.5 px-4 font-bold">Mã Phiếu / Ngày</th>
                  <th className="py-3.5 px-4 font-bold">Đơn Hàng & Khách</th>
                  <th className="py-3.5 px-4 font-bold">Tác Phẩm Yêu Cầu</th>
                  <th className="py-3.5 px-4 font-bold">Giám Định AI</th>
                  <th className="py-3.5 px-4 font-bold">Trạng Thái</th>
                  <th className="py-3.5 px-4 font-bold text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {isLoading ? (
                  <TableSkeletonRows
                    rows={6}
                    cols={6}
                    loadingLabel="Đang tải danh sách đổi trả..."
                  />
                ) : filteredReturns.map((ticket) => {
                  const statusMeta = RETURN_STATUS_MAP[ticket.status] || {
                    label: ticket.status,
                    color: 'bg-stone-50 text-stone-700',
                  };

                  const damageScore = ticket.aiInspection?.aiDamageScore !== undefined
                    ? `${(ticket.aiInspection.aiDamageScore * 100).toFixed(1)}%`
                    : null;

                  return (
                    <tr
                      key={ticket.id}
                      className="hover:bg-surface-container/50 transition-colors"
                    >
                      {/* Mã Phiếu & Thời gian */}
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-bold text-primary">
                          {ticket.returnCode}
                        </div>
                        <div className="text-[11px] text-on-surface-variant mt-0.5">
                          {formatDate(ticket.createdAt, true)}
                        </div>
                      </td>

                      {/* Đơn hàng & Khách hàng */}
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-semibold text-on-surface">
                          {ticket.order?.orderCode || 'N/A'}
                        </div>
                        <div className="text-on-surface-variant truncate max-w-[150px]">
                          {ticket.customer?.name || ticket.customer?.email || 'Khách vãng lai'}
                        </div>
                      </td>

                      {/* Tác phẩm */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-on-surface truncate max-w-[200px]" title={ticket.orderDetail?.productName}>
                          {ticket.orderDetail?.productName || 'Tác phẩm gốm'}
                        </div>
                        <div className="text-on-surface-variant mt-0.5">
                          Giá: {formatCurrency(ticket.orderDetail?.unitPrice)} • SL: {ticket.orderDetail?.quantity || 1}
                        </div>
                      </td>

                      {/* Giám định AI */}
                      <td className="py-3.5 px-4">
                        {ticket.aiInspection ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-rose-700">
                                Lỗi: {damageScore}
                              </span>
                              {ticket.aiInspection.aiDefectType && (
                                <span className="text-[10px] uppercase font-mono px-1 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                  {ticket.aiInspection.aiDefectType}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              Ước tính: <strong className="text-on-surface">{formatCurrency(ticket.aiInspection.estimatedRefundAmount)}</strong>
                            </div>
                          </div>
                        ) : (
                          <span className="text-on-surface-variant italic">Chưa nạp ảnh AI</span>
                        )}
                      </td>

                      {/* Trạng thái */}
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium ${statusMeta.color}`}>
                          {statusMeta.dotColor && (
                            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColor}`}></span>
                          )}
                          <span>{statusMeta.label}</span>
                        </span>
                      </td>

                      {/* Thao tác */}
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(ticket)}
                          className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-white border border-outline-variant/40 text-on-surface font-semibold transition-all cursor-pointer inline-flex items-center gap-1"
                        >
                          <span>Chi tiết</span>
                          <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. MODAL CHI TIẾT TICKET & PHÊ DUYỆT */}
      {isDetailModalOpen && selectedTicket && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-3xl shadow-2xl border border-outline-variant/40 dark:border-[var(--dark-border)] w-full max-w-3xl overflow-hidden animate-scaleUp my-8">
            {/* Modal Header */}
            <div className="p-6 border-b border-outline-variant/40 dark:border-[var(--dark-border)] bg-[#fdfbf7] dark:bg-[var(--dark-bg-card-elevated)] flex items-start justify-between">
              <div>
                <span className="font-label text-xs uppercase tracking-widest text-primary font-bold">
                  Hồ Sơ Yêu Cầu Trả Hàng
                </span>
                <h3 className="font-headline text-xl font-bold text-on-surface mt-0.5 flex items-center gap-2">
                  <span>Phiếu: {selectedTicket.returnCode}</span>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-sans font-medium ${RETURN_STATUS_MAP[selectedTicket.status]?.color || 'bg-stone-100'}`}>
                    {RETURN_STATUS_MAP[selectedTicket.status]?.label || selectedTicket.status}
                  </span>
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
              {/* Thông tin đơn hàng & Khách */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-surface-container/40 border border-outline-variant/30 text-xs">
                <div>
                  <span className="text-on-surface-variant">Khách hàng:</span>
                  <div className="font-bold text-on-surface text-sm mt-0.5">
                    {selectedTicket.customer?.name || 'Khách vãng lai'}
                  </div>
                  <div className="text-on-surface-variant">{selectedTicket.customer?.email}</div>
                </div>

                <div>
                  <span className="text-on-surface-variant">Đơn hàng gốc:</span>
                  <div className="font-mono font-bold text-on-surface text-sm mt-0.5">
                    {selectedTicket.order?.orderCode}
                  </div>
                  <div className="text-on-surface-variant">
                    Tác phẩm: {selectedTicket.orderDetail?.productName}
                  </div>
                </div>

                <div>
                  <span className="text-on-surface-variant">Lý do khách chọn:</span>
                  <div className="font-semibold text-rose-800 dark:text-rose-300 mt-0.5">
                    {selectedTicket.reason}
                  </div>
                </div>

                <div>
                  <span className="text-on-surface-variant">Thời gian nộp:</span>
                  <div className="text-on-surface mt-0.5">
                    {formatDate(selectedTicket.createdAt, true)}
                  </div>
                </div>

                {selectedTicket.customerNote && (
                  <div className="sm:col-span-2 pt-2 border-t border-outline-variant/30">
                    <span className="text-on-surface-variant">Mô tả của khách:</span>
                    <p className="italic text-on-surface mt-0.5 bg-white dark:bg-[var(--dark-bg-card-elevated)] p-2.5 rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)]">
                      "{selectedTicket.customerNote}"
                    </p>
                  </div>
                )}
              </div>

              {/* KẾT QUẢ AI GIÁM ĐỊNH */}
              {selectedTicket.aiInspection ? (
                <div className="space-y-4 p-5 rounded-2xl bg-amber-50/40 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-amber-700 dark:text-amber-400">smart_toy</span>
                      <h4 className="font-headline text-base font-bold text-on-surface">
                        Kết Quả Phân Tích AI Module 4
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white dark:bg-[var(--dark-bg-card-elevated)] border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200">
                        Thiệt hại: {(Number(selectedTicket.aiInspection.aiDamageScore || 0) * 100).toFixed(1)}%
                      </span>
                      <button
                        type="button"
                        onClick={handleExportPdf}
                        disabled={isExportingPdf}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-primary text-white hover:bg-primary-hover transition-colors cursor-pointer disabled:opacity-60"
                        title="Xuất biên bản giám định AI bản gọn chuẩn A4 (Lưu PDF / In)"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {isExportingPdf ? 'progress_activity' : 'picture_as_pdf'}
                        </span>
                        <span>{isExportingPdf ? 'Đang tạo PDF...' : 'Xuất báo cáo PDF'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Tóm tắt Output Thuật Toán */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[var(--dark-bg-card-elevated)] border border-amber-200/70 dark:border-amber-900/40">
                      <div className="text-[10px] uppercase tracking-wider text-on-surface-variant">Kết luận AI</div>
                      <div
                        className={`font-bold mt-0.5 ${
                          selectedTicket.aiInspection.aiDetectedDamage
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {selectedTicket.aiInspection.aiDetectedDamage ? 'Phát hiện hư hại' : 'Nguyên vẹn'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[var(--dark-bg-card-elevated)] border border-amber-200/70 dark:border-amber-900/40">
                      <div className="text-[10px] uppercase tracking-wider text-on-surface-variant">Phân loại lỗi</div>
                      <div className="font-mono font-bold text-on-surface mt-0.5 truncate" title={selectedTicket.aiInspection.aiDefectType || 'INTACT'}>
                        {selectedTicket.aiInspection.aiDefectType || 'INTACT'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[var(--dark-bg-card-elevated)] border border-amber-200/70 dark:border-amber-900/40">
                      <div className="text-[10px] uppercase tracking-wider text-on-surface-variant">Số lỗi (Post-3D)</div>
                      <div className="font-mono font-bold text-on-surface mt-0.5">
                        {Array.isArray(selectedTicket.aiInspection.defectDetails)
                          ? selectedTicket.aiInspection.defectDetails.length
                          : 0}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/90 dark:bg-[var(--dark-bg-card-elevated)] border border-amber-200/70 dark:border-amber-900/40">
                      <div className="text-[10px] uppercase tracking-wider text-on-surface-variant">Phiên giám định</div>
                      <div
                        className="font-mono text-[11px] font-semibold text-on-surface mt-0.5 truncate"
                        title={selectedTicket.aiInspection.captureSessionId || 'N/A'}
                      >
                        {selectedTicket.aiInspection.captureSessionId || 'N/A'}
                      </div>
                    </div>
                  </div>

                  {/* 4 Góc Ảnh AI Chụp + Tab chuyển Ảnh gốc / Ảnh AI khoanh vùng + Zoom Lightbox */}
                  {(selectedTicket.aiInspection.capturedImages || selectedTicket.aiInspection.resultImages) && (() => {
                    const captured = selectedTicket.aiInspection.capturedImages || {};
                    const resultImgs = selectedTicket.aiInspection.resultImages || {};
                    const hasOverlay = ['front', 'back', 'left', 'right'].some((k) => Boolean(resultImgs[k]));
                    const sides = [
                      { key: 'truoc', altKey: 'front', label: 'TRƯỚC' },
                      { key: 'sau', altKey: 'back', label: 'SAU' },
                      { key: 'trai', altKey: 'left', label: 'TRÁI' },
                      { key: 'phai', altKey: 'right', label: 'PHẢI' },
                    ];
                    return (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-on-surface">
                            Ảnh 4 góc căn chỉnh AI <span className="font-normal text-on-surface-variant">(bấm vào ảnh để phóng to)</span>:
                          </div>
                          {hasOverlay && (
                            <div className="inline-flex rounded-lg border border-amber-300/80 dark:border-amber-800 bg-white dark:bg-[var(--dark-bg-card-elevated)] p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setAiImageMode('raw')}
                                className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                                  aiImageMode === 'raw'
                                    ? 'bg-primary text-white'
                                    : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                              >
                                Ảnh chụp gốc
                              </button>
                              <button
                                type="button"
                                onClick={() => setAiImageMode('overlay')}
                                className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                                  aiImageMode === 'overlay'
                                    ? 'bg-primary text-white'
                                    : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                              >
                                Ảnh AI khoanh lỗi
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {sides.map(({ key, altKey, label }) => {
                            const rawUrl = resolveAiImageUrl(captured[key] || captured[altKey]);
                            const overlayUrl = resolveAiImageUrl(resultImgs[altKey]);
                            const displayUrl = aiImageMode === 'overlay' && overlayUrl ? overlayUrl : rawUrl;
                            return (
                              <div
                                key={key}
                                onClick={() => displayUrl && setPreviewImage({ url: displayUrl, label: `Góc ${label}` })}
                                className={`aspect-square rounded-xl overflow-hidden bg-white dark:bg-[var(--dark-bg-card-elevated)] border border-outline-variant/40 dark:border-[var(--dark-border)] relative group ${
                                  displayUrl ? 'cursor-zoom-in' : ''
                                }`}
                              >
                                {displayUrl ? (
                                  <>
                                    <img
                                      src={displayUrl}
                                      alt={`Góc ${label}`}
                                      onError={(e) => {
                                        if (rawUrl && e.currentTarget.src !== rawUrl) {
                                          e.currentTarget.src = rawUrl;
                                        }
                                      }}
                                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                    />
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPreviewImage({ url: displayUrl, label: `Góc ${label}` });
                                      }}
                                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-black/60 hover:bg-black/80 text-white flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity cursor-pointer"
                                      title="Phóng to ảnh"
                                    >
                                      <span className="material-symbols-outlined text-[16px]">zoom_in</span>
                                    </button>
                                  </>
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[11px] text-on-surface-variant">
                                    Trống
                                  </div>
                                )}
                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] uppercase tracking-wider font-mono">
                                  {label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Chi tiết output thuật toán phát hiện khuyết tật */}
                  <div className="text-xs space-y-1.5">
                    <span className="font-semibold text-on-surface">Chi tiết khuyết tật thuật toán phát hiện:</span>
                    {Array.isArray(selectedTicket.aiInspection.defectDetails) &&
                    selectedTicket.aiInspection.defectDetails.length > 0 ? (
                      <div className="overflow-x-auto rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-white dark:bg-[var(--dark-bg-card-elevated)]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-amber-50/80 dark:bg-amber-950/40 text-on-surface-variant uppercase text-[10px]">
                            <tr>
                              <th className="px-2.5 py-1.5">Loại lỗi</th>
                              <th className="px-2.5 py-1.5">Góc chụp</th>
                              <th className="px-2.5 py-1.5">Diện tích</th>
                              <th className="px-2.5 py-1.5">Độ tin cậy / Nguồn</th>
                              <th className="px-2.5 py-1.5">BBox (x, y, w, h)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant/20 font-mono">
                            {selectedTicket.aiInspection.defectDetails.map((df, idx) => {
                              const conf =
                                typeof df.confidence === 'number'
                                  ? `${(df.confidence <= 1 ? df.confidence * 100 : df.confidence).toFixed(1)}%`
                                  : typeof df.score === 'number'
                                  ? `${(df.score <= 1 ? df.score * 100 : df.score).toFixed(1)}%`
                                  : '—';
                              const bboxStr = Array.isArray(df.bbox)
                                ? `[${df.bbox.map((v) => Math.round(v)).join(', ')}]`
                                : '—';
                              return (
                                <tr key={idx}>
                                  <td className="px-2.5 py-1.5 font-bold text-rose-700 dark:text-rose-300">
                                    {df.label || df.category || 'DEFECT'}
                                  </td>
                                  <td className="px-2.5 py-1.5 uppercase">{df.view || '—'}</td>
                                  <td className="px-2.5 py-1.5">
                                    {typeof df.area_pixels === 'number' ? `${df.area_pixels.toFixed(0)} px` : '—'}
                                  </td>
                                  <td className="px-2.5 py-1.5">
                                    {conf}
                                    {df.source || df.pillar ? ` (${df.source || df.pillar})` : ''}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-on-surface-variant">{bboxStr}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[15px]">verified</span>
                        <span>Không phát hiện khuyết tật trên cả 4 góc chụp (0 cảnh báo).</span>
                      </div>
                    )}
                  </div>

                  <div className="text-xs flex items-center justify-between pt-2 border-t border-amber-200/60 dark:border-amber-900/50">
                    <span className="text-on-surface-variant">Mức tiền AI ước lượng hoàn trả:</span>
                    <span className="font-mono font-bold text-sm text-primary">
                      {formatCurrency(selectedTicket.aiInspection.estimatedRefundAmount)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-stone-50 dark:bg-[var(--dark-bg-card-elevated)] border border-stone-200 dark:border-[var(--dark-border)] text-xs text-on-surface-variant italic">
                  Chưa có dữ liệu giám định AI cho phiếu này (Khách chưa quét mã nộp ảnh).
                </div>
              )}

              {/* SỔ CÁI HOÀN TIỀN (NẾU ĐÃ APPROVED) */}
              {selectedTicket.refund && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 space-y-2 text-xs">
                  <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                    <span>Đã Ghi Sổ Cái Hoàn Tiền (Refund Ledger)</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-emerald-800 dark:text-emerald-300">Số tiền đã hoàn:</span>
                    <strong className="font-mono text-emerald-900 dark:text-emerald-200 text-base">
                      {formatCurrency(selectedTicket.refund.refundAmount)}
                    </strong>
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Người duyệt: {selectedTicket.refund.performedBy || 'STAFF'} • Thời gian: {formatDate(selectedTicket.refund.createdAt, true)}
                  </div>
                  {selectedTicket.refund.adminNote && (
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 pt-1 border-t border-emerald-200 dark:border-emerald-900/50">
                      Ghi chú duyệt: {selectedTicket.refund.adminNote}
                    </div>
                  )}
                </div>
              )}

              {/* KHỐI HÀNH ĐỘNG DUYỆT (CHỈ HIỂN THỊ KHI CHƯA TERMINAL) */}
              {selectedTicket.status !== 'APPROVED' && selectedTicket.status !== 'REJECTED' && (
                <div className="space-y-4 pt-4 border-t border-outline-variant/40 dark:border-[var(--dark-border)]">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-on-surface mb-1">
                        Số Tiền Hoàn Trả (VND) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        value={refundAmountInput}
                        onChange={(e) => setRefundAmountInput(e.target.value)}
                        placeholder="Nhập số tiền hoàn trả..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant/50 dark:border-[var(--dark-border)] text-xs font-mono font-bold bg-[#fdfbf7] dark:bg-[var(--dark-bg-card-elevated)] dark:text-[#FAF3EA] focus:bg-white dark:focus:bg-[var(--dark-bg-card-hover)] focus:outline-none focus:border-primary"
                      />
                      <span className="text-[11px] text-on-surface-variant mt-1 block">
                        Mặc định lấy theo mức AI ước lượng hoặc toàn bộ giá trị món đồ gốm.
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-on-surface mb-1">
                        Ghi Chú Của Quản Trị Viên / Nhân Viên Kho
                      </label>
                      <textarea
                        rows={2}
                        value={adminNoteInput}
                        onChange={(e) => setAdminNoteInput(e.target.value)}
                        placeholder="Ghi chú lý do duyệt hoặc từ chối..."
                        className="w-full p-3 rounded-xl border border-outline-variant/50 dark:border-[var(--dark-border)] text-xs bg-[#fdfbf7] dark:bg-[var(--dark-bg-card-elevated)] dark:text-[#FAF3EA] focus:bg-white dark:focus:bg-[var(--dark-bg-card-hover)] focus:outline-none focus:border-primary resize-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={handleReject}
                      className="px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[16px]">cancel</span>
                      <span>Từ Chối Ticket</span>
                    </button>

                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={handleApprove}
                      className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {isProcessingAction ? (
                        <>
                          <span className="material-symbols-outlined text-[16px] animate-spin">
                            progress_activity
                          </span>
                          <span>Đang xử lý...</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[16px]">check_circle</span>
                          <span>Duyệt Hoàn Tiền & Ghi Sổ Cái</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LIGHTBOX PHÓNG TO ẢNH 4 GÓC */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white text-xs px-1">
              <span className="font-semibold tracking-wide uppercase">{previewImage.label}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors"
                >
                  <span>Mở tab mới</span>
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                  title="Đóng"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>
            <img
              src={previewImage.url}
              alt={previewImage.label}
              className="max-h-[82vh] max-w-full rounded-xl object-contain bg-black/40 shadow-2xl border border-white/15"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminReturnsPage;
