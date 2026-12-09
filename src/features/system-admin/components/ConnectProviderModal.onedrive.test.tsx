import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectProviderModal } from './ConnectProviderModal';

vi.mock('../api/systemAdminCommands', () => ({
  testStorageProviderConnectionApi: vi.fn(),
  connectStorageProviderApi: vi.fn(),
  exchangeOneDriveCodeApi: vi.fn(),
  getGoogleDriveOAuthConfigApi: vi.fn().mockResolvedValue({ configured: false }),
  exchangeGoogleDriveCodeApi: vi.fn(),
}));

vi.mock('../utils/oauthPkce', () => ({
  createPkcePair: vi.fn().mockResolvedValue({ verifier: 'fixed-verifier', challenge: 'fixed-challenge' }),
  randomState: vi.fn().mockReturnValue('fixed-state-1234567890123456789012'),
}));

import { exchangeOneDriveCodeApi } from '../api/systemAdminCommands';

function openOneDriveTab() {
  render(<ConnectProviderModal isOpen onClose={vi.fn()} onSuccess={vi.fn()} />);
  fireEvent.click(screen.getByText('Microsoft OneDrive'));
}

function postAuthMessage(data: any) {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

describe('ConnectProviderModal - OneDrive OAuth (state CSRF + PKCE refs)', () => {
  afterEach(() => {
    vi.mocked(exchangeOneDriveCodeApi).mockReset();
    vi.mocked(window.open as any).mockRestore?.();
  });

  it('tu choi va khong goi API khi message thieu state', async () => {
    vi.spyOn(window, 'open').mockReturnValue({} as any);
    openOneDriveTab();
    fireEvent.click(screen.getByText('Đăng nhập Microsoft'));
    await waitFor(() => expect(window.open).toHaveBeenCalled());

    postAuthMessage({ type: 'ONEDRIVE_AUTH_CODE', code: 'abc123' });

    await screen.findByText(/state không khớp/);
    expect(exchangeOneDriveCodeApi).not.toHaveBeenCalled();
  });

  it('tu choi va khong goi API khi state khong khop', async () => {
    vi.spyOn(window, 'open').mockReturnValue({} as any);
    openOneDriveTab();
    fireEvent.click(screen.getByText('Đăng nhập Microsoft'));
    await waitFor(() => expect(window.open).toHaveBeenCalled());

    postAuthMessage({ type: 'ONEDRIVE_AUTH_CODE', code: 'abc123', state: 'gia-mao-state' });

    await screen.findByText(/state không khớp/);
    expect(exchangeOneDriveCodeApi).not.toHaveBeenCalled();
  });

  it('goi API khi state khop, va tu choi message lap lai sau khi da xu ly xong (ref da duoc xoa)', async () => {
    vi.mocked(exchangeOneDriveCodeApi).mockResolvedValue({
      success: true,
      message: 'ok',
      totalCapacityBytes: 0,
      usedCapacityBytes: 0,
      availableCapacityBytes: 0,
      latencyMs: 1,
    });
    vi.spyOn(window, 'open').mockReturnValue({} as any);
    openOneDriveTab();
    fireEvent.click(screen.getByText('Đăng nhập Microsoft'));
    await waitFor(() => expect(window.open).toHaveBeenCalled());

    postAuthMessage({ type: 'ONEDRIVE_AUTH_CODE', code: 'abc123', state: 'fixed-state-1234567890123456789012' });

    await waitFor(() => expect(exchangeOneDriveCodeApi).toHaveBeenCalledTimes(1));
    expect(exchangeOneDriveCodeApi).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'abc123', codeVerifier: 'fixed-verifier' }),
    );

    // Message lap lai (vi du postMessage trung) voi cung state cu: refs da bi xoa -> phai bi tu choi.
    postAuthMessage({ type: 'ONEDRIVE_AUTH_CODE', code: 'abc123', state: 'fixed-state-1234567890123456789012' });
    await screen.findByText(/state không khớp/);
    expect(exchangeOneDriveCodeApi).toHaveBeenCalledTimes(1);
  });
});
