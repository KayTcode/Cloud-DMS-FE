import React from 'react';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  label: string;
  extension?: string;
  fileId?: string;
  busy: boolean;
  locked: boolean;
  error?: string;
};

export function InlineRenameEditor({ value, onChange, onSave, onCancel, label,
  extension, fileId, busy, locked, error }: Props) {
  const disabled = busy || locked;
  return <div className="w-full max-w-sm space-y-1" onClick={e => e.stopPropagation()}
    onDoubleClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex min-w-0 flex-1 basis-24 items-center gap-1 rounded-md border border-blue-400 bg-white px-2 focus-within:ring-1 focus-within:ring-blue-500">
        <input autoFocus aria-label={label} data-rename-file={fileId} value={value}
          onChange={e => onChange(e.target.value)} disabled={disabled} onFocus={e => e.target.select()}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); if (!disabled && value.trim()) onSave(); }
            else if (e.key === 'Escape') { e.preventDefault(); if (!disabled) onCancel(); }
          }} className="h-7 min-w-0 w-full bg-transparent text-xs font-semibold text-slate-900 outline-none" />
        {extension && <span className="shrink-0 text-xs text-slate-400">{extension}</span>}
      </div>
      <button type="button" disabled={disabled || !value.trim()} onClick={onSave}
        className="inline-flex h-7 shrink-0 items-center justify-center rounded-md bg-blue-600 px-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
        {busy ? 'Đang lưu…' : 'Lưu'}
      </button>
      <button type="button" disabled={disabled} onClick={onCancel}
        className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-slate-200 px-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">Hủy</button>
    </div>
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    {busy && <p role="status" className="text-xs text-slate-500">Đang đổi tên trên kho lưu trữ…</p>}
  </div>;
}
