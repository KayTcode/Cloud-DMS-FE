import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FILE_MOVE_MIME } from '@/features/drive/components/fileDragMove';

const auth = vi.hoisted(() => ({ user: { id: 'user', role: 'Employee', departmentId: 'department', fullName: 'User', email: 'user@example.test' } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/context/AppContext', () => ({
  useAppContext: () => ({ activeNav: 'dashboard', setActiveNav: vi.fn(), searchQuery: '', setSearchQuery: vi.fn() }),
  useOptionalAppContext: () => null,
}));
vi.mock('@/features/department-admin/context/DepartmentContext', () => ({ useDepartment: () => ({ departmentId: 'department', refreshData: vi.fn() }) }));
vi.mock('@/services/upload/large/UploadManagerContext', () => ({ useUploadManager: () => ({ tasks: [],
  enqueueLarge: vi.fn(), reportPendingCount: vi.fn(), registerRegularUpload: vi.fn(),
}) }));
vi.mock('@/components/upload/PendingUploadsSection', () => ({ PendingUploadsSection: () => null }));
vi.mock('@/features/document-submission', () => ({ useDocumentModals: () => ({}), DocumentModalsContainer: () => null, DocumentContextMenu: () => null }));
vi.mock('@/features/user/views', () => ({ StorageView: () => null, ProfileView: () => null, EmployeeSharedStoreView: () => null }));
vi.mock('@/features/ai-chat/views/AiNotebookView', () => ({ AiNotebookView: () => null }));
vi.mock('@/features/auth/api/authApi', () => ({ getMeApi: vi.fn().mockResolvedValue({}) }));
vi.mock('@/features/user/api/userApi', () => ({ userApi: { getMyQuota: vi.fn().mockResolvedValue(null) } }));
vi.mock('@/features/drive/api/fileMoveApi', () => ({ fileMoveApi: { move: vi.fn(), check: vi.fn() } }));
import { fileMoveApi } from '@/features/drive/api/fileMoveApi';
import { folderApi } from '@/features/drive/api/folderApi';
import { driveApi } from '@/features/drive/api/driveApi';
import { driveTrashApi } from '@/features/drive/api/driveTrashApi';
import { UserPortal } from '@/features/user/UserPortal';
import { userApi } from '@/features/user/api/userApi';
import { getMeApi } from '@/features/auth/api/authApi';
import { DepartmentDriveContainer as DepartmentFilesView } from '@/features/department-admin/views/DepartmentDriveContainer';
import { SharedStoreView } from '@/features/department-admin/views/SharedStoreView';
import apiClient from '@/api/axiosClient';

const file = { id: 'file', name: 'report.txt', archiveKind: 'file', sizeBytes: 10, folderId: null, createdAt: '2026-12-12' };
const ordinaryFile = { ...file, type: 'file' as const, archiveKind: 'file' as const, parentId: null, size: 10, sizeFormatted: '10 B',
  updatedAt: '2026-12-12', owner: { name: 'User', email: '' }, starred: false, trashed: false, sharedWith: [], tags: [] };
const folder = { id: 'folder', name: 'Destination', driveKind: 'Personal' as const, driveOwnerId: 'user', parentFolderId: null, createdAt: '2026-12-12' };
const department: any = { id: 'department', name: 'Department', allocatedQuotaGB: 10, usedQuotaGB: 0 };
const tree = () => ({ files: [file], folders: [folder], breadcrumb: [], isReadOnly: false });
beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); auth.user.role = 'Employee'; auth.user.departmentId = 'department';
  vi.mocked(userApi.getMyQuota).mockResolvedValue(null as any);
  vi.mocked(getMeApi).mockResolvedValue({} as any);
  vi.spyOn(folderApi, 'getRoot').mockResolvedValue(tree() as any);
  vi.spyOn(folderApi, 'getDriveChildren').mockResolvedValue(tree() as any);
  vi.spyOn(driveApi, 'getDriveItems').mockResolvedValue([ordinaryFile]);
  vi.spyOn(driveTrashApi, 'getTrash').mockResolvedValue([]);
  vi.mocked(fileMoveApi.move).mockResolvedValue({ id: 'file', name: 'report.txt', folderId: 'folder' });
});
function drop(container: HTMLElement) {
  const data: Record<string, string> = {};
  const dataTransfer = { types: [FILE_MOVE_MIME], files: [], effectAllowed: '', dropEffect: '',
    setData: (key: string, value: string) => { data[key] = value; }, getData: (key: string) => data[key] ?? '' };
  fireEvent.dragStart(container.querySelector('[data-move-file="file"]')!, { dataTransfer });
  fireEvent.drop(container.querySelector('[data-move-folder="folder"]')!, { dataTransfer });
}

function useNumericFolderResponse(shared = false, changes: Record<string, unknown> = {}, isReadOnly = false) {
  // Exercise the actual folder API adapter, rather than returning normalized DTOs from a spy.
  vi.mocked(folderApi.getRoot).mockRestore();
  vi.mocked(folderApi.getDriveChildren).mockRestore();
  return vi.spyOn(apiClient, 'get').mockResolvedValue({ value: { ...tree(), isReadOnly,
    folders: [{ ...folder, driveKind: shared ? 1 : 0, driveOwnerId: shared ? 'department' : 'user', ...changes }] } });
}

