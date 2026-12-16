import React, { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SystemAdminPortal } from '@/features/system-admin/SystemAdminPortal';
import { Sidebar } from '@/layouts/Sidebar';
import type { NavItem } from '@/features/tenants/types';

const mocks = vi.hoisted(() => ({ post: vi.fn(), logout: vi.fn(), role: 'SystemAdmin', context: null as any }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin', fullName: 'Admin', role: mocks.role }, logout: mocks.logout }) }));
vi.mock('@/context/AppContext', () => ({ useAppContext: () => mocks.context }));
vi.mock('@/api/axiosClient', () => ({ default: { post: mocks.post } }));
vi.mock('@/features/system-admin/views', () => ({ DashboardView: () => null, TenantManagementView: () => null,
  StorageProvidersView: () => null, AuditLogsView: () => null, AdminHubView: () => null,
  QuotaRequestsView: () => null, CreateTenantView: () => null }));
vi.mock('@/features/system-admin/components', () => ({ TenantDetailsModal: () => null }));
vi.mock('@/features/system-admin/api/systemAdminQueries', () => ({ getSystemTenantsApi: vi.fn(), getSystemTenantsListApi: vi.fn(),
  getSystemActivitiesApi: vi.fn(), getStorageProvidersApi: vi.fn(), getAuditLogsApi: vi.fn() }));
vi.mock('@/features/system-admin/api/systemAdminCommands', () => ({ createSystemTenantApi: vi.fn(), toggleTenantStatusApi: vi.fn(), changeTenantPlanApi: vi.fn() }));

function Harness() {
  const [activeNav, setActiveNav] = useState<NavItem>('hub');
  mocks.context = { activeNav, setActiveNav, searchQuery: '', addToast: vi.fn() };
  return <><Sidebar activeNav={activeNav} onSelectNav={setActiveNav} /><SystemAdminPortal /></>;
}
beforeEach(() => { vi.resetAllMocks(); mocks.role = 'SystemAdmin'; mocks.post.mockResolvedValue(undefined); mocks.logout.mockResolvedValue(undefined); });
function open() {
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
  expect(screen.getByRole('heading', { name: 'Đổi mật khẩu' })).toBeVisible();
}
function fill(confirmation = 'NewPassword123!') {
  fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), { target: { value: 'CurrentPassword123!' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu mới'), { target: { value: 'NewPassword123!' } });
  fireEvent.change(screen.getByLabelText('Xác nhận mật khẩu mới'), { target: { value: confirmation } });
  fireEvent.submit(screen.getByLabelText('Mật khẩu hiện tại').closest('form')!);
}

it('opens the shared form from System Admin navigation and changes only the signed-in password', async () => {
  open();
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveAttribute('type', 'password');
  expect(screen.getByLabelText('Mật khẩu mới')).toHaveAttribute('autocomplete', 'new-password');
  fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu hiện tại' }));
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveAttribute('type', 'text');
  fill();
  await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
  expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/me/password', {
    currentPassword: 'CurrentPassword123!', newPassword: 'NewPassword123!',
  });
  expect(screen.getByLabelText('Mật khẩu hiện tại')).toHaveValue('');
  expect(screen.getByLabelText('Mật khẩu mới')).toHaveValue('');
});

it('keeps the existing confirmation validation before sending a password request', () => {
  open(); fill('different');
  expect(screen.getByRole('alert')).toHaveTextContent('Xác nhận mật khẩu mới không khớp.');
  expect(mocks.post).not.toHaveBeenCalled(); expect(mocks.logout).not.toHaveBeenCalled();
});

it('reports incorrect current passwords and keeps the session available for correction', async () => {
  mocks.post.mockRejectedValue(new Error('password_mismatch')); open(); fill();
  expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu hiện tại không đúng.');
  expect(mocks.logout).not.toHaveBeenCalled();
});

it.each(['TenantAdmin', 'DepartmentAdmin', 'Employee'])('does not add the System Admin menu item for %s', role => {
  mocks.role = role;
  render(<Sidebar activeNav="hub" onSelectNav={vi.fn()} />);
  expect(screen.queryByRole('button', { name: 'Đổi mật khẩu' })).toBeNull();
});
