import { beforeEach, expect, it, vi } from 'vitest';
import { driveApi, mapSharedFileItemDto } from '@/features/drive/api/driveApi';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/api/axiosClient', () => ({ default: api, BASE_URL: '/api' }));
beforeEach(() => vi.resetAllMocks());

it.each(['file', 'archiveEntry'])('preserves nested %s metadata and resource identity', resourceType => {
  const metadata = { id: 'metadata', fileEntryId: 'file', title: 'Title', author: 'Author',
    issueYear: 2026, keywords: 'finance, ngân sách', description: 'Description' };
  const mapped = mapSharedFileItemDto({ id: 'file', name: 'report.txt', resourceType, archivePackageId: 'package', metadata });
  expect(mapped.metadata).toEqual({ ...metadata, releaseYear: 2026 });
  if (resourceType === 'archiveEntry') expect(mapped.resourceRef).toEqual({ kind: 'archiveEntry', id: 'file', packageId: 'package' });
  expect(mapped.canWrite).toBe(false); expect(mapped.canDelete).toBe(false);
});

it('accepts older flat shared metadata and preserves missing keywords', () => {
  expect(mapSharedFileItemDto({ id: 'file', keywords: 'legacy', title: 'Title' }).metadata?.keywords).toBe('legacy');
  expect(mapSharedFileItemDto({ id: 'file' }).metadata).toBeNull();
  expect(mapSharedFileItemDto({ id: 'file', metadata: { keywords: null }, keywords: 'old' }).metadata?.keywords).toBeNull();
});

it('maps keywords through both shared endpoints and sends keyword searches to the server', async () => {
  const file = { id: 'file', name: 'report.txt', keywords: 'finance' };
  api.get.mockResolvedValueOnce({ value: { items: [file], totalCount: 1 } })
    .mockResolvedValueOnce({ value: { folders: [], files: { items: [file], totalCount: 1 }, totalFolders: 0 } });
  expect((await driveApi.getSharedFiles({ searchTerm: 'finance' })).items[0].metadata?.keywords).toBe('finance');
  expect(api.get).toHaveBeenCalledWith('/files/shared', expect.objectContaining({ params: expect.objectContaining({ searchTerm: 'finance', directOnly: false }) }));
  expect((await driveApi.getSharedChildren('folder')).files.items[0].metadata?.keywords).toBe('finance');
});
