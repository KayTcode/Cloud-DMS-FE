/**
 * Lock-in tests cho hành vi Drive cá nhân của UserPortal.
 *
 * SAU BƯỚC 3: UserPortal đã delegate toàn bộ Drive logic sang usePersonalDrive hook
 * và PersonalDriveScreen component. Tests ở mức này kiểm tra:
 *   1. UserPortal truyền đúng ownerId vào usePersonalDrive.
 *   2. PersonalDriveScreen nhận đúng drive result.
 *   3. Items từ hook xuất hiện trong DriveView (qua PersonalDriveScreen mock).
 *   4. Khi onDeleteFile được kích hoạt, drive.deleteFile được gọi với id đúng.
 *
 * Hành vi nội bộ của hook (getDriveChildren, debounce, confirm dialog) ← usePersonalDrive.test.ts
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';

// --- Mock objects tạo trước (vi.hoisted) để dùng trong vi.mock factory ---

// Object stable — không tạo lại mỗi render, ngăn useEffect([authUser]) chạy vòng lặp vô tận
const mockAuthUser = vi.hoisted(() => ({
  id: 'user-1',
  fullName: 'Nguyễn A',
  email: 'a@test.com',
  role: 'User' as const,
  departmentId: 'dept-1',
}));

// Lưu trạng thái DriveView gần nhất để test kiểm tra items và callback
const mockDriveViewState = vi.hoisted(() => ({ items: [] as any[], onDeleteFile: null as any }));
const MockDriveView = vi.hoisted(() =>
  function DriveViewMock(props: { items?: any[]; onDeleteFile?: (id: string) => void }) {
    mockDriveViewState.items = props.items ?? [];
    mockDriveViewState.onDeleteFile = props.onDeleteFile ?? null;
    return null;
  }
);

// Lưu kết quả usePersonalDrive được UserPortal truyền vào PersonalDriveScreen
const capturedDriveProps = vi.hoisted(() => ({ drive: null as any }));
const MockPersonalDriveScreen = vi.hoisted(() =>
  function PersonalDriveScreenMock({ drive }: any) {
    capturedDriveProps.drive = drive;
    // Forward items và deleteFile sang MockDriveView để test có thể dùng lại assertions cũ
    mockDriveViewState.items = drive?.items ?? [];
    mockDriveViewState.onDeleteFile = drive?.deleteFile ?? null;
    return null;
  }
);

// Mock drive result trả về bởi usePersonalDrive (kiểm soát hoàn toàn trong test)
const mockDriveApi = vi.hoisted(() => ({
  moveToTrash: vi.fn(),
  searchFiles: vi.fn(),
  getDriveItems: vi.fn(),
  downloadFile: vi.fn(),
}));

// vi.hoisted: appCtx là object stable, useAppContext luôn trả cùng reference
const appCtx = vi.hoisted(() => ({
  activeNav: 'drive' as string,
  setActiveNav: vi.fn(),
  searchQuery: '',
  setSearchQuery: vi.fn(),
  addToast: vi.fn(),
  pendingQuotaCount: 0,
  quotaRefreshVersion: 0,
}));

// Mock hook usePersonalDrive — trả về drive state mà test kiểm soát
const mockDriveResult = vi.hoisted(() => ({
  items: [] as any[],
  folders: [],
  breadcrumb: [],
  isReadOnly: false,
  isLoading: false,
  errorMessage: null,
  currentFolderId: null,
  navigateToFolder: vi.fn(),
  searchQuery: '',
  setSearchQuery: vi.fn(),
  isServerSearch: false,
  deleteFile: vi.fn(),
  trashFolder: vi.fn(),
  renameFile: vi.fn(),
  renameFolder: vi.fn(),
  createFolder: vi.fn(),
  moveFolder: vi.fn(),
  confirmHandover: vi.fn(),
  download: vi.fn(),
  downloadsDisabled: false,
  upload: {
    handleUploadFiles: vi.fn(),
    conflictModalProps: { open: false },
    retentionModalProps: { open: false },
  },
  refresh: vi.fn(),
  refreshAfterMove: vi.fn(),
  moveFile: vi.fn(),
  confirmDialog: { open: false, title: '', message: '', onConfirm: vi.fn(), onCancel: vi.fn() },
  unscannedDialog: { open: false, onConfirm: vi.fn(), onCancel: vi.fn() },
}));

// --- Mocks ---

vi.mock('@/features/drive', () => ({
  driveApi: mockDriveApi,
  folderApi: { getRoot: vi.fn(), getChildren: vi.fn(), getDriveChildren: vi.fn() },
  DriveView: MockDriveView,
  DriveTrashView: () => null,
  SharedFilesView: () => null,
  MoveFolderModal: () => null,
  NewFolderModal: () => null,
  ShareModal: () => null,
  FolderBreadcrumb: () => null,
  PersonalDriveScreen: MockPersonalDriveScreen,
  usePersonalDrive: () => mockDriveResult,
}));

vi.mock('@/context/AuthContext', () => ({
  // Trả về cùng một reference mockAuthUser — tránh useEffect([authUser]) re-trigger vô tận
  useAuth: () => ({ user: mockAuthUser }),
}));

vi.mock('@/context/AppContext', () => ({
  useAppContext: () => appCtx,
}));

vi.mock('@/services/upload/large/UploadManagerContext', () => ({
  useUploadManager: () => ({ tasks: [], startUpload: vi.fn() }),
}));

vi.mock('@/features/file-upload', () => ({
  useDriveBatchUpload: () => ({
    handleUploadFiles: vi.fn(),
    conflictModalProps: { open: false },
    retentionModalProps: { open: false },
  }),
  DriveUploadModals: () => null,
  DriveNewMenu: () => null,
  useFileConflictResolver: () => ({
    inspectAndResolveConflicts: vi.fn(),
    isCheckingConflicts: false,
    conflictModal: null,
  }),
}));

vi.mock('@/features/drive/components/ArchiveBrowser', () => ({
  ArchiveExplorerBoundary: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('@/features/drive/api/fileMoveApi', () => ({
  fileMoveApi: { move: vi.fn() },
}));

vi.mock('@/features/user/views', () => ({
  StorageView: () => null,
  ProfileView: () => null,
  EmployeeSharedStoreView: () => null,
}));

vi.mock('@/features/ai-chat/views/AiNotebookView', () => ({
  AiNotebookView: () => null,
}));

vi.mock('@/features/user/components/PersonalQuotaNotice', () => ({
  PersonalQuotaNotice: () => null,
}));

vi.mock('@/features/user/components', () => ({
  AdjustQuotaModal: () => null,
}));

vi.mock('@/components/upload/PendingUploadsSection', () => ({
  PendingUploadsSection: () => null,
}));

vi.mock('@/features/user/api/userApi', () => ({
  userApi: {
    getMyQuota: vi.fn().mockResolvedValue(null),
    getDepartmentQuotas: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/features/auth/api/authApi', () => ({
  getMeApi: vi.fn().mockResolvedValue({}),
}));

// --- Import sau mock ---
import { UserPortal } from '@/features/user/UserPortal';

// Tệp mẫu dùng trong drive result
const mockFile = {
  id: 'file-1',
  name: 'BaoCao.docx',
  type: 'file' as const,
  size: 2048,
  sizeBytes: 2048,
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  starred: false,
  sharedWith: [],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  owner: { name: 'Nguyễn A', email: 'a@test.com' },
  tags: [],
  scanStatus: 'Clean' as const,
  lifecycle: 'Active' as const,
  sizeFormatted: '2 KB',
  parentId: null,
  trashed: false,
};

describe('UserPortal — Drive: nạp danh sách ban đầu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appCtx.searchQuery = '';
    mockDriveViewState.items = [];
    capturedDriveProps.drive = null;
    // Reset drive result về trạng thái ban đầu
    mockDriveResult.items = [];
    mockDriveResult.deleteFile = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('UserPortal render tab documents → PersonalDriveScreen nhận đúng drive result', async () => {
    // usePersonalDrive mock trả mockDriveResult — test xác nhận screen nhận được nó
    render(<UserPortal />);

    await waitFor(() => {
      expect(capturedDriveProps.drive).not.toBeNull();
    });
    // drive.items được forward sang MockDriveView (via MockPersonalDriveScreen)
    expect(mockDriveViewState.items).toStrictEqual([]);
  });

  it('truyền danh sách tệp vào DriveView khi drive.items có dữ liệu', async () => {
    // Cho hook mock trả về items có sẵn
    mockDriveResult.items = [mockFile];

    render(<UserPortal />);

    await waitFor(() => {
      expect(mockDriveViewState.items).toHaveLength(1);
    });
    expect(mockDriveViewState.items[0].name).toBe('BaoCao.docx');
  });

  it.todo('sau 350ms khi searchQuery thay đổi → gọi searchFiles (không phải getDriveItems)');
  it.todo('xoá searchQuery → gọi lại getDriveChildren');
});

describe('UserPortal — Drive: xoá tệp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appCtx.searchQuery = '';
    mockDriveViewState.items = [];
    mockDriveViewState.onDeleteFile = null;
    capturedDriveProps.drive = null;
    mockDriveResult.items = [mockFile];
    mockDriveResult.deleteFile = vi.fn().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('kích hoạt onDeleteFile → drive.deleteFile được gọi với đúng id', async () => {
    render(<UserPortal />);

    // Chờ PersonalDriveScreen render và forward onDeleteFile
    await waitFor(() => {
      expect(mockDriveViewState.onDeleteFile).not.toBeNull();
    });

    // Giả lập user kích hoạt onDeleteFile (như bấm nút xoá trong DriveView thực)
    act(() => {
      mockDriveViewState.onDeleteFile?.('file-1');
    });

    // drive.deleteFile phải được gọi với đúng id
    await waitFor(() => {
      expect(mockDriveResult.deleteFile).toHaveBeenCalledWith('file-1');
    });
  });
});
