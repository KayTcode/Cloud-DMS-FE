import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SetupDepartmentView } from '@/features/department-admin/views/SetupDepartmentView';

const setup = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const getSetupInfoMock = vi.hoisted(() => vi.fn());

vi.mock('@/features/department-admin/context/DepartmentContext', () => ({
  useDepartment: () => ({ setupDepartment: setup, isMutating: false }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ updateUser: vi.fn() }) }));
vi.mock('@/features/department-admin/api', () => ({
  departmentApi: {
    getSetupInfo: getSetupInfoMock,
  },
}));

describe('SetupDepartmentView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSetupInfoMock.mockResolvedValue({ assignedQuotaBytes: 10 * 1024 ** 3, hasDepartment: false });
  });

  it('creates a department using name, code and quota without a description control or payload', async () => {
    render(<SetupDepartmentView />);
    await screen.findByText('10.0 GB');
    expect(screen.queryByText(/Mô tả nhiệm vụ phòng ban/)).not.toBeInTheDocument();
    expect(document.querySelector('textarea')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/VD: Phòng Công nghệ Thông tin/), { target: { value: 'Phòng IT' } });
    fireEvent.change(screen.getByPlaceholderText(/VD: DEPT_IT/), { target: { value: 'IT' } });
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tất & Kích hoạt/ }));
    await waitFor(() => expect(setup).toHaveBeenCalledWith({
      name: 'Phòng IT', code: 'IT', adminPersonalQuotaBytes: 2 * 1024 ** 3, adminPersonalQuotaGB: 2,
    }));
  });

  it('shows 0 MB instead of 10.0 GB when getSetupInfo fails because no quota was assigned', async () => {
    getSetupInfoMock.mockRejectedValue(
      new Error('Tài khoản của bạn chưa được cấp hạn mức lưu trữ (Quota). Vui lòng liên hệ Quản trị viên.')
    );

    render(<SetupDepartmentView />);

    await screen.findByText(/chưa được cấp hạn mức lưu trữ/i);
    expect(screen.queryByText(/10\.0 GB/)).not.toBeInTheDocument();
    expect(screen.getAllByText('0 MB').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('button', { name: /Hoàn tất & Kích hoạt/ })).toBeDisabled();
  });

  it('shows 0 MB instead of 10.0 GB when getSetupInfo returns assignedQuotaBytes = 0', async () => {
    getSetupInfoMock.mockResolvedValue({ assignedQuotaBytes: 0, assignedQuotaGB: 0, hasDepartment: false });

    render(<SetupDepartmentView />);

    await screen.findByText(/chưa được cấp hạn mức lưu trữ/i);
    expect(screen.queryByText(/10\.0 GB/)).not.toBeInTheDocument();
    expect(screen.getAllByText('0 MB').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('button', { name: /Hoàn tất & Kích hoạt/ })).toBeDisabled();
  });
});