it.each([
  ['employee', 'grid'], ['employee', 'list'], ['department-private', 'grid'],
  ['department-private', 'list'], ['department-shared', 'grid'], ['department-shared', 'list'],
])('moves %s files in %s using numeric folder API responses', async (kind, layout) => {
  if (kind !== 'employee') auth.user.role = 'DepartmentAdmin';
  const get = useNumericFolderResponse(kind === 'department-shared');
  const view = render(kind === 'employee' ? <UserPortal /> : kind === 'department-private'
    ? <DepartmentFilesView department={department} availableQuotaGB={10} /> : <SharedStoreView />);
  await screen.findByText('Destination');
  await screen.findByText('report.txt');
  if (layout === 'list') fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
  await waitFor(() => expect(view.container.querySelector('[data-move-file="file"]')).toHaveAttribute('draggable', 'true'));
  drop(view.container);
  await screen.findByText('Đã di chuyển “report.txt”.');
  expect(fileMoveApi.move).toHaveBeenCalledExactlyOnceWith('file', 'folder', expect.any(String));
  expect(get).toHaveBeenCalledWith('/drive/children', expect.objectContaining({ params: expect.objectContaining({
    drive: kind === 'department-shared' ? 'shared' : 'personal',
  }) }));
});

it.each(['employee-shared', 'department-readonly', 'other-owner', 'other-drive', 'handover-recipient'])(
  'preserves %s restrictions after numeric normalization', async kind => {
    auth.user.role = kind === 'employee-shared' || kind === 'other-owner' || kind === 'other-drive' ? 'Employee' : 'DepartmentAdmin';
    useNumericFolderResponse(kind === 'employee-shared', kind === 'other-owner' ? { driveOwnerId: 'someone-else' }
      : kind === 'other-drive' ? { driveKind: 1 } : kind === 'handover-recipient' ? { isHandoverRecipient: true } : {}, kind === 'department-readonly');
    const view = render(kind === 'employee-shared' ? <SharedStoreView /> : auth.user.role === 'Employee'
      ? <UserPortal /> : <DepartmentFilesView department={department} availableQuotaGB={10} />);
    await screen.findByText('Destination'); await screen.findByText('report.txt');
    drop(view.container);
    expect(fileMoveApi.move).not.toHaveBeenCalled();
  });

it.each(['employee', 'department-private', 'department-shared'])('connects %s to the move endpoint and refreshes the correct logical drive', async kind => {
  if (kind !== 'employee') auth.user.role = 'DepartmentAdmin';
  if (kind === 'department-shared') vi.mocked(folderApi.getRoot).mockResolvedValue({ ...tree(), folders: [{ ...folder, driveKind: 'DepartmentShared', driveOwnerId: 'department' }] } as any);
  const view = render(kind === 'employee' ? <UserPortal /> : kind === 'department-private'
    ? <DepartmentFilesView department={department} availableQuotaGB={10} /> : <SharedStoreView />);
  await screen.findByText('report.txt');
  await waitFor(() => expect(view.container.querySelector('[data-move-file="file"]')).toHaveAttribute('draggable', 'true'));
  drop(view.container);
  await screen.findByText('Đã di chuyển “report.txt”.');
  expect(fileMoveApi.move).toHaveBeenCalledExactlyOnceWith('file', 'folder', expect.any(String));
  // UserPortal cũng dùng getDriveChildren sau refactor (usePersonalDrive)
  expect(folderApi.getDriveChildren).toHaveBeenLastCalledWith(kind === 'department-shared' ? 'shared' : 'personal',
    kind === 'department-shared' ? { departmentId: 'department', folderId: null } : { folderId: null });
});

it('does not grant employee movement in Kho chung', async () => {
  const view = render(<SharedStoreView />); await screen.findByText('report.txt');
  expect(view.container.querySelector('[data-move-file="file"]')).toHaveAttribute('draggable', 'false');
  drop(view.container); expect(fileMoveApi.move).not.toHaveBeenCalled();
});

it('blocks private handover writes when the department listing is read-only', async () => {
  auth.user.role = 'DepartmentAdmin';
  vi.mocked(folderApi.getDriveChildren).mockResolvedValue({ ...tree(), isReadOnly: true } as any);
  const view = render(<DepartmentFilesView department={department} availableQuotaGB={10} />);
  await screen.findByText('report.txt');
  expect(view.container.querySelector('[data-move-file="file"]')).toHaveAttribute('draggable', 'false');
  drop(view.container); expect(fileMoveApi.move).not.toHaveBeenCalled();
});

it('shows a transferred employee their zero quota and refreshes after the department admin grants capacity', async () => {
  vi.mocked(userApi.getMyQuota).mockResolvedValue({ userId: 'user', fullName: 'User', quotaBytes: 0,
    usedBytes: 0, availableBytes: 0, usagePercent: 0 });
  render(<UserPortal />);
  expect(await screen.findByText(/chưa được cấp hạn mức lưu trữ/)).toHaveTextContent('liên hệ Trưởng phòng');
  vi.mocked(userApi.getMyQuota).mockResolvedValue({ userId: 'user', fullName: 'User', quotaBytes: 1024,
    usedBytes: 0, availableBytes: 1024, usagePercent: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Cập nhật hạn mức' }));
  await waitFor(() => expect(screen.queryByText(/chưa được cấp hạn mức lưu trữ/)).toBeNull());
});
