import { SharedFilesView } from '@/features/drive/views/SharedFilesView';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SharedFolderBrowser } from '@/features/drive/components/SharedFolderBrowser';
import { driveApi } from '@/features/drive/api/driveApi';
vi.mock('@/features/drive/api/driveApi', () => ({ driveApi: { getSharedChildren: vi.fn(), getSharedFiles: vi.fn() } }));

vi.mock('@/features/document-submission', () => ({ DocumentDetailsModal: () => null }));
vi.mock('@/features/drive/components/SharedByMeView', () => ({ SharedByMeView: () => null }));

it('opens the shared root with all direct files and navigates to all nested files', async () => {
  const files = (names: string[]) => ({ items: names.map(name => ({ id: name, name })), totalCount: names.length });
  vi.mocked(driveApi.getSharedChildren).mockImplementation(async (id) => id === 'root'
    ? { folders: [{ id: 'child', name: 'Nested', parentId: 'root' }], totalFolders: 1, files: files(['A.txt', 'B.txt', 'C.txt']) } as any
    : id === 'child' ? { folders: [], totalFolders: 0, files: files(['D.txt', 'E.txt']) } as any
    : { folders: [{ id: 'root', name: 'Work', parentId: null }], totalFolders: 1, files: files([]) } as any);
  render(<SharedFolderBrowser onOpenFile={vi.fn()} onDownloadFile={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Work' }));
  for (const name of ['A.txt', 'B.txt', 'C.txt']) expect(await screen.findByRole('button', { name })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Nested' }));
  for (const name of ['D.txt', 'E.txt']) expect(await screen.findByRole('button', { name })).toBeInTheDocument();
  await waitFor(() => expect(driveApi.getSharedChildren).toHaveBeenCalledWith('child', 1, 20));
});

it('keeps standalone files at the root and hides them while browsing a shared folder', async () => {
  vi.mocked(driveApi.getSharedFiles).mockResolvedValue({ items: [{ id: 'independent', name: 'Independent.txt',
    type: 'file', fileType: 'other', extension: 'txt', size: 1, sizeFormatted: '1 B',
    ownerId: 'owner', owner: { name: 'Owner', email: '' },
    sharedAt: '2026-11-29T00:00:00Z', sharedAtFormatted: '29/11/2026', createdAt: '2026-11-29T00:00:00Z',
    permissionLevel: 'Viewer', canRead: true, canWrite: false, canDelete: false }], totalCount: 1, pageNumber: 1, pageSize: 20 });
  vi.mocked(driveApi.getSharedChildren).mockImplementation(async id => ({ folders: id ? [] : [{ id: 'root', name: 'Work' }],
    totalFolders: id ? 0 : 1, files: { items: id ? [{ id: 'nested', name: 'Nested.txt' }] : [], totalCount: id ? 1 : 0 } }) as any);
  render(<SharedFilesView />);
  expect(await screen.findByText('Independent.txt')).toBeVisible();
  fireEvent.click(await screen.findByRole('button', { name: 'Work' }));
  expect(await screen.findByRole('button', { name: 'Nested.txt' })).toBeVisible();
  expect(screen.getByText('Independent.txt')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Thư mục được chia sẻ' }));
  await waitFor(() => expect(screen.getByText('Independent.txt')).toBeVisible());
});

it('switches shared folder browser layout between grid and list when toggling viewMode in SharedFilesView', async () => {
  vi.mocked(driveApi.getSharedFiles).mockResolvedValue({ items: [], totalCount: 0, pageNumber: 1, pageSize: 16 });
  vi.mocked(driveApi.getSharedChildren).mockImplementation(async id => ({
    folders: id ? [] : [{ id: 'root', name: 'Work' }],
    totalFolders: id ? 0 : 1,
    files: { items: id ? [{ id: 'nested', name: 'Nested.txt' }] : [], totalCount: id ? 1 : 0 },
  }) as any);

  render(<SharedFilesView />);
  fireEvent.click(await screen.findByRole('button', { name: 'Work' }));
  const fileBtn = await screen.findByRole('button', { name: 'Nested.txt' });
  const gridContainer = fileBtn.closest('div.grid');
  expect(gridContainer).toBeInTheDocument();

  fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
  const listContainer = screen.getByRole('button', { name: 'Nested.txt' }).closest('div.divide-y');
  expect(listContainer).toBeInTheDocument();
});
