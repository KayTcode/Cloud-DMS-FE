import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OffboardEmployeeModal } from '@/features/department-admin/components/OffboardEmployeeModal';
import { departmentApi } from '@/features/department-admin/api';
import type { DepartmentInfo, DepartmentMember } from '@/features/department-admin/types';

vi.mock('@/features/department-admin/api', () => ({ departmentApi: { offboardEmployee: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'lead' } }) }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Offboarding quota accounting display', () => {
  it('shows reusable quota separately from retained quota and the old personal grant', async () => {
    const gb = 1024 ** 3;
    vi.mocked(departmentApi.offboardEmployee).mockResolvedValue({ returnedQuotaBytes: 8 * gb,
      retainedQuotaBytes: 2 * gb, reclaimedQuotaBytes: 10 * gb, offboardedAt: new Date().toISOString(),
      transferredFilesCount: 1, transferredFoldersCount: 1, abortedUploadSessionsCount: 1 } as any);
    const employee = { id: 'employee', name: 'Employee', allocatedQuotaGB: 10, usedSpaceGB: 2,
      status: 'active', email: 'employee@test.example' } as DepartmentMember;
    render(<OffboardEmployeeModal isOpen onClose={vi.fn()} employee={employee}
      department={{ id: 'department', name: 'Department', adminId: 'lead' } as DepartmentInfo}
      departmentMembers={[employee, { ...employee, id: 'peer', name: 'Peer' }]}
      custodianUserId="lead" onSuccess={vi.fn()} />);
    expect(screen.queryByText(/Sẽ hoàn trả 100%/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'peer' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận Vô hiệu hóa/ }));
    expect(await screen.findByText(/Quota có thể cấp lại cho nhân viên:/)).toHaveTextContent('+8.0 GB');
    expect(screen.getByText(/Quota giữ cho dữ liệu bàn giao:/)).toHaveTextContent('2.0 GB');
    expect(screen.queryByText('+10.0 GB')).not.toBeInTheDocument();
  });

  it('allows allocating quota to the newly invited employee within pool + reclaimed employee quota', async () => {
    const gb = 1024 ** 3;
    vi.mocked(departmentApi.offboardEmployee).mockResolvedValue({
      returnedQuotaBytes: 8 * gb,
      retainedQuotaBytes: 2 * gb,
      reclaimedQuotaBytes: 10 * gb,
      allocatedNewEmployeeQuotaBytes: 10 * gb,
      offboardedAt: new Date().toISOString(),
      transferredFilesCount: 0,
      transferredFoldersCount: 0,
      abortedUploadSessionsCount: 0,
      handoverFolderName: 'Handover',
    } as any);

    const employee = {
      id: 'employee',
      name: 'Employee',
      allocatedQuotaGB: 10,
      usedSpaceGB: 2,
      quotaBytes: 10 * gb,
      usedBytes: 2 * gb,
      status: 'active',
      email: 'employee@test.example',
    } as DepartmentMember;

    render(
      <OffboardEmployeeModal
        isOpen
        onClose={vi.fn()}
        employee={employee}
        department={{ id: 'department', name: 'Department', adminId: 'lead' } as DepartmentInfo}
        departmentMembers={[employee]}
        custodianUserId="lead"
        availableQuotaBytes={2 * gb}
        onSuccess={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Mời Nhân sự Mới/ }));
    fireEvent.change(screen.getByPlaceholderText('new_employee@gmail.com'), {
      target: { value: 'new_emp@gmail.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Nguyễn'), { target: { value: 'Trần' } });
    fireEvent.change(screen.getByPlaceholderText('Văn Bình'), { target: { value: 'Minh' } });

    const quotaInput = screen.getByPlaceholderText('0 (Có thể cấp sau)');
    // 2 GB pool + 8 GB reclaimed = 10 GB max; 12 GB should fail client-side validation
    fireEvent.change(quotaInput, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận Vô hiệu hóa/ }));
    expect(await screen.findByText(/vượt quá dung lượng khả dụng của phòng ban sau khi thu hồi/)).toBeInTheDocument();
    expect(departmentApi.offboardEmployee).not.toHaveBeenCalled();

    // 10 GB is within 2 GB + 8 GB = 10 GB
    fireEvent.change(quotaInput, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận Vô hiệu hóa/ }));

    expect(await screen.findByText(/Quota đã cấp cho nhân sự mới:/)).toHaveTextContent('10.0 GB');
    expect(departmentApi.offboardEmployee).toHaveBeenCalledWith(
      'department',
      expect.objectContaining({
        employeeId: 'employee',
        newEmployeeEmail: 'new_emp@gmail.com',
        newEmployeeFirstName: 'Trần',
        newEmployeeLastName: 'Minh',
        newEmployeeStorageQuotaBytes: 10 * gb,
      }),
      expect.any(String)
    );
  });

  it('only displays active employees (excludes department head / admin) in peer handover dropdown', () => {
    const offboarded = {
      id: 'emp-1',
      name: 'Hoàng Thị Em',
      email: 'em@test.example',
      role: 'Nhân viên',
      status: 'active',
    } as DepartmentMember;
    const staffPeer = {
      id: 'emp-2',
      name: 'Nguyễn Văn An',
      email: 'an@test.example',
      role: 'Nhân viên',
      status: 'active',
    } as DepartmentMember;
    const deptHead = {
      id: 'lead',
      name: 'Trần Trưởng Phòng',
      email: 'lead@test.example',
      role: 'Trưởng phòng',
      status: 'active',
    } as DepartmentMember;
    const otherDeptAdmin = {
      id: 'admin-2',
      name: 'Lê Quản Lý',
      email: 'admin2@test.example',
      role: 'DepartmentAdmin',
      status: 'active',
    } as DepartmentMember;

    render(
      <OffboardEmployeeModal
        isOpen
        onClose={vi.fn()}
        employee={offboarded}
        department={{ id: 'department', name: 'Phòng Đào tạo', adminId: 'lead' } as DepartmentInfo}
        departmentMembers={[offboarded, staffPeer, deptHead, otherDeptAdmin]}
        custodianUserId="lead"
        onSuccess={vi.fn()}
      />
    );

    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual([
      '-- Chọn đồng nghiệp tiếp nhận --',
      'Nguyễn Văn An (an@test.example) - Nhân viên',
    ]);
  });
});
