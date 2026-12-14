import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PersonalQuotaNotice } from '@/features/user/components/PersonalQuotaNotice';
const quota = { userId: 'user', fullName: 'User', quotaBytes: 100, usedBytes: 20, availableBytes: 80, usagePercent: 20 };

it('does not invent a zero balance while quota is unknown or available', () => {
  const view = render(<PersonalQuotaNotice quota={null} onRefresh={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
  view.rerender(<PersonalQuotaNotice quota={quota} onRefresh={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
});
it.each([
  [{ ...quota, quotaBytes: 0, usedBytes: 0 }, '0 GB'],
  [{ ...quota, usedBytes: 100 }, 'khả dụng đã hết'],
  [{ ...quota, uploadableBytes: 0 }, 'khả dụng đã hết'],
])('directs the employee to the department admin for %s', (value, text) => {
  render(<PersonalQuotaNotice quota={value} onRefresh={vi.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent(text);
  expect(screen.getByRole('status')).toHaveTextContent('liên hệ Trưởng phòng');
});
it('refreshes the actual balance and clears the warning after a new grant', async () => {
  const refresh = vi.fn().mockResolvedValue(undefined);
  const view = render(<PersonalQuotaNotice quota={{ ...quota, quotaBytes: 0, usedBytes: 0 }} onRefresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cập nhật hạn mức' }));
  expect(refresh).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Cập nhật hạn mức' })).toBeEnabled());
  view.rerender(<PersonalQuotaNotice quota={quota} onRefresh={refresh} />);
  expect(screen.queryByRole('status')).toBeNull();
});
