import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConnectProviderModal } from '@/features/system-admin/components/ConnectProviderModal';

vi.mock('@/features/system-admin/api/systemAdminCommands', () => ({
  testStorageProviderConnectionApi: vi.fn(),
  connectStorageProviderApi: vi.fn(),
  exchangeOneDriveCodeApi: vi.fn(),
  getGoogleDriveOAuthConfigApi: vi.fn().mockResolvedValue({ configured: true, clientId: 'google-client-123' }),
  exchangeGoogleDriveCodeApi: vi.fn(),
}));

import {
  exchangeGoogleDriveCodeApi,
  getGoogleDriveOAuthConfigApi,
} from '@/features/system-admin/api/systemAdminCommands';

describe('ConnectProviderModal - reset state khi đóng/mở lại', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGoogleDriveOAuthConfigApi).mockResolvedValue({
      configured: true,
      clientId: 'google-client-123',
    });
  });

  it('xóa banner kết nối thành công và cấu hình cũ của Google Drive khi tắt đi mở lại', async () => {
    vi.mocked(exchangeGoogleDriveCodeApi).mockResolvedValue({
      success: true,
      accountEmail: 'huynthe180817@fpt.edu.vn',
      totalCapacityBytes: 100 * 1024 ** 3,
      usedCapacityBytes: 20 * 1024 ** 3,
      availableCapacityBytes: 80 * 1024 ** 3,
      latencyMs: 120,
    });

    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { rerender } = render(
      <ConnectProviderModal isOpen={true} onClose={onClose} onSuccess={onSuccess} />,
    );

    const nameInput = screen.getByPlaceholderText('VD: Google Drive - Pool Khoa CNTT') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Google Drive Custom' } });

    fireEvent(
      window,
      new MessageEvent('message', {
        data: { type: 'GOOGLE_DRIVE_AUTH_CODE', code: 'auth-code-1' },
      }),
    );

    expect(
      await screen.findByText(/Đăng nhập Google \(huynthe180817@fpt\.edu\.vn\) thành công!/),
    ).toBeInTheDocument();

    // Đóng modal rồi mở lại
    rerender(<ConnectProviderModal isOpen={false} onClose={onClose} onSuccess={onSuccess} />);
    rerender(<ConnectProviderModal isOpen={true} onClose={onClose} onSuccess={onSuccess} />);

    await waitFor(() => {
      expect(getGoogleDriveOAuthConfigApi).toHaveBeenCalledTimes(2);
    });

    expect(
      screen.queryByText(/Đăng nhập Google \(huynthe180817@fpt\.edu\.vn\) thành công!/),
    ).not.toBeInTheDocument();
    expect(
      (screen.getByPlaceholderText('VD: Google Drive - Pool Khoa CNTT') as HTMLInputElement).value,
    ).toBe('Google Drive Primary');
  });

  it('reset chế độ nhập JSON và tab provider khi đóng/mở lại modal', async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const { rerender } = render(
      <ConnectProviderModal isOpen={true} onClose={onClose} onSuccess={onSuccess} />,
    );

    fireEvent.click(screen.getByText('Dán JSON thủ công'));
    const textarea = screen.getByPlaceholderText('Dán nội dung file credentials.json hoặc OAuth2 JSON tại đây...') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{"type":"service_account"}' } });
    expect(textarea.value).toBe('{"type":"service_account"}');

    // Chuyển sang Amazon S3 rồi đóng/mở lại
    fireEvent.click(screen.getByText('Amazon S3'));
    expect(screen.getByLabelText('Endpoint')).toBeInTheDocument();

    rerender(<ConnectProviderModal isOpen={false} onClose={onClose} onSuccess={onSuccess} />);
    rerender(<ConnectProviderModal isOpen={true} onClose={onClose} onSuccess={onSuccess} />);

    await waitFor(() => {
      expect(getGoogleDriveOAuthConfigApi).toHaveBeenCalledTimes(2);
    });

    // Quay lại mặc định Google Drive OAuth2 và không còn giữ JSON cũ
    expect(screen.queryByLabelText('Endpoint')).not.toBeInTheDocument();
    expect(screen.getByText('Kết nối nhanh với tài khoản Google')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Dán JSON thủ công'));
    expect(
      (screen.getByPlaceholderText('Dán nội dung file credentials.json hoặc OAuth2 JSON tại đây...') as HTMLTextAreaElement).value,
    ).toBe('');
  });
});
