import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  BookOpen,
  Plus,
  Trash2,
  Send,
  Square,
  FileText,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
  Loader2,
  X,
} from 'lucide-react';
import { aiChatApi } from '../api/aiChatApi';
import {
  AiCitationDto,
  AiMessageDto,
  AiNotebookDto,
  AiNotebookSourceDto,
  AiNotebookSourceInput,
  AiThreadDto,
} from '../types/aiChat.types';
import { SelectDriveFilesModal } from '../components/SelectDriveFilesModal';
import { AiMarkdownMessage } from '../components/AiMarkdownMessage';
import { extractCitedIndices, formatCitationLocation } from '../utils/citationFormat';

interface AiNotebookViewProps {
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/** Badge trạng thái lập chỉ mục AI — dùng indexStatus (T005+), fallback về isIndexReady cũ. */
function IndexStatusBadge({ src }: { src: AiNotebookSourceDto }) {
  const status = src.indexStatus;

  if (status === 'Ready' || (!status && src.isIndexReady)) {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700">
        <CheckCircle2 className="w-3 h-3" /> Sẵn sàng
      </span>
    );
  }
  if (status === 'Partial') {
    return (
      <span className="inline-flex items-center gap-1 text-blue-600">
        <CheckCircle2 className="w-3 h-3" /> Một phần
      </span>
    );
  }
  if (status === 'Indexing') {
    return (
      <span className="inline-flex items-center gap-1 text-indigo-600">
        <Loader2 className="w-3 h-3 animate-spin" /> Đang lập chỉ mục…
      </span>
    );
  }
  if (status === 'Queued') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-700">
        <Clock className="w-3 h-3" /> Đang chờ lập chỉ mục…
      </span>
    );
  }
  if (status === 'NoText') {
    return (
      <span className="inline-flex items-center gap-1 text-gray-500">
        <FileText className="w-3 h-3" /> Không có văn bản
      </span>
    );
  }
  if (status === 'TooLarge') {
    return (
      <span className="inline-flex items-center gap-1 text-orange-600">
        <AlertCircle className="w-3 h-3" /> Quá 25 MB
      </span>
    );
  }
  if (status === 'Failed') {
    return (
      <span className="inline-flex items-center gap-1 text-red-600">
        <AlertCircle className="w-3 h-3" /> Lỗi lập chỉ mục
      </span>
    );
  }
  if (status === 'NotClean' || src.indexStatusCode === 'AI_FILE_NOT_CLEAN') {
    return (
      <span className="inline-flex items-center gap-1 text-gray-500">
        <AlertCircle className="w-3 h-3" /> Chưa Clean
      </span>
    );
  }
  // fallback: hiện "Đang index" như trước
  return (
    <span className="inline-flex items-center gap-1 text-amber-700">
      <Clock className="w-3 h-3" /> Đang index
    </span>
  );
}

