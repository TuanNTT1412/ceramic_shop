import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { orderApi, returnApi } from '../../api';
import { formatCurrency } from '../../utils/format';
import { useToast } from '../../context';
import { RETURN_REASONS, ROUTES } from '../../constants';

const DEFECT_TYPE_LABELS = {
  CRACK: 'Vết nứt',
  CHIP: 'Vết mẻ',
  STAIN: 'Vết ố / bẩn',
  RIBBON: 'Dị vật',
  THREAD: 'Dị vật dạng sợi',
  DEFECTIVE: 'Phát hiện khuyết tật',
  INTACT: 'Nguyên vẹn',
};

const formatDefectTypeVi = (rawType) => {
  if (!rawType) return 'Không phát hiện';
  return String(rawType)
    .split(',')
    .map((part) => {
      const k = part.trim().toUpperCase();
      return DEFECT_TYPE_LABELS[k] || part.trim();
    })
    .filter(Boolean)
    .join(', ');
};

export const ReturnRequestPage = () => {
  const { orderId } = useParams();
  const [searchParams] = useSearchParams();
  const preferredDetailId = searchParams.get('detailId');
  const navigate = useNavigate();
  const toast = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [order, setOrder] = useState(null);
  const [eligibleDetailIds, setEligibleDetailIds] = useState([]);
  const [selectedDetailId, setSelectedDetailId] = useState('');
  const [reason, setReason] = useState(RETURN_REASONS[0].value);
  const [customerNote, setCustomerNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Kết quả sau khi tạo ticket
  const [createdResult, setCreatedResult] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [syncedReturn, setSyncedReturn] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const syncedSessionRef = useRef(null);

  const captureUrl = createdResult?.captureUrl;
  const aiOrigin = useMemo(() => {
    if (!captureUrl) return null;
    try {
      return new URL(captureUrl).origin;
    } catch {
      return null;
    }
  }, [captureUrl]);

  const isAiDone =
    aiStatus?.pipeline_status === 'ready' || aiStatus?.pipeline_status === 'done';

  const resolveAiMediaUrl = useCallback((url) => {
    if (typeof url !== 'string' || !url.trim()) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (!aiOrigin) return url;
    return `${aiOrigin}${url.startsWith('/') ? '' : '/'}${url}`;
  }, [aiOrigin]);

  const buildInspectionPayload = useCallback((statusData, sessionId) => {
    const views = statusData?.views || {};
    const capturedFromStatus = statusData?.captured_images || {};
    const capturedImages = {
      truoc: resolveAiMediaUrl(capturedFromStatus.truoc || views.front?.url) || null,
      sau: resolveAiMediaUrl(capturedFromStatus.sau || views.back?.url) || null,
      trai: resolveAiMediaUrl(capturedFromStatus.trai || views.left?.url) || null,
      phai: resolveAiMediaUrl(capturedFromStatus.phai || views.right?.url) || null,
    };

    const rawResultImages = statusData?.result_images || {};
    const rawAnnotatedImages = statusData?.annotated_images || {};
    const resultImages = {};
    ['front', 'back', 'left', 'right'].forEach((k) => {
      const rUrl = resolveAiMediaUrl(rawResultImages[k]);
      const aUrl = resolveAiMediaUrl(rawAnnotatedImages[k] || rawResultImages[`annotated_${k}`]);
      if (rUrl) resultImages[k] = rUrl;
      if (aUrl) resultImages[`annotated_${k}`] = aUrl;
    });

    const aiDetectedDamage = Boolean(statusData?.is_damaged);
    const rawScore =
      typeof statusData?.ai_damage_score === 'number'
        ? statusData.ai_damage_score
        : typeof statusData?.damage_percentage === 'number'
        ? statusData.damage_percentage / 100
        : 0;
    const aiDamageScore = Math.max(0, Math.min(1, Number(rawScore.toFixed(4)) || 0));

    return {
      captureSessionId: sessionId,
      capturedImages,
      aiDetectedDamage,
      aiDamageScore,
      aiDefectType: statusData?.defect_type || (aiDetectedDamage ? 'DEFECTIVE' : 'INTACT'),
      customerAgreedWithAi: true,
      defectDetails: Array.isArray(statusData?.defect_details) ? statusData.defect_details : [],
      resultImages,
    };
  }, [resolveAiMediaUrl]);

  const syncAiInspectionToShop = useCallback(async (statusData, forceRetry = false) => {
    const returnId = createdResult?.returnRequest?.id;
    const sessionId = createdResult?.captureSessionId;
    if (!returnId || !sessionId || !statusData) return;
    if (!forceRetry && syncedSessionRef.current === sessionId) return;

    syncedSessionRef.current = sessionId;
    setSyncState('syncing');
    try {
      const payload = buildInspectionPayload(statusData, sessionId);
      const res = await returnApi.submitAiInspection(returnId, payload);
      const updated = res?.data?.data || res?.data || null;
      if (updated) setSyncedReturn(updated);
      setSyncState('synced');
    } catch (err) {
      // Nếu webhook đã lưu từ trước, đọc lại chi tiết phiếu từ DB để xác nhận
      try {
        const detailRes = await returnApi.getMyReturnDetail(returnId);
        const existing = detailRes?.data?.data || detailRes?.data || null;
        if (existing?.aiInspection && existing.status !== 'DRAFT_INSPECTING') {
          setSyncedReturn(existing);
          setSyncState('synced');
          return;
        }
      } catch {
        // bỏ qua lỗi phụ
      }
      console.error('Lỗi đồng bộ kết quả AI về hệ thống:', err);
      syncedSessionRef.current = null;
      setSyncState('error');
    }
  }, [createdResult?.returnRequest?.id, createdResult?.captureSessionId, buildInspectionPayload]);

  useEffect(() => {
    const sessionId = createdResult?.captureSessionId;
    if (!sessionId || !aiOrigin) return;

    let isMounted = true;
    let timer = null;

    const pollSessionStatus = async () => {
      try {
        const res = await fetch(`${aiOrigin}/api/session/${sessionId}/status`);
        if (!isMounted) return;

        if (res.status === 404) {
          setAiStatus(null);
          return;
        }
        if (!res.ok) return;

        const data = await res.json();
        if (!isMounted) return;
        setAiStatus(data);

        if (data?.pipeline_status === 'ready' || data?.pipeline_status === 'done') {
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
          syncAiInspectionToShop(data);
        } else if (data?.pipeline_status === 'error') {
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời khi polling
      }
    };

    pollSessionStatus();
    timer = setInterval(pollSessionStatus, 2500);

    return () => {
      isMounted = false;
      if (timer) clearInterval(timer);
    };
  }, [createdResult?.captureSessionId, aiOrigin, syncAiInspectionToShop]);

  useEffect(() => {
    if (!orderId) {
      navigate(ROUTES.MY_ORDERS);
      return;
    }

    let active = true;
    const fetchOrder = async () => {
      setIsLoading(true);
      setEligibleDetailIds([]);
      setSelectedDetailId('');
      try {
        const [orderResponse, eligibility] = await Promise.all([
          orderApi.getMyOrderDetail(orderId),
          returnApi.getEligibleItems(),
        ]);
        if (!orderResponse.success || !orderResponse.data || !eligibility.success || !Array.isArray(eligibility.data)) {
          throw new Error('Phản hồi điều kiện đổi trả không hợp lệ');
        }
        if (!active) return;
        const orderData = orderResponse.data;
        if (orderData.orderStatus !== 'COMPLETED') {
          toast.warning('Chỉ đơn hàng đã giao thành công mới được yêu cầu đổi trả.');
          navigate(ROUTES.MY_ORDERS);
          return;
        }

        const eligibleIds = eligibility.data
          .filter((item) => item.orderId === orderData.id)
          .map((item) => item.orderDetailId);
        setOrder(orderData);
        setEligibleDetailIds(eligibleIds);
        setSelectedDetailId(eligibleIds.includes(preferredDetailId) ? preferredDetailId : eligibleIds[0] || '');
      } catch (error) {
        if (!active) return;
        toast.error(error.response?.data?.message || 'Không thể kiểm tra điều kiện đổi trả.');
        navigate(ROUTES.MY_ORDERS);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    fetchOrder();
    return () => { active = false; };
  }, [orderId, preferredDetailId, navigate, toast]);

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!eligibleDetailIds.includes(selectedDetailId)) {
      toast.error('Vui lòng chọn một tác phẩm bạn muốn yêu cầu trả');
      return;
    }

    try {
      setIsSubmitting(true);
      const eligibility = await returnApi.getEligibleItems();
      if (!eligibility.success || !Array.isArray(eligibility.data)) {
        throw new Error('Không thể xác minh điều kiện đổi trả.');
      }
      const eligibleIds = eligibility.data.filter((item) => item.orderId === orderId).map((item) => item.orderDetailId);
      setEligibleDetailIds(eligibleIds);
      if (!eligibleIds.includes(selectedDetailId)) {
        setSelectedDetailId('');
        toast.warning('Sản phẩm đã hết hạn hoặc không còn đủ điều kiện đổi trả.');
        return;
      }
      const res = await returnApi.initiateReturn({
        orderId,
        orderDetailId: selectedDetailId,
        reason,
        customerNote: customerNote.trim() || undefined,
      });

      if (!res.success || !res.data?.returnRequest) throw new Error('Phản hồi tạo yêu cầu đổi trả không hợp lệ.');
      syncedSessionRef.current = null;
      setSyncState('idle');
      setSyncedReturn(null);
      setAiStatus(null);
      setCreatedResult(res.data);
      toast.success('Khởi tạo yêu cầu trả hàng thành công! Vui lòng quét mã QR để giám định ảnh.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Lỗi khi gửi yêu cầu đổi trả:', err);
      toast.error(err.response?.data?.message || err.message || 'Có lỗi xảy ra khi tạo yêu cầu đổi trả');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <span className="material-symbols-outlined text-4xl text-primary animate-spin">
          progress_activity
        </span>
        <p className="font-sans text-xs tracking-wider uppercase text-on-surface-variant dark:text-[#FAF3EA] font-medium">
          Đang nạp thông tin đơn hàng...
        </p>
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="min-h-screen bg-[#faf6f0] dark:bg-[var(--dark-bg-page)] py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-on-surface-variant dark:text-[#FAF3EA]">
          <Link to={ROUTES.HOME} className="hover:text-primary transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <Link to={ROUTES.MY_ORDERS} className="hover:text-primary transition-colors">
            Đơn hàng của tôi
          </Link>
          <span>/</span>
          <span className="text-on-surface dark:text-[#FAF3EA] font-semibold">Yêu Cầu Đổi Trả & Giám Định AI</span>
        </nav>

        {/* Header Title */}
        <div className="border-b border-outline-variant/50 dark:border-[var(--dark-border)] pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-label text-xs uppercase tracking-widest text-[#8a705b] dark:text-[#c5a059] font-bold">
                Quy Trình Hậu Mãi Minh Bạch
              </span>
              <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface dark:text-[#FAF3EA] mt-1">
                Yêu Cầu Đổi Trả & Giám Định AI
              </h1>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-surface-container dark:bg-[var(--dark-bg-card)] border border-outline-variant/40 dark:border-[var(--dark-border)] text-xs text-on-surface-variant dark:text-[#FAF3EA] font-mono">
              Mã đơn: <span className="font-bold text-primary">{order.orderCode}</span>
            </div>
          </div>
          <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mt-2 max-w-2xl">
            Tất cả tác phẩm gốm sứ thủ công tại Hữu Nhật đều được hỗ trợ đổi trả nếu gặp sự cố vận chuyển hoặc nứt nung. Hệ thống tích hợp AI thị giác máy tính Module 4 để phân tích vết nứt và đề xuất mức hoàn tiền minh bạch.
          </p>
        </div>

        {/* THÀNH CÔNG: ĐÃ TẠO TICKET VÀ HIỂN THỊ MÃ QR CHỤP ẢNH AI */}
        {createdResult ? (
          <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] p-6 sm:p-10 space-y-8 animate-fadeIn">
            <div className="text-center max-w-xl mx-auto space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto shadow-inner">
                <span className="material-symbols-outlined text-3xl">check_circle</span>
              </div>
              <h2 className="font-headline text-2xl font-bold text-on-surface dark:text-[#FAF3EA]">
                {isAiDone
                  ? 'Giám Định AI Hoàn Tất'
                  : 'Đã Khởi Tạo Phiếu Đổi Trả Thành Công'}
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                Mã phiếu trả hàng của bạn là{' '}
                <strong className="text-primary font-mono text-sm px-2 py-0.5 rounded bg-primary/10">
                  {createdResult.returnRequest?.returnCode || 'RET-PENDING'}
                </strong>
                {isAiDone
                  ? '. Hệ thống AI Module 4 đã hoàn tất phân tích 4 góc tác phẩm và gửi kết quả về xưởng để xét duyệt hoàn tiền.'
                  : '. Hãy thực hiện quét mã QR dưới đây bằng điện thoại để tiến hành chụp ảnh 4 góc tác phẩm.'}
              </p>
            </div>

            {/* QR Code Container (tự ẩn khi AI đã giám định xong) */}
            {!isAiDone && (
              <div className="max-w-md mx-auto p-6 rounded-2xl bg-[#fdfbf7] dark:bg-[var(--dark-bg-page)] border-2 border-dashed border-primary/30 flex flex-col items-center text-center space-y-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">qr_code_scanner</span>
                  Quét Mã QR Bằng Camera Điện Thoại
                </span>

                {createdResult.qrCode ? (
                  <div className="p-3 bg-white dark:bg-[var(--dark-bg-card)] rounded-xl shadow-md border border-outline-variant/40 dark:border-[var(--dark-border)]">
                    <img
                      src={createdResult.qrCode}
                      alt="Mã QR Chụp Ảnh AI"
                      className="w-56 h-56 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-56 h-56 bg-surface-container dark:bg-[var(--dark-bg-card)] flex items-center justify-center text-xs text-on-surface-variant dark:text-[#FAF3EA]">
                    Đang tạo mã QR...
                  </div>
                )}

                <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] font-mono">
                  Mã tác phẩm nạp AI: <strong>{createdResult.productCode || 'B1'}</strong>
                </p>

                {/* Link trực tiếp cho máy tính / test */}
                {createdResult.captureUrl && (
                  <a
                    href={createdResult.captureUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-primary hover:text-primary-hover font-semibold underline underline-offset-4"
                  >
                    <span>Hoặc mở trực tiếp trang chụp ảnh AI trên trình duyệt</span>
                    <span className="material-symbols-outlined text-[14px]">north_east</span>
                  </a>
                )}
              </div>
            )}

            {/* Trạng thái & 4 góc ảnh realtime từ AI Server */}
            <div className="space-y-4 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface-container/60 dark:bg-[var(--dark-bg-page)] border border-outline-variant/40 dark:border-[var(--dark-border)]">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      isAiDone
                        ? 'bg-emerald-500'
                        : aiStatus?.pipeline_status === 'error'
                        ? 'bg-rose-500'
                        : 'bg-amber-500 animate-pulse'
                    }`}
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-on-surface dark:text-[#FAF3EA]">
                      {!aiStatus
                        ? 'Đang chờ điện thoại quét mã QR...'
                        : isAiDone
                        ? 'Đã phân tích AI hoàn tất!'
                        : aiStatus.pipeline_status === 'error'
                        ? 'Có lỗi trong quá trình phân tích AI'
                        : aiStatus.pipeline_step || 'Đang nhận ảnh 4 góc từ điện thoại...'}
                    </div>
                    {aiStatus && !isAiDone && aiStatus.pipeline_status !== 'error' && aiStatus.pipeline_step && (
                      <div className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70 mt-0.5">
                        Trạng thái: {aiStatus.status} {aiStatus.queue_size > 0 ? `• Hàng chờ: ${aiStatus.queue_size}` : ''}
                      </div>
                    )}
                    {isAiDone && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {syncState === 'syncing'
                          ? 'Đang lưu kết quả giám định vào hệ thống đơn hàng...'
                          : syncState === 'synced'
                          ? 'Hồ sơ giám định đã được lưu vào hệ thống và chuyển về xưởng xét duyệt.'
                          : syncState === 'error'
                          ? 'Chưa đồng bộ được kết quả vào đơn hàng — vui lòng bấm "Lưu kết quả" bên cạnh.'
                          : 'Đã hoàn tất phân tích 4 góc tác phẩm.'}
                      </div>
                    )}
                  </div>
                </div>

                {isAiDone && (
                  <div className="flex items-center gap-2 shrink-0">
                    {syncState === 'error' && (
                      <button
                        type="button"
                        onClick={() => syncAiInspectionToShop(aiStatus, true)}
                        className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Lưu kết quả lại
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(ROUTES.MY_ORDERS)}
                      className="px-3.5 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Xem đơn hàng
                    </button>
                  </div>
                )}
              </div>

              {/* Bảng thống kê kết quả giám định AI dành riêng cho khách hàng (không chuyển sang trang nội bộ AI) */}
              {isAiDone && (() => {
                const aiRec = syncedReturn?.aiInspection;
                const isDamaged =
                  typeof aiRec?.aiDetectedDamage === 'boolean'
                    ? aiRec.aiDetectedDamage
                    : Boolean(aiStatus?.is_damaged);
                const damageScore =
                  typeof aiRec?.aiDamageScore === 'number'
                    ? aiRec.aiDamageScore
                    : typeof aiStatus?.ai_damage_score === 'number'
                    ? aiStatus.ai_damage_score
                    : typeof aiStatus?.damage_percentage === 'number'
                    ? aiStatus.damage_percentage / 100
                    : 0;
                const damagePct = Number((damageScore * 100).toFixed(2));
                const itemTotal =
                  syncedReturn?.orderDetail?.subTotal ??
                  createdResult?.returnRequest?.orderDetail?.subTotal ??
                  createdResult?.returnRequest?.subTotal ??
                  (createdResult?.returnRequest?.unitPrice || 0) * (createdResult?.returnRequest?.quantity || 1);
                const estimatedRefund =
                  aiRec?.estimatedRefundAmount != null
                    ? aiRec.estimatedRefundAmount
                    : isDamaged
                    ? Math.round(itemTotal * damageScore)
                    : 0;
                const defectTypeText = formatDefectTypeVi(
                  aiRec?.aiDefectType || aiStatus?.defect_type || (isDamaged ? 'DEFECTIVE' : 'INTACT')
                );
                const totalDefects =
                  typeof aiStatus?.total_defects === 'number'
                    ? aiStatus.total_defects
                    : Array.isArray(aiRec?.defectDetails)
                    ? aiRec.defectDetails.length
                    : 0;

                return (
                  <div className="rounded-xl border border-outline-variant/50 dark:border-[var(--dark-border)] bg-[#fdfbf7] dark:bg-[var(--dark-bg-page)] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 dark:border-[var(--dark-border)] pb-3">
                      <div className="text-xs font-bold uppercase tracking-wider text-on-surface dark:text-[#FAF3EA]">
                        Bảng Thống Kê Kết Quả Giám Định AI
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                          isDamaged
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {isDamaged ? `Phát hiện hư hại (${totalDefects} vị trí)` : 'Nguyên vẹn (0 khuyết tật)'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3.5 rounded-lg bg-white dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)]">
                        <div className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70">
                          Tỷ lệ hư hại bề mặt
                        </div>
                        <div className={`text-lg font-bold font-mono mt-1 ${isDamaged ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {damagePct}%
                        </div>
                      </div>

                      <div className="p-3.5 rounded-lg bg-white dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)]">
                        <div className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70">
                          Phân loại tình trạng
                        </div>
                        <div className="text-sm font-bold text-on-surface dark:text-[#FAF3EA] mt-1.5">
                          {defectTypeText}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-lg bg-white dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)]">
                        <div className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70">
                          Dự tính số tiền hoàn trả
                        </div>
                        <div className="text-lg font-bold font-mono text-primary mt-1">
                          {formatCurrency(estimatedRefund)}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-on-surface-variant dark:text-[#FAF3EA]/70">
                      * Giá trị sản phẩm: <strong>{formatCurrency(itemTotal)}</strong>. Mức hoàn tiền trên là ước tính sơ bộ từ hệ thống AI; số tiền cuối cùng sẽ được xưởng xác nhận khi duyệt phiếu.
                    </p>
                  </div>
                );
              })()}

              {/* Lưới 4 ảnh sản phẩm: không lỗi hiện ảnh chụp gốc, có lỗi hiện ảnh khoanh vùng lỗi + phóng to ngay tại trang */}
              {(() => {
                const aiRec = syncedReturn?.aiInspection;
                const defectList = Array.isArray(aiRec?.defectDetails)
                  ? aiRec.defectDetails
                  : Array.isArray(aiStatus?.defect_details)
                  ? aiStatus.defect_details
                  : [];
                const defectViews = new Set(
                  defectList.map((d) => String(d?.view || '').toLowerCase()).filter(Boolean)
                );
                const resultImgs = aiRec?.resultImages || aiStatus?.result_images || {};
                const annotatedImgs = aiStatus?.annotated_images || {};

                return (
                  <div className="space-y-2">
                    {isAiDone && (
                      <div className="text-xs font-semibold text-on-surface dark:text-[#FAF3EA]">
                        Ảnh sản phẩm 4 góc{' '}
                        <span className="text-[11px] font-normal text-on-surface-variant dark:text-[#FAF3EA]/70">
                          (góc có lỗi được tô khoanh vùng màu đỏ/cam — nhấn vào ảnh để phóng to)
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { key: 'front', capKey: 'truoc', label: 'Trước' },
                        { key: 'back', capKey: 'sau', label: 'Sau' },
                        { key: 'left', capKey: 'trai', label: 'Trái' },
                        { key: 'right', capKey: 'phai', label: 'Phải' },
                      ].map((slot) => {
                        const view = aiStatus?.views?.[slot.key];
                        const rawSrc = resolveAiMediaUrl(
                          aiRec?.capturedImages?.[slot.capKey] ||
                            aiStatus?.captured_images?.[slot.capKey] ||
                            view?.url
                        );
                        const singleAnnSrc = resolveAiMediaUrl(
                          annotatedImgs[slot.key] || resultImgs[`annotated_${slot.key}`]
                        );
                        const tripletSrc = resolveAiMediaUrl(resultImgs[slot.key]);
                        const hasDefect =
                          isAiDone && (defectViews.has(slot.key) || defectViews.has(slot.capKey));
                        const hasProcessedImg = Boolean(isAiDone && (singleAnnSrc || tripletSrc));
                        const isAnnotated = Boolean(hasDefect && hasProcessedImg);
                        const isTripletPanel = Boolean(hasProcessedImg && !singleAnnSrc && tripletSrc);
                        const imgSrc = hasProcessedImg ? singleAnnSrc || tripletSrc : rawSrc;
                        const isUploaded = Boolean(imgSrc) && (isAiDone || view?.status === 'uploaded');
                        const slotDefects = defectList.filter((d) => {
                          const dv = String(d?.view || '').toLowerCase();
                          return dv === slot.key || dv === slot.capKey;
                        });

                        return (
                          <div
                            key={slot.key}
                            onClick={() => {
                              if (!isUploaded) return;
                              setPreviewImage({
                                url: imgSrc,
                                fallbackUrl: rawSrc,
                                label: `Góc ${slot.label}${isAnnotated ? ' — Phát hiện khuyết tật' : isAiDone ? ' — Nguyên vẹn' : ''}`,
                                isTripletPanel,
                                defects: slotDefects,
                              });
                            }}
                            className={`rounded-xl border border-outline-variant/40 dark:border-[var(--dark-border)] bg-surface-container/30 dark:bg-[var(--dark-bg-page)] overflow-hidden flex flex-col ${
                              isUploaded ? 'cursor-zoom-in group' : ''
                            }`}
                          >
                            <div className="aspect-square w-full relative flex items-center justify-center bg-[#f3ece2] dark:bg-[#1a1613] overflow-hidden">
                              {isUploaded ? (
                                <img
                                  src={imgSrc}
                                  alt={`Góc ${slot.label}`}
                                  onError={(e) => {
                                    if (rawSrc && e.currentTarget.src !== rawSrc) {
                                      e.currentTarget.src = rawSrc;
                                    }
                                  }}
                                  className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 ${
                                    isTripletPanel ? 'object-right' : 'object-center'
                                  }`}
                                />
                              ) : (
                                <div className="flex flex-col items-center gap-1 text-on-surface-variant/60 dark:text-[#FAF3EA]/50 p-3 text-center">
                                  <span className="material-symbols-outlined text-2xl">photo_camera</span>
                                  <span className="text-[11px]">Chờ chụp</span>
                                </div>
                              )}
                              <span
                                className={`absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  isAnnotated
                                    ? 'bg-rose-600 text-white'
                                    : isUploaded
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-black/50 text-white'
                                }`}
                              >
                                {isAnnotated ? 'Có lỗi' : isAiDone && isUploaded ? 'Nguyên vẹn' : isUploaded ? 'Đã tải' : 'Chờ'}
                              </span>
                            </div>
                            <div className="px-2.5 py-1.5 text-center text-xs font-semibold text-on-surface dark:text-[#FAF3EA] border-t border-outline-variant/30 dark:border-[var(--dark-border)]">
                              {slot.label}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Quy trình các bước */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-outline-variant/40 dark:border-[var(--dark-border)] text-xs">
              <div className="p-4 rounded-xl bg-surface-container/50 dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)] space-y-1.5">
                <div className="font-bold text-on-surface dark:text-[#FAF3EA] flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center text-[10px]">
                    1
                  </span>
                  Chụp 4 góc ảnh
                </div>
                <p className="text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                  Căn chỉnh bình theo khung bóng mờ AI (Trước, Sau, Trái, Phải) trên điện thoại.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-surface-container/50 dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)] space-y-1.5">
                <div className="font-bold text-on-surface dark:text-[#FAF3EA] flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center text-[10px]">
                    2
                  </span>
                  AI phân tích thiệt hại
                </div>
                <p className="text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                  Module 4 tự động phát hiện vết nứt, diện tích trầy xước và ước tính mức bồi hoàn.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-surface-container/50 dark:bg-[var(--dark-bg-card)] border border-outline-variant/30 dark:border-[var(--dark-border)] space-y-1.5">
                <div className="font-bold text-on-surface dark:text-[#FAF3EA] flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center text-[10px]">
                    3
                  </span>
                  Xưởng duyệt hoàn tiền
                </div>
                <p className="text-on-surface-variant dark:text-[#FAF3EA] leading-relaxed">
                  Nghệ nhân xác nhận ticket và tiền sẽ được chuyển thẳng về tài khoản của bạn.
                </p>
              </div>
            </div>

            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => navigate(ROUTES.MY_ORDERS)}
                className="px-6 py-3 bg-primary hover:bg-primary-hover text-white text-xs font-semibold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                <span>Quay Về Danh Sách Đơn Hàng</span>
              </button>
            </div>
          </div>
        ) : eligibleDetailIds.length === 0 && !order.orderDetails?.some((d) => d.product?.isReturnable === true) ? (
          <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] p-8 sm:p-12 text-center space-y-4 animate-fadeIn">
            <div className="w-16 h-16 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-3xl">info</span>
            </div>
            <h3 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA]">
              Đơn Hàng Không Áp Dụng Đổi Trả
            </h3>
            <p className="text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA] max-w-md mx-auto leading-relaxed">
              Các tác phẩm trong đơn hàng này thuộc danh mục tác phẩm độc bản / không hỗ trợ đổi trả theo chính sách của xưởng.
            </p>
            <button
              type="button"
              onClick={() => navigate(ROUTES.MY_ORDERS)}
              className="mt-4 px-6 py-2.5 bg-primary text-white text-xs font-semibold rounded-xl hover:bg-on-primary-fixed-variant transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Quay Về Danh Sách Đơn Hàng</span>
            </button>
          </div>
        ) : eligibleDetailIds.length === 0 ? (
          <div className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] p-8 sm:p-12 text-center space-y-4 animate-fadeIn">
            <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-3xl">assignment_turned_in</span>
            </div>
            <h3 className="font-headline text-xl font-bold text-on-surface dark:text-[#FAF3EA]">
              Không Có Sản Phẩm Đủ Điều Kiện Đổi Trả
            </h3>
            <p className="text-xs sm:text-sm text-on-surface-variant dark:text-[#FAF3EA] max-w-md mx-auto leading-relaxed">
              Đơn hàng có thể đã quá thời hạn đổi trả hoặc sản phẩm đã có yêu cầu đang xử lý hay đã được duyệt. Quý khách có thể xem tiến độ tại mục Trả hàng / Hoàn tiền.
            </p>
            <button
              type="button"
              onClick={() => navigate(ROUTES.MY_ORDERS)}
              className="mt-4 px-6 py-2.5 bg-primary text-white text-xs font-semibold rounded-xl hover:bg-on-primary-fixed-variant transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Quay Về Đơn Hàng &amp; Đổi Trả</span>
            </button>
          </div>
        ) : (
          /* FORM KHỞI TẠO TICKET */
          <form
            onSubmit={handleSubmitReturn}
            className="bg-white dark:bg-[var(--dark-bg-card)] rounded-2xl shadow-sm border border-outline-variant/40 dark:border-[var(--dark-border)] p-6 sm:p-8 space-y-8 animate-fadeIn"
          >
            {/* 1. Chọn tác phẩm cần đổi trả */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold font-headline">
                  1
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                  Chọn Tác Phẩm Cần Yêu Cầu Đổi Trả
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {order.orderDetails?.map((detail) => {
                  const isReturnable = eligibleDetailIds.includes(detail.id);
                  const isSelected = selectedDetailId === detail.id;
                  const primaryImage =
                    detail.variant?.images?.find((img) => img.isPrimary)?.imageUrl ||
                    detail.variant?.images?.[0]?.imageUrl ||
                    '/images/hero-vase.jpg';

                  return (
                    <label
                      key={detail.id}
                      className={`relative flex items-center gap-4 p-4 rounded-xl border transition-all cursor-pointer ${
                        !isReturnable
                          ? 'opacity-50 cursor-not-allowed bg-stone-50 border-stone-200'
                          : isSelected
                          ? 'bg-primary/5 border-primary shadow-sm'
                          : 'bg-surface dark:bg-[var(--dark-bg-page)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] border-outline-variant/40 dark:border-[var(--dark-border)]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="orderDetail"
                        value={detail.id}
                        disabled={!isReturnable}
                        checked={isSelected}
                        onChange={() => setSelectedDetailId(detail.id)}
                        className="text-primary focus:ring-primary h-4 w-4"
                      />

                      <img
                        src={primaryImage}
                        alt={detail.productName}
                        className="w-16 h-16 object-cover rounded-lg border border-outline-variant/30 dark:border-[var(--dark-border)] shrink-0"
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-headline text-sm font-semibold text-on-surface dark:text-[#FAF3EA] truncate">
                            {detail.productName}
                          </h4>
                          <span className="font-mono text-sm font-bold text-primary shrink-0">
                            {formatCurrency(detail.subTotal || detail.unitPrice * detail.quantity)}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface-variant dark:text-[#FAF3EA] mt-0.5">
                          {detail.classification || 'Phiên bản tiêu chuẩn'} • SL: {detail.quantity}
                        </p>
                        {!isReturnable && (
                          <span className="inline-block mt-1 text-[11px] text-amber-700 dark:text-amber-400 font-medium italic">
                            {detail.product?.isReturnable === true
                              ? '* Tác phẩm này hiện không đủ điều kiện đổi trả'
                              : '* Tác phẩm độc bản / không thuộc diện đổi trả'}
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 2. Lý do đổi trả */}
            <div className="space-y-4 pt-4 border-t border-outline-variant/40 dark:border-[var(--dark-border)]">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold font-headline">
                  2
                </span>
                <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                  Lý Do Yêu Cầu Đổi Trả
                </h3>
              </div>

              <div className="space-y-2">
                {RETURN_REASONS.map((r) => (
                  <label
                    key={r.value}
                    className={`flex items-center gap-3 p-3.5 rounded-xl border text-xs sm:text-sm transition-all cursor-pointer ${
                      reason === r.value
                        ? 'bg-primary/5 border-primary font-semibold text-on-surface dark:text-[#FAF3EA]'
                        : 'bg-surface dark:bg-[var(--dark-bg-page)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] border-outline-variant/40 dark:border-[var(--dark-border)] text-on-surface-variant dark:text-[#FAF3EA]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={r.value}
                      checked={reason === r.value}
                      onChange={() => setReason(r.value)}
                      className="text-primary focus:ring-primary h-4 w-4"
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 3. Ghi chú chi tiết */}
            <div className="space-y-3 pt-4 border-t border-outline-variant/40 dark:border-[var(--dark-border)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold font-headline">
                    3
                  </span>
                  <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
                    Mô Tả Chi Tiết Vết Hư Hại (Không bắt buộc)
                  </h3>
                </div>
              </div>

              <textarea
                rows={3}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Ví dụ: Bình gốm bị nứt nhẹ 1 đường ở vành miệng sau khi mở thùng đóng gói, nước rỉ ra ngoài..."
                className="w-full rounded-xl border border-outline-variant/50 dark:border-[var(--dark-border)] p-3.5 text-xs sm:text-sm bg-[#fdfbf7] dark:bg-[var(--dark-bg-page)] focus:bg-white dark:focus:bg-[#1c1815] focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all resize-none"
              />
            </div>

            {/* Actions */}
            <div className="pt-4 flex items-center justify-end gap-3 border-t border-outline-variant/40 dark:border-[var(--dark-border)]">
              <button
                type="button"
                onClick={() => navigate(ROUTES.MY_ORDERS)}
                className="px-5 py-3 rounded-xl border border-outline-variant dark:border-[var(--dark-border)] hover:bg-surface-container dark:hover:bg-[var(--dark-bg-card-hover)] text-on-surface dark:text-[#FAF3EA] text-xs font-semibold transition-all cursor-pointer"
              >
                Hủy Bỏ
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !eligibleDetailIds.includes(selectedDetailId)}
                className="px-6 py-3 rounded-xl bg-primary hover:bg-primary-hover active:scale-98 text-white text-xs font-semibold shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <span className="material-symbols-outlined text-[18px] animate-spin">
                      progress_activity
                    </span>
                    <span>Đang khởi tạo phiếu...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px]">qr_code_scanner</span>
                    <span>Tạo Phiếu & Lấy Mã Quét Giám Định AI</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Lightbox phóng to ảnh sản phẩm ngay tại trang hiện tại */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-3xl w-full max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white text-xs px-1">
              <span className="font-semibold tracking-wide">{previewImage.label}</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                title="Đóng"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            {previewImage.isTripletPanel ? (
              <div className="max-h-[78vh] max-w-[78vh] w-full aspect-square rounded-xl overflow-hidden bg-black/40 shadow-2xl border border-white/15">
                <img
                  src={previewImage.url}
                  alt={previewImage.label}
                  onError={(e) => {
                    if (previewImage.fallbackUrl && e.currentTarget.src !== previewImage.fallbackUrl) {
                      e.currentTarget.src = previewImage.fallbackUrl;
                    }
                  }}
                  className="w-full h-full object-cover object-right"
                />
              </div>
            ) : (
              <img
                src={previewImage.url}
                alt={previewImage.label}
                onError={(e) => {
                  if (previewImage.fallbackUrl && e.currentTarget.src !== previewImage.fallbackUrl) {
                    e.currentTarget.src = previewImage.fallbackUrl;
                  }
                }}
                className="max-h-[78vh] max-w-full rounded-xl object-contain bg-black/40 shadow-2xl border border-white/15"
              />
            )}
            {Array.isArray(previewImage.defects) && previewImage.defects.length > 0 && (
              <div className="w-full bg-black/60 border border-white/15 rounded-lg px-3.5 py-2 text-xs text-white flex flex-wrap items-center gap-2">
                <span className="text-rose-300 font-semibold">Vị trí lỗi phát hiện:</span>
                {previewImage.defects.map((d, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded bg-rose-600/80 text-white text-[11px] font-medium">
                    {formatDefectTypeVi(d.category)} ({Math.round(d.area_pixels || 0)} px)
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ReturnRequestPage;
