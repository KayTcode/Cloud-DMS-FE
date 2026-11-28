/**
 * Bảng tiến trình upload file lớn, hiển thị cố định ở góc dưới màn hình.
 * Mỗi dòng ứng với một `UploadTask` của `useUploadManager()`.
 */
import React from 'react';
import { useUploadManager, type UploadTask } from '@/services/upload/large/UploadManagerContext';
import { formatBytes } from '@/features/user/api/driveApi';
import type { UploadState } from '@/services/upload/large/LargeFileUploader';

const STATE_LABELS: Record<UploadState, string> = {
  sending: 'Đang gửi',
  paused: 'Tạm dừng',
  'provider-limited': 'Tạm dừng – nhà cung cấp tạm từ chối',
  completing: 'Đang hoàn tất',
  done: 'Xong',
  error: 'Lỗi',
  cancelled: 'Đã huỷ',
};

function formatRemaining(task: UploadTask): string {
  if (task.bytesPerSecond <= 0) return '--';
  const remainingBytes = Math.max(task.size - task.uploaded, 0);
  const seconds = Math.ceil(remainingBytes / task.bytesPerSecond);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} phút`;
}

const UploadTaskRow: React.FC<{ task: UploadTask }> = ({ task }) => {
  const { pause, resume, cancel, dismiss } = useUploadManager();
  const percent = task.size > 0 ? Math.min(100, Math.round((task.uploaded / task.size) * 100)) : 0;
  const canPause = task.state === 'sending';
  const canResume = task.state === 'paused' || task.state === 'provider-limited' || task.state === 'error';
  const canCancel = task.state !== 'done' && task.state !== 'cancelled' && task.state !== 'error';
  const canDismiss = task.state === 'done' || task.state === 'cancelled' || task.state === 'error';

  return (
    <div className="px-3 py-2 border-b border-slate-100 last:border-b-0">
      <div className="flex justify-between text-sm font-medium text-slate-800">
        <span className="truncate max-w-[200px]">{task.fileName}</span>
        <span className="text-slate-500 shrink-0 ml-2">{formatBytes(task.size)}</span>
      </div>
      <div className="text-xs text-slate-500 mt-0.5">
        {percent}% · {formatBytes(task.bytesPerSecond)}/s · Còn lại: {formatRemaining(task)} · {STATE_LABELS[task.state]}
      </div>
      {task.error && <div className="text-xs text-rose-600 mt-0.5">{task.error.message}</div>}
      <div className="h-1 bg-slate-100 rounded-full mt-1.5">
        <div
          className={`h-1 rounded-full transition-all ${task.state === 'error' ? 'bg-rose-500' : 'bg-indigo-500'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="flex gap-2 mt-1.5">
        {canPause && (
          <button type="button" onClick={() => pause(task.id)}
            className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer">
            Tạm dừng
          </button>
        )}
        {canResume && (
          <button type="button" onClick={() => void resume(task.id)}
            className="text-xs text-indigo-600 hover:text-indigo-800 cursor-pointer">
            Tiếp tục
          </button>
        )}
        {canCancel && (
          <button type="button" onClick={() => void cancel(task.id)}
            className="text-xs text-slate-400 hover:text-rose-600 cursor-pointer">
            Huỷ
          </button>
        )}
        {canDismiss && (
          <button type="button" onClick={() => dismiss(task.id)}
            className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer">
            Đóng
          </button>
        )}
      </div>
    </div>
  );
};

export const LargeUploadPanel: React.FC = () => {
  const { tasks } = useUploadManager();
  if (tasks.length === 0) return null;

  return (
    <div className="fixed right-4 bottom-4 w-80 max-h-96 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50">
      <div className="px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-700">
        Đang tải lên ({tasks.length})
      </div>
      {tasks.map((task) => (
        <UploadTaskRow key={task.id} task={task} />
      ))}
    </div>
  );
};
