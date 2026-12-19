/**
 * Màn hình Drive cá nhân dùng chung cho UserPortal và DepartmentAdminPortal.
 * Nhận `drive` từ usePersonalDrive, tự sở hữu tất cả modal và dialog của màn Drive.
 */
import React, { useState, useEffect } from 'react';
import { DriveView } from '../views/DriveView';
import { DriveTrashView } from '../views/DriveTrashView';
import { ShareModal } from './ShareModal';
import type { ShareTarget } from './ShareModal';
import { NewFolderModal } from './NewFolderModal';
import { MoveFolderModal } from './MoveFolderModal';
import { ArchiveExplorerBoundary } from './ArchiveBrowser';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { UnscannedDownloadDialog } from '@/components/feedback/UnscannedDownloadDialog';
import { DriveUploadModals } from '@/features/file-upload';
import { PendingUploadsSection } from '@/components/upload/PendingUploadsSection';
import { isOpenableArchive } from '../utils/archiveItem';
import { UNSCANNED_DOWNLOAD_DISABLED_MESSAGE } from '@/services/download/linkDownload';
import type { DriveCurrentUser, DriveFilter, DriveItem } from '../types';
import type { FolderDto } from '../types/folder.types';
import type { UsePersonalDriveResult } from '../hooks/usePersonalDrive';

export interface PersonalDriveScreenProps {
  drive: UsePersonalDriveResult;
  /** Nhãn gốc hiển thị trong ArchiveExplorer và DriveView ("Drive của tôi", "Tài liệu của tôi"). */
  rootLabel: string;
  /** Tab hiện tại: 'files' hiện DriveView, 'trash' hiện DriveTrashView. */
  view: 'files' | 'trash';
  onViewChange(view: 'files' | 'trash'): void;
  /** Thông báo hạn mức (UserPortal truyền <PersonalQuotaNotice/>, DeptAdmin truyền hạn mức phòng ban hoặc bỏ trống). */
  quotaNotice?: React.ReactNode;
  /** Thông tin người dùng hiện tại dùng trong DriveView. */
  currentUser: DriveCurrentUser;
  /** ID chủ drive — dùng cho DriveTrashView và DriveView. */
  ownerId: string;
  /** Phòng ban hiện tại — dùng cho NewFolderModal. */
  userDepartment?: string;
}

