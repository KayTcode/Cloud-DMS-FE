import React, { useEffect, useState } from 'react';
import { UploadCloud, X, Folder, FileText } from 'lucide-react';
import { formatBytes } from '@/features/drive/api/driveApi';
import { isNeverExpires, RetentionSelector } from './RetentionSelector';

export interface UploadRetentionConfirmModalProps {
  isOpen: boolean;
  fileCount: number;
  directoryCount?: number;
  totalBytes?: number;
  fileNames?: string[];
  replaceCount?: number;
  targetLabel?: string;
  isSubmitting?: boolean;
  onCancel: () => void;
  onConfirm: (retentionDays: number | undefined, applyRetentionOnReplace: boolean) => void;
}

export const UploadRetentionConfirmModal: React.FC<UploadRetentionConfirmModalProps> = ({
  isOpen,
  fileCount,
  directoryCount = 0,
  totalBytes = 0,
  fileNames = [],
  replaceCount = 0,
  targetLabel,
  isSubmitting = false,
  onCancel,
  onConfirm,
}) => {
  // Không có mặc định: người dùng phải chọn rõ thời hạn, vô thời hạn, hoặc giữ nguyên hạn cũ khi thay thế
  const [retentionDays, setRetentionDays] = useState<number | null>(null);
  const [keepExistingOnReplace, setKeepExistingOnReplace] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setRetentionDays(null);
      setKeepExistingOnReplace(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const hasReplacements = replaceCount > 0;
  const allReplacements = hasReplacements && replaceCount === fileCount && directoryCount === 0;
  const canConfirm = retentionDays !== null || (allReplacements && keepExistingOnReplace);

  const confirmLabel = (() => {
    if (allReplacements && keepExistingOnReplace) {
      return 'Xác nhận tải lên (giữ nguyên hạn cũ)';
    }
    if (retentionDays === null) {
      return 'Chọn thời hạn để tải lên';
    }
    return isNeverExpires(retentionDays)
      ? 'Xác nhận tải lên (vô thời hạn)'
      : `Xác nhận tải lên (${retentionDays} ngày)`;
  })();

  const previewNames = fileNames.slice(0, 3);
  const extraCount = Math.max(0, fileNames.length - previewNames.length);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-retention-modal-title"
    >
      <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden my-6">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="upload-retention-modal-title" className="text-sm font-bold text-slate-900 truncate">
                Xác nhận thời hạn lưu trữ trước khi tải lên
              </h3>
              {targetLabel && (
                <p className="text-xs text-slate-500 truncate">Đích lưu trữ: {targetLabel}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            aria-label="Đóng hộp thoại"
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{fileCount} tệp tin</span>
                {directoryCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-slate-600 font-normal">
                    <Folder className="w-3.5 h-3.5 text-amber-500" />
                    {directoryCount} thư mục
                  </span>
                )}
              </div>
              {totalBytes > 0 && (
                <span className="font-mono text-slate-600 font-semibold">{formatBytes(totalBytes)}</span>
              )}
            </div>

            {previewNames.length > 0 && (
              <div className="text-[11px] text-slate-500 space-y-0.5 pt-1 border-t border-slate-200/70">
                {previewNames.map((name, idx) => (
                  <div key={`${name}-${idx}`} className="truncate font-mono text-slate-600">
                    • {name}
                  </div>
                ))}
                {extraCount > 0 && (
                  <div className="text-slate-400 italic">+ {extraCount} tệp khác</div>
                )}
              </div>
            )}
          </div>

          <RetentionSelector
            value={retentionDays}
            onChange={(days) => {
              setRetentionDays(days);
              if (allReplacements && keepExistingOnReplace) {
                setKeepExistingOnReplace(false);
              }
            }}
            disabled={isSubmitting || (allReplacements && keepExistingOnReplace)}
            compact
          />

          {hasReplacements && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 cursor-pointer">
              <input
                type="checkbox"
                checked={keepExistingOnReplace}
                disabled={isSubmitting}
                onChange={(e) => setKeepExistingOnReplace(e.target.checked)}
                className="mt-0.5 rounded border-amber-400 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Giữ nguyên thời hạn lưu trữ cũ cho <strong>{replaceCount}</strong> tệp thay thế phiên bản
                {allReplacements
                  ? ' (không cần chọn lại thời hạn mới ở trên).'
                  : ' (thời hạn ở trên chỉ áp dụng cho tệp mới).'}
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-100 bg-slate-50/50">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isSubmitting || !canConfirm}
            onClick={() => {
              if (!canConfirm) return;
              if (allReplacements && keepExistingOnReplace) {
                onConfirm(undefined, false);
                return;
              }
              if (retentionDays !== null) {
                onConfirm(retentionDays, hasReplacements && !keepExistingOnReplace);
              }
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
