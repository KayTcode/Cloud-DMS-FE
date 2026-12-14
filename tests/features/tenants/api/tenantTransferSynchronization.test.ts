import { afterEach, expect, it, vi } from 'vitest';
import type { AxiosAdapter } from 'axios';
vi.mock('@/api/authClient', () => ({ getAuthClient: () => ({ accessToken: () => null }) }));
// Run the production polling logic without real one-second pauses.
vi.mock('@/api/pendingOperation', async original => {
  const actual = await original<typeof import('@/api/pendingOperation')>();
  return { ...actual, waitForOperation: (id: string, deps: import('@/api/pendingOperation').WaitDeps) =>
    actual.waitForOperation(id, { ...deps, sleep: async () => {} }) };
});
import apiClient from '@/api/axiosClient';
import { transferEmployeeDepartment } from '@/features/tenants/api/tenantCommands';

const originalAdapter = apiClient.defaults.adapter;
afterEach(() => { apiClient.defaults.adapter = originalAdapter; });

it('does not resolve the transfer result until the authorization operation is Applied', async () => {
  let finish!: (value: any) => void;
  let statusReads = 0;
  let resolved = false;
  const result = { userId: 'employee', fromDepartmentId: 'old', toDepartmentId: 'new', transferredFilesCount: 2,
    transferredBytes: 100, authorizationOperationId: 'operation' };
  const adapter: AxiosAdapter = async config => {
    if (config.method === 'post') {
      expect(config.url).toBe('/tenant/tenant/users/employee/transfer-department');
      expect(JSON.parse(config.data)).toEqual({ targetDepartmentId: 'new' });
      return { status: 202, statusText: 'Accepted', headers: {}, config, data: { operationId: 'operation', value: result } };
    }
    expect(config.url).toBe('/operations/operation'); statusReads++;
    if (statusReads === 1) return { status: 200, statusText: 'OK', headers: {}, config, data: { status: 'Pending' } };
    return await new Promise(resolve => { finish = resolve; });
  };
  apiClient.defaults.adapter = adapter;
  const transfer = transferEmployeeDepartment('tenant', 'employee', 'new').then(value => { resolved = true; return value; });
  await vi.waitFor(() => expect(statusReads).toBe(2));
  expect(resolved).toBe(false);
  finish({ status: 200, statusText: 'OK', headers: {}, config: {}, data: { status: 'Applied' } });
  expect(await transfer).toEqual(result);
});

it('keeps a timed-out publication pending instead of reporting transfer success', async () => {
  let reads = 0;
  apiClient.defaults.adapter = async config => ({ status: config.method === 'post' ? 202 : 200, statusText: 'OK', headers: {}, config,
    data: config.method === 'post' ? { operationId: 'operation', value: { toDepartmentId: 'new' } }
      : (++reads, { status: 'Pending' }) });
  await expect(transferEmployeeDepartment('tenant', 'employee', 'new')).rejects.toThrow(/đang được xử lý/);
  expect(reads).toBe(30);
});
