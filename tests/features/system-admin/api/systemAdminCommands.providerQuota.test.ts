import { beforeEach, expect, it, vi } from 'vitest';
import { allocateTenantStorageQuotaApi, reduceTenantQuotaApi } from '@/features/system-admin/api/systemAdminCommands';
import { getTenantStorageQuota } from '@/features/tenants/api/tenantQueries';
const api = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn(), get: vi.fn() }));
vi.mock('@/api/axiosClient', () => ({ default: api }));
beforeEach(() => { vi.resetAllMocks(); });

it('uses the provider target endpoint with a previous-quota snapshot', async () => {
  api.put.mockResolvedValue({ value: { storageQuotaBytes: 90 } });
  await allocateTenantStorageQuotaApi('tenant', { storageProviderId: 'provider', quotaBytes: 50, expectedQuotaBytes: 60 });
  expect(api.put).toHaveBeenCalledWith('/admin/tenants/tenant/quota/providers/provider', { quotaBytes: 50, expectedQuotaBytes: 60 });
});

it('keeps the provider on a legacy reduction request', async () => {
  await reduceTenantQuotaApi('tenant', { storageProviderId: 'provider', bytes: 10 });
  expect(api.post).toHaveBeenCalledWith('/admin/tenants/tenant/quota/reduce', { storageProviderId: 'provider', bytes: 10 });
});

it.each([undefined, [{ storageProviderId: 'provider', grantedBytes: 60, minimumQuotaBytes: 50, reducibleBytes: 10 }]])(
  'maps provider limits without inventing an absent minimum', async providerLimits => {
    api.get.mockResolvedValue({ storageQuotaBytes: 100, providerLimits });
    const result = await getTenantStorageQuota('tenant');
    expect(result?.providerLimits).toEqual(providerLimits ?? null);
  },
);
