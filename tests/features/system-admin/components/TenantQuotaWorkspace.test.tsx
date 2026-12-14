import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TenantDetailsModal } from '@/features/system-admin/components/TenantDetailsModal';
import type { SystemTenant, StorageProviderItem } from '@/features/system-admin/types';
import type { TenantQuotaData } from '@/features/tenants/api';
import { formatQuotaGB } from '@/features/system-admin/components/tenantQuotaPresentation';

const api = vi.hoisted(() => ({ quota: vi.fn(), providers: vi.fn(), available: vi.fn(), save: vi.fn() }));
vi.mock('@/features/tenants/api', () => ({ getTenantStorageQuota: api.quota,
  getTenantUsers: async () => [], getTenantDepartments: async () => [] }));
vi.mock('@/features/system-admin/api/systemAdminQueries', () => ({ getStorageProvidersApi: api.providers, getStorageProviderAvailableQuotaApi: api.available }));
vi.mock('@/features/system-admin/api/systemAdminCommands', () => ({ allocateTenantStorageQuotaApi: api.save,
  resendVacantTenantAdminInvitationApi: vi.fn(), cancelVacantTenantAdminInvitationApi: vi.fn() }));
vi.mock('@/features/system-admin/components/OffboardTenantAdminModal', () => ({ OffboardTenantAdminModal: () => null }));

const GB = 1024 ** 3;
const tenant = { id: 'internal-tenant-id', tenantCode: 'ACME', name: 'Acme', status: 'Active' } as SystemTenant;
let quota: TenantQuotaData;
let providers: StorageProviderItem[];
const updated = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  quota = { tenantId: tenant.id, tenantName: tenant.name, tenantCode: 'ACME', storageProviderId: 'P',
    storageQuotaBytes: 100 * GB, storageUsedBytes: 30 * GB, allocatedToDepartmentsBytes: 70 * GB,
    departmentsStorageUsedBytes: 15 * GB, actualStorageUsedBytes: 20 * GB, minimumQuotaBytes: 70 * GB,
    availableBytes: 30 * GB, usagePercentage: 70, providerLimits: [
      { storageProviderId: 'P', grantedBytes: 60 * GB, minimumQuotaBytes: 50 * GB, reducibleBytes: 10 * GB },
      { storageProviderId: 'Q', grantedBytes: 40 * GB, minimumQuotaBytes: 20 * GB, reducibleBytes: 20 * GB },
    ],
    allocations: [
      { allocationId: 'a', storageProviderId: 'P', storageProviderName: 'Drive A', storageProviderType: 1, grantedBytes: 60 * GB, allocatedToChildrenBytes: 50 * GB, usedBytes: 10 * GB },
      { allocationId: 'b', storageProviderId: 'Q', storageProviderName: 'Drive B', storageProviderType: 1, grantedBytes: 40 * GB, allocatedToChildrenBytes: 20 * GB, usedBytes: 10 * GB },
    ] };
  providers = [
    { id: 'P', name: 'Drive A', type: 'Google Drive', status: 'Connected', isActive: true, totalCapacityBytes: 200 * GB, allocatedToTenantsBytes: 150 * GB, availableToGrantBytes: 15 * GB },
    { id: 'Q', name: 'Drive B', type: 'Google Drive', status: 'Degraded', isActive: true, totalCapacityBytes: 100 * GB, allocatedToTenantsBytes: 80 * GB, availableToGrantBytes: 10 * GB },
    { id: 'R', name: 'Drive C', type: 'OneDrive', status: 'Offline', isActive: false, totalCapacityBytes: 50 * GB, allocatedToTenantsBytes: 10 * GB, availableToGrantBytes: 35 * GB },
  ] as StorageProviderItem[];
  api.quota.mockImplementation(async () => structuredClone(quota));
  api.providers.mockImplementation(async () => structuredClone(providers));
  api.available.mockImplementation(async id => {
    const p = providers.find(p => p.id === id)!;
    return { totalCapacityBytes: p.totalCapacityBytes, alreadyAllocatedBytes: p.allocatedToTenantsBytes,
      cloudFreeBytes: 10 * GB, availableToAllocateBytes: p.availableToGrantBytes };
  });
  api.save.mockImplementation(async (_id, body) => {
    const allocation = quota.allocations!.find(a => a.storageProviderId === body.storageProviderId)!;
    const delta = body.quotaBytes - allocation.grantedBytes;
    quota.storageQuotaBytes += delta;
    const p = providers.find(p => p.id === body.storageProviderId)!;
    p.allocatedToTenantsBytes! += delta; p.availableToGrantBytes! -= delta;
    allocation.grantedBytes += delta;
    const limit = quota.providerLimits!.find(l => l.storageProviderId === p.id)!; limit.grantedBytes = allocation.grantedBytes; limit.reducibleBytes = allocation.grantedBytes - limit.minimumQuotaBytes;
    return structuredClone(quota);
  });
});

