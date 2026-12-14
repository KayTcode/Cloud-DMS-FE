import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { FILE_MOVE_MIME } from '@/features/drive/components/fileDragMove';
import type { DriveItem } from '@/features/drive/types';

vi.mock('@/features/document-submission', () => ({
  useDocumentModals: () => ({}), DocumentModalsContainer: () => null, DocumentContextMenu: () => null,
}));
vi.mock('@/features/drive/api/fileMoveApi', () => ({ fileMoveApi: { check: vi.fn() } }));
import { fileMoveApi } from '@/features/drive/api/fileMoveApi';
import { DriveView } from '@/features/drive/views/DriveView';

const file: DriveItem = { id: 'file', name: 'report.txt', type: 'file', archiveKind: 'file', parentId: null,
  size: 10, sizeFormatted: '10 B', createdAt: '2026-12-12', updatedAt: '2026-12-12',
  owner: { name: 'User', email: 'user@example.test' }, starred: false, trashed: false, sharedWith: [], tags: [] };
const folder = { id: 'folder', name: 'Destination', parentFolderId: null, driveKind: 'Personal' as const,
  driveOwnerId: 'user', createdAt: '2026-12-12' };
function setup(overrides: Partial<React.ComponentProps<typeof DriveView>> = {}) {
  const props: React.ComponentProps<typeof DriveView> = {
    items: [{ ...file }], folders: [{ ...folder }], currentUser: { id: 'user', fullName: 'User', email: 'user@example.test' },
    currentFolderId: null, setCurrentFolderId: vi.fn(), onNavigateFolder: vi.fn(), searchQuery: '',
    activeFilter: 'all', setActiveFilter: vi.fn(), onOpenNewFolderModal: vi.fn(), onOpenItem: vi.fn(),
    onToggleStar: vi.fn(), onDeleteFile: vi.fn(), onShareItem: vi.fn(), onUploadFile: vi.fn(), onDownloadItem: vi.fn(),
    driveKind: 'Personal', driveOwnerId: 'user', onMoveFile: vi.fn().mockResolvedValue({ id: 'file', name: 'report.txt', folderId: 'folder' }),
    onRefreshAfterMove: vi.fn().mockResolvedValue(undefined), ...overrides,
  };
  const view = render(<DriveView {...props} />);
  const source = () => view.container.querySelector('[data-move-file="file"]') as HTMLElement;
  const target = () => view.container.querySelector('[data-move-folder="folder"]') as HTMLElement;
  return { ...view, props, source, target };
}
function transfer() {
  const values = new Map<string, string>();
  return { types: [FILE_MOVE_MIME], files: [], effectAllowed: '', dropEffect: '',
    setData: (key: string, value: string) => values.set(key, value), getData: (key: string) => values.get(key) ?? '' };
}
function drag(source: HTMLElement, target: HTMLElement) {
  const dataTransfer = transfer();
  fireEvent.dragStart(source, { dataTransfer }); fireEvent.dragOver(target, { dataTransfer });
  fireEvent.drop(target, { dataTransfer });
  return dataTransfer;
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(fileMoveApi.check).mockResolvedValue(); });

