import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { DepartmentDriveContainer } from '@/features/department-admin/views/DepartmentDriveContainer';

// --- stable references để tránh infinite re-render ---
const mockDriveResult = vi.hoisted(() => ({
  currentFolderId: null,
  navigateToFolder: vi.fn(),
  breadcrumb: [],
  isReadOnly: false,
  folders: [],
  items: [],
  isLoading: false,
  errorMessage: null,
  refresh: vi.fn(),
  refreshAfterMove: vi.fn(),
  moveFile: vi.fn(),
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
  upload: { fileInputRef: { current: null }, directFileInputRef: { current: null }, folderInputRef: { current: null }, handleUploadFiles: vi.fn(), handleUploadDirectFiles: vi.fn(), conflictModalProps: { isOpen: false }, retentionModalProps: { isOpen: false } },
  confirmDialog: { isOpen: false, title: '', message: '', variant: undefined, isLoading: false, onConfirm: vi.fn(), onCancel: vi.fn() },
  unscannedDialog: { open: false, onConfirm: vi.fn(), onCancel: vi.fn() },
}));

// Mock toàn bộ module drive để cô lập DepartmentDriveContainer
vi.mock('@/features/drive', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/drive')>();
  return {
    ...actual,
    usePersonalDrive: vi.fn(() => mockDriveResult),
  };
});

// Mock PersonalDriveScreen để không render DOM thực
vi.mock('@/features/drive/components', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/drive/components')>();
  return {
    ...actual,
    PersonalDriveScreen: vi.fn(() => <div data-testid="personal-drive-screen" />),
  };
});

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'admin-1', departmentId: 'dept-1', role: 'DepartmentAdmin' } }),
}));

vi.mock('@/services/upload/large/UploadManagerContext', () => ({
  useUploadManager: () => ({ tasks: [], startUpload: vi.fn() }),
}));

const mockDept = {
  id: 'dept-1',
  name: 'Phòng Kỹ thuật',
  tenantName: 'Acme',
  adminId: 'admin-1',
  adminName: 'Nguyễn Văn A',
  adminRole: 'Department Admin',
  adminEmail: 'admin@example.com',
  totalAllocatedGB: 100,
  tenantPoolLimitGB: 200,
  usedSpaceGB: 20,
  filesStorageGB: 20,
  backupsStorageGB: 0,
  otherStorageGB: 0,
  growthDeltaSinceAprGB: 0,
};

describe('DepartmentDriveContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('render không ném lỗi', () => {
    expect(() => {
      render(
        <DepartmentDriveContainer
          department={mockDept as any}
          availableQuotaGB={80}
          initialTab="files"
        />
      );
    }).not.toThrow();
  });

  it('truyền ownerId và departmentId đúng vào usePersonalDrive', async () => {
    const { usePersonalDrive } = await import('@/features/drive');
    render(
      <DepartmentDriveContainer
        department={mockDept as any}
        availableQuotaGB={80}
        initialTab="files"
        onAddToast={vi.fn()}
        onQuotaUpdated={vi.fn()}
      />
    );
    expect(usePersonalDrive).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'admin-1',
        departmentId: 'dept-1',
        historyKey: 'dmsFolderNav',
      })
    );
  });

  it('PersonalDriveScreen nhận rootLabel đúng', async () => {
    const { PersonalDriveScreen } = await import('@/features/drive/components');
    render(
      <DepartmentDriveContainer
        department={mockDept as any}
        availableQuotaGB={80}
        initialTab="files"
      />
    );
    expect(PersonalDriveScreen).toHaveBeenCalledWith(
      expect.objectContaining({
        rootLabel: 'Tài liệu của tôi',
        ownerId: 'admin-1',
      }),
      undefined
    );
  });
});

// Hành vi mong muốn — xác nhận sau khi hoàn chỉnh migration
describe('DepartmentDriveContainer — hành vi TODO', () => {
  it.todo('gõ từ khoá → gọi driveApi.searchFiles (không chỉ lọc client)');
  it.todo('kết quả tìm kiếm từ server không bị lọc lại theo tên ở client');
  it.todo('xoá tệp dùng ConfirmDialog, không dùng window.confirm');
  it.todo('xoá thư mục bàn giao → gọi folderApi.trashFolder (không deleteTenantFileApi)');
  it.todo('click Xác nhận tiếp nhận → gọi folderApi.confirmHandover');
});
