import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SetupDepartmentView } from '@/features/department-admin/views/SetupDepartmentView';

const setup = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@/features/department-admin/context/DepartmentContext', () => ({
  useDepartment: () => ({ setupDepartment: setup, isMutating: false }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ updateUser: vi.fn() }) }));
vi.mock('@/features/department-admin/api', () => ({ departmentApi: {
  getSetupInfo: vi.fn().mockResolvedValue({ assignedQuotaBytes: 10 * 1024 ** 3, hasDepartment: false }),
} }));

describe('department setup without description', () => {
  it('creates a department using name, code and quota without a description control or payload', async () => {
    render(<SetupDepartmentView />);
    expect(screen.queryByText(/Mô tả nhiệm vụ phòng ban/)).not.toBeInTheDocument();
    expect(document.querySelector('textarea')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/VD: Phòng Công nghệ Thông tin/), { target: { value: 'Phòng IT' } });
    fireEvent.change(screen.getByPlaceholderText(/VD: DEPT_IT/), { target: { value: 'IT' } });
    fireEvent.click(screen.getByRole('button', { name: /Hoàn tất & Kích hoạt/ }));
    await waitFor(() => expect(setup).toHaveBeenCalledWith({
      name: 'Phòng IT', code: 'IT', adminPersonalQuotaBytes: 2 * 1024 ** 3, adminPersonalQuotaGB: 2,
    }));
  });
});
