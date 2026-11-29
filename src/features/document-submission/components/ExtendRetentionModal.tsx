import React, { useState, useEffect } from 'react';
import {
  X,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  PlusCircle,
  Loader2,
} from 'lucide-react';
import { documentApi } from '../api/documentApi';
import { DocumentDetailsDto } from '../types/document.types';
import {
  DEFAULT_RETENTION_DAYS,
  RetentionSelector,
  computeExpiryDateFromDays,
} from '@/components/upload/RetentionSelector';

interface ExtendRetentionModalProps {
  details: DocumentDetailsDto | null;
  fileId?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const EXTEND_OPTIONS = [
  { label: '+30 ngày (1 tháng)', value: 30 },
  { label: '+60 ngày (2 tháng)', value: 60 },
  { label: '+90 ngày (3 tháng)', value: 90 },
  { label: '+180 ngày (6 tháng)', value: 180 },
  { label: '+365 ngày (1 năm)', value: 365 },
  { label: 'Tùy chỉnh...', value: -1 },
];

function formatDateInputValue(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const ExtendRetentionModal: React.FC<ExtendRetentionModalProps> = ({
  details,
  fileId,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'extend' | 'set'>('extend');
  const [setMethod, setSetMethod] = useState<'days' | 'date'>('days');
  const [selectedOption, setSelectedOption] = useState<number>(30);
  const [customDays, setCustomDays] = useState<number>(45);
  const [resetDays, setResetDays] = useState<number>(DEFAULT_RETENTION_DAYS);
  const [exactDate, setExactDate] = useState<string>(() =>
    formatDateInputValue(computeExpiryDateFromDays(DEFAULT_RETENTION_DAYS))
  );
  const [currentDetails, setCurrentDetails] = useState<DocumentDetailsDto | null>(details);
  const [isFetching, setIsFetching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const targetFileId =
    fileId ||
    (typeof details === 'string' ? details : (details as any)?.fileId || (details as any)?.id) ||
    currentDetails?.fileId;

  useEffect(() => {
    if (!isOpen) {
      setCurrentDetails(null);
      setErrorMessage('');
      setIsFetching(false);
      setMode('extend');
      setSetMethod('days');
      setResetDays(DEFAULT_RETENTION_DAYS);
      setExactDate(formatDateInputValue(computeExpiryDateFromDays(DEFAULT_RETENTION_DAYS)));
      return;
    }

    if (typeof details === 'object' && details !== null && details.fileId) {
      setCurrentDetails(details);
      return;
    }

    if (targetFileId) {
      let isMounted = true;
      setIsFetching(true);
      setErrorMessage('');

      documentApi
        .getDocumentDetails(targetFileId)
        .then((data) => {
          if (isMounted) setCurrentDetails(data);
        })
        .catch((err) => {
          if (isMounted) {
            console.error('Lỗi khi nạp chi tiết để gia hạn:', err);
            setErrorMessage('Không thể tải thông tin hạn lưu trữ hiện tại của tài liệu.');
          }
        })
        .finally(() => {
          if (isMounted) setIsFetching(false);
        });

      return () => {
        isMounted = false;
      };
    }
  }, [isOpen, details, fileId, targetFileId]);

  if (!isOpen || !targetFileId) return null;

  const additionalDays = selectedOption === -1 ? customDays : selectedOption;

  // Tính toán ngày hết hạn mới theo chế độ
  const activeDetails = currentDetails || (typeof details === 'object' ? details : null);
  const currentExpiry = activeDetails?.expiresAt ? new Date(activeDetails.expiresAt) : null;
  const baseDate = currentExpiry && currentExpiry > new Date() ? currentExpiry : new Date();
  const extendExpiryDate = new Date(baseDate);
  extendExpiryDate.setDate(extendExpiryDate.getDate() + additionalDays);

  const parsedExactDate = exactDate ? new Date(`${exactDate}T23:59:59`) : null;
  const newExpiryDate =
    mode === 'extend'
      ? extendExpiryDate
      : setMethod === 'date' && parsedExactDate && !Number.isNaN(parsedExactDate.getTime())
        ? parsedExactDate
        : computeExpiryDateFromDays(resetDays);

  const isShortening =
    mode === 'set' &&
    currentExpiry !== null &&
    newExpiryDate.getTime() < currentExpiry.getTime();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (mode === 'extend') {
      if (additionalDays <= 0 || additionalDays > 3650) {
        setErrorMessage('Số ngày gia hạn thêm phải trong khoảng 1 đến 3.650 ngày.');
        return;
      }
    } else if (setMethod === 'date') {
      if (!parsedExactDate || Number.isNaN(parsedExactDate.getTime()) || parsedExactDate <= new Date()) {
        setErrorMessage('Ngày hết hạn cụ thể phải nằm trong tương lai.');
        return;
      }
      const maxDate = computeExpiryDateFromDays(3650);
      if (parsedExactDate > maxDate) {
        setErrorMessage('Thời hạn lưu trữ tối đa không vượt quá 3.650 ngày kể từ hôm nay.');
        return;
      }
    } else if (resetDays <= 0 || resetDays > 3650) {
      setErrorMessage('Số ngày lưu trữ phải trong khoảng 1 đến 3.650 ngày.');
      return;
    }

    setIsSubmitting(true);

    try {
      if (mode === 'extend') {
        await documentApi.extendRetention({
          fileId: targetFileId,
          additionalDays,
        });
      } else if (setMethod === 'date' && parsedExactDate) {
        await documentApi.updateRetention({
          fileId: targetFileId,
          expiresAtUtc: parsedExactDate.toISOString(),
        });
      } else {
        await documentApi.updateRetention({
          fileId: targetFileId,
          retentionDays: resetDays,
        });
      }

      if (onSuccess) {
        onSuccess();
      }
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        err?.message ||
        'Đã có lỗi xảy ra khi cập nhật thời hạn lưu trữ.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-500/20">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Điều Chỉnh Thời Hạn Lưu Trữ</h3>
              <p className="text-xs text-slate-500 truncate max-w-xs">
                {activeDetails?.fileName || 'Cập nhật vòng đời tệp tin'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {isFetching ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
            <p className="text-sm font-medium">Đang kiểm tra thời hạn lưu trữ của tệp...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {errorMessage && (
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Chuyển chế độ: Cộng thêm ngày vs Đặt lại / Rút ngắn */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/80 text-xs font-semibold">
              <button
                type="button"
                onClick={() => { setMode('extend'); setErrorMessage(''); }}
                className={`py-2 px-3 rounded-lg transition-all cursor-pointer ${
                  mode === 'extend'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gia hạn thêm (+ngày)
              </button>
              <button
                type="button"
                onClick={() => { setMode('set'); setErrorMessage(''); }}
                className={`py-2 px-3 rounded-lg transition-all cursor-pointer ${
                  mode === 'set'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đặt lại / Rút ngắn hạn
              </button>
            </div>

            {/* Trực quan hóa So sánh Hạn hiện tại & Hạn mới */}
            <div className={`p-4 rounded-2xl border space-y-2.5 text-xs ${
              isShortening
                ? 'bg-amber-50/70 border-amber-200/80'
                : 'bg-blue-50/70 border-blue-200/80'
            }`}>
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-[11px] text-slate-500 font-medium">Hạn hiện tại</p>
                  <p className="font-semibold text-slate-800 text-xs">
                    {activeDetails?.expiresAt ? new Date(activeDetails.expiresAt).toLocaleDateString('vi-VN') : 'Không giới hạn'}
                  </p>
                </div>
                <div className="text-blue-500 font-bold px-2 text-base">➔</div>
                <div className="space-y-0.5 text-right">
                  <p className="text-[11px] text-blue-600 font-semibold">
                    {mode === 'extend' ? 'Hạn mới sau gia hạn' : 'Hạn mới sau đặt lại'}
                  </p>
                  <p className="font-bold text-blue-900 text-sm">
                    {newExpiryDate.toLocaleDateString('vi-VN')}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-blue-200/60 flex items-center justify-between text-[11px] text-blue-800 font-medium">
                <span>{mode === 'extend' ? 'Cộng thêm:' : isShortening ? 'Lưu ý:' : 'Thời hạn mới:'}</span>
                <span className={`font-bold px-2.5 py-0.5 rounded-full ${
                  isShortening
                    ? 'text-amber-800 bg-amber-100'
                    : 'text-blue-700 bg-blue-100/80'
                }`}>
                  {mode === 'extend'
                    ? `+${additionalDays} ngày`
                    : isShortening
                      ? 'Rút ngắn hơn hạn hiện tại'
                      : setMethod === 'date'
                        ? newExpiryDate.toLocaleDateString('vi-VN')
                        : `${resetDays} ngày từ hôm nay`}
                </span>
              </div>
            </div>

            {mode === 'extend' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                  Chọn khoảng thời gian muốn cộng thêm
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {EXTEND_OPTIONS.map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      onClick={() => setSelectedOption(opt.value)}
                      className={`px-3 py-2 text-xs font-semibold rounded-full border text-center transition-all cursor-pointer ${
                        selectedOption === opt.value
                          ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {selectedOption === -1 && (
                  <div className="flex items-center gap-2 pt-2.5">
                    <span className="text-xs text-slate-600">Số ngày thêm:</span>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={customDays}
                      onChange={(e) => setCustomDays(Math.max(1, Number(e.target.value)))}
                      className="w-24 px-3 py-1.5 rounded-full border border-slate-300 bg-white text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                    />
                    <span className="text-xs text-slate-500">ngày</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => setSetMethod('days')}
                    className={`px-3 py-1.5 rounded-full border cursor-pointer transition-colors ${
                      setMethod === 'days'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Theo số ngày từ hôm nay
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetMethod('date')}
                    className={`px-3 py-1.5 rounded-full border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                      setMethod === 'date'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Chọn ngày cụ thể
                  </button>
                </div>

                {setMethod === 'days' ? (
                  <RetentionSelector
                    value={resetDays}
                    onChange={setResetDays}
                    disabled={isSubmitting}
                    compact
                  />
                ) : (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <label htmlFor="retention-exact-date" className="block text-xs font-semibold text-slate-700">
                      Ngày hết hạn lưu trữ mới
                    </label>
                    <input
                      id="retention-exact-date"
                      type="date"
                      min={formatDateInputValue(computeExpiryDateFromDays(1))}
                      max={formatDateInputValue(computeExpiryDateFromDays(3650))}
                      value={exactDate}
                      disabled={isSubmitting}
                      onChange={(e) => setExactDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              * Sau khi cập nhật thời hạn thành công, mốc cảnh báo nhắc trước khi hết hạn sẽ tự động được thiết lập lại theo chu kỳ mới.
            </p>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 rounded-full cursor-pointer transition-colors"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-full shadow-md shadow-blue-500/20 transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PlusCircle className="w-4 h-4" />
                )}
                <span>
                  {isSubmitting
                    ? 'Đang cập nhật...'
                    : mode === 'extend'
                      ? `Gia hạn (+${additionalDays} ngày)`
                      : 'Cập nhật thời hạn'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
