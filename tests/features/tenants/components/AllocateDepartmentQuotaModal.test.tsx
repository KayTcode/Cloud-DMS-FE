import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AllocateDepartmentQuotaModal } from '@/features/tenants/components/AllocateDepartmentQuotaModal';
import type { Department } from '@/features/tenants/types';

const mockHandleAdjustByProvider = vi.fn();
const limits = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/features/tenants/api/tenantQueries', () => ({ getDepartmentQuotaAllocationsApi: limits.get }));

const GB = 1024 ** 3;
const MB = 1024 ** 2;

const mockTenant = {
  id: 'tenant-1',
  name: 'Acme',
  status: 'ACTIVE' as const,
  plan: 'ENTERPRISE PLAN' as const,
  contactEmail: 'ta@acme.com',
  createdAt: '2026-01-01',
  licenseUsed: 5,
  licenseLimit: 100,
  departmentsCount: 1,
  diskUsedTB: 0,
  diskAllocatedTB: 0.02,
  filesCount: 0,
  directoriesCount: 0,
  storageQuotaBytes: 20 * GB,
  allocatedToDepartmentsBytes: 300 * MB,
  unallocatedBytes: 20 * GB - 300 * MB,
};

vi.mock('@/features/tenants/context/TenantAdminContext', () => ({
  useTenantAdminContext: () => ({
    tenant: mockTenant,
    handleAdjustDepartmentQuotaByProvider: mockHandleAdjustByProvider,
  }),
}));

describe('AllocateDepartmentQuotaModal', () => {
  const sampleDepartment: Department = {
    id: 'dept-1',
    name: 'Huy123',
    headCount: 2,
    lead: 'Huy Nguyen',
    allocatedStorageGB: 0.29,
    storageQuotaBytes: 300 * MB,
    storageUsedBytes: Math.round(153.6 * MB),
    allocations: [],
  };

  beforeEach(() => {
    mockHandleAdjustByProvider.mockReset().mockResolvedValue(true);
    limits.get.mockReset().mockResolvedValue({
      departmentId: 'dept-1',
      totalGrantedBytes: 300 * MB,
      minimumTotalQuotaBytes: Math.round(153.6 * MB),
      items: [
        {
          storageProviderId: 'prov-3',
          storageProviderName: 'Google Drive Primary 3',
          providerType: 'GoogleDrive',
          grantedBytes: 300 * MB,
          allocatedToChildrenBytes: Math.round(153.6 * MB),
          usedBytes: 0,
          reducibleBytes: 300 * MB - Math.round(153.6 * MB),
          minTargetBytes: Math.round(153.6 * MB),
          maxTargetBytes: 10 * GB,
          tenantFreeBytes: 10 * GB - 300 * MB,
        },
      ],
    });
  });

  it('renders only the by-provider panel without the FIFO tab', async () => {
    render(
      <AllocateDepartmentQuotaModal
        isOpen
        onClose={vi.fn()}
        department={sampleDepartment}
      />
    );

    expect(screen.getByText('Cấp Quota Lưu Trữ Phòng Ban')).toBeInTheDocument();
    expect(screen.getByText('Huy123')).toBeInTheDocument();
    expect(screen.queryByText(/Tổng hạn mức \(FIFO\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Theo nguồn lưu trữ/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Google Drive Primary 3')).toBeInTheDocument();
    });
  });

  it('does not render when closed or department is null', () => {
    const { rerender } = render(
      <AllocateDepartmentQuotaModal
        isOpen={false}
        onClose={vi.fn()}
        department={sampleDepartment}
      />
    );
    expect(screen.queryByText('Cấp Quota Lưu Trữ Phòng Ban')).not.toBeInTheDocument();

    rerender(
      <AllocateDepartmentQuotaModal
        isOpen
        onClose={vi.fn()}
        department={null}
      />
    );
    expect(screen.queryByText('Cấp Quota Lưu Trữ Phòng Ban')).not.toBeInTheDocument();
  });

  it('calls onClose when clicking the close button in header', async () => {
    const onClose = vi.fn();
    render(
      <AllocateDepartmentQuotaModal
        isOpen
        onClose={onClose}
        department={sampleDepartment}
      />
    );

    await waitFor(() => expect(limits.get).toHaveBeenCalled());
    const buttons = screen.getAllByRole('button');
    fireEvent.click(buttons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
