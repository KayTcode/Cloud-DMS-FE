/**
 * Hook dùng chung cho Drive cá nhân — dùng bởi cả UserPortal và DepartmentAdminPortal.
 * Tách toàn bộ logic fetch / CRUD / upload khỏi màn hình cụ thể.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import type { FolderDto, BreadcrumbItem } from '../types/folder.types';
import type { DriveItem } from '../types';
import { folderApi } from '../api/folderApi';
import { driveApi } from '../api/driveApi';
import { fileMoveApi } from '../api/fileMoveApi';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { mapDriveResponseToItems } from '../api/driveItemMapper';
import { useDriveBatchUpload } from '@/features/file-upload';
import { UNSCANNED_DOWNLOAD_DISABLED_MESSAGE } from '@/services/download/linkDownload';

export interface UsePersonalDriveOptions {
  /** ID người dùng hiện tại — xác định scope Drive. */
  ownerId: string;
  /** Phòng ban (truyền khi upload từ màn hình Department Admin). */
  departmentId?: string;
  /** Khoá state lịch sử trình duyệt — tránh đụng nhau giữa các portal. */
  historyKey: string;
  /** Callback thông báo kết quả thao tác (toast). */
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
  /** Callback sau khi dung lượng thay đổi (upload / xoá / khôi phục). */
  onQuotaChanged?: () => void;
  /** Từ khoá tìm kiếm bên ngoài (AppContext hoặc local state). */
  externalSearchQuery?: string;
  /** Callback khi hook đổi từ khoá tìm kiếm (để đồng bộ ra ngoài). */
  onSearchQueryChange?: (q: string) => void;
  /** Nhãn hiển thị khi tệp không có tác giả riêng. Mặc định "Tôi". */
  ownerFallback?: string;
}

/** State nội bộ cho dialog xác nhận — hook expose ra để screen render. */
export interface PersonalDriveConfirmState {
  open: boolean;
  title: string;
  message: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm(): void;
  onCancel(): void;
}

/** State nội bộ cho dialog tải xuống tệp chưa quét virus. */
export interface PersonalDriveUnscannedState {
  open: boolean;
  onConfirm(): void;
  onCancel(): void;
}

