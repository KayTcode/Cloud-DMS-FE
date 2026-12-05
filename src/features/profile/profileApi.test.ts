import { expect, it, vi } from 'vitest';
const put = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('@/api/axiosClient', () => ({ default: { put } }));
import { saveOrganizationInformation } from './profileApi';
it('only sends the organization display-field allowlist', async () => {
  await saveOrganizationInformation('tenant', { name: 'Name', description: null, id: 'another-tenant', code: 'CHANGED', storageQuotaBytes: 999 } as any);
  expect(put).toHaveBeenCalledWith('/tenant/information', { name: 'Name', description: null });
});