export const PersonalDriveScreen: React.FC<PersonalDriveScreenProps> = ({
  drive,
  rootLabel,
  view,
  onViewChange,
  quotaNotice,
  currentUser,
  ownerId,
  userDepartment = '',
}) => {
  // ── State màn hình sở hữu ─────────────────────────────────────────────────

  const [archiveFile, setArchiveFile] = useState<DriveItem | null>(null);
  const [shareItem, setShareItem] = useState<ShareTarget | null>(null);
  const [movingFolder, setMovingFolder] = useState<FolderDto | null>(null);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);

  // Sub-filter nội bộ trong DriveView ('all', 'recent', 'starred', 'shared'…)
  // Khi view='trash' thì activeFilter='trash'; khi view='files' thì giữ filter con.
  const [activeFilter, setActiveFilter] = useState<DriveFilter>(
    view === 'trash' ? 'trash' : 'all'
  );

  // Đồng bộ khi view thay đổi từ bên ngoài (vd: Sidebar điều hướng sang Thùng rác)
  useEffect(() => {
    if (view === 'trash' && activeFilter !== 'trash') setActiveFilter('trash');
    else if (view === 'files' && activeFilter === 'trash') setActiveFilter('all');
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Đóng archive explorer khi chuyển tab
  useEffect(() => {
    setArchiveFile(null);
  }, [view]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleFilterChange = (filter: DriveFilter) => {
    setActiveFilter(filter);
    // Đồng bộ lên trên khi chuyển vào/ra khỏi Thùng rác
    if (filter === 'trash') onViewChange('trash');
    else if (view === 'trash') onViewChange('files');
  };

  const handleOpenItem = (file: DriveItem) => {
    if (isOpenableArchive(file)) setArchiveFile(file);
    else void drive.download(file);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* Thông báo hạn mức (chỉ hiện khi đang xem files) */}
      {view === 'files' && quotaNotice}

      <ArchiveExplorerBoundary
        file={archiveFile}
        onClose={() => setArchiveFile(null)}
        rootLabel={rootLabel}
        parentBreadcrumb={drive.breadcrumb}
        onNavigateParent={drive.navigateToFolder}
        onPackageUpdated={() => { void drive.refresh(); }}
        onDownloadPackage={() => archiveFile ? void drive.download(archiveFile) : undefined}
        onSharePackage={!drive.isReadOnly && archiveFile ? () => setShareItem(archiveFile) : undefined}
      >
        <div className="tab-content-area">
          {view === 'files' && <PendingUploadsSection />}

          {view === 'trash' && (
            <DriveTrashView
              driveKind="Personal"
              driveOwnerId={ownerId}
            />
          )}

          {view === 'files' && (
            <DriveView
              items={drive.items}
              currentUser={currentUser}
              currentFolderId={drive.currentFolderId}
              setCurrentFolderId={drive.navigateToFolder}
              searchQuery={drive.searchQuery}
              onSearchChange={drive.setSearchQuery}
              serverSearched={drive.isServerSearch}
              activeFilter={activeFilter}
              setActiveFilter={handleFilterChange}
              onUploadFile={drive.upload.handleUploadFiles}
              onOpenNewFolderModal={() => setIsNewFolderOpen(true)}
              onOpenItem={handleOpenItem}
              onToggleStar={() => { /* Dấu sao loại khỏi scope — D6 */ }}
              onDeleteFile={drive.deleteFile}
              onShareItem={(item) => setShareItem(item)}
              downloadsDisabled={drive.downloadsDisabled}
              downloadsDisabledReason={UNSCANNED_DOWNLOAD_DISABLED_MESSAGE}
              onDownloadItem={drive.download}
              folders={drive.folders}
              breadcrumb={drive.breadcrumb}
              onNavigateFolder={drive.navigateToFolder}
              onRenameFolder={drive.renameFolder}
              onMoveFolder={(folder) => setMovingFolder(folder)}
              onTrashFolder={drive.trashFolder}
              onShareFolder={(folder) =>
                setShareItem({ id: folder.id, name: folder.name, type: 'folder' })
              }
              isReadOnly={drive.isReadOnly}
              onConfirmHandover={drive.confirmHandover}
              onRenameFile={drive.renameFile}
              driveKind="Personal"
              driveOwnerId={ownerId}
              onMoveFile={drive.moveFile}
              onRefreshAfterMove={drive.refreshAfterMove}
              onRefreshItems={drive.refresh}
            />
          )}
        </div>
      </ArchiveExplorerBoundary>

      {/* Modals */}

      <ShareModal
        key={shareItem?.id}
        item={shareItem}
        onClose={() => setShareItem(null)}
        onShareSuccess={(msg) => {/* notify truyền qua drive */}}
        onChanged={() => void drive.refresh()}
      />

      <NewFolderModal
        isOpen={isNewFolderOpen}
        onClose={() => setIsNewFolderOpen(false)}
        onCreateFolder={async (name, _dept, parentId) => {
          await drive.createFolder(name, parentId ?? drive.currentFolderId);
        }}
        userDepartment={userDepartment}
        parentFolderId={drive.currentFolderId}
      />

      <MoveFolderModal
        isOpen={movingFolder !== null}
        item={movingFolder ? { id: movingFolder.id, name: movingFolder.name, type: 'folder' } : null}
        driveKind="Personal"
        driveOwnerId={ownerId}
        actorId={currentUser.id}
        onClose={() => setMovingFolder(null)}
        onMove={async (targetId, requestKey) => {
          if (!movingFolder) return;
          await drive.moveFolder(movingFolder.id, targetId, requestKey);
          setMovingFolder(null);
        }}
      />

      {/* Dialog xác nhận xoá (D4: có hỏi xác nhận) */}
      <ConfirmDialog
        isOpen={drive.confirmDialog.open}
        title={drive.confirmDialog.title}
        message={drive.confirmDialog.message}
        variant={drive.confirmDialog.variant}
        onConfirm={drive.confirmDialog.onConfirm}
        onClose={drive.confirmDialog.onCancel}
      />

      {/* Dialog cảnh báo tệp chưa quét virus */}
      <UnscannedDownloadDialog
        isOpen={drive.unscannedDialog.open}
        onClose={drive.unscannedDialog.onCancel}
        onConfirm={drive.unscannedDialog.onConfirm}
      />

      {/* Modal xử lý trùng tên & xác nhận thời hạn lưu trữ khi upload */}
      <DriveUploadModals
        conflictModalProps={drive.upload.conflictModalProps}
        retentionModalProps={drive.upload.retentionModalProps}
      />
    </>
  );
};