export function usePersonalDrive({
  ownerId,
  departmentId,
  historyKey,
  notify,
  onQuotaChanged,
  externalSearchQuery,
  onSearchQueryChange,
  ownerFallback = 'Tôi',
}: UsePersonalDriveOptions) {
  // ── State ────────────────────────────────────────────────────────────────

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>([]);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQueryState] = useState(externalSearchQuery ?? '');
  const [isServerSearch, setIsServerSearch] = useState(false);
  const [downloadsDisabled, setDownloadsDisabled] = useState(false);

  // State cho dialog xác nhận xoá (D4: có hỏi xác nhận)
  const confirmResolveRef = useRef<((v: boolean) => void) | null>(null);
  const [confirmState, setConfirmState] = useState<Omit<PersonalDriveConfirmState, 'onConfirm' | 'onCancel'>>({
    open: false, title: '', message: '', variant: 'danger',
  });

  // State cho dialog tải xuống tệp chưa quét virus
  const unscannedResolveRef = useRef<((v: boolean) => void) | null>(null);
  const [unscannedOpen, setUnscannedOpen] = useState(false);

  // Stale-cancellation: request mới nhất thắng
  const fetchIdRef = useRef(0);
  // Scope di chuyển: tránh áp kết quả move vào màn hình đã điều hướng đi nơi khác
  const moveScope = `${ownerId}:${currentFolderId}`;
  const moveScopeRef = useRef(moveScope);
  moveScopeRef.current = moveScope;

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** Hỏi xác nhận qua ConfirmDialog nội bộ — trả Promise<boolean>. */
  const confirm = useCallback(
    (title: string, message: string, variant: 'danger' | 'warning' | 'info' = 'danger') =>
      new Promise<boolean>((resolve) => {
        confirmResolveRef.current = resolve;
        setConfirmState({ open: true, title, message, variant });
      }),
    []
  );

  /** Hỏi xác nhận tải xuống tệp chưa quét — trả Promise<boolean>. */
  const confirmUnscanned = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        unscannedResolveRef.current = resolve;
        setUnscannedOpen(true);
      }),
    []
  );

  const resolveConfirm = (value: boolean) => {
    setConfirmState((prev) => ({ ...prev, open: false }));
    confirmResolveRef.current?.(value);
    confirmResolveRef.current = null;
  };

  const resolveUnscanned = (value: boolean) => {
    setUnscannedOpen(false);
    unscannedResolveRef.current?.(value);
    unscannedResolveRef.current = null;
  };

  const extractApiError = (err: any, fallback: string) =>
    err?.response?.data?.detail ||
    err?.response?.data?.error ||
    err?.response?.data?.errors?.[0] ||
    err?.response?.data?.message ||
    err?.message ||
    fallback;

  // ── Fetch ─────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async (folderId: string | null = null, term = '') => {
    fetchIdRef.current++;
    const myId = fetchIdRef.current;
    try {
      setIsLoading(true);
      setErrorMessage(null);
      if (term.trim()) {
        // Tìm kiếm lai qua server — trả cả nội dung, không chỉ tên tệp
        const result = await driveApi.searchFiles(term.trim(), folderId);
        if (fetchIdRef.current !== myId) return;
        setItems(result.items);
        setIsServerSearch(true);
        if (result.degraded) {
          console.warn('[usePersonalDrive] search degraded:', result.modeUsed, result.warnings);
        }
      } else {
        // Liệt kê theo thư mục — một lần gọi trả folders + files + breadcrumb + isReadOnly
        const res = await folderApi.getDriveChildren('personal', { folderId });
        if (fetchIdRef.current !== myId) return;
        setFolders(res.folders);
        setBreadcrumb(res.breadcrumb ?? []);
        setIsReadOnly(res.isReadOnly ?? false);
        // Chỉ giữ file; folder đã được đặt vào state riêng qua setFolders để DriveView không nhận trùng
        setItems(mapDriveResponseToItems(res, { ownerFallback }).filter(i => i.type !== 'folder'));
        setIsServerSearch(false);
      }
    } catch (err: any) {
      if (fetchIdRef.current !== myId) return;
      const msg = extractApiError(err, 'Lỗi khi tải danh sách Drive cá nhân.');
      setErrorMessage(msg);
      setItems([]);
      setFolders([]);
    } finally {
      if (fetchIdRef.current === myId) setIsLoading(false);
    }
  }, [ownerFallback]);

  /** Tải lại danh sách sau khi di chuyển tệp/thư mục — không nuốt lỗi (caller cần biết). */
  const refreshAfterMove = useCallback(async () => {
    const scope = moveScope;
    fetchIdRef.current++;
    const myId = fetchIdRef.current;
    const res = await folderApi.getDriveChildren('personal', { folderId: currentFolderId });
    if (moveScopeRef.current !== scope || fetchIdRef.current !== myId) {
      throw new Error('Vị trí đang xem đã thay đổi. Hãy tải lại danh sách.');
    }
    setFolders(res.folders);
    setBreadcrumb(res.breadcrumb ?? []);
    setIsReadOnly(res.isReadOnly ?? false);
    setItems(mapDriveResponseToItems(res, { ownerFallback }).filter(i => i.type !== 'folder'));
    setIsServerSearch(false);
  }, [currentFolderId, moveScope, ownerFallback]);

  // ── Điều hướng & lịch sử trình duyệt ─────────────────────────────────────

  const navigateToFolder = useCallback((folderId: string | null, pushToHistory = true) => {
    setCurrentFolderId((prev) => {
      if (folderId === prev) return prev;
      if (pushToHistory && typeof window !== 'undefined') {
        window.history.pushState({ [historyKey]: true, ownerId, folderId }, '');
      }
      return folderId;
    });
  }, [historyKey, ownerId]);

  // Khởi tạo history state khi mount; lắng nghe Back/Forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state?.[historyKey]) {
      window.history.replaceState({ [historyKey]: true, ownerId, folderId: null }, '');
    }
    const handlePopState = (e: PopStateEvent) => {
      const state = e.state;
      if (state?.[historyKey] && state.ownerId === ownerId) {
        setCurrentFolderId(state.folderId ?? null);
      } else {
        setCurrentFolderId(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [historyKey, ownerId]);

  // ── Load dữ liệu khi currentFolderId thay đổi ─────────────────────────────

  useEffect(() => {
    // Nếu đang có từ khoá tìm kiếm → reload kết quả tìm (giữ từ khoá)
    // Nếu không → load thư mục
    void fetchData(currentFolderId, searchQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFolderId]);

  // ── Debounce tìm kiếm (350ms) ─────────────────────────────────────────────

  useEffect(() => {
    const term = searchQuery.trim();
    if (!term) {
      void fetchData(currentFolderId, '');
      return;
    }
    const timer = setTimeout(() => {
      void fetchData(currentFolderId, term);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Đồng bộ từ khoá bên ngoài (AppContext / local state) ──────────────────

  useEffect(() => {
    if (externalSearchQuery !== undefined && externalSearchQuery !== searchQuery) {
      setSearchQueryState(externalSearchQuery);
    }
  }, [externalSearchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const setSearchQuery = useCallback((q: string) => {
    setSearchQueryState(q);
    onSearchQueryChange?.(q);
  }, [onSearchQueryChange]);

  // ── Upload ────────────────────────────────────────────────────────────────

  const upload = useDriveBatchUpload({
    existingItems: items,
    targetFolderId: currentFolderId,
    targetLabel: 'Tài liệu cá nhân',
    drive: 'personal',
    departmentId,
    createFolder: (name, parentId) => driveApi.createFolder(name, parentId, 'personal', departmentId),
    onStartUpload: (count) => notify('info', `Đang tải lên ${count} tệp tin...`),
    onRefreshAfterSuccess: async () => {
      await fetchData(currentFolderId, searchQuery);
      onQuotaChanged?.();
    },
    onNotify: (type, message) => notify(type, message),
  });

  // ── CRUD ──────────────────────────────────────────────────────────────────

  /** Xoá mềm tệp (chuyển vào thùng rác). D4: có hỏi xác nhận. */
  const deleteFile = useCallback(async (id: string) => {
    const item = items.find((i) => i.id === id);
    const name = item?.name ?? 'tài liệu này';
    const ok = await confirm('Chuyển vào thùng rác', `Bạn có chắc chắn muốn chuyển "${name}" vào thùng rác?`);
    if (!ok) return;
    try {
      await driveApi.moveToTrash(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      notify('info', 'Đã chuyển vào thùng rác.');
      onQuotaChanged?.();
    } catch (err: any) {
      notify('error', extractApiError(err, 'Không thể xoá tài liệu.'));
    }
  }, [items, confirm, notify, onQuotaChanged]);

  /** Chuyển thư mục vào thùng rác. */
  const trashFolder = useCallback(async (id: string) => {
    try {
      await folderApi.trashFolder(id);
      await fetchData(currentFolderId, searchQuery);
      notify('info', 'Đã chuyển thư mục vào thùng rác.');
      onQuotaChanged?.();
    } catch (err: any) {
      notify('error', extractApiError(err, 'Không thể xoá thư mục.'));
    }
  }, [currentFolderId, searchQuery, fetchData, notify, onQuotaChanged]);

  /** Đổi tên tệp — cập nhật state local ngay để UI phản hồi nhanh. */
  const renameFile = useCallback(async (id: string, name: string, requestKey?: string) => {
    if (!name.trim()) { notify('error', 'Tên tệp không hợp lệ.'); return; }
    try {
      const renamed = await driveApi.renameFile(id, name.trim(), requestKey);
      setItems((prev) => prev.map((i) => i.id === id ? { ...i, name: renamed.name } : i));
      notify('success', 'Đã đổi tên tệp thành công!');
    } catch (err: any) {
      notify('error', extractApiError(err, 'Đổi tên tệp thất bại.'));
      throw err;
    }
  }, [notify]);

  /** Đổi tên thư mục — tải lại danh sách để breadcrumb và tree chính xác. */
  const renameFolder = useCallback(async (id: string, name: string, requestKey?: string) => {
    try {
      await folderApi.renameFolder(id, { name: name.trim() }, requestKey);
      try { await refreshAfterMove(); }
      catch { throw new MoveOutcomeError('Tên đã được lưu nhưng chưa tải lại được danh sách. Vui lòng kiểm tra trạng thái.', true); }
      notify('success', 'Đã đổi tên thư mục thành công!');
    } catch (err: any) {
      notify('error', extractApiError(err, 'Đổi tên thư mục thất bại.'));
      throw err;
    }
  }, [refreshAfterMove, notify]);

  /** Tạo thư mục mới. */
  const createFolder = useCallback(async (name: string, parentId?: string | null) => {
    const folderId = parentId !== undefined ? parentId : currentFolderId;
    await driveApi.createFolder(name.trim(), folderId, 'personal', departmentId);
    await fetchData(currentFolderId, searchQuery);
    notify('success', `Đã tạo thư mục "${name.trim()}" thành công!`);
  }, [currentFolderId, searchQuery, fetchData, notify, departmentId]);

  /** Di chuyển thư mục sang thư mục cha khác. */
  const moveFolder = useCallback(async (folderId: string, targetParentId: string | null, requestKey?: string) => {
    await folderApi.moveFolder(folderId, { targetParentFolderId: targetParentId }, requestKey);
    try { await refreshAfterMove(); }
    catch { throw new MoveOutcomeError('Thư mục đã di chuyển nhưng chưa tải lại được danh sách. Hãy kiểm tra trạng thái.', true); }
    notify('success', 'Di chuyển thư mục thành công!');
  }, [refreshAfterMove, notify]);

  /** Tiếp nhận bàn giao thư mục (F2). */
  const confirmHandover = useCallback(async (folderId: string) => {
    try {
      await folderApi.confirmHandover(folderId);
      await fetchData(currentFolderId, searchQuery);
      notify('success', 'Đã tiếp nhận bàn giao.');
      onQuotaChanged?.();
    } catch (err: any) {
      notify('error', extractApiError(err, 'Xác nhận bàn giao thất bại.'));
      throw err;
    }
  }, [currentFolderId, searchQuery, fetchData, notify, onQuotaChanged]);

  // fileMoveApi.move dùng trực tiếp — signature khớp onMoveFile của DriveView

  /** Tải xuống tệp — hiển thị dialog cảnh báo nếu tệp chưa quét virus. */
  const download = useCallback(async (item: DriveItem) => {
    try {
      notify('info', `Đang chuẩn bị tải xuống "${item.name}"...`);
      await driveApi.downloadFile(item.id, item.name, item.archiveKind, confirmUnscanned);
    } catch (err: any) {
      if (err?.message === UNSCANNED_DOWNLOAD_DISABLED_MESSAGE) setDownloadsDisabled(true);
      notify('error', err?.message || 'Không thể tải tệp tin về máy.');
    }
  }, [notify, confirmUnscanned]);

  // ── Return ────────────────────────────────────────────────────────────────

  return {
    // Điều hướng thư mục
    currentFolderId,
    navigateToFolder,
    breadcrumb,
    isReadOnly,

    // Dữ liệu
    folders,
    items,
    isLoading,
    errorMessage,
    refresh: () => fetchData(currentFolderId, searchQuery),
    refreshAfterMove,
    // fileMoveApi.move signature khớp trực tiếp với onMoveFile của DriveView
    moveFile: fileMoveApi.move,

    // Tìm kiếm
    searchQuery,
    setSearchQuery,
    isServerSearch,

    // Thao tác
    deleteFile,
    trashFolder,
    renameFile,
    renameFolder,
    createFolder,
    moveFolder,
    confirmHandover,
    download,
    downloadsDisabled,

    // Upload
    upload,

    // Dialog xác nhận (PersonalDriveScreen render)
    confirmDialog: {
      ...confirmState,
      onConfirm: () => resolveConfirm(true),
      onCancel: () => resolveConfirm(false),
    } as PersonalDriveConfirmState,

    // Dialog tệp chưa quét virus (PersonalDriveScreen render)
    unscannedDialog: {
      open: unscannedOpen,
      onConfirm: () => resolveUnscanned(true),
      onCancel: () => resolveUnscanned(false),
    } as PersonalDriveUnscannedState,
  };
}

export type UsePersonalDriveResult = ReturnType<typeof usePersonalDrive>;
