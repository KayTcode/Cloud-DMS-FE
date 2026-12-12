import { pickDirectory } from '@/features/drive/api/pickDirectory';
import { isArchivePackage, isOpenableArchive, displayFileName } from '@/features/drive/utils/archiveItem';
import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Folder,
  FileText,
  FileSpreadsheet,
  FileCode,
  FileArchive,
  Image as ImageIcon,
  Presentation,
  Download,
  Trash2,
  RotateCcw,
  MoreVertical,
  ChevronRight,
  ArrowUpDown,
  Search,
  Grid,
  List,
  ChevronDown,
  Plus,
  X,
  Share2,
  ShieldCheck,
  HardDrive,
  Check,
  ExternalLink,
  Loader2,
  Database,
  FolderLock,
  AlertTriangle,
  RefreshCw,
  ChevronUp,
  Layers,
  UploadCloud,
  Pencil,
  Clock,
  Tag,
  Calendar,
  ShieldAlert,
} from 'lucide-react';
import { DepartmentInfo } from '../types';
import { DriveItem, FileType } from '@/features/drive/types';
import { ArchiveExplorerBoundary } from '@/features/drive/components/ArchiveBrowser';
import { ShareModal } from '@/features/drive/components/ShareModal';
import { formatBytes } from '@/features/drive/api/driveApi';
import { DocumentModalsContainer, DocumentContextMenu } from '@/features/document-submission';
import { UnscannedDownloadDialog } from '@/components/feedback/UnscannedDownloadDialog';
import { RetentionBadge } from '@/components/upload/RetentionSelector';
import { DriveNewMenu, DriveUploadModals } from '@/features/file-upload';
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
  items, breadcrumbs, isLoading, errorMessage,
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

  // Alias cho ArchiveExplorerBoundary (nhận prop tên parentBreadcrumb)
  const apiBreadcrumb = breadcrumbs;

  // ── UI-only state ──────────────────────────────────────────────────────────
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<'name' | 'updatedAt' | 'size'>('name');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [renameFolderModal, setRenameFolderModal] = useState<{ id: string; name: string } | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [isRenamingFolder, setIsRenamingFolder] = useState(false);
  // Inline rename tên file (giống DriveView — không dùng EditDocumentMetadataModal)
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameFileValue, setRenameFileValue] = useState('');
  const [renameFileExt, setRenameFileExt] = useState('');
  const [renameFileError, setRenameFileError] = useState('');

  // Tách tên và extension để user chỉ sửa phần tên, không đổi được extension
  const openFileRename = (name: string, id: string) => {
    const i = name.lastIndexOf('.');
    setRenameFileValue(i > 0 ? name.slice(0, i) : name);
    setRenameFileExt(i > 0 ? name.slice(i) : '');
    setRenamingFileId(id);
    setRenameFileError('');
  };

  // Đóng menu khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.drive-menu-trigger') && !target.closest('.drive-menu-dropdown')) {
        setActiveMenuId(null);
        setIsTypeDropdownOpen(false);
      }
    };
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  // ── Local wrappers: thêm UI side-effect (đóng menu) vào data handlers ─────

  const handleDownload = (item: DriveItem) => {
    setActiveMenuId(null);
    return baseHandleDownload(item);
  };

  const handleToggleStar = (id: string) => {
    baseHandleToggleStar(id);
    setActiveMenuId(null);
  };

  const handleDeleteItem = (id: string, name: string, resourceKind: 'file' | 'folder' = 'file') => {
    setActiveMenuId(null);
    return baseHandleDeleteItem(id, name, resourceKind);
  };

  const handleTrashFolder = (folderId: string, folderName: string) =>
    handleDeleteItem(folderId, folderName, 'folder');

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

  // ── Filter & sort (phụ thuộc UI state nên giữ ở view) ────────────────────
  const filteredItems = items.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = item.name.toLowerCase().includes(q);
      const matchSnippet = item.contentSnippet ? item.contentSnippet.toLowerCase().includes(q) : false;
      const matchTags = item.tags ? item.tags.some((t) => t.toLowerCase().includes(q)) : false;
      const matchTitle = item.metadata?.title ? item.metadata.title.toLowerCase().includes(q) : false;
      const matchOtherTitle = item.metadata?.otherTitle ? item.metadata.otherTitle.toLowerCase().includes(q) : false;
      const matchAuthor = item.metadata?.author ? item.metadata.author.toLowerCase().includes(q) : false;
      const matchKeywords = item.metadata?.keywords ? item.metadata.keywords.toLowerCase().includes(q) : false;
      const matchAbstract = item.metadata?.abstract ? item.metadata.abstract.toLowerCase().includes(q) : false;
      const matchDescription = item.metadata?.description ? item.metadata.description.toLowerCase().includes(q) : false;
      return (matchName || matchSnippet || matchTags || matchTitle || matchOtherTitle || matchAuthor || matchKeywords || matchAbstract || matchDescription);
    }

    if (item.trashed) return false;

    if (selectedTypeFilter !== 'all') {
      if (selectedTypeFilter === 'folder') { if (item.type !== 'folder') return false; }
      else if (selectedTypeFilter === 'docs') { if (item.fileType !== 'docx' && item.fileType !== 'code') return false; }
      else if (selectedTypeFilter === 'sheets') { if (item.fileType !== 'sheet') return false; }
      else if (selectedTypeFilter === 'pdfs') { if (item.fileType !== 'pdf') return false; }
      else if (selectedTypeFilter === 'images') { if (item.fileType !== 'image') return false; }
    }

    if (!searchQuery.trim()) {
      if (currentFolderId) return item.parentId === currentFolderId;

      if (item.type === 'folder') {
        const isChildOfOtherDepartmentFolder = items.some(
          (i) => i.type === 'folder' && i.id !== item.id && i.id === item.parentId
        );
        return !isChildOfOtherDepartmentFolder;
      } else {
        const isInsideListedFolder = items.some(
          (i) => i.type === 'folder' && i.id === item.parentId
        );
        return item.parentId === null || !isInsideListedFolder;
      }
    }

    return true;
  });

  const sortedItems = [...filteredItems].sort((a, b) => {
    if (!searchQuery && a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    let comparison = 0;
    if (sortField === 'name') comparison = a.name.localeCompare(b.name);
    else if (sortField === 'size') comparison = a.size - b.size;
    else comparison = a.updatedAt.localeCompare(b.updatedAt);
    return sortAsc ? comparison : -comparison;
  });

  const folders = sortedItems.filter((i) => i.type === 'folder');
  const files = sortedItems.filter((i) => i.type === 'file');
  const packageFiles = files.filter(isArchivePackage);
  const plainFiles = files.filter((f) => !isArchivePackage(f));

  const sortedTrashItems = [...trashItems].sort((a, b) => {
    let comparison = 0;
    if (sortField === 'name') comparison = a.name.localeCompare(b.name);
    else if (sortField === 'size') comparison = a.size - b.size;
    else {
      const dateA = a.deletedAt || a.updatedAt || '';
      const dateB = b.deletedAt || b.updatedAt || '';
      comparison = dateA.localeCompare(dateB);
    }
    return sortAsc ? comparison : -comparison;
  });

  // ── UI helper: file type icon ──────────────────────────────────────────────
  const getGoogleDriveIcon = (fileType?: FileType, ext?: string) => {
    switch (fileType) {
      case 'folder':
        return <Folder className="w-5 h-5 text-amber-500 shrink-0" />;
      case 'pdf':
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-red-500 shrink-0">
            <FileText className="w-5 h-5 fill-red-50 text-red-600 stroke-[2.2]" />
          </div>
        );
      case 'sheet':
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-emerald-600 shrink-0">
            <FileSpreadsheet className="w-5 h-5 fill-emerald-50 text-emerald-600 stroke-[2.2]" />
          </div>
        );
      case 'code':
      case 'docx':
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-blue-600 shrink-0">
            <FileText className="w-5 h-5 fill-blue-50 text-blue-600 stroke-[2.2]" />
          </div>
        );
      case 'slide':
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-amber-500 shrink-0">
            <Presentation className="w-5 h-5 fill-amber-50 text-amber-500 stroke-[2.2]" />
          </div>
        );
      case 'image':
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-purple-600 shrink-0">
            <ImageIcon className="w-5 h-5 fill-purple-50 text-purple-600 stroke-[2.2]" />
          </div>
        );
      default:
        return (
          <div className="w-5 h-5 rounded flex items-center justify-center text-slate-500 shrink-0">
            <FileText className="w-5 h-5 fill-slate-50 text-slate-500 stroke-[2.2]" />
          </div>
        );
    }
  };

  return (
    <ArchiveExplorerBoundary file={archiveFile} onClose={() => setArchiveFile(null)} rootLabel="My Drive"
      onPackageUpdated={() => { void fetchDepartmentFiles(); onQuotaUpdated?.(); }}
      parentBreadcrumb={apiBreadcrumb} onNavigateParent={navigateToFolder}
      onDownloadPackage={() => archiveFile ? handleDownload(archiveFile) : undefined}>
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files) {
          handleUploadDirectFiles(e.dataTransfer.files);
        }
      }}
      className="space-y-4 min-h-[calc(100vh-12rem)] relative"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleUploadFiles(e.target.files);
        }}
      />
      <input
        ref={directFileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleUploadDirectFiles(e.target.files);
        }}
      />

      <input type="file" ref={folderInputRef} multiple className="hidden" {...({ webkitdirectory: '', directory: '' } as any)}
        onChange={(event) => { if (event.target.files?.length) handleUploadFiles(event.target.files); event.target.value = ''; }} />

      {/* Drag & Drop Visual Overlay */}
      {isDraggingOver && (
        <div className="absolute inset-0 z-50 bg-blue-50/95 border-2 border-dashed border-blue-500 rounded-3xl flex flex-col items-center justify-center pointer-events-none backdrop-blur-xs">
          <div className="w-16 h-16 rounded-2xl bg-white text-blue-600 shadow-md flex items-center justify-center mb-4 animate-bounce">
            <Upload className="w-8 h-8 stroke-[2.2]" />
          </div>
          <p className="text-xl font-bold text-blue-900">
            Thả tệp vào đây để tải lên Tài liệu của tôi
          </p>
          <p className="text-sm text-blue-600 mt-1.5 font-medium">
            Tự động quét virus ClamAV, kiểm tra Quota & mã băm SHA-256
          </p>
        </div>
      )}

      {/* TOP NAVIGATION & GOOGLE DRIVE HEADER */}
      <div className="flex flex-col gap-4">
        {/* Row 1.5: Segmented Navigation: Tài liệu của tôi VS Thùng rác cá nhân (ổ Personal của Trưởng phòng).
            Thùng rác phòng ban = thùng rác Kho chung, nằm ở nav "Thùng rác phòng ban". */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleSwitchTab('files')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${activeTab === 'files'
                ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
            >
              <FolderLock className="w-4 h-4" />
              <span>Tài liệu của tôi</span>
            </button>

            <button
              onClick={() => handleSwitchTab('trash')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all cursor-pointer ${activeTab === 'trash'
                ? 'bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs'
                : 'text-slate-600 hover:text-rose-700 hover:bg-rose-50/50'
                }`}
            >
              <Trash2 className="w-4 h-4 text-rose-500" />
              <span>Thùng rác cá nhân</span>
              {trashTotalCount > 0 && (
                <span className="ml-1 px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded-full text-[10px] font-bold">
                  {trashTotalCount}
                </span>
              )}
            </button>

          </div>

          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            {activeTab === 'trash' ? (
              <span className="text-rose-600 font-medium">
                {trashTotalCount} tài liệu trong thùng rác · {formatBytes(trashTotalSizeBytes)}
              </span>
            ) : (
              <span>
                {items.length} tài liệu của tôi
              </span>
            )}
          </div>
        </div>



        {/* Row 2: Google Drive Title Breadcrumb & Action Controls */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
          {/* Breadcrumb Title */}
          <div className="flex items-center gap-2">
            {activeTab === 'trash' ? (
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                    <span>Thùng rác cá nhân</span>
                    {trashTotalCount > 0 && (
                      <span className="px-2 py-0.5 bg-rose-100 text-rose-700 rounded-full text-xs font-bold">
                        {trashTotalCount} mục
                      </span>
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-500">Các tệp bạn đã xóa khỏi Tài liệu của tôi, sẵn sàng khôi phục hoặc xóa vĩnh viễn</p>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 cursor-pointer group">
                  <button
                    onClick={() => navigateToFolder(null)}
                    className={`text-xl sm:text-2xl font-bold transition-colors flex items-center gap-1.5 ${currentFolderId === null ? 'text-slate-900' : 'text-slate-500 hover:text-blue-600'
                      }`}
                  >
                    <span>My Drive</span>
                    {currentFolderId === null && (
                      <ChevronDown className="w-5 h-5 text-slate-500 group-hover:text-blue-600 transition-transform group-hover:translate-y-0.5" />
                    )}
                  </button>
                </div>

                {apiBreadcrumb.map((crumb, idx) => {
                  const isLast = idx === apiBreadcrumb.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      {isLast ? (
                        <span className="text-xl sm:text-2xl font-bold text-slate-900 truncate max-w-xs">
                          {crumb.name}
                        </span>
                      ) : (
                        <button
                          onClick={() => navigateToFolder(crumb.id)}
                          className="text-xl sm:text-2xl font-semibold text-slate-500 hover:text-blue-600 transition-colors truncate max-w-xs"
                        >
                          {crumb.name}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </>
            )}
          </div>

          {/* Right Side: Google Drive Search Bar + "+ Mới" + View Toggles */}
          <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
            {/* Search in Drive Box */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={activeTab === 'trash' ? "Tìm trong thùng rác cá nhân..." : "Tìm theo tên, từ khóa, tóm tắt, mô tả..."}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-transparent focus:border-blue-500 rounded-full text-slate-900 placeholder:text-slate-500 focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Nút Nộp tài liệu cho Department Admin */}
            {activeTab === 'files' && (
              <button
                onClick={() => docModals.openSubmission()}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-2xl shadow-sm hover:shadow-md transition-all active:scale-[0.98] cursor-pointer"
                title="Nộp tài liệu kèm thông tin mô tả (Tiêu đề, Tác giả, Ngày phát hành, Từ khóa...)"
              >
                <FileText className="w-4 h-4 stroke-[2.2]" />
                <span>Nộp tài liệu</span>
              </button>
            )}

            {/* Unified "+ Mới" Button (Only in files tab) */}
            {activeTab === 'files' && (
              <DriveNewMenu
                onCreateFolder={() => setIsNewFolderModalOpen(true)}
                onOpenSubmission={() => docModals.openSubmission()}
                onSelectFiles={() => directFileInputRef.current?.click()}
                onSelectFolder={() => {
                  void pickDirectory(
                    () => folderInputRef.current?.click(),
                    handleUploadFiles,
                    (message) => onAddToast?.('error', message)
                  );
                }}
              />
            )}

            {/* Segmented View Mode Toggle [ ≡ ] [ ☷ ] */}
            <div className="flex items-center border border-slate-300 rounded-full p-0.5 bg-white shadow-2xs">
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 px-2.5 rounded-full transition-all cursor-pointer ${viewMode === 'list'
                  ? 'bg-[#C2E7FF] text-[#001D35] font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                title="Dạng danh sách"
              >
                <List className="w-4 h-4" />
              </button>

              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 px-2.5 rounded-full transition-all cursor-pointer ${viewMode === 'grid'
                  ? 'bg-[#C2E7FF] text-[#001D35] font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                title="Dạng lưới"
              >
                <Grid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>


        {/* Row 4: Sort Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Sắp xếp:</span>
            <select
              value={sortField}
              onChange={(e) => setSortField(e.target.value as 'name' | 'updatedAt' | 'size')}
              className="bg-white border border-slate-200 text-slate-700 rounded-md px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
            >
              <option value="updatedAt">Ngày đăng</option>
              <option value="name">Tên tệp (A-Z)</option>
              <option value="size">Kích thước</option>
            </select>
            <button
              onClick={() => setSortAsc(!sortAsc)}
              className="p-1 hover:bg-slate-100 rounded text-slate-600 cursor-pointer"
              title="Đảo chiều sắp xếp"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="text-[11px] text-slate-400">
            {activeTab === 'trash'
              ? `${sortedTrashItems.length} tệp tin trong thùng rác`
              : `${folders.length} thư mục (${folders.filter(f => !f.tags?.includes('Thư mục cá nhân')).length} chung, ${folders.filter(f => f.tags?.includes('Thư mục cá nhân')).length} riêng), ${files.length} tệp tin`}
          </span>
        </div>
      </div>

      {/* Error Message Banner */}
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

      {/* ========================================================================= */}
      {/* MAIN CONTENT AREA: TRASH VIEW VS MY DRIVE FILES VIEW                      */}
      {/* ========================================================================= */}
      {activeTab === 'trash' ? (
        <div className="space-y-4">
          {/* TRASH BANNER */}
          <div className="bg-gradient-to-r from-rose-50 to-amber-50/40 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                <Trash2 className="w-4 h-4 stroke-[2]" />
              </div>
              <div>
                <p className="font-bold text-rose-950 text-sm">
                  Thùng rác cá nhân đang chứa {trashTotalCount} tài liệu · Tổng dung lượng: {formatBytes(trashTotalSizeBytes)}
                </p>
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Các tệp trong thùng rác có thể được khôi phục về vị trí ban đầu trong Tài liệu của tôi hoặc xóa vĩnh viễn để giải phóng hạn mức Quota cá nhân.
                </p>
              </div>
            </div>

            <button
              onClick={() => fetchTrashFiles(searchQuery)}
              disabled={isLoadingTrash}
              className="px-3 py-1.5 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 rounded-lg font-semibold text-xs transition-colors cursor-pointer self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTrash ? 'animate-spin' : ''}`} />
              <span>Làm mới thùng rác</span>
            </button>
          </div>

          {/* Loading Skeleton for Trash */}
          {isLoadingTrash && (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-9 h-9 animate-spin text-rose-600" />
              <p className="text-sm font-semibold text-slate-700">Đang tải danh sách thùng rác cá nhân...</p>
              <p className="text-xs text-slate-400">Kiểm tra các tệp bạn đã xóa</p>
            </div>
          )}

          {/* Empty State for Trash */}
          {!isLoadingTrash && sortedTrashItems.length === 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-14 text-center max-w-lg mx-auto my-8 shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-8 h-8 stroke-[1.8]" />
              </div>
              <h3 className="text-base font-bold text-slate-900 mb-1">
                {searchQuery.trim() ? `Không tìm thấy tài liệu phù hợp trong thùng rác` : 'Thùng rác cá nhân rỗng'}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                {searchQuery.trim()
                  ? `Không có tệp nào khớp với từ khóa "${searchQuery}". Hãy thử tìm kiếm với từ khóa khác.`
                  : 'Hiện không có tài liệu nào bị xóa trong Tài liệu của tôi.'}
              </p>
            </div>
          )}

          {/* Trash Files Display */}
          {!isLoadingTrash && sortedTrashItems.length > 0 && (
            <div>
              {viewMode === 'grid' ? (
                /* GRID VIEW FOR TRASH */
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {sortedTrashItems.map((file) => {
                    const isFolder = file.type === 'folder';
                    const cloudPending = Boolean((file as any).cloudDeletePending);
                    return (
                      <div
                        key={file.id}
                        onClick={() => {
                          if (isFolder) return;
                          if (isOpenableArchive(file)) {
                            setArchiveFile(file);
                          } else {
                            void handleDownload(file);
                          }
                        }}
                        className={`group relative bg-[#F0F4F9] hover:bg-rose-50/40 border border-slate-200/80 hover:border-rose-300 rounded-2xl flex flex-col justify-between shadow-2xs hover:shadow-md transition-all duration-200 overflow-hidden ${isFolder ? 'cursor-default' : 'cursor-pointer'}`}
                      >
                        {/* Card Header */}
                        <div className="p-3 pb-2.5 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {getGoogleDriveIcon(file.fileType, file.extension)}
                            <div className="min-w-0 flex-1">
                              <h4
                                className="text-xs font-bold text-slate-900 truncate group-hover:text-rose-700 transition-colors"
                                title={file.metadata?.title || displayFileName(file)}
                              >
                                {file.metadata?.title || displayFileName(file)}
                              </h4>
                              {file.metadata?.title && file.metadata.title.trim().toLowerCase() !== file.name.trim().toLowerCase() && (
                                <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5" title={file.name}>
                                  {file.name}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200 shrink-0">
                            {file.sizeFormatted}
                          </span>
                        </div>

                        {/* Card Body Document Preview */}
                        <div className="bg-white mx-3 mb-2 rounded-xl p-3 shadow-2xs border border-slate-200/90 h-36 overflow-hidden flex flex-col justify-start relative select-none">
                          <div className="text-[10px] text-slate-600 line-clamp-5 whitespace-pre-line">
                            {file.contentSnippet || 'Tài liệu đã xóa khỏi Tài liệu của tôi.'}
                          </div>
                          <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-white to-transparent pointer-events-none" />
                        </div>

                        {/* Card Footer with Meta & Actions */}
                        <div className="px-3.5 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-[11px]">
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="text-[10px] text-slate-500 truncate">
                              {file.deletedAt ? `Xóa: ${file.deletedAt}` : file.updatedAt}
                            </p>
                            {file.deletedBy && (
                              <p className="text-[10px] text-rose-600 truncate font-medium">
                                Bởi: {file.deletedBy}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {cloudPending ? (
                              <span className="px-2 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-semibold">
                                Đang xóa cloud
                              </span>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleRestoreFile(file.id, file.name, isFolder ? 'folder' : 'file')}
                                  disabled={isProcessingAction}
                                  className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-semibold text-xs inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  title="Khôi phục về Tài liệu của tôi"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Khôi phục</span>
                                </button>
                                <button
                                  onClick={() => setConfirmPermanentItem(file)}
                                  disabled={isProcessingAction}
                                  className="p-1.5 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors cursor-pointer"
                                  title="Xóa vĩnh viễn"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* LIST VIEW FOR TRASH */
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                        <th className="py-3 px-4">Tên tài liệu</th>
                        <th className="py-3 px-4">Người xóa / Sở hữu</th>
                        <th className="py-3 px-4">Thời gian xóa</th>
                        <th className="py-3 px-4">Kích thước tệp</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedTrashItems.map((file) => {
                        const isFolder = file.type === 'folder';
                        const cloudPending = Boolean((file as any).cloudDeletePending);
                        return (
                          <tr
                            key={file.id}
                            onClick={() => {
                              if (isFolder) return;
                              if (isOpenableArchive(file)) {
                                setArchiveFile(file);
                              } else {
                                void handleDownload(file);
                              }
                            }}
                            className={`hover:bg-rose-50/30 transition-colors group ${isFolder ? 'cursor-default' : 'cursor-pointer'}`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                {getGoogleDriveIcon(file.fileType, file.extension)}
                                <div className="min-w-0">
                                  <span
                                    className="font-semibold text-slate-800 group-hover:text-rose-700 transition-colors block truncate"
                                    title={file.metadata?.title || displayFileName(file)}
                                  >
                                    {file.metadata?.title || displayFileName(file)}
                                  </span>
                                  {file.metadata?.title && file.metadata.title.trim().toLowerCase() !== file.name.trim().toLowerCase() && (
                                    <span className="text-[10px] text-slate-400 font-mono truncate block" title={file.name}>
                                      {file.name}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              <div>
                                <span className="font-medium text-slate-700">{file.owner?.name || department.adminName}</span>
                                {file.deletedBy && (
                                  <span className="block text-[10px] text-rose-600 font-medium">
                                    Người xóa: {file.deletedBy}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                              {file.deletedAt || file.updatedAt}
                            </td>
                            <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                              {file.sizeFormatted}
                            </td>
                            <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1.5">
                                {cloudPending ? (
                                  <span className="px-2 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-semibold">
                                    Đang xóa cloud
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => handleRestoreFile(file.id, file.name, isFolder ? 'folder' : 'file')}
                                      disabled={isProcessingAction}
                                      className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                      title="Khôi phục về thư mục ban đầu"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Khôi phục</span>
                                    </button>
                                    <button
                                      onClick={() => setConfirmPermanentItem(file)}
                                      disabled={isProcessingAction}
                                      className="p-1.5 hover:bg-rose-100 text-rose-600 rounded-lg transition-colors cursor-pointer"
                                      title="Xóa vĩnh viễn giải phóng dung lượng"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* ========================================================================= */}
          {/* 1. GOOGLE DRIVE FOLDERS SECTION                                          */}
          {/* ========================================================================= */}
          {folders.length > 0 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {folders.map((folder) => {
                  return (
                    <div
                      key={folder.id}
                      onDoubleClick={() => navigateToFolder(folder.id)}
                      onClick={() => navigateToFolder(folder.id)}
                      className={`group relative border rounded-2xl p-3 px-3.5 flex flex-col gap-2 transition-all duration-150 cursor-pointer ${folder.isPendingHandover
                          ? 'bg-amber-50/60 hover:bg-amber-100/70 border-amber-300'
                          : 'bg-[#F0F4F9] hover:bg-[#E1E9F4] border-slate-200/70 hover:border-slate-300'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${folder.isPendingHandover ? 'bg-amber-100 text-amber-600' : 'bg-blue-100 text-blue-600'
                              }`}
                          >
                            <Folder className="w-4 h-4 fill-current" />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span
                              className="text-sm font-semibold text-slate-800 group-hover:text-slate-950 truncate"
                              title={folder.name}
                            >
                              {folder.name}
                            </span>
                            {folder.isPendingHandover ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 mt-0.5 w-fit">
                                Chờ xác nhận
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 mt-0.5 truncate">
                                {folder.createdAt || folder.updatedAt}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="relative drive-menu-trigger shrink-0 ml-2">
                          <button aria-label={`Tùy chọn thư mục ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(activeMenuId === folder.id ? null : folder.id);
                            }}
                            className="p-1 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 transition-colors cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {/* 3-dots Context Menu */}
                          {activeMenuId === folder.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 drive-menu-dropdown text-xs font-medium"
                            >
                              <button
                                onClick={() => {
                                  navigateToFolder(folder.id);
                                  setActiveMenuId(null);
                                }}
                                className="w-full px-3 py-2 text-left hover:bg-slate-100 flex items-center gap-2.5 text-slate-700"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Mở thư mục</span>
                              </button>
                              {folder.id !== 'drive-shared' && folder.id !== 'drive-personal' && !folder.isPendingHandover && (
                                <button type="button" onClick={() => { setShareItem(folder); setActiveMenuId(null); }}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 flex items-center gap-2.5 text-slate-700">
                                  <Share2 className="w-3.5 h-3.5" /> Chia sẻ thư mục
                                </button>
                              )}
                              {folder.id !== 'drive-shared' && folder.id !== 'drive-personal' && (
                                <button
                                  onClick={() => {
                                    setRenameFolderModal({ id: folder.id, name: folder.name });
                                    setRenameFolderName(folder.name);
                                    setActiveMenuId(null);
                                  }}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 flex items-center gap-2.5 text-slate-700"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-blue-500" />
                                  <span>Đổi tên</span>
                                </button>
                              )}
                              <div className="h-px bg-slate-100 my-1" />
                              {folder.id !== 'drive-shared' && folder.id !== 'drive-personal' ? (
                                <button
                                  onClick={() => handleTrashFolder(folder.id, folder.name)}
                                  className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center gap-2.5 text-rose-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Xóa thư mục</span>
                                </button>
                              ) : (
                                <div className="px-3 py-1.5 text-[11px] text-slate-400 italic">
                                  Thư mục gốc hệ thống
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>{/* end row wrapper */}
                      {folder.isPendingHandover && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleConfirmHandover(folder.id);
                          }}
                          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-500 hover:bg-amber-600 rounded-lg transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Xác nhận tiếp nhận</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* 2. GOOGLE DRIVE FILES SECTION (VISUAL DOCUMENT PREVIEWS)                 */}
          {/* ========================================================================= */}
          {([['Thư mục tải lên', packageFiles], ['Tệp tin', plainFiles]] as const).map(([sectionTitle, files]) => files.length > 0 && (
            <div key={sectionTitle} className="space-y-3 pt-2">
              {packageFiles.length > 0 && <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{sectionTitle} ({files.length})</h3>}
              {viewMode === 'grid' ? (
                /* GRID VIEW (Document Preview Cards) */
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {files.map((file) => {
                    const keywordsList: string[] = file.metadata?.keywords
                      ? file.metadata.keywords.split(',').map((k: string) => k.trim()).filter(Boolean)
                      : (file.tags && file.tags.length > 0 ? file.tags : []);

                    return (
                      <div
                        key={file.id}
                        onClick={() => (isOpenableArchive(file) ? setArchiveFile(file) : void handleDownload(file))}
                        className="group relative bg-white hover:bg-slate-50/80 border border-slate-200/90 hover:border-blue-300 rounded-xl p-3.5 flex flex-col justify-between shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer"
                      >
                        {/* Header: File Icon + Title/Name + Actions */}
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div className="shrink-0 mt-0.5">
                                {getGoogleDriveIcon(file.fileType, file.extension)}
                              </div>
                              <div className="min-w-0 flex-1">
                                {renamingFileId === file.id ? (
                                  <input
                                    autoFocus
                                    value={renameFileValue}
                                    onChange={(e) => { setRenameFileValue(e.target.value); setRenameFileError(''); }}
                                    onKeyDown={async (e) => {
                                      if (e.key === 'Enter') {
                                        const trimmed = renameFileValue.trim();
                                        if (!trimmed) { setRenameFileError('Tên tệp không hợp lệ.'); return; }
                                        await renameFile(file.id, trimmed + renameFileExt);
                                        setRenamingFileId(null);
                                      } else if (e.key === 'Escape') {
                                        setRenamingFileId(null);
                                      }
                                    }}
                                    onBlur={async () => {
                                      const trimmed = renameFileValue.trim();
                                      if (trimmed) await renameFile(file.id, trimmed + renameFileExt);
                                      setRenamingFileId(null);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-xs font-bold text-slate-900 border border-blue-400 rounded px-1 py-0.5 w-full focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                ) : (
                                  <>
                                    <h4
                                      className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors leading-snug"
                                      title={file.metadata?.title || displayFileName(file)}
                                    >
                                      {file.metadata?.title || displayFileName(file)}
                                    </h4>
                                    {file.metadata?.title && file.metadata.title.trim().toLowerCase() !== file.name.trim().toLowerCase() && (
                                      <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5" title={file.name}>
                                        {file.name}
                                      </p>
                                    )}
                                  </>
                                )}
                                {renameFileError && renamingFileId === file.id && (
                                  <p className="text-[10px] text-red-500 mt-0.5">{renameFileError}</p>
                                )}
                              </div>
                            </div>

                            {/* Actions Menu */}
                            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShareItem(file);
                                }}
                                className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Chia sẻ"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>

                              <DocumentContextMenu
                                file={file}
                                docModals={docModals}
                                onDownload={() => handleDownload(file)}
                                onShare={() => setShareItem(file)}
                                onRename={() => openFileRename(file.name, file.id)}
                                onToggleStar={() => handleToggleStar(file.id)}
                                onDelete={() => handleDeleteItem(file.id, file.name)}
                              />
                            </div>
                          </div>

                          {/* Middle: Keywords Tags */}
                          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                            {keywordsList.length > 0 ? (
                              <>
                                <Tag className="w-3 h-3 text-blue-500 shrink-0" />
                                {keywordsList.slice(0, 3).map((kw) => (
                                  <span
                                    key={kw}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-medium border border-blue-100/80 truncate max-w-[120px]"
                                    title={kw}
                                  >
                                    #{kw}
                                  </span>
                                ))}
                                {keywordsList.length > 3 && (
                                  <span className="text-[9px] text-slate-400 font-medium">
                                    +{keywordsList.length - 3}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-300 italic flex items-center gap-1">
                                <Tag className="w-2.5 h-2.5 text-slate-300" />
                                Chưa có từ khóa
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Footer: Size • Date • Badges */}
                        <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                          <div className="flex items-center gap-1.5 truncate">
                            {file.sizeFormatted && (
                              <span className="font-mono font-medium text-slate-600">{file.sizeFormatted}</span>
                            )}
                            {file.sizeFormatted && file.updatedAt && <span>•</span>}
                            {file.updatedAt && (
                              <span className="truncate">{file.updatedAt}</span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <RetentionBadge expiresAt={file.expiresAt} />
                            {file.scanStatus === 'TooLargeToScan' && (
                              <span
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/60 rounded text-[9px] font-medium"
                                title="Tệp có kích thước quá lớn để quét virus"
                              >
                                <ShieldAlert className="w-2.5 h-2.5 text-amber-500" /> Quá lớn
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* LIST VIEW (Google Drive List Table) */
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 bg-slate-50/50">
                        <th className="py-3 px-4">Tên</th>
                        <th className="py-3 px-4">Chủ sở hữu</th>
                        <th className="py-3 px-4">Ngày sửa đổi</th>
                        <th className="py-3 px-4">Kích thước tệp</th>
                        <th className="py-3 px-4 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {files.map((file) => (
                        <tr
                          key={file.id}
                          onClick={() => (isOpenableArchive(file) ? setArchiveFile(file) : void handleDownload(file))}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-4" onClick={(e) => renamingFileId === file.id ? e.stopPropagation() : undefined}>
                            <div className="flex items-center gap-3">
                              {getGoogleDriveIcon(file.fileType, file.extension)}
                              <div className="min-w-0 flex-1">
                                {renamingFileId === file.id ? (
                                  <input
                                    autoFocus
                                    value={renameFileValue}
                                    onChange={(e) => { setRenameFileValue(e.target.value); setRenameFileError(''); }}
                                    onKeyDown={async (e) => {
                                      if (e.key === 'Enter') {
                                        const trimmed = renameFileValue.trim();
                                        if (!trimmed) { setRenameFileError('Tên tệp không hợp lệ.'); return; }
                                        await renameFile(file.id, trimmed + renameFileExt);
                                        setRenamingFileId(null);
                                      } else if (e.key === 'Escape') {
                                        setRenamingFileId(null);
                                      }
                                    }}
                                    onBlur={async () => {
                                      const trimmed = renameFileValue.trim();
                                      if (trimmed) await renameFile(file.id, trimmed + renameFileExt);
                                      setRenamingFileId(null);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-xs font-semibold text-slate-900 border border-blue-400 rounded px-1.5 py-1 w-full focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                ) : (
                                  <>
                                    <span
                                      className="font-semibold text-slate-800 group-hover:text-blue-600 transition-colors block truncate"
                                      title={file.metadata?.title || displayFileName(file)}
                                    >
                                      {file.metadata?.title || displayFileName(file)}
                                    </span>
                                    {file.metadata?.title && file.metadata.title.trim().toLowerCase() !== file.name.trim().toLowerCase() && (
                                      <span className="text-[10px] text-slate-400 font-mono truncate block" title={file.name}>
                                        {file.name}
                                      </span>
                                    )}
                                  </>
                                )}
                                {renameFileError && renamingFileId === file.id && (
                                  <p className="text-[10px] text-red-500 mt-0.5">{renameFileError}</p>
                                )}
                                {file.scanStatus === 'TooLargeToScan' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[10px] rounded font-medium mt-0.5 mr-1">
                                    <ShieldAlert className="w-3 h-3" /> Quá lớn để quét virus
                                  </span>
                                )}
                                <RetentionBadge expiresAt={file.expiresAt} className="mt-0.5" />
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {file.owner?.name || department.adminName}
                          </td>
                          <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                            {file.updatedAt}
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                            {file.sizeFormatted}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShareItem(file);
                                }}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="Chia sẻ"
                              >
                                <Share2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  docModals.openDetails(file.id);
                                }}
                                className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                title="Xem chi tiết thông tin về tệp"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDownload(file);
                                }}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                title="Tải xuống"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              <DocumentContextMenu
                                file={file}
                                docModals={docModals}
                                onDownload={() => handleDownload(file)}
                                onShare={() => setShareItem(file)}
                                onRename={() => openFileRename(file.name, file.id)}
                                onToggleStar={() => handleToggleStar(file.id)}
                                onDelete={() => handleDeleteItem(file.id, file.name)}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}

          {/* Loading Skeleton / Spinner */}
          {isLoading && (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-9 h-9 animate-spin text-blue-600" />
              <p className="text-sm font-semibold text-slate-700">Đang đồng bộ Tài liệu của tôi...</p>
              <p className="text-xs text-slate-400">Kiểm tra phân quyền và tải danh sách tệp tin an toàn</p>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !errorMessage && folders.length === 0 && files.length === 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-14 text-center max-w-lg mx-auto my-8 shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
                <Upload className="w-8 h-8 stroke-[1.8]" />
              </div>
              <h3 className="text-base font-bold text-slate-900 mb-1">
                Chưa có tài liệu nào trong Tài liệu của tôi
              </h3>
              <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                Tài liệu của tôi hiện chưa có tệp tin nào. Kéo thả tệp từ máy tính của bạn vào đây hoặc bấm nút "Mới" để tải tài liệu lên.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  onClick={() => directFileInputRef.current?.click()}
                  className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                  title="Tải tệp tin lên kho lưu trữ"
                >
                  <UploadCloud className="w-4 h-4 stroke-[2.2]" />
                  <span>Tải tệp lên</span>
                </button>
                <button
                  onClick={() => docModals.openSubmission()}
                  className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold shadow-xs transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  title="Nộp tài liệu kèm thông tin mô tả chuẩn hóa"
                >
                  <FileText className="w-4 h-4 text-emerald-600" />
                  <span>Nộp tài liệu mới</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ========================================================================= */}
      {/* 3. MODALS: NEW FOLDER, PREVIEW & PERMANENT DELETE                         */}
      {/* ========================================================================= */}

      {/* Modal: Xác nhận xóa vĩnh viễn (Permanent Delete Confirmation) */}
      {confirmPermanentItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6 stroke-[2]" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-2">
              {confirmPermanentItem.type === 'folder' ? 'Xóa vĩnh viễn thư mục?' : 'Xóa vĩnh viễn tài liệu?'}
            </h3>
            <p className="text-xs text-slate-600 mb-4 leading-relaxed">
              Bạn có chắc chắn muốn xóa vĩnh viễn {confirmPermanentItem.type === 'folder' ? 'thư mục' : 'tài liệu'}{' '}
              <span className="font-bold text-slate-900">"{confirmPermanentItem.name}"</span> ({confirmPermanentItem.sizeFormatted}) khỏi thùng rác cá nhân?
              <strong className="block text-rose-700 mt-2 font-semibold">
                {confirmPermanentItem.type === 'folder'
                  ? 'Thao tác này sẽ xóa vĩnh viễn thư mục cùng toàn bộ nội dung bên trong, giải phóng dung lượng Quota và KHÔNG THỂ hoàn tác lại.'
                  : 'Thao tác này sẽ xóa tệp vĩnh viễn, giải phóng dung lượng Quota cá nhân và KHÔNG THỂ hoàn tác lại.'}
              </strong>
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                onClick={() => setConfirmPermanentItem(null)}
                disabled={isProcessingAction}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                onClick={() => handlePermanentDelete(confirmPermanentItem.id, confirmPermanentItem.name, confirmPermanentItem.type === 'folder' ? 'folder' : 'file')}
                disabled={isProcessingAction}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                {isProcessingAction && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Xác nhận xóa vĩnh viễn</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. MODALS: NEW FOLDER & PREVIEW                                           */}
      {/* ========================================================================= */}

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
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolder();
              }}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 mb-6"
            />
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setNewFolderName('');
                  setIsNewFolderModalOpen(false);
                }}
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
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameFolder();
              }}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 mb-6"
            />
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRenameFolderName('');
                  setRenameFolderModal(null);
                }}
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

      {/* Bộ Modals quản lý tài liệu và siêu dữ liệu tập trung */}
      <DocumentModalsContainer
        parentFolderId={currentFolderId && !currentFolderId.startsWith('drive-') ? currentFolderId : null}
        {...docModals.containerProps}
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
