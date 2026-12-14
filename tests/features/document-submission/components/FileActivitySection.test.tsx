import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FileActivitySection } from '@/features/document-submission/components/FileActivitySection';
import { driveApi } from '@/features/drive/api/driveApi';

vi.mock('@/features/drive/api/driveApi', () => ({
  driveApi: { getFileActivity: vi.fn() },
}));

const mock = driveApi.getFileActivity as unknown as ReturnType<typeof vi.fn>;
const at = '2026-12-14T08:00:00Z';

describe('FileActivitySection', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders rows in order with labels and version', async () => {
    mock.mockResolvedValue({
      items: [
        { occurredAt: at, actorName: 'Nguyễn A', action: 'Downloaded', version: null },
        { occurredAt: at, actorName: 'Trần B', action: 'VersionUploaded', version: 2 },
      ],
      hasNextPage: false,
    });
    render(<FileActivitySection fileId="f1" />);
    const rows = await screen.findAllByRole('listitem');
    expect(rows[0].textContent).toContain('Nguyễn A tải xuống');
    expect(rows[1].textContent).toContain('Trần B tải lên phiên bản mới (v2)');
    expect(mock).toHaveBeenCalledWith('f1', 1);
  });

  it('shows empty state', async () => {
    mock.mockResolvedValue({ items: [], hasNextPage: false });
    render(<FileActivitySection fileId="f1" />);
    expect(await screen.findByText('Chưa có hoạt động.')).toBeTruthy();
  });

  it('shows error without throwing', async () => {
    mock.mockRejectedValue(new Error('boom'));
    render(<FileActivitySection fileId="f1" />);
    expect(await screen.findByText('Không thể tải hoạt động.')).toBeTruthy();
  });

  it('falls back for unknown action', async () => {
    mock.mockResolvedValue({
      items: [{ occurredAt: at, actorName: 'C', action: 'Weird', version: null }],
      hasNextPage: false,
    });
    render(<FileActivitySection fileId="f1" />);
    expect(await screen.findByText(/thực hiện thao tác/)).toBeTruthy();
  });

  it('resets rows and page when fileId changes', async () => {
    mock
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'A1', action: 'Uploaded', version: null }],
        hasNextPage: true,
      })
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'A2', action: 'Renamed', version: null }],
        hasNextPage: true,
      })
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'B1', action: 'Shared', version: null }],
        hasNextPage: false,
      });
    const { rerender } = render(<FileActivitySection fileId="A" />);
    fireEvent.click(await screen.findByText('Xem thêm'));
    await screen.findByText(/A2/);
    rerender(<FileActivitySection fileId="B" />);
    await screen.findByText(/B1/);
    expect(screen.queryByText(/A1/)).toBeNull();
    expect(screen.queryByText(/A2/)).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(mock).toHaveBeenLastCalledWith('B', 1);
  });

  it('Xem thêm loads page 2 and appends', async () => {
    mock
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'A', action: 'Uploaded', version: null }],
        hasNextPage: true,
      })
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'B', action: 'Renamed', version: null }],
        hasNextPage: false,
      });
    render(<FileActivitySection fileId="f1" />);
    fireEvent.click(await screen.findByText('Xem thêm'));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(mock).toHaveBeenLastCalledWith('f1', 2);
    expect(screen.queryByText('Xem thêm')).toBeNull();
  });

  it('retry after a failed page 2 re-requests page 2, not page 3', async () => {
    mock
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'A', action: 'Uploaded', version: null }],
        hasNextPage: true,
      })
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({
        items: [{ occurredAt: at, actorName: 'B', action: 'Renamed', version: null }],
        hasNextPage: false,
      });
    render(<FileActivitySection fileId="f1" />);
    fireEvent.click(await screen.findByText('Xem thêm'));
    await screen.findByText('Không thể tải hoạt động.');
    fireEvent.click(await screen.findByText('Xem thêm'));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(mock.mock.calls.filter((c) => c[1] === 2)).toHaveLength(2);
    expect(mock.mock.calls.some((c) => c[1] === 3)).toBe(false);
  });
});
