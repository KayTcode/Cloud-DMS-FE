import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGet, mockPost, mockPut, mockPatch, mockDelete } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockPost: vi.fn(),
  mockPut: vi.fn(),
  mockPatch: vi.fn(),
  mockDelete: vi.fn(),
}));

vi.mock('@/api/axiosClient', () => ({
  default: {
    get: mockGet,
    post: mockPost,
    put: mockPut,
    patch: mockPatch,
    delete: mockDelete,
  },
}));

import { folderApi } from '@/features/drive/api/folderApi';

describe('folder drive type normalization', () => {
  const folder = { id: 'f1', name: 'Folder', parentFolderId: null, driveOwnerId: 'owner',
    createdAt: '2026-12-13', isPendingHandover: true, isHandoverRecipient: true };
  beforeEach(() => vi.clearAllMocks());

  it.each([0, 1, 'Personal', 'DepartmentShared'])('normalizes %s in every folder listing without changing permissions', async driveKind => {
    const raw = { folders: [{ ...folder, driveKind }], files: [], breadcrumb: [], isReadOnly: true };
    mockGet.mockResolvedValueOnce(raw).mockResolvedValueOnce({ value: raw }).mockResolvedValueOnce(raw);
    const results = await Promise.all([folderApi.getRoot('Personal', 'owner'), folderApi.getChildren('parent'),
      folderApi.getDriveChildren('shared', { departmentId: 'department' })]);
    for (const result of results) expect(result).toEqual({ ...raw, folders: [{ ...folder,
      driveKind: driveKind === 0 || driveKind === 'Personal' ? 'Personal' : 'DepartmentShared' }] });
    expect(raw.folders[0].driveKind).toBe(driveKind);
  });

  it.each([0, 1])('normalizes %s in create, rename and move results', async driveKind => {
    mockPost.mockResolvedValue({ value: { ...folder, driveKind } });
    mockPatch.mockResolvedValue({ ...folder, driveKind });
    const results = await Promise.all([
      folderApi.createFolder({ name: 'Folder', driveKind: 'Personal', driveOwnerId: 'owner', parentFolderId: null }),
      folderApi.renameFolder('f1', { name: 'Folder' }), folderApi.moveFolder('f1', { targetParentFolderId: null }),
    ]);
    for (const result of results) expect(result).toEqual({ ...folder, driveKind: driveKind === 0 ? 'Personal' : 'DepartmentShared' });
  });

  it.each([undefined, null, 2, 'Unknown', '0'])('rejects unknown drive type %s instead of granting a default', async driveKind => {
    mockGet.mockResolvedValue({ folders: [{ ...folder, driveKind }], breadcrumb: [] });
    mockPost.mockResolvedValue({ ...folder, driveKind });
    await expect(folderApi.getRoot('Personal', 'owner')).rejects.toThrow('Loại kho lưu trữ');
    await expect(folderApi.moveFolder('f1', { targetParentFolderId: null })).rejects.toMatchObject({ needsCheck: true });
  });
});

// Contract thật của FoldersController (route api/folders):
//   PATCH  {id}/name   body { name }
//   POST   {id}/move   body { targetParentFolderId }
//   DELETE {id}        không body (xoá mềm, đưa vào thùng rác)
describe('folderApi.renameFolder', () => {
  beforeEach(() => {
    mockPut.mockReset();
    mockPatch.mockReset();
    mockPost.mockReset();
    mockDelete.mockReset();
  });

  it('gọi PATCH /folders/{id}/name với body { name }', async () => {
    mockPatch.mockResolvedValue({ value: { id: 'f1', name: 'Ten moi', driveKind: 0 } });

    await folderApi.renameFolder('f1', { name: 'Ten moi' });

    expect(mockPatch).toHaveBeenCalledWith('/folders/f1/name', { name: 'Ten moi' }, expect.objectContaining({timeout: 180000, moveOutcomeSensitive: true}));
  });

  it('không dùng PUT (backend không có PUT /folders/{id}/rename)', async () => {
    mockPatch.mockResolvedValue({ value: { id: 'f1', name: 'Ten moi', driveKind: 0 } });

    await folderApi.renameFolder('f1', { name: 'Ten moi' });

    expect(mockPut).not.toHaveBeenCalled();
  });

  it('bóc vỏ Result và trả về FolderDto', async () => {
    mockPatch.mockResolvedValue({ value: { id: 'f1', name: 'Ten moi', driveKind: 0 } });

    const folder = await folderApi.renameFolder('f1', { name: 'Ten moi' });

    expect(folder).toEqual({ id: 'f1', name: 'Ten moi', driveKind: 'Personal' });
  });
});

