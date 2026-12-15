import React, { useEffect, useId, useRef, useState } from 'react';

function modelLabel(model) {
  return (model.name || model.id) + (model.default ? ' (Mặc định)' : '');
}

export function ChatModelSelect({
  models, modelsLoading, modelsError, selectedModel, unavailableModel, isUpdatingModel, onSelectModel, onRetryModels,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const disabled = modelsLoading || isUpdatingModel || models.length === 0;
  const showMenu = open && !disabled && !modelsError;
  const selected = models.find((model) => model.id === selectedModel);
  const label = modelsLoading ? 'Đang tải mô hình...' : selected ? (selected.name || selected.id) : 'Chọn lại mô hình OpenAI';
  const description = unavailableModel && !modelsLoading
    ? 'Mô hình đã chọn không khả dụng. Chọn lại mô hình OpenAI.'
    : selected ? modelLabel(selected) : label;

  useEffect(() => {
    if (!showMenu) return;
    const dismiss = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const handleEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showMenu]);

  if (modelsError) {
    return (
      <button
        type="button"
        onClick={onRetryModels}
        title={modelsError}
        className="min-w-0 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 cursor-pointer"
      >
        Tải lại model
      </button>
    );
  }

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={`Chọn mô hình AI: ${description}`}
        aria-expanded={showMenu}
        aria-controls={showMenu ? menuId : undefined}
        aria-busy={modelsLoading || isUpdatingModel}
        title={description}
        onClick={() => setOpen(!open)}
        className="flex max-w-full items-center gap-1 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-on-surface-variant transition-colors hover:bg-primary/10 hover:text-on-surface focus-visible:bg-primary/10 focus-visible:text-on-surface focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 dark:text-[#C8B8A8] dark:hover:bg-white/10 dark:hover:text-[#FAF3EA] dark:focus-visible:bg-white/10 dark:focus-visible:text-[#FAF3EA] cursor-pointer"
      >
        <span className="truncate">{label}</span>
        <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[16px]">
          {showMenu ? 'expand_less' : 'expand_more'}
        </span>
      </button>
      {showMenu && (
        <div
          id={menuId}
          role="group"
          aria-label="Mô hình AI"
          className="absolute bottom-full right-0 z-20 mb-2 max-h-[min(15rem,40dvh)] w-[min(20rem,calc(100vw-5.5rem))] overflow-y-auto rounded-xl border border-outline-variant/50 bg-surface-container-lowest p-1 shadow-lg dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)]"
        >
          {models.map((model) => (
            <button
              key={model.id}
              type="button"
              disabled={model.enabled === false}
              aria-pressed={model.id === selectedModel}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
                onSelectModel(model.id);
              }}
              className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium text-on-surface [overflow-wrap:anywhere] hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#FAF3EA] cursor-pointer"
            >
              {modelLabel(model)}
              {model.enabled === false ? ' — Tạm khóa' : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
