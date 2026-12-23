import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DocumentSubmissionModal } from '@/features/document-submission/components/DocumentSubmissionModal';

const mockCheckFileConflicts = vi.fn();
const mockInitSubmission = vi.fn();
const mockCompleteSubmission = vi.fn();
const mockAbortSession = vi.fn();
const mockPackageLargeFile = vi.fn();

type FakeUploaderRecord = {
  transport: any;
  onEvent: (e: any) => void;
  start: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
};

let latestUploader: FakeUploaderRecord | null = null;

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', fullName: 'Tester', email: 'tester@example.com' } }),
}));

vi.mock('@/features/drive/api/driveApi', () => ({
  driveApi: {
    checkFileConflicts: (...args: any[]) => mockCheckFileConflicts(...args),
  },
  formatBytes: (b: number) => `${b} B`,
}));

vi.mock('@/features/document-submission/api/documentApi', () => ({
  documentApi: {
    uploadWithMetadata: vi.fn(),
    initSubmission: (...args: any[]) => mockInitSubmission(...args),
    completeSubmission: (...args: any[]) => mockCompleteSubmission(...args),
  },
}));

vi.mock('@/services/upload/large/storageZip64', () => ({
  packageLargeFile: (...args: any[]) => mockPackageLargeFile(...args),
}));

vi.mock('@/services/upload/large/largeUploadApi', () => ({
  abortSession: (...args: any[]) => mockAbortSession(...args),
}));

vi.mock('@/services/upload/large/createTransport', () => ({
  createTransport: () => ({
    begin: vi.fn(),
    presign: vi.fn(),
    putPart: vi.fn(),
    putChunk: vi.fn(),
    queryOffset: vi.fn(),
    status: vi.fn(),
    heartbeat: vi.fn(),
    complete: vi.fn(),
    abort: vi.fn().mockResolvedValue(true),
    sha256Base64: vi.fn(),
    sleep: vi.fn(),
    now: () => Date.now(),
  }),
}));

vi.mock('@/services/upload/large/LargeFileUploader', () => ({
  LargeFileUploader: vi.fn().mockImplementation((_archive, _session, transport, onEvent) => {
    const rec: FakeUploaderRecord = {
      transport,
      onEvent,
      start: vi.fn().mockResolvedValue(undefined),
      resume: vi.fn().mockResolvedValue(undefined),
      cancel: vi.fn().mockImplementation(async () => {
        await transport.abort();
        onEvent({ type: 'state', state: 'cancelled' });
      }),
    };
    latestUploader = rec;
    return rec;
  }),
}));

vi.mock('@/components/upload/RetentionSelector', () => ({
  toRetentionFields: (d: number | null | undefined) => (d === -1 ? { neverExpires: true } : d && d > 0 ? { retentionDays: d } : {}),
  RetentionSelector: ({ onChange }: { onChange: (d: number) => void }) => (
    <button type="button" data-testid="retention-selector" onClick={() => onChange(30)}>
      chọn 30 ngày
    </button>
  ),
}));

