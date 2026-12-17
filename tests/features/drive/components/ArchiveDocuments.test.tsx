import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import apiClient from '@/api/axiosClient';
import { ArchiveBrowser, archiveRootPath } from '@/features/drive/components/ArchiveBrowser';
import { driveApi, type ArchiveMember, mapSharedFileItemDto, mapSharedByMeFileItemDto } from '@/features/drive/api/driveApi';
import { archiveEntryKey } from '@/features/drive/types/resourceReference';
import { downloadViaLink } from '@/services/download/linkDownload';
import type { DriveItem } from '@/features/drive/types';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner', role: 'Employee', email: 'owner@example.test' } }) }));
vi.mock('@/services/upload/large/UploadManagerContext', () => ({ useUploadManager: () => ({ tasks: [], enqueueLarge: vi.fn(), registerRegularUpload: vi.fn(), reportPendingCount: vi.fn() }) }));
vi.mock('@/api/axiosClient', async original => ({ ...await original<typeof import('@/api/axiosClient')>(),
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('@/services/download/linkDownload', async original => ({ ...await original<typeof import('@/services/download/linkDownload')>(), downloadViaLink: vi.fn() }));

const id = '10000000-0000-0000-0000-000000000101';
const rootId = '10000000-0000-0000-0000-000000000102';
const file = { id: 'package', name: 'Project', archiveKind: 'batch', owner: { name: 'Owner', email: 'owner@example.test' } } as DriveItem;
let rows: ArchiveMember[];
beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); sessionStorage.clear();
  const caps = { canShare: true, canRename: true, canViewMetadata: true, canEditMetadata: true };
  const metadata = { id, fileEntryId: id, title: 'alpha.txt', author: 'Owner', releaseYear: 2026, issueYear: 2026, keywords: 'research' };
  rows = [
    { id: 'root-member', logicalNodeId: rootId, packageFileId: 'package', documentVersion: 1, revision: 1, path: 'Project', parentPath: '', name: 'Project',
      isDirectory: true, sizeBytes: 0, capabilities: { ...caps, canShare: false, canRename: false, canEditMetadata: false }, metadata: { ...metadata, title: 'Project' } },
    { id: 'version-member', logicalNodeId: id, packageFileId: 'package', documentVersion: 1, revision: 1, path: 'Project/alpha.txt', parentPath: 'Project',
      name: 'alpha.txt', isDirectory: false, sizeBytes: 3, capabilities: caps, metadata },
  ];
  vi.spyOn(driveApi, 'getArchiveTree').mockImplementation(async () => rows);
  vi.spyOn(driveApi, 'getArchiveUploadContext').mockResolvedValue({ documentVersion: 1, canUpload: false, maxBytes: 1000 });
  vi.spyOn(driveApi, 'getArchiveUpdate').mockResolvedValue({ id: 'job', status: 'Completed', documentVersion: 2 });
  vi.mocked(apiClient.get).mockImplementation(async (url: string) => url.endsWith('/shares') ? []
    : url.includes('/activity') ? { items: [], hasNextPage: false } : rows[1] as any);
  vi.mocked(apiClient.post).mockResolvedValue({}); vi.mocked(apiClient.put).mockResolvedValue({});
});

it('uses the ordinary sharing dialog and stable member resource without sharing the package', async () => {
  await renderBatch(<ArchiveBrowser file={file} onClose={vi.fn()} onDownloadPackage={vi.fn()} />);
  fireEvent.click(await screen.findByTitle('Tùy chọn khác'));
  fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }));
  expect(await screen.findByRole('heading', { name: 'Chia sẻ tài liệu' })).toBeInTheDocument();
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`/archive-entries/${id}/shares`));
  const input = screen.getByPlaceholderText('Nhập email để thêm người nhận'); fireEvent.change(input, { target: { value: 'receiver@example.test' } }); fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.click(screen.getByRole('button', { name: /^Chia sẻ/ }));
  await waitFor(() => expect(apiClient.post).toHaveBeenCalledWith(`/archive-entries/${id}/share`, expect.objectContaining({ email: 'receiver@example.test', role: 'Viewer' })));
  expect(apiClient.post).not.toHaveBeenCalledWith('/files/package/share', expect.anything());
});

it('renames through the ZIP job with version/revision and retains the same logical member ID', async () => {
  vi.mocked(apiClient.patch).mockImplementation(async () => {
    rows = rows.map(row => row.logicalNodeId === id ? { ...row, name: 'renamed.txt', path: 'Project/renamed.txt', documentVersion: 2,
      revision: 2, metadata: { ...row.metadata!, title: 'renamed.txt' } } : { ...row, documentVersion: 2 });
    return { id: 'job', status: 'Queued' } as any;
  });
  await renderBatch(<ArchiveBrowser file={file} onClose={vi.fn()} onDownloadPackage={vi.fn()} />);
  fireEvent.click(await screen.findByTitle('Tùy chọn khác')); fireEvent.click(screen.getByRole('button', { name: /Đổi tên/ }));
  const input = screen.getByDisplayValue('alpha.txt'); fireEvent.change(input, { target: { value: 'renamed.txt' } }); fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(apiClient.patch).toHaveBeenCalledWith(`/archive-entries/${id}/name`, { name: 'renamed.txt', revision: 1, documentVersion: 1 },
    { headers: { 'Idempotency-Key': expect.any(String) } }));
  expect(await screen.findByText('Đã đổi tên thành công.')).toBeInTheDocument();
  expect(await screen.findByText('renamed.txt')).toBeInTheDocument(); expect(rows[1].logicalNodeId).toBe(id);
});

