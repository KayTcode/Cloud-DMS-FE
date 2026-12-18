import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TenantManagementView } from '@/features/system-admin/views/TenantManagementView';
import { SystemAdminPortal } from '@/features/system-admin/SystemAdminPortal';
import { getSystemTenantsApi, getStorageProvidersApi, getSystemActivitiesApi, getAuditLogsApi } from '@/features/system-admin/api/systemAdminQueries';
import { invitationsApi } from '@/features/invitations/api/invitationsApi';
import type { SystemTenant } from '@/features/system-admin/types';

vi.mock('@/context/AppContext', () => ({
  useAppContext: () => ({
    activeNav: 'tenants',
    setActiveNav: vi.fn(),
    searchQuery: '',
    addToast: vi.fn(),
    toasts: [],
    handleDismissToast: vi.fn(),
  }),
}));

vi.mock('@/features/quota', () => ({
  quotaApi: { retryFolderProvisioning: vi.fn() },
}));

vi.mock('@/features/system-admin/api/systemAdminCommands', () => ({
  createSystemTenantApi: vi.fn(),
  toggleTenantStatusApi: vi.fn(),
  changeTenantPlanApi: vi.fn(),
  resendVacantTenantAdminInvitationApi: vi.fn(),
  cancelVacantTenantAdminInvitationApi: vi.fn(),
}));

vi.mock('@/features/system-admin/api/systemAdminQueries', () => ({
  getSystemTenantsApi: vi.fn(),
  getAdminUsersApi: vi.fn().mockResolvedValue({ totalCount: 0 }),
  getStorageProvidersApi: vi.fn().mockResolvedValue([]),
  getSystemActivitiesApi: vi.fn().mockResolvedValue([]),
  getAuditLogsApi: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/features/invitations/api/invitationsApi', () => ({
  invitationsApi: {
    getPending: vi.fn().mockResolvedValue({
      items: [],
      pageNumber: 1,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false,
    }),
    resend: vi.fn(),
    cancel: vi.fn(),
  },
}));

const makeTenant = (id: string, name: string, email: string): SystemTenant => ({
  id,
  name,
  tenantCode: id.toUpperCase(),
  plan: 'Enterprise',
  usersAssigned: 5,
  storageUsed: '0 B',
  storageAllocated: '10 GB',
  storageDisplay: '0 B / 10 GB',
  createdDate: '16/12/2026',
  status: 'Active',
  adminEmail: email,
  adminFullName: `Admin ${name}`,
});

describe('TenantManagementView server-side search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getStorageProvidersApi).mockResolvedValue([]);
    vi.mocked(getSystemActivitiesApi).mockResolvedValue([]);
    vi.mocked(getAuditLogsApi).mockResolvedValue([]);
    vi.mocked(invitationsApi.getPending).mockResolvedValue({
      items: [],
      pageNumber: 1,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps empty state when tenants=[] in server search mode without triggering fallback fetch', () => {
    render(
      <TenantManagementView
        tenants={[]}
        totalCount={0}
        currentPage={1}
        totalPages={1}
        searchQuery="khong-ton-tai"
        onSearchChange={vi.fn()}
        onPageChange={vi.fn()}
        onOpenCreateModal={vi.fn()}
      />
    );

    expect(screen.getByText('Không tìm thấy tổ chức nào')).toBeInTheDocument();
    expect(getSystemTenantsApi).not.toHaveBeenCalled();
  });

  it('does not re-filter server-returned rows on the client when onSearchChange is provided', () => {
    render(
      <TenantManagementView
        tenants={[makeTenant('t-desc', 'Công ty Kết quả DB', 'db@acme.vn')]}
        totalCount={15}
        currentPage={1}
        totalPages={2}
        searchQuery="tu-khoa-trong-description"
        onSearchChange={vi.fn()}
        onPageChange={vi.fn()}
        onOpenCreateModal={vi.fn()}
      />
    );

    expect(screen.getByText('Công ty Kết quả DB')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
  });

  it('renders "Chờ kích hoạt" directly from API hasPendingInvitation without depending on PendingInvitationsTable, and "Tạm dừng" for suspended tenants', () => {
    render(
      <TenantManagementView
        tenants={[
          { ...makeTenant('t-pend', 'Công ty Chờ', 'pend@acme.vn'), hasPendingInvitation: true },
          { ...makeTenant('t-susp', 'Công ty Tạm Dừng', 'susp@acme.vn'), status: 'Suspended', hasPendingInvitation: false },
        ]}
        totalCount={2}
        currentPage={1}
        totalPages={1}
        searchQuery=""
        onSearchChange={vi.fn()}
        onPageChange={vi.fn()}
        onOpenCreateModal={vi.fn()}
      />
    );

    expect(screen.getByText('Chờ kích hoạt')).toBeInTheDocument();
    expect(screen.getByText('Tạm dừng')).toBeInTheDocument();
  });

  it('debounces search input in SystemAdminPortal and calls GetTenants API with searchTerm', async () => {
    const user = userEvent.setup();
    vi.mocked(getSystemTenantsApi).mockImplementation(async (query) => {
      if (query?.searchTerm === 'An') {
        return {
          items: [makeTenant('t-an', 'Công ty An Phú', 'an@phu.vn')],
          pageNumber: 1,
          totalPages: 1,
          totalCount: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        };
      }
      return {
        items: [makeTenant('t-1', 'Công ty Một', 'one@acme.vn')],
        pageNumber: 1,
        totalPages: 2,
        totalCount: 12,
        hasPreviousPage: false,
        hasNextPage: true,
      };
    });

    render(<SystemAdminPortal />);

    expect(await screen.findByText('Công ty Một')).toBeInTheDocument();
    expect(getSystemTenantsApi).toHaveBeenCalledTimes(1);

    const searchInput = screen.getByPlaceholderText('Tìm theo tên tổ chức, quản trị viên, email...');
    await user.type(searchInput, 'An');

    await waitFor(
      () => {
        expect(getSystemTenantsApi).toHaveBeenLastCalledWith(
          { pageNumber: 1, pageSize: 10, searchTerm: 'An' },
          false
        );
      },
      { timeout: 1500 }
    );
    expect(await screen.findByText('Công ty An Phú')).toBeInTheDocument();

    await user.clear(searchInput);

    await waitFor(
      () => {
        expect(getSystemTenantsApi).toHaveBeenLastCalledWith(
          { pageNumber: 1, pageSize: 10, searchTerm: '' },
          false
        );
      },
      { timeout: 1500 }
    );
    expect(await screen.findByText('Công ty Một')).toBeInTheDocument();
  });
});