function makeLargeFile(name = 'movie.mp4', sizeBytes = 30 * 1024 * 1024): File {
  const file = new File(['x'], name, { type: 'video/mp4' });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

const DEFAULT_INIT_RES = {
  sessionId: 'session-large-1',
  fileId: 'file-large-1',
  fileName: 'movie.mp4',
  fileSizeBytes: 30 * 1024 * 1024,
  partSizeBytes: 8 * 1024 * 1024,
  totalParts: 4,
  protocol: 'S3Multipart',
  directUploadUrl: null,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};

describe('DocumentSubmissionModal large file flow (> 25 MB)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    latestUploader = null;
    mockCheckFileConflicts.mockResolvedValue([]);
    mockPackageLargeFile.mockResolvedValue(new Blob(['zip-bytes'], { type: 'application/zip' }));
    mockInitSubmission.mockResolvedValue(DEFAULT_INIT_RES);
    mockAbortSession.mockResolvedValue(true);
    mockCompleteSubmission.mockResolvedValue({
      documentId: 'doc-1',
      fileEntryId: 'file-large-1',
      title: '',
      author: 'Tester',
      sizeBytes: 30 * 1024 * 1024,
      contentType: 'application/zip',
      createdAt: new Date().toISOString(),
    });
  });

  function renderAndStartLargeUpload(onSuccess = vi.fn(), onClose = vi.fn()) {
    const utils = render(
      <DocumentSubmissionModal
        isOpen={true}
        onClose={onClose}
        parentFolderId="11111111-1111-1111-1111-111111111111"
        drive="personal"
        onSuccess={onSuccess}
      />
    );
    const fileInput = utils.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [makeLargeFile()] } });
    fireEvent.click(screen.getByTestId('retention-selector'));
    fireEvent.click(screen.getByRole('button', { name: /Tạo hồ sơ tài liệu/i }));
    return { ...utils, onSuccess, onClose };
  }

  it('handles paused state by showing resume button and resumes upload cleanly', async () => {
    const { onSuccess, onClose } = renderAndStartLargeUpload();

    await waitFor(() => expect(latestUploader).not.toBeNull());
    act(() => {
      latestUploader!.onEvent({ type: 'progress', uploaded: 15, total: 30, bytesPerSecond: 0 });
      latestUploader!.onEvent({ type: 'state', state: 'paused' });
    });

    const resumeButton = await screen.findByRole('button', { name: 'Tiếp tục' });
    expect(screen.getByText(/Kết nối bị gián đoạn/i)).toBeInTheDocument();

    latestUploader!.resume.mockImplementationOnce(async () => {
      latestUploader!.onEvent({ type: 'state', state: 'sending' });
      await latestUploader!.transport.complete();
      latestUploader!.onEvent({ type: 'state', state: 'done' });
    });

    fireEvent.click(resumeButton);

    await waitFor(() => {
      expect(latestUploader!.resume).toHaveBeenCalledOnce();
      expect(onSuccess).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it('displays original Vietnamese completeSubmission error instead of generic complete failed', async () => {
    mockCompleteSubmission.mockRejectedValueOnce(
      new Error('Lỗi lưu siêu dữ liệu tài liệu: Hệ thống đã tự động hủy bỏ tệp tin.')
    );

    renderAndStartLargeUpload();

    await waitFor(() => expect(latestUploader).not.toBeNull());
    await expect(latestUploader!.transport.complete()).rejects.toThrow();
    act(() => {
      latestUploader!.onEvent({
        type: 'state',
        state: 'error',
        error: { code: 'COMPLETE_FAILED', message: 'complete failed' },
      });
    });

    expect(
      await screen.findByText('Lỗi lưu siêu dữ liệu tài liệu: Hệ thống đã tự động hủy bỏ tệp tin.')
    ).toBeInTheDocument();
  });

  it('does not pass AbortSignal to initSubmission and aborts the created session if user cancels during init', async () => {
    let resolveInit!: (value: typeof DEFAULT_INIT_RES) => void;
    mockInitSubmission.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInit = resolve;
        })
    );

    renderAndStartLargeUpload();

    await waitFor(() => expect(mockInitSubmission).toHaveBeenCalledOnce());
    // Không truyền AbortSignal làm tham số thứ 2 để tránh tạo phiên mồ côi
    expect(mockInitSubmission.mock.calls[0].length).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Dừng tải lên' }));
    resolveInit(DEFAULT_INIT_RES);

    await waitFor(() => {
      expect(mockAbortSession).toHaveBeenCalledWith('session-large-1');
    });
    expect(latestUploader).toBeNull();
  });

  it('cancels LargeFileUploader and aborts server session when user clicks stop during active upload', async () => {
    const { onSuccess, onClose } = renderAndStartLargeUpload();

    await waitFor(() => expect(latestUploader).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Dừng tải lên' }));

    await waitFor(() => {
      expect(latestUploader!.cancel).toHaveBeenCalledOnce();
      expect(latestUploader!.transport.abort).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalled();
    });
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('prevents a stale cancelled submission from overwriting state or refs of a newer submission', async () => {
    let resolveFirstInit!: (value: typeof DEFAULT_INIT_RES) => void;
    mockInitSubmission
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstInit = resolve;
          })
      )
      .mockResolvedValueOnce({
        ...DEFAULT_INIT_RES,
        sessionId: 'session-large-2',
        fileId: 'file-large-2',
        fileName: 'second.mp4',
      });

    const onSuccess = vi.fn();
    const onClose = vi.fn();
    const { container, rerender } = render(
      <DocumentSubmissionModal
        isOpen={true}
        onClose={onClose}
        parentFolderId="11111111-1111-1111-1111-111111111111"
        drive="personal"
        onSuccess={onSuccess}
      />
    );

    // Lần nộp 1 (tệp A): đang chờ initSubmission thì người dùng bấm Dừng tải lên
    const fileInput1 = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput1, { target: { files: [makeLargeFile('first.mp4')] } });
    fireEvent.click(screen.getByTestId('retention-selector'));
    fireEvent.click(screen.getByRole('button', { name: /Tạo hồ sơ tài liệu/i }));
    await waitFor(() => expect(mockInitSubmission).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Dừng tải lên' }));

    // Người dùng mở lại modal và bắt đầu lần nộp 2 (tệp B) trong khi init lần 1 chưa về
    rerender(
      <DocumentSubmissionModal
        isOpen={false}
        onClose={onClose}
        parentFolderId="11111111-1111-1111-1111-111111111111"
        drive="personal"
        onSuccess={onSuccess}
      />
    );
    rerender(
      <DocumentSubmissionModal
        isOpen={true}
        onClose={onClose}
        parentFolderId="11111111-1111-1111-1111-111111111111"
        drive="personal"
        onSuccess={onSuccess}
      />
    );

    const fileInput2 = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput2, { target: { files: [makeLargeFile('second.mp4')] } });
    fireEvent.click(screen.getByTestId('retention-selector'));
    fireEvent.click(screen.getByRole('button', { name: /Tạo hồ sơ tài liệu/i }));

    await waitFor(() => expect(latestUploader).not.toBeNull());
    const secondUploader = latestUploader!;

    // Bây giờ init lần 1 mới trả về trễ → abort phiên 1 và chạy finally của lần 1
    await act(async () => {
      resolveFirstInit(DEFAULT_INIT_RES);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(mockAbortSession).toHaveBeenCalledWith('session-large-1');
    });

    // Lần nộp 2 vẫn đang ở trạng thái submitting (nút Dừng tải lên vẫn còn và có thể hủy được lần 2)
    expect(screen.getByRole('button', { name: 'Dừng tải lên' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dừng tải lên' }));
    await waitFor(() => {
      expect(secondUploader.cancel).toHaveBeenCalledOnce();
    });
  });

  it('still invokes onSuccess when cancel happens during completing and server refuses abort (returns false)', async () => {
    const { onSuccess, onClose } = renderAndStartLargeUpload();

    await waitFor(() => expect(latestUploader).not.toBeNull());
    const uploader = latestUploader!;
    uploader.transport.abort.mockResolvedValueOnce(false);
    uploader.cancel.mockImplementationOnce(async () => {
      const serverAborted = await uploader.transport.abort();
      if (serverAborted === false) {
        // Server đã vào Completing/Completed: không phát cancelled mà hoàn tất complete -> done
        await uploader.transport.complete();
        uploader.onEvent({ type: 'state', state: 'done' });
      }
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dừng tải lên' }));

    await waitFor(() => {
      expect(uploader.cancel).toHaveBeenCalledOnce();
      expect(mockCompleteSubmission).toHaveBeenCalledWith('session-large-1');
      expect(onSuccess).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it('aborts active large upload when modal unmounts unexpectedly', async () => {
    const { unmount } = renderAndStartLargeUpload();

    await waitFor(() => expect(latestUploader).not.toBeNull());
    const uploader = latestUploader!;

    unmount();

    await waitFor(() => {
      expect(uploader.cancel).toHaveBeenCalledOnce();
      expect(uploader.transport.abort).toHaveBeenCalledOnce();
    });
  });
});
