import React, { useState, useEffect, useRef } from 'react';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { X, Folder, RefreshCw, AlertTriangle } from 'lucide-react';
import { FolderDto, BreadcrumbItem } from '../types/folder.types';
import { folderApi } from '../api/folderApi';
import { FolderBreadcrumb } from './FolderBreadcrumb';

interface MoveFolderModalProps {
  isOpen: boolean;
  item: { id: string; name: string; type: 'folder' | 'file' } | null;
  driveKind: 'Personal' | 'DepartmentShared';
  driveOwnerId: string;
  actorId?: string;
  onClose: () => void;
  onMove: (targetFolderId: string | null, requestKey: string) => void | Promise<void>;
}

export const MoveFolderModal: React.FC<MoveFolderModalProps> = ({
  isOpen,
  item,
  driveKind,
  driveOwnerId,
  actorId,
  onClose,
  onMove,
}) => {
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [retryOnly, setRetryOnly] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const pending = useRef<{ destination: string | null; key: string } | null>(null);
  const busy = useRef(false);
  const storageKey = `folder-move:${actorId ?? driveOwnerId}:${driveKind}:${driveOwnerId}:${item?.id ?? ''}`;
  const remember = (intent: NonNullable<typeof pending.current>) => {
    pending.current = intent;
    try { sessionStorage.setItem(storageKey, JSON.stringify(intent)); } catch { /* In-memory intent still prevents duplicate submits. */ }
  };
  const forget = () => { pending.current = null; try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ } };
  const failed = (failure: unknown) => {
    const uncertain = failure instanceof MoveOutcomeError && failure.needsCheck;
    setNeedsCheck(uncertain); setRetryOnly(false);
    if (!uncertain) forget();
    setMoveError(failure instanceof Error ? failure.message : 'Không thể di chuyển thư mục.');
  };
  const submit = async () => {
    if (busy.current || needsCheck) return;
    const intent = pending.current ?? { destination: currentFolderId, key: crypto.randomUUID() };
    remember(intent); busy.current = true; setIsMoving(true); setMoveError(null);
    try { await onMove(intent.destination, intent.key); forget(); setNeedsCheck(false); setRetryOnly(false); }
    catch (failure) { failed(failure); }
    finally { busy.current = false; setIsMoving(false); }
  };
  const check = async () => {
    if (busy.current || !pending.current || !item) return;
    busy.current = true; setIsMoving(true); setMoveError(null);
    let completed = false;
    try {
      const intent = pending.current;
      const result = await folderApi.checkMove(item.id, intent.destination, intent.key);
      if (result === 'Completed') {
        completed = true;
        // Replay the same key to confirm/refresh through the existing caller; never start a new move.
        await onMove(intent.destination, intent.key); forget(); setNeedsCheck(false); setRetryOnly(false);
      } else if (result === 'RolledBack') {
        forget(); setNeedsCheck(false); setRetryOnly(false);
        setMoveError('Hệ thống đã khôi phục vị trí cũ. Bạn có thể thử di chuyển lại.');
      } else {
        // Absence is not proof of failure: retain the same key and destination for the next attempt.
        setNeedsCheck(false); setRetryOnly(true);
        setMoveError('Chưa tìm thấy kết quả. Bạn có thể thử lại cùng yêu cầu di chuyển.');
      }
    } catch (failure) {
      if (completed && !(failure instanceof MoveOutcomeError && failure.needsCheck)) failed(failure);
      else { setNeedsCheck(true); setMoveError(failure instanceof Error ? failure.message : 'Không thể kiểm tra trạng thái.'); }
    }
    finally { busy.current = false; setIsMoving(false); }
  };

  const loadFolders = async (folderId: string | null) => {
    setIsLoading(true);
    setError(null);
    try {
      let res;
      if (folderId === null) {
        res = await folderApi.getRoot(driveKind, driveOwnerId);
        setBreadcrumb([]);
      } else {
        res = await folderApi.getChildren(folderId, driveKind, driveOwnerId);
        setBreadcrumb(res.breadcrumb);
      }
      setFolders(res.folders);
      setCurrentFolderId(folderId);
    } catch {
      setError('Không thể tải danh sách thư mục. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      pending.current = null;
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
        if (saved && typeof saved.key === 'string' && saved.key.length > 0 && saved.key.length <= 128
          && (saved.destination === null || typeof saved.destination === 'string')) pending.current = saved;
      } catch { /* Invalid saved state cannot select a resource or grant access. */ }
      setNeedsCheck(Boolean(pending.current)); setRetryOnly(false); setMoveError(null);
      setCurrentFolderId(null);
      setBreadcrumb([]);
      setFolders([]);
      loadFolders(pending.current?.destination ?? null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, storageKey]);

  if (!isOpen || !item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Di chuyển "{item.name}"</h3>
            <p className="text-xs text-slate-500 mt-0.5">Chọn thư mục đích</p>
          </div>
          <button disabled={isMoving} onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Breadcrumb */}
        <div className="px-5 py-2 border-b border-slate-100 shrink-0">
          <FolderBreadcrumb breadcrumb={breadcrumb} onNavigate={(id) => { if (!isMoving && !needsCheck && !retryOnly) void loadFolders(id); }} />
        </div>

        {isMoving && <p role="status" className="px-5 py-2 text-xs text-blue-700">Đang di chuyển dữ liệu trên kho lưu trữ. Vui lòng chờ xác nhận hoàn tất.</p>}
        {moveError && <p role="alert" className="px-5 py-2 text-xs text-rose-700">{moveError}</p>}
        {needsCheck && <button type="button" disabled={isMoving} onClick={() => void check()}
          className="mx-5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-700 disabled:opacity-50">Kiểm tra trạng thái</button>}
        {/* Folder List */}
        <div className="flex-1 overflow-y-auto px-5 py-3 min-h-[200px]">
          {isLoading ? (
            <div className="flex items-center justify-center py-10">
              <RefreshCw className="w-6 h-6 text-blue-600 animate-spin" />
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : folders.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">Không có thư mục con nào</p>
          ) : (
            <div className="space-y-1">
              {folders.map((folder) => {
                const isDisabled = item.type === 'folder' && folder.id === item.id;
                return (
                  <button
                    key={folder.id}
                    disabled={isDisabled || isMoving || needsCheck || retryOnly}
                    onClick={() => loadFolders(folder.id)}
                    title={isDisabled ? 'Không thể di chuyển vào chính nó' : folder.name}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors text-xs ${
                      isDisabled
                        ? 'opacity-40 cursor-not-allowed bg-slate-50'
                        : 'hover:bg-blue-50 hover:text-blue-700 cursor-pointer'
                    }`}
                  >
                    <Folder className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="font-medium text-slate-800 truncate">{folder.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-500">
            Đích: <span className="font-semibold text-slate-700">{breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1].name : 'Drive của tôi'}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={isMoving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              disabled={isMoving || isLoading || !!error || needsCheck}
              onClick={() => void submit()}
              className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              {isMoving ? 'Đang di chuyển…' : retryOnly ? 'Thử lại di chuyển' : 'Di chuyển đến đây'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