it('uses the existing metadata editor and sends the member revision without uploading content', async () => {
  await renderBatch(<ArchiveBrowser file={file} onClose={vi.fn()} onDownloadPackage={vi.fn()} />);
  fireEvent.click(await screen.findByTitle('Tùy chọn khác')); fireEvent.mouseEnter(screen.getByRole('button', { name: 'Thông tin về tệp' }).parentElement!);
  fireEvent.click(await screen.findByRole('button', { name: 'Chỉnh sửa thông tin tệp' }));
  const title = await screen.findByDisplayValue('alpha.txt'); fireEvent.change(title, { target: { value: 'Research notes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(apiClient.put).toHaveBeenCalledWith(`/archive-entries/${id}/metadata`, expect.objectContaining({ revision: 1, title: 'Research notes', issueYear: 2026 })));
  expect(apiClient.patch).not.toHaveBeenCalled(); expect(apiClient.post).not.toHaveBeenCalled();
});

it('keeps the same menu for viewers but hides mutation actions and allows metadata reading', async () => {
  rows[1].capabilities = { canShare: false, canRename: false, canViewMetadata: true, canEditMetadata: false };
  await renderBatch(<ArchiveBrowser file={file} onClose={vi.fn()} onDownloadPackage={vi.fn()} />);
  fireEvent.click(await screen.findByTitle('Tùy chọn khác'));
  expect(screen.queryByRole('button', { name: /Đổi tên/ })).not.toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Chia sẻ' })).not.toBeInTheDocument();
  fireEvent.mouseEnter(screen.getByRole('button', { name: 'Thông tin về tệp' }).parentElement!);
  expect(screen.queryByRole('button', { name: 'Chỉnh sửa thông tin tệp' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết tệp' }));
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith(`/archive-entries/${id}`));
  await screen.findByRole('button', { name: 'Tải tệp xuống' });
  expect(screen.queryByRole('button', { name: 'Sửa thông tin tệp' })).not.toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Chia sẻ tệp' })).not.toBeInTheDocument();
});

it('routes shared-list metadata and downloads through the individual resource', async () => {
  const dto = { id, name: 'alpha.txt', resourceType: 'archiveEntry', archivePackageId: 'package', sizeBytes: 3, recipients: [] };
  const received = mapSharedFileItemDto(dto), sent = mapSharedByMeFileItemDto(dto);
  expect(received.id).toBe(archiveEntryKey(id)); expect(sent.id).toBe(received.id);
  await driveApi.downloadFile(received.id, received.name, 'file');
  expect(downloadViaLink).toHaveBeenCalledWith(archiveEntryKey(id), expect.objectContaining({ confirmUnscanned: expect.any(Function) }));
});

it('keeps a bound package root transparent after changing its display label', () => {
  expect(archiveRootPath({ ...file, archiveKind: 'folder', name: 'New label' }, rows)).toBe('Project');
  expect(archiveRootPath({ ...file, id: 'other-package', name: 'New label' }, rows)).toBe('');
});

it.each(['grid', 'list'])('disables all uploaded-folder member actions in %s even with stale writable capabilities', async mode => {
  const download = vi.fn(), share = vi.fn();
  render(<ArchiveBrowser file={{ ...file, archiveKind: 'folder' }} onClose={vi.fn()} onDownloadPackage={download} onSharePackage={share} />);
  await screen.findByText('alpha.txt');
  if (mode === 'list') fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
  expect(screen.getByText('Folder đẩy lên sẽ được zip lại và được thao tác như 1 file hoàn chỉnh')).toBeVisible();
  expect(screen.queryByTitle('Tùy chọn khác')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Tải alpha.txt' })).toBeNull();
  expect(screen.queryByText('Tải tệp lên')).toBeNull();
  fireEvent.click(screen.getByText('alpha.txt'));
  expect(downloadViaLink).not.toHaveBeenCalled(); expect(apiClient.post).not.toHaveBeenCalled();
  expect(apiClient.put).not.toHaveBeenCalled(); expect(apiClient.patch).not.toHaveBeenCalled();
  expect(driveApi.getArchiveUploadContext).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ thư mục' }));
  expect(share).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Tải thư mục về máy' }));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
});

async function renderBatch(element: React.ReactElement) {
  const view = render(element);
  fireEvent.click(await screen.findByRole("button", { name: "Mở thư mục Project" }));
  return view;
}
