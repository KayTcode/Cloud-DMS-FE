import { useState, useRef, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import type { FolderDto } from '@/features/drive/types/folder.types';
import { DepartmentInfo } from '../types';
import { DriveItem } from '@/features/drive/types';
import {
  downloadTenantFileApi,
  deleteTenantFileApi,
} from '@/features/tenants/api/fileApi';
import { driveApi, formatBytes, detectFileType } from '@/features/drive/api/driveApi';
import { driveTrashApi } from '@/features/drive/api/driveTrashApi';
import { folderApi } from '@/features/drive/api/folderApi';
import { useDriveBatchUpload } from '@/features/file-upload';
import { useDocumentModals } from '@/features/document-submission';
import { UNSCANNED_DOWNLOAD_DISABLED_MESSAGE } from '@/services/download/linkDownload';
import { mapDriveChildrenToItems, mapBreadcrumb, BreadcrumbCrumb } from '../views/departmentDriveItems';
import { apiErrorMessage } from '../utils/apiErrorMessage';

export interface UseDepartmentDriveOptions {
  department: DepartmentInfo;
  initialTab?: 'files' | 'trash';
  onQuotaUpdated?: () => void;
  onAddToast?: (type: 'success' | 'error' | 'info', message: string) => void;
  onTabChange?: (tab: 'files' | 'trash') => void;
  searchFilter?: string;
  onSearchChange?: (query: string) => void;
}

export function useDepartmentDrive({
  department,
  initialTab = 'files',
  onQuotaUpdated,
  onAddToast,
  onTabChange,
  searchFilter = '',
  onSearchChange,
}: UseDepartmentDriveOptions) {
  const { user: authUser } = useAuth();
  const [ordinaryFolders, setOrdinaryFolders] = useState<FolderDto[]>([]);
  const [moveReadOnly, setMoveReadOnly] = useState(true);
  const [activeTab, setActiveTab] = useState<'files' | 'trash'>(initialTab);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [apiBreadcrumb, setApiBreadcrumb] = useState<BreadcrumbCrumb[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [trashItems, setTrashItems] = useState<DriveItem[]>([]);
  const [trashTotalCount, setTrashTotalCount] = useState(0);
  const [trashTotalSizeBytes, setTrashTotalSizeBytes] = useState(0);
  const [isLoadingTrash, setIsLoadingTrash] = useState(false);
  const [confirmPermanentItem, setConfirmPermanentItem] = useState<DriveItem | null>(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const moveScope = `${authUser?.id}:${department.id}:${currentFolderId}`;
  const moveScopeRef = useRef(moveScope); moveScopeRef.current = moveScope;
  const [archiveFile, setArchiveFile] = useState<DriveItem | null>(null);
  const [shareItem, setShareItem] = useState<DriveItem | null>(null);
  const [downloadsDisabled, setDownloadsDisabled] = useState(false);

  const [searchQuery, setSearchQuery] = useState(searchFilter);

  const [unscannedDialogOpen, setUnscannedDialogOpen] = useState(false);
  const unscannedResolveRef = useRef<((confirmed: boolean) => void) | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const directFileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Browser history: thư mục hiện tại tồn tại trong URL state để Back/Forward hoạt động
  const navigateToFolder = useCallback((folderId: string | null, pushToHistory = true) => {
    setCurrentFolderId((prev) => {
      if (folderId === prev) return prev;
      if (pushToHistory && typeof window !== 'undefined') {
        window.history.pushState(
          { dmsFolderNav: true, departmentId: department.id, folderId },
          ''
        );
      }
      return folderId;
    });
  }, [department.id]);

  useEffect(() => {
    if (typeof window !== 'undefined' && !window.history.state?.dmsFolderNav) {
      window.history.replaceState(
        { dmsFolderNav: true, departmentId: department.id, folderId: null },
        ''
      );
    }

    const handlePopState = (e: PopStateEvent) => {
      const state = e.state;
      if (state?.dmsFolderNav && state.departmentId === department.id) {
        setCurrentFolderId(state.folderId ?? null);
      } else {
        setCurrentFolderId(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [department.id]);

  // Đồng bộ searchFilter từ bên ngoài vào
  useEffect(() => {
    if (searchFilter !== undefined && searchFilter !== searchQuery) {
      setSearchQuery(searchFilter);
    }
  }, [searchFilter]);

  // Đồng bộ initialTab khi prop thay đổi
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    onSearchChange?.(value);
  };

  const handleSwitchTab = (tab: 'files' | 'trash') => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // ── Fetch ──────────────────────────────────────────────────────────────────

  const fetchDepartmentFiles = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const res = await folderApi.getDriveChildren('personal', {
        folderId: currentFolderId ?? undefined,
      });
      if (moveScopeRef.current !== moveScope) return;
      setOrdinaryFolders(res.folders); setMoveReadOnly(res.isReadOnly ?? false);
      setItems(mapDriveChildrenToItems(res));
      setApiBreadcrumb(mapBreadcrumb(res));
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Lỗi khi tải danh sách tài liệu cá nhân.';
      if (moveScopeRef.current !== moveScope) return;
      setErrorMessage(msg);
      onAddToast?.('error', msg);
      setItems([]); setOrdinaryFolders([]); setMoveReadOnly(true);
    } finally {
      if (moveScopeRef.current === moveScope) setIsLoading(false);
    }
  }, [currentFolderId, onAddToast, moveScope]);

  // A move refresh must reject failures; it cannot turn an unknown result into an empty success.
  const refreshAfterMove = useCallback(async () => {
    const scope = moveScope;
    const res = await folderApi.getDriveChildren('personal', { folderId: currentFolderId });
    if (moveScopeRef.current !== scope) throw new Error('Vị trí đang xem đã thay đổi. Hãy tải lại danh sách.');
    setItems(mapDriveChildrenToItems(res)); setOrdinaryFolders(res.folders);
    setApiBreadcrumb(mapBreadcrumb(res)); setMoveReadOnly(res.isReadOnly ?? false);
  }, [currentFolderId, moveScope]);

  const fetchTrashFiles = useCallback(async (search?: string) => {
    try {
      setIsLoadingTrash(true);
      const allTrash = await driveTrashApi.getTrash('Personal', '');
      const term = search?.trim().toLowerCase();
      const filtered = term
        ? allTrash.filter((t) => t.name.toLowerCase().includes(term))
        : allTrash;

      const mapped: DriveItem[] = filtered.map((t) => {
        const isFolder = t.kind === 'folder';
        const detected = detectFileType(t.name);
        const deletedFormatted = t.deletedAt
          ? `${new Date(t.deletedAt).toLocaleDateString('vi-VN')} ${new Date(t.deletedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
          : undefined;
        return {
          id: t.id,
          name: t.name,
          type: isFolder ? 'folder' : 'file',
          fileType: isFolder ? 'folder' : detected.type,
          extension: isFolder ? 'folder' : detected.ext,
          size: t.sizeBytes,
          sizeFormatted: formatBytes(t.sizeBytes),
          updatedAt: deletedFormatted || 'Mới xóa',
          createdAt: deletedFormatted || '',
          deletedAt: deletedFormatted,
          owner: { name: department.adminName || 'Tôi', email: '' },
          parentId: null,
          starred: false,
          trashed: true,
          sharedWith: [],
          tags: isFolder ? ['Thư mục'] : [],
          contentSnippet: isFolder
            ? 'Thư mục đã chuyển vào thùng rác.'
            : 'Tệp tin đã chuyển vào thùng rác.',
          cloudDeletePending: t.cloudDeletePending,
        } as DriveItem & { cloudDeletePending?: boolean };
      });

      setTrashItems(mapped);
      setTrashTotalCount(mapped.length);
      setTrashTotalSizeBytes(mapped.reduce((sum, item) => sum + (item.size || 0), 0));
    } catch (err) {
      onAddToast?.('error', 'Không thể tải danh sách thùng rác cá nhân.');
    } finally {
      setIsLoadingTrash(false);
    }
  }, [department.adminName, onAddToast]);

  // Load khi mount hoặc folder / department thay đổi
  useEffect(() => {
    void fetchDepartmentFiles();
    void fetchTrashFiles();
  }, [department.id, currentFolderId]);

  // Trash: load lại khi chuyển tab hoặc từ khóa thay đổi
  useEffect(() => {
    if (activeTab === 'trash') void fetchTrashFiles(searchQuery);
  }, [activeTab, searchQuery]);

  useEffect(() => {
    if (activeTab !== 'trash') void fetchDepartmentFiles();
  }, [activeTab]);

  // ── Upload ─────────────────────────────────────────────────────────────────

  const docModals = useDocumentModals({
    onRefresh: () => void fetchDepartmentFiles(),
    onShowToast: (msg, type) => onAddToast?.(type || 'success', msg),
  });

  const { handleUploadFiles: batchUploadFiles, conflictModalProps, retentionModalProps } = useDriveBatchUpload({
    existingItems: items,
    targetFolderId: currentFolderId && !currentFolderId.startsWith('drive-') ? currentFolderId : null,
    targetLabel: 'Tài liệu của tôi',
    drive: 'personal',
    departmentId: department.id,
    createFolder: (name, parentId) => driveApi.createFolder(name, parentId, 'personal'),
    onRefreshAfterSuccess: async () => {
      await fetchDepartmentFiles();
      onQuotaUpdated?.();
    },
    onNotify: (type, message) => onAddToast?.(type, message),
    formatSuccessMessage: (count) => `Đã tải lên ${count} tệp tin vào Tài liệu của tôi thành công.`,
    onResetInputs: () => {
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (directFileInputRef.current) directFileInputRef.current.value = '';
    },
  });

  const handleUploadFiles = (fileList: FileList | File[], directories: string[] = []) =>
    batchUploadFiles(fileList, directories);

  const handleUploadDirectFiles = (fileList: FileList | File[]) =>
    batchUploadFiles(fileList, []);

  // ── Unscanned download dialog ──────────────────────────────────────────────

  const confirmUnscanned = (): Promise<boolean> =>
    new Promise((resolve) => {
      unscannedResolveRef.current = resolve;
      setUnscannedDialogOpen(true);
    });

  const resolveUnscannedDialog = (confirmed: boolean) => {
    setUnscannedDialogOpen(false);
    unscannedResolveRef.current?.(confirmed);
    unscannedResolveRef.current = null;
  };

  // ── CRUD handlers ──────────────────────────────────────────────────────────

  const createFolder = async (name: string) => {
    await driveApi.createFolder(name.trim(), currentFolderId ?? null, 'personal');
    onAddToast?.('success', `Đã tạo thư mục cá nhân "${name.trim()}" thành công!`);
    await fetchDepartmentFiles();
  };

  const renameFolder = async (id: string, name: string) => {
    await folderApi.renameFolder(id, { name: name.trim() });
    onAddToast?.('success', `Đã đổi tên thư mục thành "${name.trim()}" thành công!`);
    await fetchDepartmentFiles();
  };

  // Đổi tên file thực tế (không phải tiêu đề metadata)
  const renameFile = async (fileId: string, newName: string): Promise<void> => {
    await driveApi.renameFile(fileId, newName.trim());
    setItems((prev) => prev.map((item) =>
      item.id === fileId ? { ...item, name: newName.trim() } : item
    ));
    onAddToast?.('success', `Đã đổi tên tệp thành "${newName.trim()}".`);
  };

  const handleDeleteItem = async (id: string, name: string, resourceKind: 'file' | 'folder' = 'file') => {
    if (!window.confirm(`Bạn có chắc chắn muốn chuyển "${name}" vào thùng rác?`)) return;
    try {
      if (resourceKind === 'folder') await folderApi.trashFolder(id);
      else await deleteTenantFileApi(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      onQuotaUpdated?.();
      onAddToast?.('success', `Đã chuyển "${name}" vào thùng rác.`);
      await fetchDepartmentFiles();
      void fetchTrashFiles();
    } catch (err: any) {
      onAddToast?.('error', apiErrorMessage(err, resourceKind === 'folder' ? 'Không thể xóa thư mục.' : 'Không thể xóa tệp tin.'));
    }
  };

  const handleTrashFolder = (folderId: string, folderName: string) =>
    handleDeleteItem(folderId, folderName, 'folder');

  const handleToggleStar = (id: string) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, starred: !i.starred } : i)));
  };

  const handleDownload = async (item: DriveItem) => {
    try {
      onAddToast?.('info', `Đang tải xuống tệp "${item.name}"...`);
      await downloadTenantFileApi(item.id, item.name, item.archiveKind, confirmUnscanned);
    } catch (err: any) {
      if (err?.message === UNSCANNED_DOWNLOAD_DISABLED_MESSAGE) setDownloadsDisabled(true);
      onAddToast?.('error', err?.message || 'Không thể tải xuống tệp tin.');
    }
  };

  const handleRestoreFile = async (id: string, name?: string, kind: 'folder' | 'file' = 'file') => {
    try {
      setIsProcessingAction(true);
      if (kind === 'folder') await driveTrashApi.restoreFolder(id);
      else await driveApi.restoreFile(id);
      setTrashItems((prev) => prev.filter((item) => item.id !== id));
      setTrashTotalCount((prev) => Math.max(0, prev - 1));
      onAddToast?.('success', `Đã khôi phục "${name || (kind === 'folder' ? 'thư mục' : 'tài liệu')}" thành công!`);
      await fetchDepartmentFiles();
      await fetchTrashFiles(searchQuery);
      onQuotaUpdated?.();
    } catch (err: any) {
      onAddToast?.('error', apiErrorMessage(err, 'Khôi phục thất bại.'));
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handlePermanentDelete = async (id: string, name?: string, kind: 'folder' | 'file' = 'file') => {
    try {
      setIsProcessingAction(true);
      if (kind === 'folder') await driveTrashApi.purgeFolder(id);
      else await driveApi.deletePermanently(id);
      setTrashItems((prev) => prev.filter((item) => item.id !== id));
      setTrashTotalCount((prev) => Math.max(0, prev - 1));
      setConfirmPermanentItem(null);
      onAddToast?.('success', `Đã xóa vĩnh viễn "${name || (kind === 'folder' ? 'thư mục' : 'tài liệu')}" và giải phóng dung lượng!`);
      await fetchTrashFiles(searchQuery);
      onQuotaUpdated?.();
    } catch (err: any) {
      onAddToast?.('error', apiErrorMessage(err, 'Không thể xóa vĩnh viễn.'));
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleConfirmHandover = async (folderId: string) => {
    // DriveView owns the confirmation dialog; keep API work in this hook.
    try {
      await folderApi.confirmHandover(folderId);
      onAddToast?.('success', 'Đã tiếp nhận bàn giao thành công!');
      await fetchDepartmentFiles();
      onQuotaUpdated?.();
    } catch (err: any) {
      onAddToast?.('error', apiErrorMessage(err, 'Xác nhận tiếp nhận bàn giao thất bại.'));
      throw err;
    }
  };

  return {
    // Tab
    activeTab,
    handleSwitchTab,

    // Search
    searchQuery,
    handleSearchChange,

    // Files
    items,
    ordinaryFolders,
    moveReadOnly,
    refreshAfterMove,
    breadcrumbs: apiBreadcrumb,
    isLoading,
    errorMessage,
    currentFolderId,
    navigateToFolder,
    refresh: fetchDepartmentFiles,

    // Trash
    trashItems,
    trashTotalCount,
    trashTotalSizeBytes,
    isLoadingTrash,
    confirmPermanentItem,
    setConfirmPermanentItem,
    isProcessingAction,
    refreshTrash: fetchTrashFiles,

    // Modal states
    archiveFile,
    setArchiveFile,
    shareItem,
    setShareItem,
    downloadsDisabled,

    // Refs
    fileInputRef,
    directFileInputRef,
    folderInputRef,

    // Upload
    handleUploadFiles,
    handleUploadDirectFiles,
    conflictModalProps,
    retentionModalProps,

    // CRUD
    createFolder,
    renameFolder,
    renameFile,
    handleDeleteItem,
    handleTrashFolder,
    handleToggleStar,
    handleDownload,
    handleRestoreFile,
    handlePermanentDelete,
    handleConfirmHandover,

    // Unscanned dialog
    unscannedDialogOpen,
    resolveUnscannedDialog,

    // Doc modals
    docModals,
  };
}

/** Kiểu trả về của hook — dùng bởi DepartmentFilesView (pure view) và DepartmentDriveContainer */
export type UseDepartmentDriveResult = ReturnType<typeof useDepartmentDrive>;
