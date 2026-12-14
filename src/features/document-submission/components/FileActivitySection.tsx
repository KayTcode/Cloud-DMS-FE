import React, { useEffect, useState } from 'react';
import { driveApi, type FileActivityItem } from '@/features/drive/api/driveApi';

const ACTION_LABELS: Record<string, string> = {
  Uploaded: 'tải tệp lên',
  VersionUploaded: 'tải lên phiên bản mới',
  VersionRolledBack: 'khôi phục phiên bản cũ',
  Downloaded: 'tải xuống',
  RetentionChanged: 'thay đổi thời hạn lưu',
  Renamed: 'đổi tên',
  Moved: 'di chuyển',
  Shared: 'chia sẻ',
  ShareRevoked: 'thu hồi chia sẻ',
  Trashed: 'chuyển vào thùng rác',
  Restored: 'khôi phục từ thùng rác',
  Purged: 'xoá vĩnh viễn',
};

const FileActivityList: React.FC<{ fileId: string }> = ({ fileId }) => {
  const [items, setItems] = useState<FileActivityItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0); // thu lai trang vua loi ma khong tang page

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    driveApi
      .getFileActivity(fileId, page)
      .then((r) => {
        if (cancelled) return;
        setItems((prev) => (page === 1 ? r.items : [...prev, ...r.items]));
        setHasNext(!!r.hasNextPage);
      })
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fileId, page, attempt]);

  return (
    <div className="pt-4 border-t border-slate-100">
      <h4 className="text-sm font-semibold text-slate-700 mb-2">Hoạt động</h4>
      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="text-sm text-slate-600 flex justify-between gap-3">
              <span>
                {it.actorName} {ACTION_LABELS[it.action] ?? 'thực hiện thao tác'}
                {it.version ? ` (v${it.version})` : ''}
              </span>
              <span className="text-xs text-slate-400 shrink-0">
                {new Date(it.occurredAt).toLocaleString('vi-VN')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {loading && <p className="text-sm text-slate-400">Đang tải...</p>}
      {error && <p className="text-sm text-red-500">Không thể tải hoạt động.</p>}
      {!loading && !error && items.length === 0 && (
        <p className="text-sm text-slate-400">Chưa có hoạt động.</p>
      )}
      {!loading && hasNext && (
        <button
          type="button"
          onClick={() => (error ? setAttempt((a) => a + 1) : setPage((p) => p + 1))}
          className="mt-2 text-sm text-blue-600 hover:underline cursor-pointer"
        >
          Xem thêm
        </button>
      )}
    </div>
  );
};

// key theo fileId: doi tep thi remount, state (items/page/hasNext/error) luon bat dau lai tu trang 1.
export const FileActivitySection: React.FC<{ fileId: string }> = ({ fileId }) => (
  <FileActivityList key={fileId} fileId={fileId} />
);