function mount() {
  return render(<TenantDetailsModal tenant={tenant} onClose={vi.fn()} onToggleStatus={vi.fn()} onChangePlan={vi.fn()} onQuotaUpdated={updated} />);
}
function metric(label: string) { return screen.getByText(label, { selector: 'dt' }).parentElement!; }
async function openQuota() {
  fireEvent.click(screen.getByRole('tab', { name: 'Quản lý quota' }));
  await waitFor(() => expect(metric('Tổng hạn mức tối đa từ kho đã chọn')).toHaveTextContent('115 GB'));
}

it('combines provider selection and quota records in one tab without the overview adjustment link', async () => {
  mount();
  expect(screen.queryByText('Tăng/Giảm')).not.toBeInTheDocument();
  expect(screen.getAllByRole('tab')).toHaveLength(2);
  expect(screen.queryByRole('tab', { name: 'Nguồn lưu trữ' })).not.toBeInTheDocument();
  await openQuota();
  expect(screen.getByRole('group', { name: 'Kho lưu trữ' }).compareDocumentPosition(metric('Đã cấp Tenant trên kho này')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText('Mã: ACME')).toBeInTheDocument();
  expect(screen.queryByText(/internal-tenant-id|ID:/)).not.toBeInTheDocument();
  const values = {
    'Tổng hạn mức Tenant hiện tại': '100 GB',
    'Dữ liệu toàn Tenant': '20 GB', 'Dung lượng chưa dùng của Tenant': '80 GB', 'Có thể thu hồi toàn Tenant': '30 GB',
    'Đã cấp phòng ban': '70 GB', 'Dữ liệu phòng ban': '15 GB', 'Chưa dùng trong phòng ban': '55 GB',
  };
  Object.entries(values).forEach(([label, value]) => expect(metric(label).querySelector('dd')).toHaveTextContent(value));
  for (const label of ['Có thể cấp thêm từ kho này', 'Có thể thu hồi từ kho này', 'Quota Tenant chưa phân bổ trên kho này']) {
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  }
  expect(screen.queryByText(/Bấm vào thẻ|Chỉ thu hồi phần|Tối đa:|≈/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/)).toHaveValue(60);
});

it('updates provider-specific figures inline, grants from that source and refreshes allocations', async () => {
  mount(); await openQuota();
  const source = (name: string) => screen.getByRole('radio', { name: `Chọn ${name}` }).closest('label')!;
  expect(metric('Đã cấp Tenant khác trên kho này')).toHaveTextContent('90 GB');
  expect(metric('Đã cấp Tenant trên kho này')).toHaveTextContent('60 GB');
  expect(metric('Đã phân bổ cấp dưới trên kho này')).toHaveTextContent('50 GB');
  expect(metric('Dữ liệu Tenant trên kho này')).toHaveTextContent('10 GB');
  expect(within(source('Drive B')).getByText('Kết nối suy giảm')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Chọn Drive C' })).toBeEnabled();
  expect(within(source('Drive C')).getByText('Đã tắt')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Chọn Drive B' }));
  await waitFor(() => expect(metric('Tổng hạn mức tối đa từ kho đã chọn')).toHaveTextContent('110 GB'));
  expect(metric('Đã cấp Tenant trên kho này')).toHaveTextContent('40 GB');
  expect(metric('Đã phân bổ cấp dưới trên kho này')).toHaveTextContent('20 GB');
  expect(metric('Dung lượng Tenant chưa dùng trên kho này')).toHaveTextContent('30 GB');
  expect(metric('Trạng thái kho lưu trữ')).toHaveTextContent('Kết nối suy giảm');
  expect(metric('Tổng hạn mức Tenant hiện tại')).toHaveTextContent('100 GB');
  fireEvent.change(screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/), { target: { value: '50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu hạn mức' }));
  await waitFor(() => expect(updated).toHaveBeenCalledWith(tenant.id, 110 * GB));
  expect(await screen.findByText('Đã cập nhật quota Tenant trên Drive B: 50 GB.')).toBeInTheDocument();
  expect(api.save).toHaveBeenCalledWith(tenant.id, { storageProviderId: 'Q', quotaBytes: 50 * GB, expectedQuotaBytes: 40 * GB });
  expect(api.providers).toHaveBeenCalledTimes(2);
  expect(metric('Đã cấp Tenant trên kho này')).toHaveTextContent('50 GB');
  expect(metric('Đã cấp Tenant khác trên kho này')).toHaveTextContent('40 GB');
});

it('keeps protected minimums and zero/empty validation in the redesigned form', async () => {
  mount(); await openQuota();
  const input = screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/);
  for (const value of ['', '0', '49', '76']) {
    fireEvent.change(input, { target: { value } });
    expect(screen.getByRole('button', { name: 'Lưu hạn mức' })).toBeDisabled();
  }
  fireEvent.change(input, { target: { value: '50' } });
  expect(screen.getByRole('button', { name: 'Lưu hạn mức' })).toBeEnabled();
  expect(api.save).not.toHaveBeenCalled();
});

it('shows unavailable capacity and missing department usage as unknown while preserving safe reductions', async () => {
  quota.departmentsStorageUsedBytes = null;
  api.available.mockRejectedValue(new Error('unavailable'));
  mount(); fireEvent.click(screen.getByRole('tab', { name: 'Quản lý quota' }));
  await screen.findByRole('alert');
  expect(metric('Tổng hạn mức tối đa từ kho đã chọn')).toHaveTextContent('—');
  expect(metric('Dữ liệu phòng ban')).toHaveTextContent('—');
  expect(metric('Chưa dùng trong phòng ban')).toHaveTextContent('—');
  fireEvent.change(screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/), { target: { value: '61' } });
  expect(screen.getByRole('button', { name: 'Lưu hạn mức' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/), { target: { value: '50' } });
  expect(screen.getByRole('button', { name: 'Lưu hạn mức' })).toBeEnabled();
});

it('does not let GB display rounding authorize even a one-byte over-allocation', async () => {
  mount(); await openQuota();
  expect(metric('Tổng hạn mức tối đa từ kho đã chọn')).toHaveTextContent('115 GB');
  fireEvent.change(screen.getByLabelText(/Hạn mức Tenant trên kho đã chọn/), { target: { value: String(75 + 1 / GB) } });
  expect(screen.getByRole('button', { name: 'Lưu hạn mức' })).toBeDisabled();
  expect(api.save).not.toHaveBeenCalled();
});

it('formats every capacity in rounded GB and keeps malformed values unknown', () => {
  expect(formatQuotaGB(GB)).toBe('1 GB');
  expect(formatQuotaGB(GB + 1)).toBe('1 GB');
  expect(formatQuotaGB(GB / 4)).toBe('0,25 GB');
  expect(formatQuotaGB(1024)).toBe('0 GB');
  expect(formatQuotaGB(0)).toBe('0 GB');
  expect(formatQuotaGB(Number.NaN)).toBe('—');
  expect(formatQuotaGB(-1)).toBe('—');
  expect(formatQuotaGB(Number.MAX_SAFE_INTEGER + 1)).toBe('—');
});