describe('real-file drag moves', () => {
  it.each(['grid', 'list'])('moves once in %s view, waits for acknowledgement and then refreshes', async mode => {
    let complete!: (value: any) => void;
    const move = vi.fn(() => new Promise<any>(resolve => { complete = resolve; }));
    const { source, target, props } = setup({ onMoveFile: move });
    if (mode === 'list') fireEvent.click(screen.getByTitle('Xem dạng danh sách'));
    const dataTransfer = transfer();
    fireEvent.dragStart(source(), { dataTransfer }); fireEvent.dragOver(target(), { dataTransfer });
    expect(target()).toHaveAttribute('data-drop-active', 'true');
    fireEvent.drop(target(), { dataTransfer }); fireEvent.drop(target(), { dataTransfer });
    expect(move).toHaveBeenCalledExactlyOnceWith('file', 'folder', expect.any(String));
    expect(props.onUploadFile).not.toHaveBeenCalled(); expect(props.onRefreshAfterMove).not.toHaveBeenCalled();
    expect(source()).toHaveAttribute('aria-busy', 'true'); expect(source()).toHaveAttribute('draggable', 'false');
    await act(async () => complete({ id: 'file', name: 'report (1).txt', folderId: 'folder' }));
    await screen.findByText('Đã di chuyển “report (1).txt”.');
    expect(props.onRefreshAfterMove).toHaveBeenCalledOnce();
  });

  it.each([['current', [{ id: 'parent', name: 'Parent' }, { id: 'current', name: 'Current' }], 'parent'],
    ['current', [{ id: 'current', name: 'Current' }], null]] as const)('moves up from %s to %s', async (current, crumbs, destination) => {
    const { source, props } = setup({ currentFolderId: current, items: [{ ...file, parentId: current }],
      breadcrumb: [...crumbs], folders: [] });
    drag(source(), screen.getByRole('button', { name: 'Thư mục cha' }));
    await waitFor(() => expect(props.onMoveFile).toHaveBeenCalledWith('file', destination, expect.any(String)));
  });

  it('has no parent destination at root or with a stale breadcrumb', () => {
    const view = setup(); expect(screen.queryByRole('button', { name: 'Thư mục cha' })).toBeNull();
    view.rerender(<DriveView {...view.props} currentFolderId="current" breadcrumb={[{ id: 'old', name: 'Old' }]} />);
    expect(screen.queryByRole('button', { name: 'Thư mục cha' })).toBeNull();
  });

  it.each([{ archiveKind: 'folder' }, { archiveKind: 'batch' }, { archiveKind: null, name: 'old.zip' },
    { resourceRef: { kind: 'archiveEntry', id: 'entry', packageId: 'archive' } },
    { isPendingHandover: true }, { trashed: true }])('does not drag excluded sources: %j', changes => {
    const { source, target, props } = setup({ items: [{ ...file, ...changes } as DriveItem] });
    if (source()) { expect(source()).toHaveAttribute('draggable', 'false'); drag(source(), target()); }
    expect(props.onMoveFile).not.toHaveBeenCalled();
  });

  it.each([{ isReadOnly: true }, { searchQuery: 'report' }, { serverSearched: true }, { activeFilter: 'starred' as const },
    { onMoveFile: undefined }])('disables movement outside a writable ordinary listing: %j', changes => {
    const { source, props } = setup(changes);
    if (source()) expect(source()).toHaveAttribute('draggable', 'false');
    if (props.onMoveFile) expect(props.onMoveFile).not.toHaveBeenCalled();
  });

  it.each([{ driveOwnerId: 'other' }, { driveKind: 'DepartmentShared' as const }, { parentFolderId: 'other' },
    { isPendingHandover: true }, { isHandoverRecipient: true }])('rejects invalid folder targets: %j', changes => {
    const { source, target, props } = setup({ folders: [{ ...folder, ...changes }] });
    drag(source(), target()); expect(props.onMoveFile).not.toHaveBeenCalled();
  });

  it('allows managed shared handover contents without bypassing a private handover lock', async () => {
    const { source, target, props } = setup({ driveKind: 'DepartmentShared', driveOwnerId: 'department',
      items: [{ ...file, isPendingHandover: true }],
      folders: [{ ...folder, driveKind: 'DepartmentShared', driveOwnerId: 'department', isPendingHandover: true }] });
    drag(source(), target()); await waitFor(() => expect(props.onMoveFile).toHaveBeenCalledOnce());
  });

  it('ignores forged drags and cancels Escape without uploading or opening files', () => {
    const { source, target, props } = setup();
    fireEvent.drop(target(), { dataTransfer: transfer() });
    const dataTransfer = transfer(); fireEvent.dragStart(source(), { dataTransfer });
    fireEvent.keyDown(window, { key: 'Escape' }); fireEvent.drop(target(), { dataTransfer });
    fireEvent.dragEnd(source(), { dataTransfer }); fireEvent.click(source());
    expect(props.onMoveFile).not.toHaveBeenCalled(); expect(props.onUploadFile).not.toHaveBeenCalled();
    expect(props.onOpenItem).not.toHaveBeenCalled();
  });

  it('keeps native file drops as uploads', () => {
    const { target, props } = setup();
    const files = [new File(['hello'], 'new.txt')];
    fireEvent.drop(target(), { dataTransfer: { types: ['Files'], files } });
    expect(props.onUploadFile).toHaveBeenCalledExactlyOnceWith(files); expect(props.onMoveFile).not.toHaveBeenCalled();
  });

  it('blocks an unconfirmed move until manual status check and refresh, reusing the intent key', async () => {
    const move = vi.fn().mockRejectedValueOnce(new MoveOutcomeError('Unconfirmed', true, 'operation'))
      .mockResolvedValue({ id: 'file', name: 'report.txt', folderId: 'folder' });
    const { source, target, props } = setup({ onMoveFile: move });
    drag(source(), target()); await screen.findByText('Unconfirmed');
    expect(source()).toHaveAttribute('draggable', 'false'); drag(source(), target()); expect(move).toHaveBeenCalledOnce();
    vi.mocked(fileMoveApi.check).mockRejectedValueOnce(new Error('Still recovering'));
    fireEvent.click(screen.getByText('Tải lại và kiểm tra')); await screen.findByText('Still recovering');
    expect(source()).toHaveAttribute('draggable', 'false'); expect(props.onRefreshAfterMove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Tải lại và kiểm tra'));
    await waitFor(() => expect(source()).toHaveAttribute('draggable', 'true'));
    drag(source(), target()); await waitFor(() => expect(move).toHaveBeenCalledTimes(2));
    expect(move.mock.calls[1][2]).toBe(move.mock.calls[0][2]);
    expect(fileMoveApi.check).toHaveBeenCalledWith('file', 'operation');
  });

  it('does not claim a completed move failed when refreshing fails', async () => {
    const { source, target } = setup({ onRefreshAfterMove: vi.fn().mockRejectedValue(new Error('offline')) });
    drag(source(), target()); await screen.findByText(/Tệp đã di chuyển nhưng chưa tải lại/);
    expect(source()).toHaveAttribute('draggable', 'false'); expect(screen.getByText('Tải lại và kiểm tra')).toBeEnabled();
  });

  it('does not refresh a different folder when navigation occurs during the move', async () => {
    let complete!: (value: any) => void;
    const view = setup({ onMoveFile: vi.fn(() => new Promise<any>(resolve => { complete = resolve; })) });
    drag(view.source(), view.target());
    view.rerender(<DriveView {...view.props} currentFolderId="new-folder" items={[]} />);
    await act(async () => complete({ id: 'file', name: 'report.txt', folderId: 'folder' }));
    expect(view.props.onRefreshAfterMove).not.toHaveBeenCalled(); expect(screen.queryByText(/Đang di chuyển/)).toBeNull();
  });
});
