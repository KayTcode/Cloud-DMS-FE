import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DriveNewMenu } from './components/DriveNewMenu';
import { useDriveBatchUpload } from './hooks/useDriveBatchUpload';

const mockUploadFiles = vi.fn();
const mockRegisterRegularUpload = vi.fn();
const mockEnqueueLarge = vi.fn();

vi.mock('@/features/user/api/driveApi', () => ({
  driveApi: {
    uploadFiles: (...args: any[]) => mockUploadFiles(...args),
    createFolder: vi.fn().mockResolvedValue({ id: 'folder-1' }),
  },
}));

vi.mock('@/services/upload/large/UploadManagerContext', () => ({
  useUploadManager: () => ({
    tasks: [],
    enqueueLarge: (...args: any[]) => mockEnqueueLarge(...args),
    registerRegularUpload: (...args: any[]) => mockRegisterRegularUpload(...args),
    reportPendingCount: vi.fn(),
  }),
}));

describe('DriveNewMenu', () => {
  it('renders all upload actions and triggers callbacks cleanly', () => {
    const onCreateFolder = vi.fn();
    const onOpenSubmission = vi.fn();
    const onSelectFiles = vi.fn();
    const onSelectFolder = vi.fn();

    render(
      <DriveNewMenu
        onCreateFolder={onCreateFolder}
        onOpenSubmission={onOpenSubmission}
        onSelectFiles={onSelectFiles}
        onSelectFolder={onSelectFolder}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /mới/i }));
    expect(screen.getByText('Thư mục mới')).toBeInTheDocument();
    expect(screen.getByText('Nộp tài liệu mới')).toBeInTheDocument();
    expect(screen.getByText('Tải tệp lên')).toBeInTheDocument();
    expect(screen.getByText('Tải thư mục lên')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Tải tệp lên'));
    expect(onSelectFiles).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Thư mục mới')).not.toBeInTheDocument();
  });

  it('hides upload actions when showUploadActions is false', () => {
    render(
      <DriveNewMenu
        onCreateFolder={vi.fn()}
        onOpenSubmission={vi.fn()}
        showUploadActions={false}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /mới/i }));
    expect(screen.getByText('Thư mục mới')).toBeInTheDocument();
    expect(screen.queryByText('Tải tệp lên')).not.toBeInTheDocument();
    expect(screen.queryByText('Tải thư mục lên')).not.toBeInTheDocument();
  });
});

describe('useDriveBatchUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRegisterRegularUpload.mockReturnValue({
      id: 'reg-1',
      onProgress: vi.fn(),
      onDone: vi.fn(),
      onError: vi.fn(),
    });
  });

  it('surfaces error notification instead of success when upload fails', async () => {
    mockUploadFiles.mockRejectedValue(new Error('Lỗi upload giả lập 500'));
    const onNotify = vi.fn();
    const onRefreshAfterSuccess = vi.fn().mockResolvedValue(undefined);

    const Harness: React.FC = () => {
      const { handleUploadFiles, retentionModalProps } = useDriveBatchUpload({
        existingItems: [],
        targetFolderId: null,
        targetLabel: 'Kho thử nghiệm',
        onRefreshAfterSuccess,
        onNotify,
      });

      return (
        <div>
          <button
            type="button"
            onClick={() => {
              const file = new File(['hello'], 'sample.txt', { type: 'text/plain' });
              void handleUploadFiles([file]);
            }}
          >
            TriggerUpload
          </button>
          {retentionModalProps.isOpen && (
            <button
              type="button"
              onClick={() => retentionModalProps.onConfirm(30, false)}
            >
              ConfirmRetention
            </button>
          )}
        </div>
      );
    };

    render(<Harness />);

    fireEvent.click(screen.getByText('TriggerUpload'));
    fireEvent.click(await screen.findByText('ConfirmRetention'));

    await waitFor(() => {
      expect(onNotify).toHaveBeenCalledWith('error', 'Lỗi upload giả lập 500');
    });
    expect(onNotify).not.toHaveBeenCalledWith('success', expect.anything());
    expect(onRefreshAfterSuccess).not.toHaveBeenCalled();
  });
});