describe('folderApi.moveFolder', () => {
  beforeEach(() => {
    mockPut.mockReset();
    mockPatch.mockReset();
    mockPost.mockReset();
    mockDelete.mockReset();
  });

  it('gọi POST /folders/{id}/move với body { targetParentFolderId }', async () => {
    mockPost.mockResolvedValue({ value: { id: 'f1', driveKind: 0, parentFolderId: 'parent-2' } });

    await folderApi.moveFolder('f1', { targetParentFolderId: 'parent-2' });

    expect(mockPost).toHaveBeenCalledWith('/folders/f1/move', {
      targetParentFolderId: 'parent-2',
    }, { timeout: 180000, headers: { 'Idempotency-Key': expect.any(String) }, moveOutcomeSensitive: true });
  });

  it('gửi targetParentFolderId = null khi chuyển về gốc ổ đĩa', async () => {
    mockPost.mockResolvedValue({ value: { id: 'f1', driveKind: 0, parentFolderId: null } });

    await folderApi.moveFolder('f1', { targetParentFolderId: null });

    expect(mockPost).toHaveBeenCalledWith('/folders/f1/move', {
      targetParentFolderId: null,
    }, { timeout: 180000, headers: { 'Idempotency-Key': expect.any(String) }, moveOutcomeSensitive: true });
  });

  it('không dùng PUT (backend không có PUT /folders/{id}/move)', async () => {
    mockPost.mockResolvedValue({ value: { id: 'f1', driveKind: 0, parentFolderId: null } });

    await folderApi.moveFolder('f1', { targetParentFolderId: null });

    expect(mockPut).not.toHaveBeenCalled();
  });
});

describe('folderApi.trashFolder', () => {
  beforeEach(() => {
    mockPut.mockReset();
    mockPatch.mockReset();
    mockPost.mockReset();
    mockDelete.mockReset();
  });

  it('gọi DELETE /folders/{id}', async () => {
    mockDelete.mockResolvedValue(undefined);

    await folderApi.trashFolder('f1');

    expect(mockDelete).toHaveBeenCalledWith('/folders/f1');
  });

  it('không dùng PUT (backend không có PUT /folders/{id})', async () => {
    mockDelete.mockResolvedValue(undefined);

    await folderApi.trashFolder('f1');

    expect(mockPut).not.toHaveBeenCalled();
  });

});

 describe('folder move journal', () => {
 it('checks the exact key and rejects a mismatched resource', async () => {
 mockGet.mockResolvedValue([{ resourceId: 'f1', isFolder: true, destinationId: null, state: 'Completed' }]);
 await expect(folderApi.checkMove('f1', null, 'key')).resolves.toBe('Completed');
 expect(mockGet).toHaveBeenLastCalledWith('/storage-moves', {params: {requestKey: 'key'}});
 await expect(folderApi.checkMove('other', null, 'key')).rejects.toThrow();
 });
 it.each(['Preparing', 'Moving', 'RecoveryRequired'])('blocks retry while %s', async state => {
 mockGet.mockResolvedValue([{ resourceId: 'f1', isFolder: true, destinationId: null, state }]);
 await expect(folderApi.checkMove('f1', null, 'key')).rejects.toThrow('đang xử lý');
 });
 it('treats a malformed acknowledgement as uncertain', async () => {
 mockPost.mockResolvedValue({ id: 'other', driveKind: 0, parentFolderId: null });
 await expect(folderApi.moveFolder('f1', {targetParentFolderId: null}, 'same-key')).rejects.toMatchObject({needsCheck: true});
 });
 });
