/**
 * Mục "Upload đang dở" — hiển thị các phiên upload file lớn còn treo trên
 * server (chưa hoàn tất, chưa hết hạn), cho phép tiếp tục bằng cách chọn lại
 * file, hoặc huỷ phiên.
 */
import React, { useRef, useState } from 'react';
import { Clock, Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { useUploadManager } from '@/services/upload/large/UploadManagerContext';
import { formatBytes } from '@/features/drive/api/driveApi';
import { abortSession, type UploadSessionStatus } from '@/services/upload/large/largeUploadApi';
import { removeSession } from '@/services/upload/large/resumeStore';

function earlierExpiry(session: UploadSessionStatus): string {
  const idle = session.expiresAt ? new Date(session.expiresAt).getTime() : Infinity;
  const abs = session.absoluteExpiresAt ? new Date(session.absoluteExpiresAt).getTime() : Infinity;
  const earliest = Math.min(idle, abs);
  if (!Number.isFinite(earliest)) return '--';
  return new Date(earliest).toLocaleString('vi-VN');
}

const PendingRow: React.FC<{ session: UploadSessionStatus }> = ({ session }) => {
  const { resumeWithFile, refreshPending } = useUploadManager();
  const [message, setMessage] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const percent =
    session.sizeBytes > 0 ? Math.min(100, Math.round((session.receivedBytes / session.sizeBytes) * 100)) : 0;

  const isBusy = isCancelling || isResuming;

  const handlePickFile = () => {
    if (isBusy) return;
    inputRef.current?.click();
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMessage(null);
    setIsResuming(true);
    try {
      await resumeWithFile(session.sessionId, file);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Không thể tiếp tục upload');
    } finally {
      setIsResuming(false);
    }
  };

  const handleCancel = async () => {
    if (isBusy) return;
    setMessage(null);
    setIsCancelling(true);
    try {
      const aborted = await abortSession(session.sessionId);
      if (!aborted) {
        setMessage('Phiên upload đang hoàn tất hoặc đã xong, không thể huỷ.');
      } else {
        await removeSession(session.sessionId);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Không thể huỷ phiên upload.');
    } finally {
      await refreshPending();
      setIsCancelling(false);
    }
  };

  return (
    <div className="px-4 py-3 border-b border-slate-100 last:border-b-0 bg-white">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-800 truncate min-w-0">
          {session.fileName}
        </span>
        <span className="text-xs font-medium text-slate-500 shrink-0">
          {formatBytes(session.sizeBytes)}
        </span>
      </div>

      <div className="mt-1.5 flex items-center gap-2.5">
        <div className="h-1.5 flex-1 max-w-48 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-500 transition-all"
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="text-xs text-slate-500">
          {percent}% · Hạn chót: {earlierExpiry(session)}
        </span>
      </div>

      {message && (
        <div className="text-xs text-rose-600 mt-1.5">{message}</div>
      )}

      <div className="flex items-center gap-2 mt-2.5">
        <button
          type="button"
          onClick={handlePickFile}
          disabled={isBusy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isResuming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RotateCcw className="w-3.5 h-3.5" />
          )}
          <span>{isResuming ? 'Đang tiếp tục...' : 'Tiếp tục (chọn lại file)'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCancel()}
          disabled={isBusy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-rose-600 border border-rose-200 hover:bg-rose-50 hover:border-rose-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isCancelling ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
          <span>{isCancelling ? 'Đang huỷ...' : 'Huỷ'}</span>
        </button>
      </div>

      <input ref={inputRef} type="file" className="hidden" onChange={(e) => void handleFileChosen(e)} />
    </div>
  );
};

export const PendingUploadsSection: React.FC = () => {
  const { pendingRemote } = useUploadManager();
  if (pendingRemote.length === 0) return null;

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
        <span>Upload đang dở ({pendingRemote.length})</span>
      </div>
      {pendingRemote.map((session) => (
        <PendingRow key={session.sessionId} session={session} />
      ))}
    </div>
  );
};
