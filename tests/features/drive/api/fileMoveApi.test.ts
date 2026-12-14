import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('@/api/axiosClient', () => ({ default: { post: vi.fn(), get: vi.fn() } }));
import apiClient from '@/api/axiosClient';
import { moveResponseError, MoveOutcomeError } from '@/api/moveOutcome';
import { fileMoveApi } from '@/features/drive/api/fileMoveApi';

beforeEach(() => vi.resetAllMocks());
it('posts an explicit null root with an idempotency key and extended timeout', async () => {
  vi.mocked(apiClient.post).mockResolvedValue({ value: { id: 'file', name: 'report.txt', folderId: null } });
  expect(await fileMoveApi.move('file', null, 'key')).toEqual({ id: 'file', name: 'report.txt', folderId: null });
  expect(apiClient.post).toHaveBeenCalledWith('/files/file/move', { targetFolderId: null },
    { timeout: 180000, headers: { 'Idempotency-Key': 'key' }, moveOutcomeSensitive: true });
});
it('rejects a mismatched server acknowledgement as unconfirmed', async () => {
  vi.mocked(apiClient.post).mockResolvedValue({ id: 'file', name: 'report.txt', folderId: 'other' });
  await expect(fileMoveApi.move('file', 'destination', 'key')).rejects.toMatchObject({ needsCheck: true });
});
it('rejects archive members and empty request keys before sending', async () => {
  await expect(fileMoveApi.move('archive-entry:a:b', null, 'key')).rejects.toThrow();
  await expect(fileMoveApi.move('file', null, '')).rejects.toThrow(); expect(apiClient.post).not.toHaveBeenCalled();
});
it.each([undefined, 500, 502, 504])('retains uncertain outcomes for status %s', status => {
  expect(moveResponseError(status)).toBeInstanceOf(MoveOutcomeError);
  expect(moveResponseError(status)?.needsCheck).toBe(true);
});
it('distinguishes rolled-back, recovering and definitive validation failures', () => {
  expect(moveResponseError(409, { code: 'STORAGE_MOVE_ROLLED_BACK', operationId: 'op' })).toMatchObject({ needsCheck: false, operationId: 'op' });
  expect(moveResponseError(409, { code: 'STORAGE_MOVE_RECOVERY_REQUIRED', operationId: 'op' })).toMatchObject({ needsCheck: true, operationId: 'op' });
  expect(moveResponseError(400)).toBeNull(); expect(moveResponseError(403)).toBeNull();
});
it('only uses the actor-scoped journal on explicit check and blocks unfinished operations', async () => {
  vi.mocked(apiClient.get).mockResolvedValue([{ resourceId: 'file', isFolder: false, state: 'Recovering' }]);
  await expect(fileMoveApi.check('file')).rejects.toThrow(/khôi phục/);
  expect(apiClient.get).toHaveBeenCalledWith('/storage-moves');
  vi.mocked(apiClient.get).mockResolvedValue({ resourceId: 'file', isFolder: false, state: 'Completed' });
  await expect(fileMoveApi.check('file', 'operation')).resolves.toBeUndefined();
  expect(apiClient.get).toHaveBeenLastCalledWith('/storage-moves/operation');
});
it('rejects an operation for a different resource', async () => {
  vi.mocked(apiClient.get).mockResolvedValue({ resourceId: 'other', isFolder: false, state: 'Completed' });
  await expect(fileMoveApi.check('file', 'operation')).rejects.toThrow(/xác nhận/);
});
