import React, { useState, useEffect } from 'react';
import { X, HardDrive, AlertCircle, Info } from 'lucide-react';
import { quotaApi } from '../api/quotaApi';
import { QuotaRequestDto } from '../types/quota.types';
import { QuotaUnit, UNIT_BYTES, unitToBytes } from '@/utils/quotaUnitUtils';

const MAX_REQUESTED_ADDITIONAL_BYTES = 8191 * UNIT_BYTES.TB;

interface RequestQuotaModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentQuotaBytes?: number;
  onSuccess: (request: QuotaRequestDto) => void;
  initialRequestedBytes?: number;
}

export const RequestQuotaModal: React.FC<RequestQuotaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialRequestedBytes,
}) => {
  const [requestedAmount, setRequestedAmount] = useState<number>(0);
  const [requestedUnit, setRequestedUnit] = useState<QuotaUnit>('GB');
  const [reason, setReason] = useState<string>('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const validateReason = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Vui lòng nhập lý do yêu cầu tăng dung lượng ';
    }
    return null;
  };

  // Reset form mỗi khi mở modal; nếu mở từ luồng top-up thì điền sẵn đúng phần còn thiếu.
  useEffect(() => {
    if (!isOpen) return;

    setReason('');
    setReasonError(null);
    setErrorMessage(null);

    if (initialRequestedBytes && initialRequestedBytes > 0) {
      if (initialRequestedBytes < UNIT_BYTES.GB) {
        setRequestedUnit('MB');
        setRequestedAmount(Math.max(1, Math.ceil(initialRequestedBytes / UNIT_BYTES.MB)));
      } else if (initialRequestedBytes >= UNIT_BYTES.TB) {
        setRequestedUnit('TB');
        setRequestedAmount(Math.ceil(initialRequestedBytes / UNIT_BYTES.TB));
      } else {
        setRequestedUnit('GB');
        setRequestedAmount(Math.ceil(initialRequestedBytes / UNIT_BYTES.GB));
      }
    } else {
      setRequestedUnit('GB');
      setRequestedAmount(0);
    }
  }, [isOpen, initialRequestedBytes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const rawBytes = unitToBytes(requestedAmount, requestedUnit);
    const requestedBytes = Math.round(rawBytes);

    if (!Number.isFinite(rawBytes) || !Number.isSafeInteger(requestedBytes) || requestedBytes > MAX_REQUESTED_ADDITIONAL_BYTES) {
      setErrorMessage('Dung lượng yêu cầu thêm không được vượt quá 8,191 TB.');
      return;
    }

    if (!requestedAmount || requestedBytes <= 0) {
      setErrorMessage(`Vui lòng nhập dung lượng muốn xin thêm lớn hơn 0 ${requestedUnit}.`);
      return;
    }

    const reasonValidationError = validateReason(reason);
    if (reasonValidationError) {
      setReasonError(reasonValidationError);
      return;
    }
    setReasonError(null);

    try {
      setIsLoading(true);
      const newRequest = await quotaApi.createRequest({
        requestedAdditionalBytes: requestedBytes,
        isTemporary: false,
        expiresAt: null,
        reason: reason.trim(),
      });

      onSuccess(newRequest);
      onClose();
    } catch (err: any) {
      console.error('Lỗi gửi yêu cầu tăng quota:', err);
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Không thể gửi yêu cầu tăng quota. Vui lòng thử lại sau.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs ${!isOpen ? 'hidden' : ''}`}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-quota-title"
        className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl p-6 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 id="request-quota-title" className="font-bold text-slate-900 text-base">
                Yêu cầu cấp thêm dung lượng
              </h3>
              <p className="text-xs text-slate-500">
                Gửi yêu cầu đến người quản lý trực tiếp để phê duyệt
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thông báo lỗi nếu có */}
        {errorMessage && (
          <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-700">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {/* Nhập dung lượng xin thêm */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Dung lượng muốn xin thêm
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={requestedAmount || ''}
                onChange={(e) => setRequestedAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent font-medium"
              />
              <select
                value={requestedUnit}
                onChange={(e) => setRequestedUnit(e.target.value as QuotaUnit)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent font-semibold text-slate-700 bg-white cursor-pointer"
                aria-label="Đơn vị dung lượng"
              >
                <option value="MB">MB</option>
                <option value="GB">GB</option>
                <option value="TB">TB</option>
              </select>
            </div>
          </div>

          {/* Lý do xin tăng */}
          <div>
            <label htmlFor="request-quota-reason" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Lý do yêu cầu <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="request-quota-reason"
              required
              rows={3}
              value={reason}
              onChange={(e) => {
                const nextValue = e.target.value;
                setReason(nextValue);
                if (reasonError) {
                  setReasonError(validateReason(nextValue));
                }
              }}
              onBlur={() => setReasonError(validateReason(reason))}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? 'request-quota-reason-error' : undefined}

              className={`w-full px-3 py-2 text-xs border rounded-xl focus:outline-none focus:ring-2 focus:border-transparent resize-none ${reasonError
                ? 'border-rose-400 bg-rose-50/30 focus:ring-rose-500'
                : 'border-slate-200 focus:ring-blue-500'
                }`}
            />
            {reasonError && (
              <p id="request-quota-reason-error" role="alert" className="mt-1.5 flex items-start gap-1.5 text-[11px] text-rose-600">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{reasonError}</span>
              </p>
            )}
          </div>

          <div className="p-2.5 bg-blue-50/60 rounded-xl flex items-start gap-2 text-[11px] text-blue-700">
            <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <span>
              Yêu cầu sẽ được chuyển đến người quản lý trực tiếp duyệt. Bạn chỉ có thể gửi 1 yêu cầu trong khi đang chờ duyệt.
            </span>
          </div>

          {/* Footer buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={isLoading}
              onClick={onClose}
              className="px-5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-6 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-full shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Đang gửi...</span>
                </>
              ) : (
                <span>Gửi yêu cầu</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
