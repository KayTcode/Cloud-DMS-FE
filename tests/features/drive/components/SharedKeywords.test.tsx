import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SharedFilesView } from '@/features/drive/views/SharedFilesView';
import { DepartmentSharedFilesView } from '@/features/department-admin/views/DepartmentSharedFilesView';
import { driveApi, mapSharedFileItemDto } from '@/features/drive/api/driveApi';
import { KeywordTags } from '@/features/drive/components/KeywordTags';

vi.mock('@/features/drive/api/driveApi', async original => ({ ...await original<typeof import('@/features/drive/api/driveApi')>(), driveApi: {
  getSharedFiles: vi.fn(), getSharedChildren: vi.fn(), downloadFile: vi.fn(),
} }));
vi.mock('@/features/document-submission', () => ({ DocumentDetailsModal: () => null }));
vi.mock('@/features/drive/components/SharedByMeView', () => ({ SharedByMeView: () => null }));
vi.mock('@/features/drive/components/ArchiveBrowser', () => ({ ArchiveExplorerBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const item = (resourceType = 'archiveEntry') => mapSharedFileItemDto({ id: 'file', name: 'report.txt', resourceType,
  archivePackageId: 'package', archiveKind: 'file', ownerName: 'Owner', keywords: 'finance, ngân sách', canRead: true });
const list = (items = [item()]) => ({ items, totalCount: items.length, pageNumber: 1, pageSize: 20 });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(driveApi.getSharedFiles).mockResolvedValue(list());
  vi.mocked(driveApi.getSharedChildren).mockResolvedValue({ folders: [], totalFolders: 0, files: list([]) });
});

it.each([['Employee', 'grid'], ['Employee', 'list'], ['DepartmentAdmin', 'grid'], ['DepartmentAdmin', 'list']])(
  'shows read-only received tags for %s in %s', async (role, mode) => {
    const open = vi.fn();
    render(role === 'Employee' ? <SharedFilesView onOpenItem={open} /> : <DepartmentSharedFilesView onShowToast={vi.fn()} />);
    await screen.findByText('finance');
    if (mode === 'list') fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
    expect(screen.getByText('ngân sách')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /từ khóa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /chỉnh sửa/i })).not.toBeInTheDocument();
    if (role === 'Employee') {
      fireEvent.click(screen.getByText('report.txt'));
      expect(open).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ keywords: 'finance, ngân sách' }),
        tags: ['finance', 'ngân sách'], resourceRef: { kind: 'archiveEntry', id: 'file', packageId: 'package' } }));
    }
  });

it.each([['Employee', 'grid'], ['Employee', 'list'], ['DepartmentAdmin', 'grid'], ['DepartmentAdmin', 'list']])(
  'shows shared folder child tags for %s in %s', async (role, mode) => {
    vi.mocked(driveApi.getSharedFiles).mockResolvedValue(list([]));
    vi.mocked(driveApi.getSharedChildren).mockImplementation(async id => ({ folders: id ? [] : [{ id: 'folder', name: 'Work', parentId: null }],
      totalFolders: id ? 0 : 1, files: list(id ? [item('file')] : []) }));
    render(role === 'Employee' ? <SharedFilesView /> : <DepartmentSharedFilesView onShowToast={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Work' }));
    await screen.findByText('finance');
    if (mode === 'list') fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
    expect(screen.getByText('ngân sách')).toBeVisible();
  });

it('renders no empty labels and limits long keyword lists without editing controls', () => {
  const view = render(<KeywordTags keywords=" , " />);
  expect(screen.queryByLabelText('Từ khóa')).toBeNull();
  view.rerender(<KeywordTags keywords=" one, two,one, three, four " />);
  expect(screen.getByText('one')).toBeVisible(); expect(screen.getByText('+1')).toHaveAttribute('title', 'four');
  expect(screen.queryByRole('button')).toBeNull();
});
