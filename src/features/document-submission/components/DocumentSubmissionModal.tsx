import { packageLargeFile } from '@/services/upload/large/storageZip64';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Upload,
  FileText,
  Lock,
  Calendar,
  Tag,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { documentApi } from '../api/documentApi';
import { formatBytes } from '@/features/drive/api/driveApi';
import { DocumentSubmissionResultDto } from '../types/document.types';
import { createTransport } from '@/services/upload/large/createTransport';
import { LargeFileUploader } from '@/services/upload/large/LargeFileUploader';
import { abortSession, type LargeSession } from '@/services/upload/large/largeUploadApi';
import { RetentionSelector, toRetentionFields } from '@/components/upload/RetentionSelector';
import { FileConflictModal } from '@/components/upload/FileConflictModal';
import { useFileConflictResolver } from '@/features/file-upload';

interface DocumentSubmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  parentFolderId?: string | null;
  drive?: 'personal' | 'shared';
  departmentId?: string | null;
  onSuccess?: (result: DocumentSubmissionResultDto) => void;
}

export const DocumentSubmissionModal: React.FC<DocumentSubmissionModalProps> = ({
  isOpen,
  onClose,
  parentFolderId,
  drive = 'personal',
  departmentId,
  onSuccess,
}) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState<number>(() => new Date().getFullYear());
  const [releaseMonth, setReleaseMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [releaseDay, setReleaseDay] = useState<number>(() => new Date().getDate());
  const [keywords, setKeywords] = useState('');
  const [abstract, setAbstract] = useState('');
  const [description, setDescription] = useState('');

  // Retention State
  const [effectiveRetentionDays, setEffectiveRetentionDays] = useState<number | null>(null); // không có mặc định: bắt buộc chọn

  // Status & Progress State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState('');
  // Dùng để hủy request đang chạy (kể cả LargeFileUploader) và chống race condition giữa các lần nộp
  const abortRef = useRef<AbortController | null>(null);
  const uploaderRef = useRef<LargeFileUploader | null>(null);
  const runIdRef = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  // Hàm xóa sạch trắng form khi nộp xong hoặc mở lại form mới
  const resetForm = useCallback(() => {
    setSelectedFile(null);
    setTitle('');
    const now = new Date();
    setReleaseYear(now.getFullYear());
    setReleaseMonth(now.getMonth() + 1);
    setReleaseDay(now.getDate());
    setKeywords('');
    setAbstract('');
    setDescription('');
    setEffectiveRetentionDays(null);
    setIsSubmitting(false);
    setIsPaused(false);
    setUploadPercent(0);
    setErrorMessage('');
    setDragActive(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // Mỗi khi mở modal (isOpen = true), tự động làm trắng form 100%
  useEffect(() => {
    if (isOpen) {
      resetForm();
    }
  }, [isOpen, resetForm]);

  // Dọn dẹp nếu modal bị unmount đột ngột khi đang upload (đổi route / bấm Back)
  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      uploaderRef.current = null;
    };
  }, []);

  const executeSubmit = async (fileToSubmit: File, replaceFileId?: string) => {
    const LARGE_FILE_THRESHOLD = 25 * 1024 * 1024; // 25 MB (khớp useDriveBatchUpload và ReplaceDocumentFileModal)
    const runId = ++runIdRef.current;
    const isCurrent = () => runIdRef.current === runId;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsSubmitting(true);
    setIsPaused(false);
    setUploadPercent(0);
    setErrorMessage('');

    try {
      let result: DocumentSubmissionResultDto;

      if (fileToSubmit.size > LARGE_FILE_THRESHOLD) {
        // ── NHÁNH 2: TỆP DUNG LƯỢNG LỚN (Session-First Architecture) ──────────────
        const year = releaseYear || new Date().getFullYear();
        const month = releaseMonth || (new Date().getMonth() + 1);
        const day = releaseDay || new Date().getDate();

        const isGuid = (val?: string | null): boolean => {
          if (!val) return false;
          return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
        };

        const archive = await packageLargeFile(fileToSubmit, undefined, controller.signal);
        // Không truyền controller.signal vào initSubmission để tránh bỏ rơi sessionId trên server (phiên mồ côi giữ quota);
        // thay vào đó đợi init trả về rồi chủ động abortSession nếu người dùng đã bấm Hủy.
        const initRes = await documentApi.initSubmission({
          fileName: fileToSubmit.name.normalize('NFC'),
          fileSize: archive.size,
          contentType: 'application/zip',
          title: title.trim(),
          issueYear: year,
          issueMonth: month,
          issueDay: day,
          keywords: keywords.trim() || null,
          abstract: abstract.trim() || null,
          description: description.trim() || null,
          ...toRetentionFields(effectiveRetentionDays),
          folderId: isGuid(parentFolderId) ? parentFolderId!.trim() : null,
          replaceFileId: replaceFileId || null,
          drive,
          departmentId: departmentId || null,
        });

        // Nếu người dùng bấm Hủy trong lúc initSubmission đang chạy, hủy phiên trên server ngay để giải phóng quota
        if (controller.signal.aborted) {
          void abortSession(initRes.sessionId).catch(() => {});
          return;
        }

        const session: LargeSession = {
          sessionId: initRes.sessionId,
          fileId: initRes.fileId,
          documentVersion: 1,
          expiresAt: initRes.expiresAt,
          reservedBytes: initRes.fileSizeBytes,
          protocol: initRes.protocol as any,
          directUploadUrl: initRes.directUploadUrl || undefined,
          recommendedChunkSizeBytes: initRes.partSizeBytes,
          isLargeFile: true,
          partSizeBytes: initRes.partSizeBytes,
          totalParts: initRes.totalParts,
          maxConcurrency: 1,
          idleExpiresAt: initRes.expiresAt,
          absoluteExpiresAt: initRes.expiresAt,
        };

        const baseTransport = createTransport(session, {} as any, `doc-sub-${initRes.sessionId}`);
        let completedResult: DocumentSubmissionResultDto | null = null;
        let completeError: Error | null = null;

        const submissionTransport = {
          ...baseTransport,
          complete: async () => {
            try {
              completedResult = await documentApi.completeSubmission(session.sessionId);
            } catch (e) {
              completeError = e instanceof Error ? e : new Error(String(e));
              throw e;
            }
            return {
              fileId: completedResult.fileEntryId ?? completedResult.fileId ?? session.fileId,
              documentVersion: 1,
            };
          },
        };

        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const finishResolve = () => {
            if (settled) return;
            settled = true;
            controller.signal.removeEventListener('abort', onAbort);
            resolve();
          };
          const finishReject = (err: unknown) => {
            if (settled) return;
            settled = true;
            controller.signal.removeEventListener('abort', onAbort);
            reject(err);
          };

          const uploader = new LargeFileUploader(
            archive,
            session,
            submissionTransport,
            (event) => {
              if (event.type === 'progress') {
                const pct = Math.round((event.uploaded * 100) / event.total);
                if (isCurrent()) setUploadPercent(pct);
              } else if (event.type === 'state') {
                if (event.state === 'sending' || event.state === 'completing') {
                  if (isCurrent()) setIsPaused(false);
                } else if (event.state === 'paused') {
                  if (isCurrent()) {
                    setIsPaused(true);
                    setErrorMessage(
                      'Kết nối bị gián đoạn sau nhiều lần thử lại. Bạn có thể bấm "Tiếp tục" để tải tiếp phần còn lại.'
                    );
                  }
                } else if (event.state === 'done') {
                  if (isCurrent()) setIsPaused(false);
                  finishResolve();
                } else if (event.state === 'cancelled') {
                  if (isCurrent()) setIsPaused(false);
                  const cancelErr = new Error('Đã hủy tải lên.');
                  cancelErr.name = 'AbortError';
                  finishReject(cancelErr);
                } else if (event.state === 'error') {
                  if (isCurrent()) setIsPaused(false);
                  finishReject(completeError ?? new Error(event.error?.message || 'Tải lên tệp lớn thất bại.'));
                }
              }
            }
          );

          if (isCurrent()) {
            uploaderRef.current = uploader;
          }
          const onAbort = () => {
            void uploader.cancel();
          };
          controller.signal.addEventListener('abort', onAbort, { once: true });

          if (controller.signal.aborted) {
            onAbort();
            return;
          }

          uploader.start().catch(finishReject);
        });

        if (!completedResult) {
          throw new Error('Không thể hoàn tất nộp tài liệu dung lượng lớn.');
        }

        result = completedResult;
      } else {
        // ── NHÁNH 1: TỆP NHỎ (Upload trực tiếp 1 bước có quét ClamAV) ──────────────
        result = await documentApi.uploadWithMetadata(
          {
            file: fileToSubmit,
            parentFolderId: parentFolderId || null,
            ...toRetentionFields(effectiveRetentionDays),
            title: title.trim(),
            releaseYear: releaseYear || new Date().getFullYear(),
            releaseMonth: releaseMonth || (new Date().getMonth() + 1),
            releaseDay: releaseDay || new Date().getDate(),
            keywords: keywords.trim() || null,
            abstract: abstract.trim() || null,
            description: description.trim() || null,
            replaceFileId: replaceFileId || null,
            drive,
            departmentId: departmentId || null,
          },
          (percent) => {
            if (isCurrent()) setUploadPercent(percent);
          },
          controller.signal
        );
      }

      if (onSuccess) {
        onSuccess(result);
      }
      if (isCurrent()) {
        resetForm();
        onClose();
      }
    } catch (err: any) {
      // Người dùng bấm Hủy — không hiện thông báo lỗi
      if (err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      if (!isCurrent()) return;
      const msg =
        err?.message ||
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        'Đã có lỗi xảy ra trong quá trình nộp tài liệu.';
      setErrorMessage(msg);
    } finally {
      if (isCurrent()) {
        uploaderRef.current = null;
        abortRef.current = null;
        setIsPaused(false);
        setIsSubmitting(false);
      }
    }
  };

  const { inspectAndResolveConflicts, isCheckingConflicts, conflictModalProps } = useFileConflictResolver({
    onReadyToUpload: (prepared) => {
      const target = prepared[0];
      if (target) {
        void executeSubmit(target.file, target.replaceFileId);
      }
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        err?.message ||
        'Không thể kiểm tra trùng tên tệp.';
      setErrorMessage(msg);
    },
  });

  const handleResume = () => {
    if (!uploaderRef.current) return;
    setIsPaused(false);
    setErrorMessage('');
    void uploaderRef.current.resume().catch((err: any) => {
      setErrorMessage(err?.message || 'Không thể tiếp tục tải lên tệp lớn.');
    });
  };

  const handleClose = () => {
    if (isSubmitting) {
      runIdRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      uploaderRef.current = null;
    }
    if (!isCheckingConflicts) {
      resetForm();
      onClose();
    }
  };

  if (!isOpen) return null;

  const handleFileChange = (file: File) => {
    setSelectedFile(file);
    setErrorMessage('');
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage('Vui lòng chọn một tệp tài liệu để nộp.');
      return;
    }
    if (effectiveRetentionDays === null) {
      setErrorMessage('Vui lòng chọn thời hạn lưu trữ hoặc chọn lưu trữ vô thời hạn.');
      return;
    }

    setErrorMessage('');
    await inspectAndResolveConflicts([selectedFile], {
      drive,
      departmentId,
      folderId: parentFolderId ?? null,
    });
  };

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Tạo Hồ Sơ Tài Liệu Mới</h3>
              <p className="text-xs text-slate-500">Tải tệp và khai báo thông tin tài liệu trong một bước duy nhất</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={isSubmitting}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm animate-in fade-in">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* 1. Khu vực chọn / kéo thả File */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              1. Tệp đính kèm <span className="text-rose-500">*</span>
            </label>
            {!selectedFile ? (
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all duration-200 ${dragActive
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/60'
                  }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileChange(e.target.files[0]);
                    }
                  }}
                />
                <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  Kéo thả tệp vào đây hoặc <span className="text-blue-600 underline">chọn từ thiết bị</span>
                </p>
                <p className="text-xs text-slate-400 mt-1">Hỗ trợ PDF, Word, Excel, Slide, Ảnh, Tệp nén v.v.</p>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="truncate">
                    <p className="text-sm font-semibold text-slate-900 truncate">{selectedFile.name}</p>
                    <p className="text-xs text-slate-500">{formatBytes(selectedFile.size)}</p>
                  </div>
                </div>
                {!isSubmitting && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors cursor-pointer"
                    title="Hủy chọn tệp"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. Tiêu đề tài liệu */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              2. Tiêu đề tài liệu
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nhập tiêu đề hoặc tên tài liệu rõ nghĩa..."
              disabled={isSubmitting}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </div>

          {/* 3. Tác giả (Author Badge readonly) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                3. Tác giả (Người nộp)
              </label>
              <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                Xác thực danh tính tài khoản
              </span>
            </div>
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-slate-100/80 border border-slate-200/80 text-slate-700 text-sm">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-900">{user?.fullName || 'Người dùng'}</span>
              <span className="text-xs text-slate-500">({user?.email})</span>
              <span className="ml-auto text-[11px] bg-slate-200 text-slate-700 font-medium px-2 py-0.5 rounded-md">
                Chỉ đọc
              </span>
            </div>
          </div>

          {/* 4. Thời điểm phát hành (Cố định tự động lấy ngày hiện tại) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                4. Thời điểm phát hành
              </label>
              <span className="text-[11px] text-blue-600 font-medium flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> Tự động lấy ngày hiện tại
              </span>
            </div>
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-slate-100/80 border border-slate-200/80 text-slate-700 text-sm">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-900">
                Ngày {String(releaseDay).padStart(2, '0')}/{String(releaseMonth).padStart(2, '0')}/{releaseYear}
              </span>
              <span className="text-xs text-slate-500">(Ghi nhận thời điểm nộp văn bản)</span>
              <span className="ml-auto text-[11px] bg-slate-200 text-slate-700 font-medium px-2 py-0.5 rounded-md">
                Chỉ đọc
              </span>
            </div>
          </div>

          {/* 5. Từ khóa (Keywords) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              5. Từ khóa tìm kiếm (Keywords)
            </label>
            <div className="relative">
              <Tag className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="Nhập các từ khóa phân tách bằng dấu phẩy (vd: hợp đồng, tài chính, 2026)..."
                disabled={isSubmitting}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
          </div>

          {/* 6. Tóm tắt nội dung (Abstract) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              6. Tóm tắt nội dung (Abstract)
            </label>
            <textarea
              rows={2}
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              placeholder="Tóm tắt ngắn gọn nội dung cốt lõi của tài liệu..."
              disabled={isSubmitting}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
            />
          </div>

          {/* 7. Mô tả chi tiết (Description) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              7. Ghi chú / Mô tả chi tiết
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú thêm về phiên bản, phòng ban liên quan hoặc lưu ý..."
              disabled={isSubmitting}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
            />
          </div>

          {/* 8. Thời hạn lưu trữ (Uploader-Driven Retention) */}
          <RetentionSelector
            value={effectiveRetentionDays}
            onChange={setEffectiveRetentionDays}
            disabled={isSubmitting}
            label="8. Thời hạn lưu trữ chủ động"
          />

          {/* Thanh Tiến Trình Khi Đang Upload */}
          {isSubmitting && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-semibold flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isPaused ? 'bg-amber-500' : 'bg-blue-600 animate-pulse'
                    }`}
                  />
                  {isPaused
                    ? 'Tải lên đang tạm dừng do gián đoạn mạng'
                    : 'Đang tải lên và kiểm tra an toàn dữ liệu...'}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-blue-600">{uploadPercent}%</span>
                  {isPaused && (
                    <button
                      type="button"
                      onClick={handleResume}
                      className="px-3 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-full transition-colors cursor-pointer"
                    >
                      Tiếp tục
                    </button>
                  )}
                </div>
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className={`${isPaused ? 'bg-amber-500' : 'bg-blue-600'} h-full transition-all duration-300 rounded-full`}
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleClose}
              disabled={isCheckingConflicts}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Dừng tải lên' : 'Hủy bỏ'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isCheckingConflicts || !selectedFile}
              className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-md shadow-blue-500/20 transition-all cursor-pointer"
            >
              {isSubmitting || isCheckingConflicts ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isCheckingConflicts ? 'Đang kiểm tra...' : 'Đang xử lý...'}</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Tạo hồ sơ tài liệu</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
    <FileConflictModal {...conflictModalProps} />
    </>
  );
};

