import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
vi.mock('@/features/tenants/api/tenantQueries', () => ({ getTenantDepartments: vi.fn() }));
vi.mock('@/features/tenants/api/tenantCommands', () => ({ transferEmployeeDepartment: vi.fn() }));
import { getTenantDepartments } from '@/features/tenants/api/tenantQueries';
import { transferEmployeeDepartment } from '@/features/tenants/api/tenantCommands';
import { TransferEmployeeDepartmentModal } from '@/features/tenants/components/TransferEmployeeDepartmentModal';

it('explains that old files stay in the old department and the new personal quota is zero', async () => {
  vi.mocked(getTenantDepartments).mockResolvedValue([{ id: 'IT', name: 'IT' }, { id: 'Marketing', name: 'Marketing' }] as any);
  const result = { userId: 'employee', fromDepartmentId: 'IT', toDepartmentId: 'Marketing',
    transferredFilesCount: 2, transferredBytes: 1024 ** 3 };
  vi.mocked(transferEmployeeDepartment).mockResolvedValue(result);
  const success = vi.fn();
  render(<TransferEmployeeDepartmentModal tenantId="tenant" userId="employee" userName="Employee"
    currentDepartmentId="IT" onClose={vi.fn()} onSuccess={success} />);
  expect(screen.getByText(/kho trống và hạn mức 0/)).toBeInTheDocument();
  await screen.findByRole('option', { name: 'Marketing' });
  fireEvent.click(screen.getByRole('button', { name: 'Đổi phòng' }));
  await waitFor(() => expect(transferEmployeeDepartment).toHaveBeenCalledWith('tenant', 'employee', 'Marketing'));
  expect(await screen.findByText(/Nhân viên có hạn mức 0 GB tại phòng mới/)).toHaveTextContent('Kho chung của phòng cũ');
  expect(success).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
  expect(success).toHaveBeenCalledWith(result);
});