export const AiNotebookView: React.FC<AiNotebookViewProps> = ({ onShowToast }) => {
  const [notebooks, setNotebooks] = useState<AiNotebookDto[]>([]);
  const [activeNotebook, setActiveNotebook] = useState<AiNotebookDto | null>(null);
  const [sources, setSources] = useState<AiNotebookSourceDto[]>([]);
  const [activeThread, setActiveThread] = useState<AiThreadDto | null>(null);
  const [messages, setMessages] = useState<AiMessageDto[]>([]);

  const [newNotebookName, setNewNotebookName] = useState('');
  const [inputMessage, setInputMessage] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<AiCitationDto[]>([]);
  const [selectedCitation, setSelectedCitation] = useState<{ messageId: string; index: number } | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [skippedWarning, setSkippedWarning] = useState<string | null>(null);
  const [isSelectModalOpen, setIsSelectModalOpen] = useState(false);

  const toastRef = useRef(onShowToast);
  toastRef.current = onShowToast;

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const activeNotebookIdRef = useRef<string | null>(activeNotebook?.id ?? null);
  activeNotebookIdRef.current = activeNotebook?.id ?? null;

  // Ref lưu timer polling; dùng ref để cleanup không tạo dependency loop
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshSources = useCallback(async (notebookId: string) => {
    try {
      const updated = await aiChatApi.getSources(notebookId);
      if (activeNotebookIdRef.current !== notebookId) return;
      setSources(Array.isArray(updated) ? updated : []);
    } catch {
      // lỗi mạng tạm thời: bỏ qua, lần tiếp theo sẽ thử lại
    }
  }, []);

  const selectNotebook = useCallback((nb: AiNotebookDto | null) => {
    if (nb?.id !== activeNotebookIdRef.current) {
      setActiveThread(null);
      setMessages([]);
      setSources([]);
    }
    setActiveNotebook(nb);
  }, []);

  const loadNotebooks = useCallback(async () => {
    try {
      const list = await aiChatApi.getNotebooks();
      const safeList = Array.isArray(list) ? list : [];
      setNotebooks(safeList);
      setActiveNotebook((prev) => {
        if (prev && safeList.some((n) => n.id === prev.id)) return prev;
        return safeList[0] ?? null;
      });
    } catch (err: any) {
      toastRef.current?.(err?.message || 'Không thể tải danh sách Notebook AI.', 'error');
    }
  }, []);

  useEffect(() => {
    void loadNotebooks();
  }, [loadNotebooks]);

  useEffect(() => {
    setStreamError(null);
    setSkippedWarning(null);
    stopPolling();
    // Reset thread/messages ngay khi đổi Notebook để tránh getMessages gửi nhầm cặp (newNotebookId, oldThreadId)
    setSources([]);
    setActiveThread(null);
    setMessages([]);

    const notebookId = activeNotebook?.id;
    if (!notebookId) return;

    let cancelled = false;
    void (async () => {
      try {
        const [srcList, threadList] = await Promise.all([
          aiChatApi.getSources(notebookId),
          aiChatApi.getThreads(notebookId),
        ]);
        if (cancelled || activeNotebookIdRef.current !== notebookId) return;
        const safeSources = Array.isArray(srcList) ? srcList : [];
        const safeThreads = Array.isArray(threadList) ? threadList : [];
        setSources(safeSources);
        setActiveThread(safeThreads[0] ?? null);
      } catch (err: any) {
        if (!cancelled && activeNotebookIdRef.current === notebookId) {
          toastRef.current?.(err?.message || 'Không thể tải dữ liệu Notebook.', 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeNotebook?.id, stopPolling]);

  // Đồng bộ lại trạng thái nguồn khi quay lại tab/cửa sổ (ví dụ vừa up file v2 ở màn hình khác)
  useEffect(() => {
    const notebookId = activeNotebook?.id;
    if (!notebookId) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshSources(notebookId);
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [activeNotebook?.id, refreshSources]);

  // Polling 3s khi có nguồn Queued/Indexing (REQ-AIM-21)
  useEffect(() => {
    stopPolling();
    if (!activeNotebook) return;

    const needsPoll = sources.some(
      (s) => s.indexStatus === 'Queued' || s.indexStatus === 'Indexing',
    );
    if (!needsPoll) return;

    const notebookId = activeNotebook.id;
    pollTimerRef.current = setTimeout(() => {
      void refreshSources(notebookId);
    }, 3000);

    return () => stopPolling();
  }, [sources, activeNotebook?.id, stopPolling, refreshSources]);

  // Dọn timer khi unmount
  useEffect(() => () => stopPolling(), [stopPolling]);

  // Load các tin nhắn của người dùng 
  useEffect(() => {
    setStreamError(null);
    setSkippedWarning(null);
    if (!activeNotebook || !activeThread || activeThread.notebookId !== activeNotebook.id) {
      setMessages([]);
      return;
    }
    const notebookId = activeNotebook.id;
    const threadId = activeThread.id;
    let cancelled = false;
    aiChatApi
      .getMessages(notebookId, threadId)
      .then((msgs) => {
        if (cancelled) return;
        const safeMsgs = Array.isArray(msgs) ? msgs : [];
        setMessages(safeMsgs);
      })
      .catch((err: any) => {
        if (!cancelled) {
          toastRef.current?.(err?.message || 'Không thể tải lịch sử chat.', 'error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeNotebook?.id, activeThread?.id, activeThread?.notebookId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const handleCreateNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newNotebookName.trim();
    if (!name) return;
    try {
      const created = await aiChatApi.createNotebook(name);
      if (!created?.id) {
        throw new Error('Phản hồi tạo Notebook không hợp lệ.');
      }
      setNewNotebookName('');
      setNotebooks((prev) => [created, ...prev]);
      selectNotebook(created);
      toastRef.current?.('Đã tạo Notebook AI mới.', 'success');
    } catch (err: any) {
      toastRef.current?.(err?.message || 'Tạo Notebook thất bại.', 'error');
    }
  };

  const handleDeleteNotebook = async (notebookId: string) => {
    try {
      await aiChatApi.deleteNotebook(notebookId);
      setNotebooks((prev) => {
        const remaining = prev.filter((n) => n.id !== notebookId);
        if (activeNotebook?.id === notebookId) {
          selectNotebook(remaining[0] ?? null);
        }
        return remaining;
      });
      toastRef.current?.('Đã xóa Notebook.', 'success');
    } catch (err: any) {
      toastRef.current?.(err?.message || 'Không thể xóa Notebook.', 'error');
    }
  };

  const handleAddSources = async (inputs: AiNotebookSourceInput[]) => {
    if (!activeNotebook) return;
    const updated = await aiChatApi.addSources(activeNotebook.id, inputs);
    const safeUpdated = Array.isArray(updated) ? updated : [];
    setSources(safeUpdated);
    setNotebooks((prev) =>
      prev.map((n) => (n.id === activeNotebook.id ? { ...n, sourceCount: safeUpdated.length } : n)),
    );
    toastRef.current?.('Đã gắn tài liệu vào Notebook.', 'success');
  };

  const handleRemoveSource = async (sourceId: string) => {
    if (!activeNotebook) return;
    try {
      await aiChatApi.removeSource(activeNotebook.id, sourceId);
      const updated = sources.filter((s) => s.id !== sourceId);
      setSources(updated);
      setNotebooks((prev) =>
        prev.map((n) => (n.id === activeNotebook.id ? { ...n, sourceCount: updated.length } : n)),
      );
    } catch (err: any) {
      toastRef.current?.(err?.message || 'Không thể gỡ tài liệu khỏi Notebook.', 'error');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNotebook || isStreaming) return;
    const text = inputMessage.trim();
    if (!text) return;

    setStreamError(null);
    setSkippedWarning(null);
    setInputMessage('');
    setStreamingText('');
    setStreamingCitations([]);
    setIsStreaming(true);

    // Hiện tin nhắn lên màn hình ngay lập tức 
    const optimisticUserMsg: AiMessageDto = {
      id: `temp-${Date.now()}`,
      threadId: activeThread?.id ?? '',
      role: 'user',
      content: text,
      citations: [],
      isAborted: false,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    // Có thể dừng request giữa chừng 
    const controller = new AbortController();
    abortRef.current = controller;
    const notebookId = activeNotebook.id;
    let resolvedThreadId = activeThread?.notebookId === notebookId ? activeThread.id : null;

    try {
      // API steam lắng nghe các sự kiện trả về 
      await aiChatApi.streamChat(
        notebookId,
        { threadId: resolvedThreadId, message: text },
        (evt) => {
          if (evt.type === 'meta') {
            if (evt.threadId) {
              resolvedThreadId = evt.threadId;
            }
            if (Array.isArray(evt.citations)) {
              setStreamingCitations(evt.citations);
            }
            if (Array.isArray(evt.skippedSources) && evt.skippedSources.length > 0) {
              setSkippedWarning(
                `Có ${evt.skippedSources.length} tài liệu bị bỏ qua (chưa bóc được văn bản hoặc chưa index xong).`,
              );
            }
          } else if ((evt.type === 'token' || (evt.type as string) === 'chunk') && evt.text) {
            // Nối từng phần AI trả về 
            setStreamingText((prev) => prev + evt.text);
          } else if (evt.type === 'error') {
            setStreamError(evt.message || 'AI không thể xử lý yêu cầu.');
            if (
              evt.code === 'AI_FILE_INDEX_NOT_READY'
              || evt.code === 'AI_FILE_NOT_CLEAN'
              || evt.code === 'FILE_NOT_FOUND_OR_ACCESS_DENIED'
              || evt.code === 'HTTP_409'
              || evt.code === 'HTTP_403'
              || evt.code === 'HTTP_404'
            ) {
              void refreshSources(notebookId);
            }
          } else if (evt.type === 'done' && evt.threadId) {
            resolvedThreadId = evt.threadId;
          }
        },
        controller.signal,
      );

      if (resolvedThreadId && activeNotebookIdRef.current === notebookId) {
        const [threadList, reloadedMsgs] = await Promise.all([
          aiChatApi.getThreads(notebookId),
          aiChatApi.getMessages(notebookId, resolvedThreadId),
        ]);
        if (activeNotebookIdRef.current !== notebookId) return;
        const safeThreads = Array.isArray(threadList) ? threadList : [];
        const safeMsgs = Array.isArray(reloadedMsgs) ? reloadedMsgs : [];
        const found = safeThreads.find((t) => t.id === resolvedThreadId) ?? null;
        if (found) setActiveThread(found);
        setMessages(safeMsgs);
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setStreamError('Mất kết nối luồng phản hồi AI.');
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
      setStreamingCitations([]);
      abortRef.current = null;
    }
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="h-[calc(100vh-8rem)] grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left column: Notebooks & Sources */}
      <aside className="lg:col-span-3 bg-white border rounded-xl flex flex-col overflow-hidden">
        <div className="p-3.5 border-b">
          <div className="flex items-center gap-2 font-semibold text-gray-900 text-sm mb-2.5">
            <BookOpen className="w-4 h-4 text-indigo-600" />
            <span>Sổ tay AI (Notebooks)</span>
          </div>
          <form onSubmit={handleCreateNotebook} className="flex gap-1.5">
            <input
              type="text"
              value={newNotebookName}
              onChange={(e) => setNewNotebookName(e.target.value)}
              placeholder="Tên Notebook mới..."
              className="flex-1 px-2.5 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              title="Tạo Notebook"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="max-h-44 overflow-y-auto border-b divide-y">
          {notebooks.length === 0 ? (
            <p className="text-xs text-gray-500 p-4 text-center">Chưa có Notebook nào. Hãy tạo mới ở trên.</p>
          ) : (
            notebooks.map((nb) => (
              <div
                key={nb.id}
                onClick={() => selectNotebook(nb)}
                className={`px-3.5 py-2.5 flex items-center justify-between cursor-pointer text-xs ${activeNotebook?.id === nb.id ? 'bg-indigo-50 text-indigo-800 font-medium' : 'hover:bg-gray-50 text-gray-700'
                  }`}
              >
                <div className="truncate pr-2">
                  <div className="truncate">{nb.name}</div>
                  <div className="text-[11px] text-gray-400">{nb.sourceCount ?? 0} tài liệu</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteNotebook(nb.id);
                  }}
                  className="p-1 text-gray-400 hover:text-red-600"
                  title="Xóa Notebook"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Sources in Active Notebook */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3.5 py-2.5 border-b flex items-center justify-between bg-gray-50">
            <span className="text-xs font-semibold text-gray-700">Tài liệu nguồn ({sources.length}/20)</span>
            <button
              type="button"
              disabled={!activeNotebook || sources.length >= 20}
              onClick={() => setIsSelectModalOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md bg-white border hover:bg-gray-100 text-indigo-700 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {sources.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6">
                Gắn tài liệu đã quét Clean từ Drive để AI trả lời dựa trên nguồn.
              </p>
            ) : (
              sources.map((src) => (
                <div key={src.id} className="p-2.5 rounded-lg border bg-gray-50/70 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-gray-800">
                      <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span className="truncate">{src.displayName}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                      <IndexStatusBadge src={src} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemoveSource(src.id)}
                    className="p-1 text-gray-400 hover:text-red-600 shrink-0"
                    title="Gỡ khỏi Notebook"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Center column: Chat Stream */}
      <section className="lg:col-span-9 bg-white border rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between bg-gray-50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span className="text-sm font-semibold text-gray-900">
              {activeNotebook ? activeNotebook.name : 'Chọn hoặc tạo Notebook'}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!activeNotebook ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 text-sm">
              <Bot className="w-10 h-10 mb-2 text-indigo-300" />
              <p>Tạo một Notebook AI và gắn tài liệu để bắt đầu hỏi đáp.</p>
            </div>
          ) : messages.length === 0 && !streamingText ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 text-sm text-center px-6">
              <Bot className="w-10 h-10 mb-2 text-indigo-300" />
              <p className="text-gray-600 font-medium">Hỏi đáp trên {sources.length} tài liệu đã gắn</p>
              <p className="text-xs mt-1">
                AI chỉ đọc các đoạn văn bản đã được bóc tách và lập chỉ mục từ các tệp bạn chọn.
              </p>
            </div>
          ) : (
            <>
              {messages.map((msg) => {
                const msgCitations = Array.isArray(msg.citations) ? msg.citations : [];
                const activeIdx = selectedCitation?.messageId === msg.id ? selectedCitation.index : null;
                const citedIndices = msg.role === 'assistant' ? extractCitedIndices(msg.content, msgCitations) : [];
                const isExpanded = Boolean(expandedSources[msg.id]);
                const visibleIndices =
                  citedIndices.length > 0 && !isExpanded
                    ? citedIndices
                    : msgCitations.map((_, idx) => idx);
                const hiddenCount =
                  citedIndices.length > 0 && !isExpanded
                    ? Math.max(0, msgCitations.length - citedIndices.length)
                    : 0;
                const activeCite = activeIdx !== null ? msgCitations[activeIdx] : null;

                const toggleCitation = (idx: number) => {
                  setSelectedCitation((prev) =>
                    prev?.messageId === msg.id && prev.index === idx
                      ? null
                      : { messageId: msg.id, index: idx }
                  );
                };

                return (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm break-words ${msg.role === 'user'
                        ? 'bg-indigo-600 text-white whitespace-pre-wrap'
                        : 'bg-gray-100 text-gray-800 border border-gray-200'
                        }`}
                    >
                      {msg.role === 'assistant' ? (
                        <AiMarkdownMessage
                          content={msg.content}
                          citations={msgCitations}
                          activeCitationIndex={activeIdx}
                          onSelectCitation={toggleCitation}
                        />
                      ) : (
                        <div>{msg.content}</div>
                      )}
                      {msg.role === 'assistant' && msgCitations.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-gray-200/80 space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {visibleIndices.map((idx) => {
                              const c = msgCitations[idx];
                              if (!c) return null;
                              const cleanLoc = formatCitationLocation(c.fileName, c.location);
                              const isSelected = activeIdx === idx;
                              return (
                                <button
                                  key={`${c.fileId}-${c.chunkOrdinal}-${idx}`}
                                  type="button"
                                  onClick={() => toggleCitation(idx)}
                                  className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-white text-indigo-700 border-indigo-200/80 hover:bg-indigo-50'
                                  }`}
                                >
                                  <span className="font-semibold">[{idx + 1}]</span>
                                  <span className="truncate max-w-[200px]">{c.fileName}</span>
                                  {cleanLoc && (
                                    <span className={isSelected ? 'text-indigo-100' : 'text-gray-500'}>
                                      · {cleanLoc}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                            {hiddenCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSources((prev) => ({ ...prev, [msg.id]: true }))
                                }
                                className="text-[11px] px-2 py-0.5 rounded-full text-gray-500 hover:text-indigo-700 hover:bg-white border border-transparent hover:border-gray-200 transition-colors cursor-pointer"
                              >
                                +{hiddenCount} nguồn tham khảo khác
                              </button>
                            )}
                          </div>

                          {activeCite && activeIdx !== null && (
                            <div className="rounded-lg bg-white border border-indigo-200 p-2.5 text-xs shadow-xs">
                              <div className="flex items-start justify-between gap-2 mb-1">
                                <div className="flex items-center gap-1.5 min-w-0 font-medium text-gray-800">
                                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-semibold shrink-0">
                                    {activeIdx + 1}
                                  </span>
                                  <span className="truncate">{activeCite.fileName}</span>
                                  {formatCitationLocation(activeCite.fileName, activeCite.location) && (
                                    <span className="text-indigo-600 font-normal shrink-0">
                                      · {formatCitationLocation(activeCite.fileName, activeCite.location)}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedCitation(null)}
                                  className="p-0.5 text-gray-400 hover:text-gray-600 cursor-pointer shrink-0"
                                  title="Đóng đoạn trích"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              {activeCite.excerpt && (
                                <p className="text-gray-600 leading-relaxed whitespace-pre-wrap">
                                  “{activeCite.excerpt}”
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {streamingText && (
                <div className="flex justify-start">
                  <div className="max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm break-words bg-gray-100 text-gray-800 border border-indigo-200">
                    <AiMarkdownMessage content={streamingText} citations={streamingCitations} />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {skippedWarning && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{skippedWarning}</span>
          </div>
        )}

        {streamError && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{streamError}</span>
          </div>
        )}

        {/* Gửi câu hỏi */}
        <form onSubmit={handleSendMessage} className="p-3 border-t bg-gray-50 flex items-center gap-2">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            disabled={!activeNotebook || sources.length === 0 || isStreaming}
            placeholder={
              sources.length === 0
                ? 'Hãy gắn ít nhất 1 tài liệu Clean vào Notebook...'
                : 'Đặt câu hỏi về các tài liệu đã chọn...'
            }
            className="flex-1 px-3.5 py-2 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-gray-100"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={handleStopStream}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Dừng</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!activeNotebook || sources.length === 0 || !inputMessage.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>Gửi</span>
            </button>
          )}
        </form>
      </section>

      <SelectDriveFilesModal
        isOpen={isSelectModalOpen}
        onClose={() => setIsSelectModalOpen(false)}
        onConfirm={handleAddSources}
        maxRemaining={Math.max(0, 20 - sources.length)}
      />
    </div>
  );
};
