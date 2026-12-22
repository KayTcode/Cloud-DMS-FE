import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  RetentionSelector,
  RetentionBadge,
  clampRetentionDays,
  getRetentionBadgeInfo,
  NEVER_EXPIRES_DAYS,
  toRetentionFields,
} from '@/components/upload/RetentionSelector';
import { UploadRetentionConfirmModal } from '@/components/upload/UploadRetentionConfirmModal';

describe('RetentionSelector & UploadRetentionConfirmModal', () => {
  it('renders only custom retention and never-expires options without presets, and keeps month unit when parent updates value', () => {
    const Wrapper: React.FC<{ initial?: number | null; onSpy: (v: number) => void }> = ({ initial = null, onSpy }) => {
      const [val, setVal] = React.useState<number | null>(initial);
      return (
        <RetentionSelector
          value={val}
          onChange={(days) => {
            onSpy(days);
            setVal(days);
          }}
        />
      );
    };

    const onSpy = vi.fn();
    render(<Wrapper onSpy={onSpy} />);

    expect(screen.queryByText('7 ngày')).toBeNull();
    expect(screen.queryByText('30 ngày')).toBeNull();
    expect(screen.queryByText('90 ngày (3 tháng)')).toBeNull();
    expect(screen.queryByText('365 ngày (1 năm)')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn thời hạn' }));
    const input = screen.getByLabelText('Nhập thời hạn:') as HTMLInputElement;
    const unitSelect = screen.getByLabelText('Đơn vị thời hạn lưu trữ') as HTMLSelectElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.change(unitSelect, { target: { value: 'months' } });

    expect(unitSelect.value).toBe('months');
    expect(input.value).toBe('1');
    expect(onSpy).toHaveBeenLastCalledWith(expect.any(Number));
    expect(onSpy.mock.calls[onSpy.mock.calls.length - 1][0]).toBeGreaterThanOrEqual(28);
  });

  it('clamps retention days at minimum 1 (no upper bound by default)', () => {
    expect(clampRetentionDays(0)).toBe(1);
    expect(clampRetentionDays(-10)).toBe(1);
    expect(clampRetentionDays(5000)).toBe(5000);
    expect(clampRetentionDays(180)).toBe(180);
    expect(clampRetentionDays(36500)).toBe(36500);
  });

  it('computes retention badge tone for expired, urgent, warning and normal', () => {
    const now = Date.now();
    const expired = getRetentionBadgeInfo(new Date(now - 3600_000).toISOString());
    const urgent = getRetentionBadgeInfo(new Date(now + 2 * 86_400_000).toISOString());
    const warning = getRetentionBadgeInfo(new Date(now + 5 * 86_400_000).toISOString());
    const normal = getRetentionBadgeInfo(new Date(now + 20 * 86_400_000).toISOString());

    expect(expired?.tone).toBe('expired');
    expect(urgent?.tone).toBe('urgent');
    expect(warning?.tone).toBe('warning');
    expect(normal?.tone).toBe('normal');

    const { container } = render(<RetentionBadge expiresAt={new Date(now + 2 * 86_400_000).toISOString()} />);
    expect(container.textContent).toContain('Còn');
  });

  it('confirms upload with user-entered retention days and keep-existing-on-replace option', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <UploadRetentionConfirmModal
        isOpen={true}
        fileCount={2}
        totalBytes={2048}
        fileNames={['a.pdf', 'b.docx']}
        replaceCount={1}
        targetLabel="Kho cá nhân"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Chọn thời hạn' }));
    fireEvent.change(screen.getByLabelText('Nhập thời hạn:'), { target: { value: '7' } });
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận tải lên \(7 ngày\)/i }));

    expect(onConfirm).toHaveBeenCalledWith(7, false);
  });

  it('allows uploading immediately without selecting new retention when keeping existing retention for all replacement files', () => {
    const onConfirm = vi.fn();
    render(
      <UploadRetentionConfirmModal
        isOpen={true}
        fileCount={1}
        totalBytes={649}
        fileNames={['07_release_plan.pdf']}
        replaceCount={1}
        targetLabel="Tài liệu cá nhân"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );

    const disabledBtn = screen.getByRole('button', { name: /Chọn thời hạn để tải lên/i }) as HTMLButtonElement;
    expect(disabledBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole('checkbox'));
    const confirmBtn = screen.getByRole('button', { name: /Xác nhận tải lên \(giữ nguyên hạn cũ\)/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    expect(onConfirm).toHaveBeenCalledWith(undefined, false);
  });

  it('respects custom max retention policy when clamping', () => {
    expect(clampRetentionDays(2000, 1825)).toBe(1825);
    expect(clampRetentionDays(500, 1825)).toBe(500);
  });

  it('offers "Vô thời hạn" and has no default 30-day label', () => {
    const onChange = vi.fn();
    render(<RetentionSelector value={null} onChange={onChange} />);

    expect(screen.queryByText(/Mặc định/)).toBeNull();
    expect(screen.getByText('Vui lòng chọn thời hạn lưu trữ')).toBeTruthy();
    fireEvent.click(screen.getByText('Vô thời hạn'));
    expect(onChange).toHaveBeenCalledWith(NEVER_EXPIRES_DAYS);
  });

  it('maps selection to request fields and shows badge for files without expiry', () => {
    expect(toRetentionFields(NEVER_EXPIRES_DAYS)).toEqual({ neverExpires: true });
    expect(toRetentionFields(90)).toEqual({ retentionDays: 90 });
    expect(toRetentionFields(null)).toEqual({});
    expect(getRetentionBadgeInfo(null)?.label).toBe('Vô thời hạn');
  });

  it('keeps upload confirmation disabled until a retention choice is made', () => {
    const onConfirm = vi.fn();
    render(<UploadRetentionConfirmModal isOpen={true} fileCount={1} onConfirm={onConfirm} onCancel={vi.fn()} />);

    const confirm = screen.getByRole('button', { name: /Chọn thời hạn để tải lên/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByText('Vô thời hạn'));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận tải lên \(vô thời hạn\)/i }));
    expect(onConfirm).toHaveBeenCalledWith(NEVER_EXPIRES_DAYS, false);
  });
});
