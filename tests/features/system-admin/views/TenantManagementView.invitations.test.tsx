import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TenantManagementView } from '@/features/system-admin/views/TenantManagementView';
import { invitationsApi } from '@/features/invitations/api/invitationsApi';
import {
  resendVacantTenantAdminInvitationApi,
  cancelVacantTenantAdminInvitationApi,
} from '@/features/system-admin/api/systemAdminCommands';
import { getSystemTenantsApi } from '@/features/system-admin/api/systemAdminQueries';
import type { SystemTenant } from '@/features/system-admin/types';
import type { PendingInvitationDto } from '@/features/invitations';

const addToast = vi.fn();

vi.mock('@/context/AppContext', () => ({
  useAppContext: () => ({ addToast, toasts: [], handleDismissToast: vi.fn() }),
}));

vi.mock('@/features/quota', () => ({
  quotaApi: { retryFolderProvisioning: vi.fn() },
}));

vi.mock('@/features/system-admin/api/systemAdminCommands', () => ({
  resendVacantTenantAdminInvitationApi: vi.fn(),
  cancelVacantTenantAdminInvitationApi: vi.fn(),
}));

vi.mock('@/features/system-admin/api/systemAdminQueries', () => ({
  getSystemTenantsApi: vi.fn().mockResolvedValue({
    items: [],
    pageNumber: 1,
    totalPages: 1,
    totalCount: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  } as never),
}));

vi.mock('@/features/invitations/api/invitationsApi', () => ({
  invitationsApi: { getPending: vi.fn(), resend: vi.fn(), cancel: vi.fn() },
}));

const pendingTenant: SystemTenant = {
  id: 't1',
  name: 'Công ty A',
  tenantCode: 'CTA',
  plan: 'Enterprise',
  usersAssigned: 1,
  storageUsed: '0 B',
  storageAllocated: '10 GB',
  storageDisplay: '0 B / 10 GB',
  createdDate: '2026-11-01',
  status: 'Active',
  adminEmail: 'admin@congty-a.vn',
  adminFullName: 'Admin A',
  hasPendingInvitation: true,
};

const invitation = (over: Partial<PendingInvitationDto> = {}): PendingInvitationDto => ({
  userId: 'u1',
  fullName: 'Admin A',
  email: 'admin@congty-a.vn',
  roleName: 'TenantAdmin',
  tenantId: 't1',
  tenantName: 'Công ty A',
  departmentId: null,
  departmentName: null,
  createdAt: '2026-11-01T00:00:00Z',
  lastInvitationSentAt: null,
  tokenExpiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
  isExpired: false,
  ...over,
});

const page = (items: PendingInvitationDto[]) => ({
  items,
  pageNumber: 1,
  totalPages: 1,
  totalCount: items.length,
  hasPreviousPage: false,
  hasNextPage: false,
});

const renderView = (onRefreshUsers = vi.fn()) => {
  render(
    <TenantManagementView
      tenants={[pendingTenant]}
      totalCount={1}
      currentPage={1}
      totalPages={1}
      searchQuery=""
      onPageChange={vi.fn()}
      onOpenCreateModal={vi.fn()}
      onRefreshUsers={onRefreshUsers}
    />,
  );
  return { onRefreshUsers };
};

