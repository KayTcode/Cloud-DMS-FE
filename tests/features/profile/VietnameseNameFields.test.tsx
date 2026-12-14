import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AddMemberView } from '@/features/department-admin/views/AddMemberView';
import { EditUserModal } from '@/features/system-admin/components/EditUserModal';
import { CreateDepartmentUserView } from '@/features/tenants/views/CreateDepartmentUserView';

// Hàm hoisted: tạo mock trước khi vi.mock resolve module
const api = vi.hoisted(() => ({ createLead: vi.fn(), createEmployee: vi.fn() }));

vi.mock('@/features/tenants/context/TenantAdminContext', () => ({ useTenantAdminContext: () => ({
  tenant: { allocations: [] }, handleCreateDepartmentAdmin: api.createLead,
}) }));

// Mock DepartmentContext cho AddMemberView
vi.mock('@/features/department-admin/context/DepartmentContext', () => ({
  useDepartment: () => ({
    summary: { unallocatedDepartmentQuotaBytes: 20 * 1024 * 1024 * 1024, departmentName: 'Test Dept' },
    createEmployee: api.createEmployee,
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  api.createLead.mockResolvedValue(true);
  api.createEmployee.mockResolvedValue({ activationEmailSent: true });
});

function fillNames() {
  const first = screen.getByText(/^Họ\s*\*?$/).closest('div')!.querySelector('input')!;
  const last = screen.getByText(/^Tên đệm và tên\s*\*?$/).closest('div')!.querySelector('input')!;
  fireEvent.change(first, { target: { value: 'Nguyễn' } });
  fireEvent.change(last, { target: { value: 'Văn An' } });
  return first.closest('form')!;
}

it('sends the displayed family name as firstName and middle/given names as lastName when adding an employee', async () => {
  // AddMemberModal đã bị thay bằng AddMemberView; kiểm tra cùng quy tắc ánh xạ tên Việt
  render(<AddMemberView onBack={vi.fn()} onCreated={vi.fn()} />);
  const form = fillNames();
  fireEvent.change(form.querySelector('input[type="email"]')!, { target: { value: 'an@example.test' } });
  await act(async () => { fireEvent.submit(form); });
  expect(api.createEmployee).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Nguyễn', lastName: 'Văn An' }));
});

it('loads and saves explicit existing account name fields without swapping them', async () => {
  const onUpdate = vi.fn().mockResolvedValue(undefined);
  render(<EditUserModal isOpen onClose={vi.fn()} onUpdate={onUpdate} user={{ id: 'user', firstName: 'Trần',
    lastName: 'Thị Bình', fullName: 'Trần Thị Bình', isActive: true } as any} />);
  expect(screen.getByDisplayValue('Trần')).toBeInTheDocument();
  expect(screen.getByDisplayValue('Thị Bình')).toBeInTheDocument();
  const form = fillNames();
  await act(async () => { fireEvent.submit(form); });
  expect(onUpdate).toHaveBeenCalledWith('user', expect.objectContaining({ firstName: 'Nguyễn', lastName: 'Văn An' }));
});

it('preserves Vietnamese field mapping in the separate department-lead name inputs', async () => {
  render(<CreateDepartmentUserView onBack={vi.fn()} />);
  const form = fillNames();
  fireEvent.change(form.querySelector('input[type="email"]')!, { target: { value: 'an@example.test' } });
  await act(async () => { fireEvent.submit(form); });
  await waitFor(() => expect(api.createLead).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Nguyễn', lastName: 'Văn An' })));
});
