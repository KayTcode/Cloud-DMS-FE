import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi, beforeEach } from 'vitest';
import { MoveFolderModal } from '@/features/drive/components/MoveFolderModal';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { folderApi } from '@/features/drive/api/folderApi';

vi.mock('@/features/drive/api/folderApi', () => ({ folderApi: { getRoot: vi.fn(), getChildren: vi.fn(), checkMove: vi.fn() } }));

it('waits for physical move confirmation and prevents duplicate submissions or closing', async () => {
  vi.mocked(folderApi.getRoot).mockResolvedValue({ folders: [], files: [], breadcrumb: [] });
  let finish!: () => void;
  const move = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const close = vi.fn();
  render(<MoveFolderModal isOpen item={{ id: 'folder', name: 'Work', type: 'folder' }} driveKind="Personal"
    driveOwnerId="owner" onClose={close} onMove={move} />);
  await screen.findByText('Không có thư mục con nào');
  fireEvent.click(screen.getByRole('button', { name: 'Di chuyển đến đây' }));
  expect(move).toHaveBeenCalledWith(null, expect.any(String));
  const submit = screen.getByRole('button', { name: 'Đang di chuyển…' });
  expect(submit).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Đang di chuyển dữ liệu');
  fireEvent.click(submit); fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
  expect(move).toHaveBeenCalledOnce(); expect(close).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Di chuyển đến đây' })).toBeEnabled());
});

beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); });
const props = { isOpen: true, item: {id: 'folder', name: 'Work', type: 'folder' as const}, driveKind: 'Personal' as const, driveOwnerId: 'owner', actorId: 'actor', onClose: vi.fn() };
it('requires a manual check after timeout, persists across reopen and reuses the exact key', async () => {
 vi.mocked(folderApi.getRoot).mockResolvedValue({folders: [], files: [], breadcrumb: []});
 const move = vi.fn().mockRejectedValueOnce(new MoveOutcomeError('Timeout', true)).mockResolvedValue(undefined);
 const view = render(<MoveFolderModal {...props} onMove={move} />);
 await screen.findByText('Không có thư mục con nào');
 fireEvent.click(screen.getByRole('button', {name: 'Di chuyển đến đây'}));
 await screen.findByRole('button', {name: 'Kiểm tra trạng thái'});
 const key = move.mock.calls[0][1];
 expect(screen.getByRole('button', {name: 'Di chuyển đến đây'})).toBeDisabled();
 expect(move).toHaveBeenCalledTimes(1);
 view.unmount(); render(<MoveFolderModal {...props} onMove={move} />);
 await screen.findByText('Không có thư mục con nào');
 expect(screen.getByRole('button', {name: 'Di chuyển đến đây'})).toBeDisabled();
 vi.mocked(folderApi.checkMove).mockResolvedValueOnce('NotFound');
 fireEvent.click(screen.getByRole('button', {name: 'Kiểm tra trạng thái'}));
 fireEvent.click(await screen.findByRole('button', {name: 'Thử lại di chuyển'}));
 await waitFor(() => expect(move).toHaveBeenCalledTimes(2));
 expect(move).toHaveBeenLastCalledWith(null, key);
});
it('keeps retries blocked while recovery is pending', async () => {
 vi.mocked(folderApi.getRoot).mockResolvedValue({folders: [], files: [], breadcrumb: []});
 const move = vi.fn().mockRejectedValue(new MoveOutcomeError('Timeout', true));
 vi.mocked(folderApi.checkMove).mockRejectedValue(new Error('Recovery pending'));
 render(<MoveFolderModal {...props} onMove={move} />);
 await screen.findByText('Không có thư mục con nào');
 fireEvent.click(screen.getByRole('button', {name: 'Di chuyển đến đây'}));
 fireEvent.click(await screen.findByRole('button', {name: 'Kiểm tra trạng thái'}));
 await screen.findByText('Recovery pending');
 expect(screen.getByRole('button', {name: 'Di chuyển đến đây'})).toBeDisabled();
 expect(move).toHaveBeenCalledTimes(1);
});

it.each(['Completed', 'RolledBack'] as const)('handles a confirmed %s journal without creating a duplicate move', async state => {
 vi.mocked(folderApi.getRoot).mockResolvedValue({folders: [], files: [], breadcrumb: []});
 const move = vi.fn().mockRejectedValueOnce(new MoveOutcomeError('Timeout', true)).mockResolvedValue(undefined);
 vi.mocked(folderApi.checkMove).mockResolvedValue(state);
 render(<MoveFolderModal {...props} onMove={move} />);
 await screen.findByText('Không có thư mục con nào');
 fireEvent.click(screen.getByRole('button', {name: 'Di chuyển đến đây'}));
 fireEvent.click(await screen.findByRole('button', {name: 'Kiểm tra trạng thái'}));
 await waitFor(() => expect(screen.queryByRole('button', {name: 'Kiểm tra trạng thái'})).not.toBeInTheDocument());
 if (state === 'Completed') {
   expect(move).toHaveBeenCalledTimes(2);
   expect(move.mock.calls[1]).toEqual(move.mock.calls[0]);
 } else {
   expect(move).toHaveBeenCalledTimes(1);
   fireEvent.click(screen.getByRole('button', {name: 'Di chuyển đến đây'}));
   await waitFor(() => expect(move).toHaveBeenCalledTimes(2));
   expect(move.mock.calls[1][1]).not.toBe(move.mock.calls[0][1]);
 }
 expect(sessionStorage.length).toBe(0);
});
