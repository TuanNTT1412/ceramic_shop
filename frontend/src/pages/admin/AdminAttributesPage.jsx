import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { attributeApi } from '../../api';
import { AdminButton } from '../../components/layout';
import { ROUTES } from '../../constants';
import { useAuth, useToast } from '../../context';
import { extractApiErrorMessage, requireSavedRecord } from '../../utils/attributeHelpers';

const CODE_REGEX = /^[A-Z][A-Z0-9_]*$/;

function parseAliasesInput(raw) {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateAliasesList(aliases) {
  if (aliases.length > 30) {
    return 'Tối đa 30 alias cho mỗi giá trị thuộc tính.';
  }
  const seen = new Set();
  for (const alias of aliases) {
    if (alias.length > 160) {
      return `Alias "${alias.slice(0, 24)}..." vượt quá 160 ký tự.`;
    }
    const lower = alias.toLowerCase();
    if (seen.has(lower)) {
      return `Alias bị trùng lặp (không phân biệt hoa thường): "${alias}".`;
    }
    seen.add(lower);
  }
  return null;
}

export const AdminAttributesPage = () => {
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [attributeTypes, setAttributeTypes] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Bộ lọc & tìm kiếm
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [selectedTypeCode, setSelectedTypeCode] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal Thêm / Sửa AttributeValue (Chỉ ADMIN)
  const [isValueModalOpen, setIsValueModalOpen] = useState(false);
  const [editingValue, setEditingValue] = useState(null);
  const [formTypeCode, setFormTypeCode] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formAliasesText, setFormAliasesText] = useState('');
  const [isSubmittingValue, setIsSubmittingValue] = useState(false);

  // Trạng thái đang bật/tắt từng value
  const [togglingValueId, setTogglingValueId] = useState(null);

  const fetchAttributes = async (showNotice = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await attributeApi.getTypes({ includeInactive: true });
      if (res?.success !== true || !Array.isArray(res.data)) {
        throw new Error('Phản hồi danh mục thuộc tính không hợp lệ.');
      }
      const types = res.data;
      setAttributeTypes(types);
      if (showNotice) {
        toast.success('Đã làm mới danh mục thuộc tính từ máy chủ.');
      }
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Không thể tải danh sách thuộc tính từ máy chủ.');
      setLoadError(msg);
      if (showNotice) toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAttributes(false);
  }, []);

  // Nếu chọn scope khác mà selectedTypeCode không thuộc scope đó thì reset về ALL
  const visibleGroups = useMemo(() => {
    if (scopeFilter === 'ALL') return attributeTypes;
    return attributeTypes.filter((t) => t.scope === scopeFilter);
  }, [attributeTypes, scopeFilter]);

  useEffect(() => {
    if (
      selectedTypeCode !== 'ALL' &&
      !visibleGroups.some((g) => g.code === selectedTypeCode)
    ) {
      setSelectedTypeCode('ALL');
    }
  }, [visibleGroups, selectedTypeCode]);

  // Trải phẳng giá trị kèm thông tin nhóm để hiển thị bảng
  const flattenedValues = useMemo(() => {
    const rows = [];
    for (const group of attributeTypes) {
      const values = Array.isArray(group.values) ? group.values : [];
      for (const val of values) {
        rows.push({
          ...val,
          typeCode: group.code,
          typeDisplayName: group.displayName,
          groupScope: group.scope,
          groupCardinality: group.cardinality,
          groupIsRequired: group.isRequired,
        });
      }
    }
    return rows;
  }, [attributeTypes]);

  const filteredValues = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return flattenedValues.filter((item) => {
      if (scopeFilter !== 'ALL' && item.groupScope !== scopeFilter) return false;
      if (selectedTypeCode !== 'ALL' && item.typeCode !== selectedTypeCode) return false;
      if (statusFilter === 'ACTIVE' && !item.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.isActive) return false;

      if (q) {
        const matchDisplay = item.displayName?.toLowerCase().includes(q);
        const matchCode = item.code?.toLowerCase().includes(q);
        const matchType = item.typeDisplayName?.toLowerCase().includes(q);
        const matchAlias =
          Array.isArray(item.aliases) &&
          item.aliases.some((a) => a.toLowerCase().includes(q));
        if (!matchDisplay && !matchCode && !matchType && !matchAlias) return false;
      }
      return true;
    });
  }, [flattenedValues, scopeFilter, selectedTypeCode, statusFilter, searchQuery]);

  const metrics = useMemo(() => {
    const totalTypes = attributeTypes.length;
    const totalValues = flattenedValues.length;
    const activeValues = flattenedValues.filter((v) => v.isActive).length;
    const inactiveValues = totalValues - activeValues;
    return { totalTypes, totalValues, activeValues, inactiveValues };
  }, [attributeTypes, flattenedValues]);

  // Mở modal thêm giá trị mới
  const openCreateModal = () => {
    if (!isAdmin) return;
    const defaultType =
      selectedTypeCode !== 'ALL'
        ? selectedTypeCode
        : visibleGroups[0]?.code || attributeTypes[0]?.code || '';
    setEditingValue(null);
    setFormTypeCode(defaultType);
    setFormCode('');
    setFormDisplayName('');
    setFormAliasesText('');
    setIsValueModalOpen(true);
  };

  // Mở modal sửa tên hiển thị & alias
  const openEditModal = (valueRow) => {
    if (!isAdmin) return;
    setEditingValue(valueRow);
    setFormTypeCode(valueRow.typeCode);
    setFormCode(valueRow.code);
    setFormDisplayName(valueRow.displayName || '');
    setFormAliasesText(
      Array.isArray(valueRow.aliases) ? valueRow.aliases.join(', ') : ''
    );
    setIsValueModalOpen(true);
  };

  const handleSubmitValue = async (e) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.error('Chỉ tài khoản ADMIN mới được phép thay đổi giá trị thuộc tính.');
      return;
    }

    const trimmedName = formDisplayName.trim();
    if (!trimmedName || trimmedName.length > 160) {
      toast.warning('Tên hiển thị bắt buộc nhập và tối đa 160 ký tự.');
      return;
    }

    const aliases = parseAliasesInput(formAliasesText);
    const aliasErr = validateAliasesList(aliases);
    if (aliasErr) {
      toast.warning(aliasErr);
      return;
    }

    setIsSubmittingValue(true);
    try {
      if (editingValue) {
        const res = await attributeApi.updateValue(editingValue.id, {
          displayName: trimmedName,
          aliases,
        });
        const updated = requireSavedRecord(res, editingValue.id);
        if (updated?.id) {
          setAttributeTypes((prev) =>
            prev.map((group) => {
              if (group.code !== editingValue.typeCode) return group;
              return {
                ...group,
                values: (group.values || []).map((v) =>
                  v.id === updated.id ? { ...v, ...updated } : v
                ),
              };
            })
          );
        }
        toast.success(`Đã cập nhật giá trị "${trimmedName}".`);
        setIsValueModalOpen(false);
      } else {
        if (!formTypeCode) {
          toast.warning('Vui lòng chọn nhóm thuộc tính.');
          setIsSubmittingValue(false);
          return;
        }
        const normalizedCode = formCode.trim().toUpperCase();
        if (!normalizedCode || normalizedCode.length > 64 || !CODE_REGEX.test(normalizedCode)) {
          toast.warning(
            'Mã giá trị (code) phải bắt đầu bằng chữ cái in hoa, chỉ gồm A-Z, 0-9, _ và tối đa 64 ký tự.'
          );
          setIsSubmittingValue(false);
          return;
        }

        const res = await attributeApi.createValue({
          typeCode: formTypeCode,
          code: normalizedCode,
          displayName: trimmedName,
          aliases,
        });
        const created = requireSavedRecord(res);
        if (created?.id) {
          setAttributeTypes((prev) =>
            prev.map((group) => {
              if (group.code !== formTypeCode) return group;
              const nextValues = [...(group.values || []), created].sort((a, b) =>
                (a.displayName || '').localeCompare(b.displayName || '', 'vi')
              );
              return { ...group, values: nextValues };
            })
          );
        }
        toast.success(`Đã thêm giá trị "${trimmedName}" vào nhóm ${formTypeCode}.`);
        setIsValueModalOpen(false);
      }
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể lưu giá trị thuộc tính.'));
    } finally {
      setIsSubmittingValue(false);
    }
  };

  const handleToggleValueActive = async (valueRow) => {
    if (!isAdmin || togglingValueId) return;
    const nextActive = !valueRow.isActive;
    setTogglingValueId(valueRow.id);
    try {
      const res = await attributeApi.updateValue(valueRow.id, { isActive: nextActive });
      const updated = requireSavedRecord(res, valueRow.id);
      setAttributeTypes((prev) =>
        prev.map((group) => {
          if (group.code !== valueRow.typeCode) return group;
          return {
            ...group,
            values: (group.values || []).map((v) =>
              v.id === valueRow.id
                ? { ...v, ...(updated || {}), isActive: updated?.isActive ?? nextActive }
                : v
            ),
          };
        })
      );
      toast.success(
        nextActive
          ? `Đã kích hoạt lại giá trị "${valueRow.displayName}".`
          : `Đã ngừng sử dụng giá trị "${valueRow.displayName}".`
      );
    } catch (err) {
      toast.error(extractApiErrorMessage(err, 'Không thể cập nhật trạng thái giá trị.'));
    } finally {
      setTogglingValueId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-1">
            <Link to={ROUTES.ADMIN.PRODUCTS} className="hover:text-primary font-medium">
              Quản Lý Sản Phẩm
            </Link>
            <span>/</span>
            <span className="text-on-surface font-semibold">Thuộc Tính Ngữ Nghĩa</span>
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-bold text-on-surface">
            Quản Lý Giá Trị Thuộc Tính
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant font-body mt-1">
            Quản lý các giá trị thuộc tính cấp Sản phẩm (PRODUCT) và Biến thể (VARIANT). Nhóm thuộc tính và ánh xạ KG do hệ thống quản lý.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <AdminButton
            variant="secondary"
            icon="refresh"
            onClick={() => fetchAttributes(true)}
            disabled={isLoading}
          >
            Làm mới
          </AdminButton>
          {isAdmin && (
            <AdminButton
              icon="add"
              onClick={openCreateModal}
              disabled={isLoading || attributeTypes.length === 0}
            >
              Thêm Giá Trị Mới
            </AdminButton>
          )}
        </div>
      </div>

      {/* Banner phân quyền cho STAFF */}
      {!isAdmin && (
        <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <span className="material-symbols-outlined text-[18px] text-amber-600 shrink-0">
            lock
          </span>
          <span>
            Bạn đang xem với quyền <strong>Nhân viên (STAFF)</strong>. Chỉ tài khoản{' '}
            <strong>Quản trị viên (ADMIN)</strong> mới có quyền thêm, sửa hoặc bật/tắt giá trị thuộc tính.
          </span>
        </div>
      )}

      {/* Bento Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant font-label">
            Nhóm thuộc tính
          </div>
          <div className="text-2xl font-bold font-headline text-on-surface mt-1">
            {metrics.totalTypes}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant font-label">
            Tổng giá trị
          </div>
          <div className="text-2xl font-bold font-headline text-on-surface mt-1">
            {metrics.totalValues}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant font-label">
            Đang hoạt động
          </div>
          <div className="text-2xl font-bold font-headline text-emerald-700 dark:text-emerald-400 mt-1">
            {metrics.activeValues}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/30 shadow-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant font-label">
            Ngừng hoạt động
          </div>
          <div className="text-2xl font-bold font-headline text-amber-700 dark:text-amber-400 mt-1">
            {metrics.inactiveValues}
          </div>
        </div>
      </div>

      {/* Danh sách nhóm thuộc tính (AttributeType - Read only) */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-xs font-bold uppercase tracking-wider text-secondary font-label">
            Nhóm Thuộc Tính Hệ Thống (Click để lọc nhanh)
          </h2>
          {selectedTypeCode !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedTypeCode('ALL')}
              className="text-xs text-primary font-semibold hover:underline cursor-pointer"
            >
              Xem tất cả nhóm
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="py-4 text-xs text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px] animate-spin text-primary">
              progress_activity
            </span>
            <span>Đang tải các nhóm thuộc tính...</span>
          </div>
        ) : loadError ? (
          <div className="p-3 rounded-lg bg-error-container/40 border border-error/30 text-xs text-on-error-container flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => fetchAttributes(false)}
              className="px-3 py-1 rounded bg-surface-container-lowest border border-outline-variant/50 font-semibold text-on-surface cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : visibleGroups.length === 0 ? (
          <div className="py-3 text-xs text-on-surface-variant italic">
            Không có nhóm thuộc tính nào khớp bộ lọc cấp.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {visibleGroups.map((group) => {
              const activeCount = (group.values || []).filter((v) => v.isActive).length;
              const totalCount = (group.values || []).length;
              const isSelected = selectedTypeCode === group.code;
              return (
                <button
                  key={group.id || group.code}
                  type="button"
                  onClick={() =>
                    setSelectedTypeCode((prev) => (prev === group.code ? 'ALL' : group.code))
                  }
                  className={`px-3 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : 'bg-surface-container-low/70 border-outline-variant/40 hover:border-primary/60 text-on-surface'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">{group.displayName}</span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {group.scope}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {group.cardinality}
                    </span>
                  </div>
                  <div
                    className={`text-[10px] mt-1 font-mono ${
                      isSelected ? 'text-white/85' : 'text-on-surface-variant'
                    }`}
                  >
                    {group.code} • {activeCount}/{totalCount} đang dùng
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Thanh lọc & tìm kiếm giá trị */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên hiển thị, mã code, alias..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="ALL">Tất cả cấp (PRODUCT &amp; VARIANT)</option>
            <option value="PRODUCT">Cấp PRODUCT</option>
            <option value="VARIANT">Cấp VARIANT</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang hoạt động</option>
            <option value="INACTIVE">Ngừng hoạt động</option>
          </select>
        </div>
      </div>

      {/* Bảng danh sách AttributeValue */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/80 border-b border-outline-variant/30 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant font-label">
                <th className="py-3.5 px-4">Giá trị &amp; Mã</th>
                <th className="py-3.5 px-4">Nhóm thuộc tính</th>
                <th className="py-3.5 px-4">Cấp / Số lượng</th>
                <th className="py-3.5 px-4">Alias</th>
                <th className="py-3.5 px-4">Trạng thái</th>
                {isAdmin && <th className="py-3.5 px-4 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-10 text-center text-on-surface-variant">
                    Đang tải dữ liệu giá trị thuộc tính...
                  </td>
                </tr>
              ) : filteredValues.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-10 text-center text-on-surface-variant">
                    Không có giá trị thuộc tính nào phù hợp với điều kiện lọc.
                  </td>
                </tr>
              ) : (
                filteredValues.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-surface-container-low/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-on-surface">{row.displayName}</div>
                      <div className="text-[11px] font-mono text-on-surface-variant mt-0.5">
                        {row.code}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-on-surface">{row.typeDisplayName}</div>
                      <div className="text-[11px] font-mono text-secondary">{row.typeCode}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-surface-container text-[10px] font-mono font-semibold text-on-surface">
                          {row.groupScope}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/40 text-[10px] font-mono text-on-surface-variant">
                          {row.groupCardinality}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-[260px]">
                      {Array.isArray(row.aliases) && row.aliases.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {row.aliases.map((alias, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/40 text-[11px] text-on-surface-variant"
                            >
                              {alias}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-on-surface-variant/60 italic">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                            : 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            row.isActive ? 'bg-emerald-600' : 'bg-stone-500'
                          }`}
                        />
                        {row.isActive ? 'Hoạt động' : 'Ngừng dùng'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="px-2.5 py-1.5 rounded-md bg-surface-container-low hover:bg-surface-container border border-outline-variant/40 text-on-surface text-[11px] font-semibold cursor-pointer"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={togglingValueId === row.id}
                            onClick={() => handleToggleValueActive(row)}
                            className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                              row.isActive
                                ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                                : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                            }`}
                          >
                            {togglingValueId === row.id
                              ? 'Đang xử lý...'
                              : row.isActive
                              ? 'Ngừng dùng'
                              : 'Kích hoạt'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Thêm / Sửa AttributeValue */}
      {isValueModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-xl border border-outline-variant/30 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div>
                <h3 className="font-headline font-bold text-lg text-on-surface">
                  {editingValue ? 'Chỉnh Sửa Giá Trị Thuộc Tính' : 'Thêm Giá Trị Thuộc Tính Mới'}
                </h3>
                <p className="text-xs text-on-surface-variant font-body">
                  {editingValue
                    ? `${editingValue.typeDisplayName} (${editingValue.code})`
                    : 'Chỉ quản trị viên (ADMIN) mới có quyền thêm giá trị mới'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSubmittingValue && setIsValueModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmitValue} className="p-6 space-y-4">
              {/* Nhóm thuộc tính (chỉ chọn khi tạo mới) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Nhóm Thuộc Tính *
                </label>
                {editingValue ? (
                  <div className="px-3.5 py-2.5 rounded-md bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface flex items-center justify-between">
                    <span className="font-semibold">{editingValue.typeDisplayName}</span>
                    <span className="font-mono text-secondary">
                      {editingValue.typeCode} • {editingValue.groupScope} • {editingValue.groupCardinality}
                    </span>
                  </div>
                ) : (
                  <select
                    value={formTypeCode}
                    onChange={(e) => setFormTypeCode(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-xs text-on-surface focus:outline-none focus:border-primary font-medium cursor-pointer"
                  >
                    {attributeTypes.map((g) => (
                      <option key={g.code} value={g.code}>
                        {g.displayName} ({g.code} — {g.scope} / {g.cardinality})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Mã giá trị (immutable sau khi tạo) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Mã Giá Trị (Code) *
                </label>
                <input
                  type="text"
                  value={formCode}
                  disabled={Boolean(editingValue)}
                  onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                  placeholder="VD: CELADON_GREEN"
                  required
                  maxLength={64}
                  className="w-full px-3.5 py-2.5 rounded-md bg-surface-container-low/70 border border-outline-variant/60 text-xs font-mono text-on-surface focus:outline-none focus:border-primary disabled:opacity-60"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Bắt đầu bằng chữ cái in hoa, chỉ dùng A-Z, 0-9, gạch dưới (_), tối đa 64 ký tự.
                </p>
              </div>

              {/* Tên hiển thị */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Tên Hiển Thị *
                </label>
                <input
                  type="text"
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  placeholder="VD: Xanh ngọc lục bảo"
                  required
                  maxLength={160}
                  className="w-full px-3.5 py-2.5 rounded-md bg-surface-container-low/70 border border-outline-variant/60 text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              {/* Aliases */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5 font-label">
                  Từ Đồng Nghĩa / Alias (Phân tách bởi dấu phẩy hoặc xuống dòng)
                </label>
                <textarea
                  rows={3}
                  value={formAliasesText}
                  onChange={(e) => setFormAliasesText(e.target.value)}
                  placeholder="VD: celadon, men ngọc, xanh ngọc"
                  className="w-full px-3.5 py-2.5 rounded-md bg-surface-container-low/70 border border-outline-variant/60 text-xs text-on-surface focus:outline-none focus:border-primary resize-none"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Tối đa 30 alias, mỗi alias tối đa 160 ký tự, không trùng lặp (không phân biệt hoa thường).
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-outline-variant/30">
                <button
                  type="button"
                  disabled={isSubmittingValue}
                  onClick={() => setIsValueModalOpen(false)}
                  className="px-4 py-2 rounded-md bg-surface-container-low border border-outline-variant/40 text-on-surface-variant hover:bg-surface-container text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingValue}
                  className="px-5 py-2 rounded-md bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingValue ? 'Đang lưu...' : editingValue ? 'Lưu thay đổi' : 'Tạo giá trị'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAttributesPage;