describe('TenantManagementView: legacy and new invitation UIs stay in sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSystemTenantsApi).mockResolvedValue({
      items: [],
      pageNumber: 1,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false,
    } as never);
    vi.mocked(invitationsApi.getPending).mockResolvedValue(page([invitation()]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays "Chi tiết & Quota" instead of resend/cancel buttons on the main table for pending invitations, while PendingInvitationsTable handles resend', async () => {
    vi.mocked(invitationsApi.resend).mockResolvedValue({
      targetUserId: 'u1',
      email: 'admin@congty-a.vn',
      expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
      message: 'Đã gửi lại.',
    } as never);
    const user = userEvent.setup();
    renderView();
    await waitFor(() => {
      const emailCells = screen.getAllByText('admin@congty-a.vn');
      expect(emailCells.length).toBeGreaterThanOrEqual(2);
    });
    const mainTableRow = screen.getAllByText('admin@congty-a.vn')[0].closest('tr')!;
    expect(within(mainTableRow).getByText('Chi tiết & Quota')).toBeInTheDocument();
    expect(within(mainTableRow).queryByTitle('Gửi lại thư mời kích hoạt qua Email')).not.toBeInTheDocument();
    expect(within(mainTableRow).queryByLabelText('Hủy lời mời (admin)')).not.toBeInTheDocument();
    expect(invitationsApi.getPending).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Gửi lại' }));

    await waitFor(() => expect(invitationsApi.resend).toHaveBeenCalledWith('u1'));
    await waitFor(() => expect(invitationsApi.getPending.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('cancels a pending TenantAdmin invitation from PendingInvitationsTable and refreshes the main table', async () => {
    vi.mocked(invitationsApi.cancel).mockResolvedValue({
      targetUserId: 'u1',
      email: 'admin@congty-a.vn',
      cleanupAction: 'HARD_DELETED',
      message: 'Đã hủy lời mời.',
    });
    const user = userEvent.setup();
    const { onRefreshUsers } = renderView();
    expect(await screen.findByText('admin@congty-a.vn')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Hủy lời mời' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    await waitFor(() => {
      expect(invitationsApi.cancel).toHaveBeenCalledWith('u1');
      expect(onRefreshUsers).toHaveBeenCalled();
    });
  });

  it('refreshes the legacy list after the new table cancels an employee invitation', async () => {
    vi.mocked(invitationsApi.getPending).mockResolvedValue(
      page([invitation({ roleName: 'Employee', email: 'emp@congty-a.vn' })]),
    );
    vi.mocked(invitationsApi.cancel).mockResolvedValue({
      targetUserId: 'u1',
      email: 'emp@congty-a.vn',
      cleanupAction: 'HARD_DELETED',
      message: 'Đã hủy lời mời.',
    });
    const user = userEvent.setup();
    const { onRefreshUsers } = renderView();
    await user.click(await screen.findByRole('button', { name: 'Hủy lời mời' }));
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    await waitFor(() => expect(onRefreshUsers).toHaveBeenCalled());
    expect(addToast).toHaveBeenCalledWith('success', expect.stringContaining('xóa hoàn toàn'));
  });

  it('opens the ReplacePendingTenantAdminModal directly when clicking Thay thế on a ReplaceRequired TenantAdmin', async () => {
    vi.mocked(invitationsApi.getPending).mockResolvedValue(
      page([invitation({ roleName: 'TenantAdmin', email: 'admin@congty-a.vn', cancelMode: 'ReplaceRequired' })]),
    );
    const user = userEvent.setup();
    renderView();
    await user.click(await screen.findByRole('button', { name: 'Thay thế' }));

    expect(
      await screen.findByText(/Thay thế Quản trị viên đang chờ kích hoạt/i),
    ).toBeInTheDocument();
    expect(invitationsApi.cancel).not.toHaveBeenCalled();
  });

  it('displays "Chờ kích hoạt" badge from API hasPendingInvitation and "Chi tiết & Quota" action even when isActive is true', async () => {
    const activeTenantWithPendingInvite: SystemTenant = {
      id: 't-huy',
      name: 'HUY_T',
      tenantCode: 'HUYT',
      plan: 'Enterprise',
      usersAssigned: 1,
      storageUsed: '0 B',
      storageAllocated: '10 GB',
      storageDisplay: '0 B / 10 GB',
      createdDate: '2026-11-24',
      status: 'Active', // Backend default isActive = true before activation
      adminEmail: 'huynthe180817@fpt.edu.vn',
      adminFullName: 'huy nguyen',
      hasPendingInvitation: true,
    };

    const pendingInviteForHuy = invitation({
      userId: 'user-huy-1',
      email: 'huynthe180817@fpt.edu.vn',
      fullName: 'huy nguyen',
      roleName: 'TenantAdmin',
      tenantId: 't-huy',
      tenantName: 'HUY_T',
    });

    vi.mocked(invitationsApi.getPending).mockResolvedValue(page([pendingInviteForHuy]));

    render(
      <TenantManagementView
        tenants={[activeTenantWithPendingInvite]}
        totalCount={1}
        currentPage={1}
        totalPages={1}
        searchQuery=""
        onPageChange={vi.fn()}
        onOpenCreateModal={vi.fn()}
      />
    );

    await waitFor(() => {
      const emailCells = screen.getAllByText('huynthe180817@fpt.edu.vn');
      expect(emailCells.length).toBeGreaterThanOrEqual(2);
      const mainTableRow = emailCells[0].closest('tr')!;
      expect(within(mainTableRow).getByText('Chờ kích hoạt')).toBeInTheDocument();
      expect(within(mainTableRow).queryByText('Đang hoạt động')).not.toBeInTheDocument();
      expect(within(mainTableRow).getByText('Chi tiết & Quota')).toBeInTheDocument();
      expect(within(mainTableRow).queryByTitle('Miễn nhiệm / Chuyển giao Quản trị viên (Bắt buộc người kế nhiệm)')).not.toBeInTheDocument();
    });
  });
});
