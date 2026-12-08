import React, { useMemo, useState } from 'react';
import { buildInactiveSelectedValuesMap } from '../../utils/attributeHelpers';

/**
 * Bộ chọn thuộc tính ngữ nghĩa dùng chung cho Form Product (scope PRODUCT)
 * và Form Variant / InitialVariant (scope VARIANT).
 */
export const AttributeSelectorSection = ({
  title = 'Thuộc tính sản phẩm',
  subtitle,
  types = [],
  selectionMap = {},
  onChange,
  existingAttributes = [],
  isLoading = false,
  error = null,
  onRetry,
  compact = false,
}) => {
  const [groupSearch, setGroupSearch] = useState({});

  const inactiveSelectedByType = useMemo(
    () => buildInactiveSelectedValuesMap(existingAttributes),
    [existingAttributes]
  );

  // Kiểm tra xem hiện tại trong selectionMap có value nào đang inactive không
  const activeInactiveWarnings = useMemo(() => {
    const warnings = [];
    for (const [typeCode, inactiveVals] of Object.entries(inactiveSelectedByType)) {
      const selectedIds = selectionMap[typeCode] || [];
      const stillSelected = inactiveVals.filter((v) => selectedIds.includes(v.id));
      if (stillSelected.length > 0) {
        const typeObj = types.find((t) => t.code === typeCode);
        warnings.push({
          typeCode,
          typeName: typeObj?.displayName || typeCode,
          values: stillSelected,
        });
      }
    }
    return warnings;
  }, [inactiveSelectedByType, selectionMap, types]);

  const handleSingleChange = (typeCode, valueId) => {
    const next = { ...selectionMap };
    if (!valueId) {
      delete next[typeCode];
    } else {
      next[typeCode] = [valueId];
    }
    onChange(next);
  };

  const handleMultipleToggle = (typeCode, valueId) => {
    const current = Array.isArray(selectionMap[typeCode]) ? selectionMap[typeCode] : [];
    const exists = current.includes(valueId);
    const updated = exists ? current.filter((id) => id !== valueId) : [...current, valueId];
    const next = { ...selectionMap };
    if (updated.length === 0) {
      delete next[typeCode];
    } else {
      next[typeCode] = updated;
    }
    onChange(next);
  };

  const handleClearGroup = (typeCode) => {
    const next = { ...selectionMap };
    delete next[typeCode];
    onChange(next);
  };

  return (
    <div
      className={`${
        compact
          ? 'p-3.5 rounded-md bg-surface-container-lowest/70 border border-outline-variant/40 space-y-3'
          : 'p-4 rounded-md bg-surface-container-low/50 border border-outline-variant/40 space-y-3.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-on-surface font-label">
            {title}
          </span>
          {subtitle && (
            <p className="text-[11px] text-on-surface-variant font-body mt-0.5">{subtitle}</p>
          )}
        </div>
        {types.length > 0 && (
          <span className="text-[10px] font-mono text-secondary shrink-0">
            {types.length} nhóm
          </span>
        )}
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex items-center gap-2 py-3 text-xs text-on-surface-variant font-body">
          <span className="material-symbols-outlined text-[16px] animate-spin text-primary">
            progress_activity
          </span>
          <span>Đang tải danh mục thuộc tính từ máy chủ...</span>
        </div>
      )}

      {/* Error state */}
      {!isLoading && error && (
        <div className="p-3 rounded-md bg-error-container/40 border border-error/30 flex items-center justify-between gap-3 text-xs text-on-error-container">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-[18px] shrink-0">error_outline</span>
            <span className="truncate">{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant/50 text-[11px] font-semibold text-on-surface hover:bg-surface-container cursor-pointer shrink-0"
            >
              Thử lại
            </button>
          )}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && types.length === 0 && (
        <div className="py-2 text-xs text-on-surface-variant font-body italic">
          Chưa có nhóm thuộc tính nào ở cấp này trong cơ sở dữ liệu.
        </div>
      )}

      {/* Cảnh báo giá trị đã ngừng hoạt động nhưng đang được gắn */}
      {!isLoading && !error && activeInactiveWarnings.length > 0 && (
        <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            <span className="material-symbols-outlined text-[16px] text-amber-600">warning</span>
            <span>Đang sử dụng giá trị thuộc tính đã ngừng hoạt động</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            {activeInactiveWarnings
              .map(
                (w) =>
                  `${w.typeName}: ${w.values.map((v) => v.displayName).join(', ')}`
              )
              .join(' • ')}
            . Bạn có thể giữ nguyên liên kết hiện tại, thay thế hoặc bỏ chọn (nếu bỏ và lưu, cần kích hoạt lại giá trị mới có thể gắn lại).
          </p>
        </div>
      )}

      {/* Danh sách nhóm thuộc tính */}
      {!isLoading && !error && types.length > 0 && (
        <div className="space-y-3.5">
          {types.map((group) => {
            const activeValues = Array.isArray(group.values) ? group.values : [];
            const linkedInactive = inactiveSelectedByType[group.code] || [];
            // Hợp nhất value đang active từ API + value inactive đang gắn trên bản ghi
            const mergedValues = [...activeValues];
            for (const iv of linkedInactive) {
              if (!mergedValues.some((v) => v.id === iv.id)) {
                mergedValues.push(iv);
              }
            }

            const selectedIds = Array.isArray(selectionMap[group.code])
              ? selectionMap[group.code]
              : [];
            const searchTerm = (groupSearch[group.code] || '').toLowerCase().trim();
            const filteredValues = searchTerm
              ? mergedValues.filter(
                  (v) =>
                    v.displayName?.toLowerCase().includes(searchTerm) ||
                    v.code?.toLowerCase().includes(searchTerm) ||
                    (Array.isArray(v.aliases) &&
                      v.aliases.some((a) => a.toLowerCase().includes(searchTerm)))
                )
              : mergedValues;

            return (
              <div
                key={group.id || group.code}
                className="p-3 rounded-md bg-surface-container-lowest border border-outline-variant/40 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-on-surface font-label">
                      {group.displayName}
                      {group.isRequired && <span className="text-error ml-0.5">*</span>}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-mono text-on-surface-variant">
                      {group.cardinality === 'SINGLE' ? 'Chọn 1' : 'Chọn nhiều'}
                    </span>
                  </div>

                  {selectedIds.length > 0 && !group.isRequired && (
                    <button
                      type="button"
                      onClick={() => handleClearGroup(group.code)}
                      className="text-[11px] text-secondary hover:text-error font-medium cursor-pointer"
                    >
                      Bỏ chọn ({selectedIds.length})
                    </button>
                  )}
                </div>

                {mergedValues.length === 0 ? (
                  <p className="text-[11px] text-on-surface-variant italic">
                    Nhóm này chưa có giá trị khả dụng.
                  </p>
                ) : group.cardinality === 'SINGLE' ? (
                  <select
                    value={selectedIds[0] || ''}
                    onChange={(e) => handleSingleChange(group.code, e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low/70 border border-outline-variant/60 rounded-md text-xs text-on-surface focus:outline-none focus:border-primary font-medium cursor-pointer"
                  >
                    <option value="">-- Không chọn --</option>
                    {mergedValues.map((val) => (
                      <option key={val.id} value={val.id}>
                        {val.displayName}
                        {val.isActive === false ? ' (Đã ngừng hoạt động)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2">
                    {mergedValues.length > 8 && (
                      <input
                        type="text"
                        value={groupSearch[group.code] || ''}
                        onChange={(e) =>
                          setGroupSearch((prev) => ({
                            ...prev,
                            [group.code]: e.target.value,
                          }))
                        }
                        placeholder={`Lọc nhanh ${group.displayName.toLowerCase()}...`}
                        className="w-full px-2.5 py-1.5 bg-surface-container-low/60 border border-outline-variant/50 rounded text-[11px] text-on-surface focus:outline-none focus:border-primary"
                      />
                    )}
                    {filteredValues.length === 0 ? (
                      <p className="text-[11px] text-on-surface-variant italic py-1">
                        Không tìm thấy giá trị phù hợp.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                        {filteredValues.map((val) => {
                          const isSelected = selectedIds.includes(val.id);
                          const isInactive = val.isActive === false;
                          return (
                            <button
                              key={val.id}
                              type="button"
                              onClick={() => handleMultipleToggle(group.code, val.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                                isSelected
                                  ? isInactive
                                    ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-500 text-amber-900 dark:text-amber-200 font-semibold'
                                    : 'bg-primary text-on-primary border-primary shadow-2xs font-semibold'
                                  : isInactive
                                  ? 'bg-stone-100 dark:bg-stone-900 border-amber-300 text-stone-500'
                                  : 'bg-surface-container-low/70 border-outline-variant/50 text-on-surface hover:border-primary/60 hover:bg-surface-container'
                              }`}
                            >
                              {isSelected && (
                                <span className="material-symbols-outlined text-[13px]">check</span>
                              )}
                              <span>{val.displayName}</span>
                              {isInactive && (
                                <span className="text-[9px] uppercase px-1 rounded bg-amber-200/80 text-amber-900 font-bold">
                                  Ngừng
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
