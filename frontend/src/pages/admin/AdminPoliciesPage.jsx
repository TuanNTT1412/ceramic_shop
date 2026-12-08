import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { policyApi } from '../../api';
import { AdminButton } from '../../components/layout';
import { PolicyMarkdown } from '../../components/shared/PolicyMarkdown';
import { useAuth, useToast } from '../../context';
import { formatDate, getErrorMessage } from '../../utils/format';

const POLICY_CODE_REGEX = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 50000;

function PolicyStatusBadges({ policy }) {
  const hasDraft = Boolean(policy?.draftContent);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {policy?.isActive ? (
        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          Đang công bố
        </span>
      ) : (
        <span className="inline-flex items-center rounded-full bg-stone-200 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
          Chưa công bố
        </span>
      )}
      {hasDraft && (
        <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          Có bản nháp chưa công bố
        </span>
      )}
    </div>
  );
}

function validatePolicyContent(content) {
  if (typeof content !== 'string' || !content.trim()) {
    return 'Nội dung chính sách không được để trống.';
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return `Nội dung chính sách không được vượt quá ${MAX_CONTENT_LENGTH.toLocaleString('vi-VN')} ký tự.`;
  }
  return null;
}

export const AdminPoliciesPage = () => {
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [policies, setPolicies] = useState([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [selectedCode, setSelectedCode] = useState(null);
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  const [activeTab, setActiveTab] = useState('draft'); // 'draft' | 'published'
  const [showPreview, setShowPreview] = useState(true);
  const [draftText, setDraftText] = useState('');

  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'publish' | 'withdraw', policy }

  // Modal tạo mới chính sách
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createCode, setCreateCode] = useState('');
  const [createTitle, setCreateTitle] = useState('');
  const [createDraft, setCreateDraft] = useState('');
  const [createError, setCreateError] = useState(null);
  const [isCreating, setIsCreating] = useState(false);

  const syncPolicyIntoList = (updated) => {
    setPolicies((prev) => {
      const exists = prev.some((item) => item.code === updated.code);
      if (!exists) return [updated, ...prev];
      return prev.map((item) => (item.code === updated.code ? updated : item));
    });
  };

  const applySelectedPolicy = useCallback((policy) => {
    setSelectedPolicy(policy);
    setSelectedCode(policy.code);
    setDraftText(policy.draftContent ?? policy.content ?? '');
    setDetailError(null);
  }, []);

  const loadPolicyDetail = async (code) => {
    if (isLoadingDetail || isSavingDraft || isTransitioning) return;
    setSelectedCode(code);
    setIsLoadingDetail(true);
    setDetailError(null);
    try {
      const detail = await policyApi.getAdmin(code);
      applySelectedPolicy(detail);
      syncPolicyIntoList(detail);
    } catch (err) {
      setDetailError(getErrorMessage(err, 'Không thể tải chi tiết chính sách.'));
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const fetchPolicies = useCallback(({ code, showNotice, signal } = {}) => {
    return policyApi.listAdmin({ signal }).then((list) => {
      if (signal?.aborted) return;
      setPolicies(list);
      const selected = list.find((item) => item.code === code) ?? list[0];
      if (selected) applySelectedPolicy(selected);
      if (showNotice) {
        toast.success('Đã làm mới danh sách chính sách cửa hàng.');
      }
    }).catch((err) => {
      if (signal?.aborted) return;
      const msg = getErrorMessage(err, 'Không thể tải danh sách chính sách cửa hàng.');
      setListError(msg);
      if (showNotice) toast.error(msg);
    }).finally(() => {
      if (!signal?.aborted) setIsLoadingList(false);
    });
  }, [applySelectedPolicy, toast]);

  const refreshPolicies = () => {
    setIsLoadingList(true);
    setListError(null);
    fetchPolicies({ code: selectedCode, showNotice: true });
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchPolicies({ signal: controller.signal });
    return () => controller.abort();
  }, [fetchPolicies]);

  const filteredPolicies = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return policies.filter((policy) => {
      if (statusFilter === 'PUBLISHED' && !policy.isActive) return false;
      if (statusFilter === 'UNPUBLISHED' && policy.isActive) return false;
      if (statusFilter === 'HAS_DRAFT' && !policy.draftContent) return false;
      if (!query) return true;
      return (
        policy.code.toLowerCase().includes(query) ||
        policy.title.toLowerCase().includes(query)
      );
    });
  }, [policies, searchQuery, statusFilter]);

  const initialDraftSource = selectedPolicy
    ? (selectedPolicy.draftContent ?? selectedPolicy.content ?? '')
    : '';
  const isDirty = Boolean(selectedPolicy) && draftText !== initialDraftSource;
  const busy = isLoadingList || isLoadingDetail || isSavingDraft || isTransitioning || isCreating;
  const canPublish = selectedPolicy && !validatePolicyContent(draftText) &&
    (isDirty || !selectedPolicy.isActive || Boolean(selectedPolicy.draftContent));

  const handleSaveDraft = async () => {
    if (!selectedPolicy || busy) return;
    const contentError = validatePolicyContent(draftText);
    if (contentError) {
      toast.error(contentError);
      return;
    }

    setIsSavingDraft(true);
    try {
      const updated = await policyApi.saveDraft(selectedPolicy.code, draftText);
      applySelectedPolicy(updated);
      syncPolicyIntoList(updated);
      toast.success('Đã lưu bản nháp chính sách (chưa tự động công bố).');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể lưu bản nháp chính sách.'));
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleConfirmTransition = async () => {
    if (!confirmAction || isTransitioning) return;
    const { type, policy, editedContent } = confirmAction;
    setIsTransitioning(true);
    try {
      if (type === 'publish' && editedContent !== undefined) {
        const saved = await policyApi.saveDraft(policy.code, editedContent);
        applySelectedPolicy(saved);
        syncPolicyIntoList(saved);
      }
      const updated =
        type === 'publish'
          ? await policyApi.publish(policy.code)
          : await policyApi.withdraw(policy.code);
      applySelectedPolicy(updated);
      syncPolicyIntoList(updated);
      toast.success(
        type === 'publish'
          ? `Đã công bố chính sách "${updated.title}".`
          : `Đã ngừng công bố chính sách "${updated.title}".`
      );
      setConfirmAction(null);
    } catch (err) {
      toast.error(
        getErrorMessage(
          err,
          type === 'publish'
            ? 'Không thể công bố chính sách.'
            : 'Không thể ngừng công bố chính sách.'
        )
      );
    } finally {
      setIsTransitioning(false);
    }
  };

  const openCreateModal = () => {
    setCreateCode('');
    setCreateTitle('');
    setCreateDraft('');
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (isCreating) return;

    const normalizedCode = createCode.trim().toUpperCase();
    const trimmedTitle = createTitle.trim();

    if (normalizedCode.length > 64 || !POLICY_CODE_REGEX.test(normalizedCode)) {
      setCreateError('Mã tối đa 64 ký tự, bắt đầu bằng chữ và có thể dùng số hoặc dấu gạch dưới để phân tách.');
      return;
    }
    if (!trimmedTitle || trimmedTitle.length > MAX_TITLE_LENGTH) {
      setCreateError(`Tiêu đề chính sách bắt buộc nhập và tối đa ${MAX_TITLE_LENGTH} ký tự.`);
      return;
    }
    const contentError = validatePolicyContent(createDraft);
    if (contentError) {
      setCreateError(contentError);
      return;
    }

    setCreateError(null);
    setIsCreating(true);
    try {
      const created = await policyApi.create({
        code: normalizedCode,
        title: trimmedTitle,
        draftContent: createDraft,
      });
      syncPolicyIntoList(created);
      applySelectedPolicy(created);
      setActiveTab('draft');
      setIsCreateOpen(false);
      toast.success(`Đã tạo bản nháp chính sách "${created.title}".`);
    } catch (err) {
      setCreateError(getErrorMessage(err, 'Không thể tạo chính sách mới.'));
    } finally {
      setIsCreating(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
        Chỉ tài khoản Quản trị viên (ADMIN) mới có quyền truy cập và quản lý chính sách cửa hàng.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-headline text-2xl font-bold text-on-surface sm:text-3xl">
            Chính Sách Cửa Hàng
          </h1>
          <p className="mt-1 text-sm text-on-surface-variant">
            Quản lý bản nháp và nội dung công bố công khai cho khách hàng mua sắm.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <AdminButton
            variant="secondary"
            icon="refresh"
            onClick={refreshPolicies}
            disabled={busy}
          >
            Làm mới
          </AdminButton>
          <AdminButton variant="primary" icon="add" onClick={openCreateModal} disabled={busy}>
            Thêm chính sách
          </AdminButton>
        </div>
      </div>

      {/* Bộ lọc */}
      <div className="flex flex-col gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-low p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo mã (VD: SHIPPING, WARRANTY) hoặc tiêu đề..."
            className="w-full rounded-xl border border-outline-variant/50 bg-surface py-2 pl-9 pr-3 text-sm text-on-surface outline-none focus:border-primary"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: 'Tất cả' },
            { id: 'PUBLISHED', label: 'Đang công bố' },
            { id: 'UNPUBLISHED', label: 'Chưa công bố' },
            { id: 'HAS_DRAFT', label: 'Có bản nháp' },
          ].map((filter) => (
            <button
              key={filter.id}
              type="button"
              onClick={() => setStatusFilter(filter.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === filter.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {/* Nội dung chính: Danh sách & Trình soạn thảo */}
      {isLoadingList ? (
        <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-low p-8 text-center text-sm text-on-surface-variant">
          Đang tải danh sách chính sách...
        </div>
      ) : listError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <p>{listError}</p>
          <button
            type="button"
            onClick={refreshPolicies}
            className="mt-3 font-semibold underline underline-offset-4 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Danh sách chính sách */}
          <div className="space-y-3 lg:col-span-4">
            {filteredPolicies.length === 0 ? (
              <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-low p-6 text-center text-sm text-on-surface-variant">
                Không có chính sách nào phù hợp bộ lọc.
              </div>
            ) : (
              filteredPolicies.map((policy) => {
                const isSelected = selectedCode === policy.code;
                return (
                  <button
                    key={policy.code}
                    type="button"
                    onClick={() => loadPolicyDetail(policy.code)}
                    disabled={busy}
                    className={`w-full rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-primary bg-primary/5 shadow-sm'
                        : 'border-outline-variant/40 bg-surface-container-low hover:border-primary/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {policy.code}
                      </span>
                    </div>
                    <h2 className="mt-1 font-headline text-base font-bold text-on-surface">
                      {policy.title}
                    </h2>
                    <div className="mt-2.5">
                      <PolicyStatusBadges policy={policy} />
                    </div>
                    <div className="mt-3 space-y-1 text-[11px] text-on-surface-variant">
                      <p>
                        Công bố:{' '}
                        {policy.publishedAt
                          ? formatDate(policy.publishedAt)
                          : 'Chưa công bố'}
                      </p>
                      <p>Cập nhật: {formatDate(policy.updatedAt) || '—'}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Cột phải: Chi tiết & Trình soạn thảo */}
          <div className="lg:col-span-8">
            {!selectedPolicy ? (
              <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-low p-8 text-center text-sm text-on-surface-variant">
                Chọn một chính sách từ danh sách bên trái để xem hoặc chỉnh sửa.
              </div>
            ) : isLoadingDetail ? (
              <div className="rounded-2xl border border-outline-variant/40 bg-surface-container-low p-8 text-center text-sm text-on-surface-variant">
                Đang tải chi tiết chính sách {selectedCode}...
              </div>
            ) : detailError ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                <p>{detailError}</p>
                <button
                  type="button"
                  onClick={() => loadPolicyDetail(selectedCode)}
                  className="mt-3 font-semibold underline underline-offset-4 cursor-pointer"
                >
                  Tải lại chi tiết
                </button>
              </div>
            ) : (
              <div className="space-y-5 rounded-2xl border border-outline-variant/40 bg-surface-container-low p-5 sm:p-6">
                {/* Thông tin tổng quan */}
                <div className="flex flex-col gap-4 border-b border-outline-variant/30 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-surface px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                        {selectedPolicy.code}
                      </span>
                      <PolicyStatusBadges policy={selectedPolicy} />
                    </div>
                    <h2 className="font-headline text-xl font-bold text-on-surface sm:text-2xl">
                      {selectedPolicy.title}
                    </h2>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-on-surface-variant">
                      <span>
                        Công bố:{' '}
                        <strong className="font-medium text-on-surface">
                          {selectedPolicy.publishedAt
                            ? formatDate(selectedPolicy.publishedAt)
                            : 'Chưa từng công bố'}
                        </strong>
                      </span>
                      <span>
                        Cập nhật gần nhất:{' '}
                        <strong className="font-medium text-on-surface">
                          {formatDate(selectedPolicy.updatedAt) || '—'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Hành động Công bố / Ngừng công bố */}
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedPolicy.isActive && (
                      <AdminButton
                        variant="secondary"
                        icon="unpublished"
                        disabled={busy || isDirty}
                        onClick={() =>
                          setConfirmAction({
                            type: 'withdraw',
                            policy: selectedPolicy,
                          })
                        }
                      >
                        Ngừng công bố
                      </AdminButton>
                    )}
                    <AdminButton
                      variant="primary"
                      icon="publish"
                      disabled={!canPublish || busy}
                      onClick={() =>
                        setConfirmAction({
                          type: 'publish',
                          policy: selectedPolicy,
                          editedContent: isDirty ? draftText.trim() : undefined,
                        })
                      }
                    >
                      {selectedPolicy.isActive ? 'Công bố bản nháp' : 'Công bố'}
                    </AdminButton>
                  </div>
                </div>

                {/* Cảnh báo khi có thay đổi chưa lưu */}
                {isDirty && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300">
                    Bạn có thay đổi chưa lưu. Công bố sẽ lưu nội dung đang chỉnh sửa trước khi công bố.
                  </div>
                )}

                {/* Tabs Soạn thảo bản nháp vs Nội dung đang công bố */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('draft')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        activeTab === 'draft'
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface text-on-surface-variant hover:bg-surface-container-high'
                      }`}
                    >
                      Soạn thảo bản nháp
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('published')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        activeTab === 'published'
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface text-on-surface-variant hover:bg-surface-container-high'
                      }`}
                    >
                      Nội dung đang công bố
                    </button>
                  </div>

                  {activeTab === 'draft' && (
                    <button
                      type="button"
                      onClick={() => setShowPreview((prev) => !prev)}
                      className="text-xs font-semibold text-primary underline underline-offset-4 cursor-pointer"
                    >
                      {showPreview ? 'Ẩn xem trước' : 'Hiện xem trước Markdown'}
                    </button>
                  )}
                </div>

                {activeTab === 'draft' ? (
                  <div className="space-y-4">
                    <div
                      className={`grid gap-4 ${
                        showPreview ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-on-surface-variant">
                          <label htmlFor="policy-draft-editor" className="font-semibold">
                            Nội dung Markdown (Bản nháp)
                          </label>
                          <span>
                            {draftText.length.toLocaleString('vi-VN')} /{' '}
                            {MAX_CONTENT_LENGTH.toLocaleString('vi-VN')}
                          </span>
                        </div>
                        <textarea
                          id="policy-draft-editor"
                          rows={16}
                          value={draftText}
                          disabled={busy || Boolean(confirmAction)}
                          onChange={(e) => setDraftText(e.target.value)}
                          placeholder="Nhập nội dung chính sách bằng Markdown..."
                          className="w-full rounded-xl border border-outline-variant/50 bg-surface p-3.5 font-mono text-xs leading-6 text-on-surface outline-none focus:border-primary"
                        />
                      </div>

                      {showPreview && (
                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-on-surface-variant">
                            Xem trước hiển thị (Markdown an toàn)
                          </span>
                          <div className="max-h-[416px] overflow-y-auto rounded-xl border border-outline-variant/40 bg-surface p-4">
                            {draftText.trim() ? (
                              <PolicyMarkdown content={draftText} />
                            ) : (
                              <p className="text-xs italic text-on-surface-variant">
                                Chưa có nội dung để xem trước.
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-on-surface-variant">
                        Lưu bản nháp không tự động công bố ra trang khách hàng.
                      </span>
                      <div className="flex items-center gap-2">
                        {isDirty && (
                          <AdminButton
                            variant="secondary"
                            onClick={() => setDraftText(initialDraftSource)}
                            disabled={busy}
                          >
                            Hoàn tác thay đổi
                          </AdminButton>
                        )}
                        <AdminButton
                          variant="primary"
                          icon="save"
                          onClick={handleSaveDraft}
                          disabled={busy}
                        >
                          {isSavingDraft ? 'Đang lưu...' : 'Lưu bản nháp'}
                        </AdminButton>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-outline-variant/40 bg-surface p-5">
                    {selectedPolicy.content ? (
                      <PolicyMarkdown content={selectedPolicy.content} />
                    ) : (
                      <p className="text-sm text-on-surface-variant">
                        Chính sách này chưa có nội dung công bố công khai.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal xác nhận Công bố / Ngừng công bố */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-outline-variant/40 bg-surface p-6 shadow-xl">
            <h3 className="font-headline text-lg font-bold text-on-surface">
              {confirmAction.type === 'publish'
                ? 'Xác nhận công bố chính sách'
                : 'Xác nhận ngừng công bố chính sách'}
            </h3>
            <p className="text-sm leading-relaxed text-on-surface-variant">
              {confirmAction.type === 'publish'
                ? `Bạn có chắc muốn công bố chính sách "${confirmAction.policy.title}" (${confirmAction.policy.code})? ${confirmAction.editedContent !== undefined ? 'Nội dung đang chỉnh sửa sẽ được lưu rồi công bố.' : 'Nội dung đã lưu sẽ hiển thị công khai cho khách hàng.'}`
                : `Bạn có chắc muốn ngừng công bố chính sách "${confirmAction.policy.title}" (${confirmAction.policy.code})? Khách hàng sẽ không còn xem được chính sách này trên trang công khai hoặc Footer.`}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <AdminButton
                variant="secondary"
                onClick={() => setConfirmAction(null)}
                disabled={isTransitioning}
              >
                Hủy
              </AdminButton>
              <AdminButton
                variant="primary"
                onClick={handleConfirmTransition}
                disabled={isTransitioning}
              >
                {isTransitioning
                  ? 'Đang xử lý...'
                  : confirmAction.type === 'publish'
                    ? 'Xác nhận công bố'
                    : 'Xác nhận ngừng công bố'}
              </AdminButton>
            </div>
          </div>
        </div>
      )}

      {/* Modal tạo mới chính sách */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-2xl space-y-4 rounded-2xl border border-outline-variant/40 bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-lg font-bold text-on-surface">
                Thêm Chính Sách Mới
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-sm text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Đóng
              </button>
            </div>

            {createError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {createError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="create-policy-code"
                  className="block text-xs font-semibold text-on-surface"
                >
                  Mã chính sách *
                </label>
                <input
                  id="create-policy-code"
                  type="text"
                  required
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value.toUpperCase())}
                  placeholder="VD: PRIVACY_POLICY"
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3 py-2 font-mono text-xs text-on-surface outline-none focus:border-primary"
                />
                <p className="text-[11px] text-on-surface-variant">
                  Chỉ gồm chữ hoa A-Z, số 0-9 và dấu gạch dưới (_).
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="create-policy-title"
                  className="block text-xs font-semibold text-on-surface"
                >
                  Tiêu đề chính sách *
                </label>
                <input
                  id="create-policy-title"
                  type="text"
                  required
                  maxLength={MAX_TITLE_LENGTH}
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder="VD: Chính sách bảo mật thông tin"
                  className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3 py-2 text-sm text-on-surface outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-policy-draft"
                className="block text-xs font-semibold text-on-surface"
              >
                Nội dung bản nháp (Markdown) *
              </label>
              <textarea
                id="create-policy-draft"
                rows={10}
                required
                value={createDraft}
                onChange={(e) => setCreateDraft(e.target.value)}
                placeholder="## 1. Phạm vi áp dụng..."
                className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low p-3 font-mono text-xs leading-6 text-on-surface outline-none focus:border-primary"
              />
              <p className="text-[11px] text-on-surface-variant">
                Chính sách mới tạo sẽ ở trạng thái Chưa công bố cho đến khi Admin xác nhận Công bố.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => setIsCreateOpen(false)}
                disabled={isCreating}
              >
                Hủy
              </AdminButton>
              <AdminButton type="submit" variant="primary" disabled={isCreating}>
                {isCreating ? 'Đang tạo...' : 'Tạo bản nháp'}
              </AdminButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
