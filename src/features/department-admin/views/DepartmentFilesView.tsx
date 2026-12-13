import { fileMoveApi } from '@/features/drive/api/fileMoveApi';
import { isOpenableArchive } from '@/features/drive/utils/archiveItem';
import React, { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { DepartmentInfo } from '../types';
import { DriveItem } from '@/features/drive/types';
import { DriveView } from '@/features/drive/views/DriveView';
import { useAuth } from '@/context/AuthContext';
import { ArchiveExplorerBoundary } from '@/features/drive/components/ArchiveBrowser';
import { ShareModal } from '@/features/drive/components/ShareModal';
import { UnscannedDownloadDialog } from '@/components/feedback/UnscannedDownloadDialog';
import { DriveUploadModals } from '@/features/file-upload';
import type { UseDepartmentDriveResult } from '../hooks/useDepartmentDrive';

/** Props do view dùng trực tiếp trong JSX, không lấy từ hook */
interface DepartmentFilesViewOwnProps {
  department: DepartmentInfo;
  availableQuotaGB: number;
  onNavigateToReport?: () => void;
  onAddToast?: (type: 'success' | 'error' | 'info', message: string) => void;
  onQuotaUpdated?: () => void;
}

type DepartmentFilesViewProps = DepartmentFilesViewOwnProps & UseDepartmentDriveResult;

export const DepartmentFilesView: React.FC<DepartmentFilesViewProps> = ({
  // Own props (dùng trực tiếp trong JSX)
  department,
  availableQuotaGB,
  onNavigateToReport,
  onAddToast,
  onQuotaUpdated,
  // Hook outputs (do DepartmentDriveContainer truyền vào)
  activeTab, handleSwitchTab,
  searchQuery, handleSearchChange,
  items, ordinaryFolders, moveReadOnly, refreshAfterMove, breadcrumbs, isLoading, errorMessage,
  currentFolderId, navigateToFolder, refresh: fetchDepartmentFiles,
  trashItems, trashTotalCount, trashTotalSizeBytes,
  isLoadingTrash, confirmPermanentItem, setConfirmPermanentItem,
  isProcessingAction, refreshTrash: fetchTrashFiles,
  archiveFile, setArchiveFile, shareItem, setShareItem, downloadsDisabled,
  fileInputRef, directFileInputRef, folderInputRef,
  handleUploadFiles, handleUploadDirectFiles,
  conflictModalProps, retentionModalProps,
  createFolder, renameFolder, renameFile,
  handleDeleteItem: baseHandleDeleteItem,
  handleTrashFolder: baseHandleTrashFolder,
  handleToggleStar: baseHandleToggleStar,
  handleDownload: baseHandleDownload,
  handleRestoreFile, handlePermanentDelete, handleConfirmHandover,
  unscannedDialogOpen, resolveUnscannedDialog,
  docModals,
}) => {

  const { user: authUser } = useAuth();

  // Alias cho ArchiveExplorerBoundary (nhận prop tên parentBreadcrumb)
  const apiBreadcrumb = breadcrumbs;

  // ── State cho folder modals (vẫn do view quản lý) ─────────────────────────
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [renameFolderModal, setRenameFolderModal] = useState<{ id: string; name: string } | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [isRenamingFolder, setIsRenamingFolder] = useState(false);

  // ── Local wrappers ─────────────────────────────────────────────────────────

  const handleDownload = (item: DriveItem) => baseHandleDownload(item);

  const handleToggleStar = (id: string) => baseHandleToggleStar(id);

  const handleDeleteItem = (id: string, name: string, resourceKind: 'file' | 'folder' = 'file') =>
    baseHandleDeleteItem(id, name, resourceKind);

  // ── Folder modal wrappers: giữ modal/input state ở đây, gọi hook API ──────

  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || isCreatingFolder) return;
    try {
      setIsCreatingFolder(true);
      await createFolder(newFolderName.trim());
      setNewFolderName('');
      setIsNewFolderModalOpen(false);
    } catch (err: any) {
      const errMsg = err?.response?.data?.detail || err?.response?.data?.message || err?.message || 'Không thể tạo thư mục.';
      onAddToast?.('error', errMsg);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const handleRenameFolder = async () => {
    if (!renameFolderModal || !renameFolderName.trim() || isRenamingFolder) return;
    try {
      setIsRenamingFolder(true);
      await renameFolder(renameFolderModal.id, renameFolderName.trim());
      setRenameFolderModal(null);
      setRenameFolderName('');
    } catch (err: any) {
      const errMsg = err?.response?.data?.detail || err?.response?.data?.message || err?.message || 'Không thể đổi tên thư mục.';
      onAddToast?.('error', errMsg);
    } finally {
      setIsRenamingFolder(false);
    }
  };


  return (
    <ArchiveExplorerBoundary file={archiveFile} onClose={() => setArchiveFile(null)} rootLabel="Tài liệu của tôi"
      onPackageUpdated={() => { void fetchDepartmentFiles(); onQuotaUpdated?.(); }}
      parentBreadcrumb={apiBreadcrumb} onNavigateParent={navigateToFolder}
      onDownloadPackage={() => archiveFile ? handleDownload(archiveFile) : undefined}>
      <div className="space-y-4">

        {/* Banner lỗi tải dữ liệu */}
        {errorMessage && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200/90 shadow-xs flex items-start justify-between gap-4 animate-in fade-in duration-200 my-2">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-red-900">Không thể tải Tài liệu của tôi</p>
                <p className="text-xs text-red-700 mt-1 leading-relaxed">{errorMessage}</p>
              </div>
            </div>
            <button
              onClick={() => fetchDepartmentFiles()}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Drive view chính — kết hợp Tài liệu của tôi và Thùng rác cá nhân */}
        <DriveView
          items={items.filter(item => item.type === 'file')}
          folders={ordinaryFolders}
          currentUser={{ id: authUser?.id ?? '', fullName: authUser?.fullName ?? '', email: authUser?.email ?? '' }}
          currentFolderId={currentFolderId}
          setCurrentFolderId={navigateToFolder}
          onNavigateFolder={navigateToFolder}
          rootLabel="Tài liệu của tôi"
          breadcrumb={apiBreadcrumb}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          activeFilter={activeTab === 'trash' ? 'trash' : 'all'}
          setActiveFilter={f => handleSwitchTab(f === 'trash' ? 'trash' : 'files')}
          onUploadFile={(selected, directories) => { void handleUploadFiles(selected, directories); }}
          onOpenNewFolderModal={() => { setNewFolderName(''); setIsNewFolderModalOpen(true); }}
          onOpenItem={item => {
            if (isOpenableArchive(item)) setArchiveFile(item);
            else void handleDownload(item);
          }}
          onToggleStar={handleToggleStar}
          onDeleteFile={id => { const item = items.find(row => row.id === id); if (item) void handleDeleteItem(id, item.name); }}
          onTrashFolder={id => { const folder = ordinaryFolders.find(row => row.id === id); if (folder) void baseHandleTrashFolder(id, folder.name); }}
          onShareItem={setShareItem}
          onShareFolder={folder => { const item = items.find(row => row.id === folder.id); if (item) setShareItem(item); }}
          onDownloadItem={handleDownload}
          driveKind="Personal"
          driveOwnerId={authUser?.id}
          onConfirmHandover={handleConfirmHandover}
          onMoveFile={moveReadOnly ? undefined : fileMoveApi.move}
          onRefreshAfterMove={refreshAfterMove}
          onRefreshItems={() => { void fetchDepartmentFiles(); }}
          onRenameFolder={renameFolder}
          onRenameFile={renameFile}
          downloadsDisabled={downloadsDisabled}
          trashItems={trashItems}
          trashTotalCount={trashTotalCount}
          trashTotalSizeBytes={trashTotalSizeBytes}
          isLoadingTrash={isLoadingTrash}
          onRefreshTrash={() => fetchTrashFiles(searchQuery)}
          onRestoreItem={handleRestoreFile}
          onPermanentDelete={handlePermanentDelete}
          trashLabel="Thùng rác cá nhân"
          defaultSortField="name"
        />

        {/* Modal: Thư mục mới */}
        {isNewFolderModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
              <h3 className="text-base font-bold text-slate-900 mb-4">Tạo thư mục mới</h3>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Tên thư mục</label>
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Nhập tên thư mục..."
                onKeyDown={(e) => { if (e.key === 'Enter') handleCreateFolder(); }}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 mb-6"
              />
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => { setNewFolderName(''); setIsNewFolderModalOpen(false); }}
                  disabled={isCreatingFolder}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleCreateFolder}
                  disabled={!newFolderName.trim() || isCreatingFolder}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {isCreatingFolder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isCreatingFolder ? 'Đang tạo...' : 'Tạo'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Đổi tên thư mục */}
        {renameFolderModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
              <h3 className="text-base font-bold text-slate-900 mb-4">Đổi tên thư mục</h3>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Tên thư mục mới</label>
              <input
                type="text"
                autoFocus
                value={renameFolderName}
                onChange={(e) => setRenameFolderName(e.target.value)}
                placeholder="Nhập tên mới..."
                onKeyDown={(e) => { if (e.key === 'Enter') handleRenameFolder(); }}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 mb-6"
              />
              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => { setRenameFolderName(''); setRenameFolderModal(null); }}
                  disabled={isRenamingFolder}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleRenameFolder}
                  disabled={!renameFolderName.trim() || isRenamingFolder}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {isRenamingFolder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isRenamingFolder ? 'Đang lưu...' : 'Lưu'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Chia sẻ tài liệu */}
        {shareItem && (
          <ShareModal
            key={shareItem.id}
            item={shareItem}
            onClose={() => setShareItem(null)}
            onShareSuccess={(msg) => { if (onAddToast) onAddToast('success', msg); }}
            onChanged={() => { void fetchDepartmentFiles(); }}
          />
        )}

        {/* Hộp thoại xử lý trùng tên & xác nhận thời hạn lưu trữ dùng chung */}
        <DriveUploadModals
          conflictModalProps={conflictModalProps}
          retentionModalProps={retentionModalProps}
        />

        {/* Xác nhận tải tệp chưa quét virus (thay cho window.confirm) */}
        <UnscannedDownloadDialog
          isOpen={unscannedDialogOpen}
          onClose={() => resolveUnscannedDialog(false)}
          onConfirm={() => resolveUnscannedDialog(true)}
        />
      </div>
    </ArchiveExplorerBoundary>
  );
};

export default DepartmentFilesView;
