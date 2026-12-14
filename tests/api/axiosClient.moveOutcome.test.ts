import { AxiosError } from 'axios';
import { expect, it, vi } from 'vitest';
vi.mock('@/api/authClient', () => ({ getAuthClient: () => ({ accessToken: () => null }) }));
import apiClient from '@/api/axiosClient';
import { MoveOutcomeError } from '@/api/moveOutcome';

it.each([undefined, 500, 502, 504])('preserves uncertain outcomes through the Axios interceptor for %s', async status => {
  const adapter = vi.fn(async config => { throw new AxiosError('failed', undefined, config, {}, status === undefined ? undefined
    : { status, statusText: 'failed', data: {}, headers: {}, config }); });
  await expect(apiClient.post('/files/file/move', { targetFolderId: null },
    { adapter, ...{ moveOutcomeSensitive: true } })).rejects.toMatchObject({ name: 'MoveOutcomeError', needsCheck: true });
  expect(adapter).toHaveBeenCalledOnce();
});
it('keeps normal API errors on their existing path', async () => {
  const adapter = vi.fn(async config => { throw new AxiosError('offline', undefined, config); });
  const error = await apiClient.get('/unrelated', { adapter }).catch(error => error);
  expect(error).toBeInstanceOf(Error); expect(error).not.toBeInstanceOf(MoveOutcomeError);
});
it('preserves a recovery operation ID instead of losing it during generic normalization', async () => {
  const adapter = vi.fn(async config => { throw new AxiosError('conflict', undefined, config, {},
    { status: 409, statusText: 'conflict', data: { code: 'STORAGE_MOVE_RECOVERY_REQUIRED', operationId: 'operation' }, headers: {}, config }); });
  await expect(apiClient.post('/files/file/move', {}, { adapter, ...{ moveOutcomeSensitive: true } }))
    .rejects.toMatchObject({ needsCheck: true, operationId: 'operation' });
});
