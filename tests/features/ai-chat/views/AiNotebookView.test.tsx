import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AiNotebookView } from '@/features/ai-chat/views/AiNotebookView';
import { aiChatApi } from '@/features/ai-chat/api/aiChatApi';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', departmentId: 'd1' } }),
}));

describe('AiNotebookView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders cleanly with notebooks, sources, threads, and messages', async () => {
    vi.spyOn(aiChatApi, 'getNotebooks').mockResolvedValue([
      { id: 'nb1', name: 'Sổ tay Kiến trúc', createdAt: '2026-12-02', sourceCount: 1 },
    ]);
    vi.spyOn(aiChatApi, 'getSources').mockResolvedValue([
      {
        id: 'src1',
        fileId: 'f1',
        displayName: 'kien_truc_du_an.txt',
        fileName: 'kien_truc_du_an.txt',
        scanStatus: 'Clean',
        isIndexReady: true,
        addedAt: '2026-12-02',
      },
    ]);
    vi.spyOn(aiChatApi, 'getThreads').mockResolvedValue([
      { id: 't1', notebookId: 'nb1', title: 'Hỏi đáp kiến trúc', createdAt: '2026-12-02' },
    ]);
    vi.spyOn(aiChatApi, 'getMessages').mockResolvedValue([
      { id: 'm1', threadId: 't1', role: 'user', content: 'Tóm tắt?', citations: [], isAborted: false, createdAt: '2026-12-02' },
      {
        id: 'm2',
        threadId: 't1',
        role: 'assistant',
        content: 'Hệ thống dùng Clean Architecture.',
        citations: [{ fileId: 'f1', fileName: 'kien_truc_du_an.txt', location: 'chunk:0', chunkOrdinal: 0, excerpt: 'Clean Architecture...' }],
        isAborted: false,
        createdAt: '2026-12-02',
      },
    ]);

    render(<AiNotebookView />);

    await waitFor(() => {
      expect(screen.getAllByText('Sổ tay Kiến trúc').length).toBeGreaterThan(0);
    });
    expect(await screen.findByText('kien_truc_du_an.txt')).toBeInTheDocument();
    expect(await screen.findByText('Hệ thống dùng Clean Architecture.')).toBeInTheDocument();
    expect(await screen.findByText('Trích dẫn nguồn (1)')).toBeInTheDocument();
  });

  it('renders assistant markdown bullet lists and bold text without raw asterisks', async () => {
    vi.spyOn(aiChatApi, 'getNotebooks').mockResolvedValue([
      { id: 'nb1', name: 'Hướng dẫn', createdAt: '2026-12-21', sourceCount: 1 },
    ]);
    vi.spyOn(aiChatApi, 'getSources').mockResolvedValue([]);
    vi.spyOn(aiChatApi, 'getThreads').mockResolvedValue([
      { id: 't1', notebookId: 'nb1', title: 'Tạo tổ chức', createdAt: '2026-12-21' },
    ]);
    vi.spyOn(aiChatApi, 'getMessages').mockResolvedValue([
      {
        id: 'm1',
        threadId: 't1',
        role: 'assistant',
        content: 'Các bước thực hiện:\n\n* Chọn **Tạo Tổ chức mới** [Doc.docx | page:1].\n* Nhập `admin@example.com` để gửi lời mời.',
        citations: [],
        isAborted: false,
        createdAt: '2026-12-21',
      },
    ]);

    render(<AiNotebookView />);

    const boldText = await screen.findByText('Tạo Tổ chức mới');
    expect(boldText.tagName).toBe('STRONG');
    const codeText = await screen.findByText('admin@example.com');
    expect(codeText.tagName).toBe('CODE');
    expect(screen.queryByText(/\*\*Tạo Tổ chức mới\*\*/)).not.toBeInTheDocument();
    expect(document.querySelectorAll('ul > li').length).toBe(2);
  });

  it('does not crash when API returns empty lists', async () => {
    vi.spyOn(aiChatApi, 'getNotebooks').mockResolvedValue([]);
    render(<AiNotebookView />);
    await waitFor(() => {
      expect(screen.getByText(/Chưa có Notebook nào/i)).toBeInTheDocument();
    });
  });

  it('resets active thread immediately when switching notebooks without fetching old thread messages on new notebook', async () => {
    vi.spyOn(aiChatApi, 'getNotebooks').mockResolvedValue([
      { id: 'nb1', name: 'Notebook Một', createdAt: '2026-12-22', sourceCount: 1 },
      { id: 'nb2', name: 'Notebook Hai', createdAt: '2026-12-22', sourceCount: 0 },
    ]);
    vi.spyOn(aiChatApi, 'getSources').mockResolvedValue([]);
    vi.spyOn(aiChatApi, 'getThreads').mockImplementation(async (notebookId) =>
      notebookId === 'nb1'
        ? [{ id: 't1', notebookId: 'nb1', title: 'Thread 1', createdAt: '2026-12-22' }]
        : [{ id: 't2', notebookId: 'nb2', title: 'Thread 2', createdAt: '2026-12-22' }],
    );
    const getMessagesSpy = vi.spyOn(aiChatApi, 'getMessages').mockImplementation(async (_nbId, threadId) => [
      { id: `m-${threadId}`, threadId, role: 'user', content: `Hello ${threadId}`, citations: [], isAborted: false, createdAt: '2026-12-22' },
    ]);
    const onShowToast = vi.fn();

    render(<AiNotebookView onShowToast={onShowToast} />);

    expect(await screen.findByText('Hello t1')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Notebook Hai'));

    expect(await screen.findByText('Hello t2')).toBeInTheDocument();
    expect(getMessagesSpy).not.toHaveBeenCalledWith('nb2', 't1');
    expect(onShowToast).not.toHaveBeenCalled();
  });

  it('refreshes sources when window gains focus or stream returns AI_FILE_INDEX_NOT_READY', async () => {
    vi.spyOn(aiChatApi, 'getNotebooks').mockResolvedValue([
      { id: 'nb1', name: 'Notebook Một', createdAt: '2026-12-22', sourceCount: 1 },
    ]);
    vi.spyOn(aiChatApi, 'getThreads').mockResolvedValue([]);
    const getSourcesSpy = vi.spyOn(aiChatApi, 'getSources')
      .mockResolvedValueOnce([
        {
          id: 'src1',
          fileId: 'f1',
          displayName: 'phan_2_lich_trinh.txt',
          fileName: 'phan_2_lich_trinh.txt',
          scanStatus: 'Clean',
          isIndexReady: true,
          indexStatus: 'Ready',
          addedAt: '2026-12-22',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'src1',
          fileId: 'f1',
          displayName: 'phan_2_lich_trinh.txt',
          fileName: 'phan_2_lich_trinh.txt',
          scanStatus: 'Clean',
          isIndexReady: false,
          indexStatus: 'Queued',
          addedAt: '2026-12-22',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'src1',
          fileId: 'f1',
          displayName: 'phan_2_lich_trinh.txt',
          fileName: 'phan_2_lich_trinh.txt',
          scanStatus: 'Clean',
          isIndexReady: false,
          indexStatus: 'Indexing',
          addedAt: '2026-12-22',
        },
      ]);

    vi.spyOn(aiChatApi, 'streamChat').mockImplementation(async (_nbId, _payload, onEvent) => {
      onEvent({
        type: 'error',
        code: 'AI_FILE_INDEX_NOT_READY',
        message: 'Attached files are still being indexed. Please try again shortly.',
      });
    });

    render(<AiNotebookView />);

    expect(await screen.findByText('Sẵn sàng')).toBeInTheDocument();

    // Stream error AI_FILE_INDEX_NOT_READY triggers immediate source refresh
    const input = screen.getByPlaceholderText('Đặt câu hỏi về các tài liệu đã chọn...');
    fireEvent.change(input, { target: { value: 'Tóm tắt v2' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText('Đang chờ lập chỉ mục…')).toBeInTheDocument();

    // Window focus triggers refreshSources again
    fireEvent(window, new Event('focus'));
    expect(await screen.findByText('Đang lập chỉ mục…')).toBeInTheDocument();
    expect(getSourcesSpy).toHaveBeenCalledTimes(3);
  });
});
