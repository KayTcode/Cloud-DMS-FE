import React, { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { StaffManagementView } from '@/features/department-admin/views/StaffManagementView';
import { DepartmentMember, DepartmentInfo } from '@/features/department-admin/types';

vi.mock('@/features/department-admin/context/DepartmentContext', () => ({
  useDepartment: () => ({ departmentId: 'dept-123' }),
}));

vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

const mockPendingItems: Array<{ userId: string; email: string }> = [];

vi.mock('@/features/invitations', () => ({
  PendingInvitationsTable: ({ onItemsLoaded }: { onItemsLoaded?: (items: any[]) => void }) => {
    useEffect(() => {
      onItemsLoaded?.(mockPendingItems);
    }, [onItemsLoaded]);
    return <div data-testid="pending-invitations" />;
  },
  resendToastMessage: vi.fn(),
  cancelToastMessage: vi.fn(),
}));

const mockDepartment: DepartmentInfo = {
  id: 'dept-123',
  name: 'Phòng Kỹ Thuật',
  totalAllocatedGB: 500,
  tenantPoolLimitGB: 1000,
  usedSpaceGB: 150,
  filesStorageGB: 150,
  backupsStorageGB: 0,
  otherStorageGB: 0,
  growthDeltaSinceAprGB: 0,
};

const activeMember: DepartmentMember = {
  id: 'emp-1',
  name: 'Active Employee',
  email: 'active@example.com',
  role: 'Nhân viên',
  subTeam: 'Phòng Kỹ Thuật',
  allocatedQuotaGB: 50,
  usedSpaceGB: 10,
  fileCount: 5,
  lastActive: 'Đang hoạt động',
  status: 'active',
  avatarInitials: 'AE',
  avatarColor: 'bg-blue-600',
};

const pausedMember: DepartmentMember = {
  id: 'emp-2',
  name: 'E2 Nguyen',
  email: 'beob18853@gmail.com',
  role: 'Nhân viên',
  subTeam: 'Phòng Kỹ Thuật',
  allocatedQuotaGB: 0,
  usedSpaceGB: 0,
  fileCount: 1,
  lastActive: 'Chờ kích hoạt',
  status: 'paused',
  avatarInitials: 'EN',
  avatarColor: 'bg-indigo-600',
};

const leadMember: DepartmentMember = {
  id: 'emp-lead',
  name: 'Lead User',
  email: 'lead@example.com',
  role: 'Trưởng phòng',
  subTeam: 'Phòng Kỹ Thuật',
  allocatedQuotaGB: 100,
  usedSpaceGB: 20,
  fileCount: 10,
  lastActive: 'Đang hoạt động',
  status: 'active',
  avatarInitials: 'LU',
  avatarColor: 'bg-emerald-600',
};

describe('StaffManagementView - Offboard action button visibility', () => {
  it('renders offboard button for active employees, but NOT for paused/resigned employees or department lead', () => {
    const handleOffboard = vi.fn();

    render(
      <StaffManagementView
        members={[activeMember, pausedMember, leadMember]}
        department={mockDepartment}
        onEditQuota={vi.fn()}
        onAddMember={vi.fn()}
        onToggleStatus={vi.fn()}
        onOffboardMember={handleOffboard}
        searchFilter=""
        onSearchChange={vi.fn()}
      />
    );

    // Bảng phải hiển thị 3 nhân viên
    expect(screen.getByText('Active Employee')).toBeInTheDocument();
    expect(screen.getByText('E2 Nguyen')).toBeInTheDocument();
    expect(screen.getByText('Lead User')).toBeInTheDocument();

    // Nút "Vô hiệu hóa & Bàn giao tài sản số" chỉ có 1 nút duy nhất (dành cho Active Employee)
    const offboardButtons = screen.getAllByTitle('Vô hiệu hóa & Bàn giao tài sản số');
    expect(offboardButtons).toHaveLength(1);

    // Nút đó thuộc dòng của Active Employee
    const activeRow = screen.getByText('Active Employee').closest('tr');
    expect(activeRow).not.toBeNull();
    expect(activeRow?.querySelector('button[title="Vô hiệu hóa & Bàn giao tài sản số"]')).toBeInTheDocument();

    // Dòng của E2 Nguyen (paused) KHÔNG được có nút offboard
    const pausedRow = screen.getByText('E2 Nguyen').closest('tr');
    expect(pausedRow).not.toBeNull();
    expect(pausedRow?.querySelector('button[title="Vô hiệu hóa & Bàn giao tài sản số"]')).toBeNull();

    // Dòng của Lead User (Trưởng phòng) KHÔNG được có nút offboard
    const leadRow = screen.getByText('Lead User').closest('tr');
    expect(leadRow).not.toBeNull();
    expect(leadRow?.querySelector('button[title="Vô hiệu hóa & Bàn giao tài sản số"]')).toBeNull();
  });

  it('renders "Chờ kích hoạt" and hides toggle/offboard actions for pending employees', () => {
    const pendingMember: DepartmentMember = {
      ...activeMember,
      id: 'emp-pending',
      name: 'Nguyen Huy',
      email: 'huybat2004@gmail.com',
      status: 'pending',
    };

    render(
      <StaffManagementView
        members={[activeMember, pendingMember]}
        department={mockDepartment}
        onEditQuota={vi.fn()}
        onAddMember={vi.fn()}
        onToggleStatus={vi.fn()}
        onOffboardMember={vi.fn()}
        searchFilter=""
        onSearchChange={vi.fn()}
      />
    );

    const pendingRow = screen.getByText('Nguyen Huy').closest('tr');
    expect(pendingRow).not.toBeNull();
    expect(within(pendingRow!).getByText('Chờ kích hoạt')).toBeInTheDocument();
    expect(within(pendingRow!).queryByText('Hoạt động')).toBeNull();
    expect(pendingRow?.querySelector('button[title="Vô hiệu hóa & Bàn giao tài sản số"]')).toBeNull();
    expect(pendingRow?.querySelector('button[title="Tạm dừng đồng bộ"]')).toBeNull();
  });

  it('syncs "Chờ kích hoạt" status from PendingInvitationsTable even if member.status was active', () => {
    mockPendingItems.length = 0;
    mockPendingItems.push({ userId: 'emp-invited', email: 'invited@example.com' });

    const invitedMember: DepartmentMember = {
      ...activeMember,
      id: 'emp-invited',
      name: 'Invited Employee',
      email: 'invited@example.com',
      status: 'active',
    };

    render(
      <StaffManagementView
        members={[activeMember, invitedMember]}
        department={mockDepartment}
        onEditQuota={vi.fn()}
        onAddMember={vi.fn()}
        onToggleStatus={vi.fn()}
        onOffboardMember={vi.fn()}
        searchFilter=""
        onSearchChange={vi.fn()}
      />
    );

    const invitedRow = screen.getByText('Invited Employee').closest('tr');
    expect(invitedRow).not.toBeNull();
    expect(within(invitedRow!).getByText('Chờ kích hoạt')).toBeInTheDocument();
    expect(within(invitedRow!).queryByText('Hoạt động')).toBeNull();

    mockPendingItems.length = 0;
  });

  it('orders active and warning employees before pending and paused employees', () => {
    const pendingMember: DepartmentMember = {
      ...activeMember,
      id: 'emp-pending',
      name: 'Pending Employee',
      email: 'pending@example.com',
      status: 'pending',
    };
    const warningMember: DepartmentMember = {
      ...activeMember,
      id: 'emp-warning',
      name: 'Warning Employee',
      email: 'warning@example.com',
      usedSpaceGB: 46,
      allocatedQuotaGB: 50,
      status: 'warning',
    };

    render(
      <StaffManagementView
        members={[pausedMember, pendingMember, warningMember, activeMember]}
        department={mockDepartment}
        onEditQuota={vi.fn()}
        onAddMember={vi.fn()}
        onToggleStatus={vi.fn()}
        onOffboardMember={vi.fn()}
        searchFilter=""
        onSearchChange={vi.fn()}
      />
    );

    const rows = screen.getAllByRole('row').slice(1);
    const orderedNames = rows.map((row) => within(row).getAllByRole('cell')[1].textContent);

    expect(orderedNames[0]).toContain('Warning Employee');
    expect(orderedNames[1]).toContain('Active Employee');
    expect(orderedNames[2]).toContain('Pending Employee');
    expect(orderedNames[3]).toContain('E2 Nguyen');
  });
});
