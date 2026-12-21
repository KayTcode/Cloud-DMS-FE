import React, { useState } from 'react';
import { Pencil, X, AlertCircle } from 'lucide-react';
import { quotaApi } from '../api/quotaApi';
import { QuotaRequestDto } from '../types/quota.types';
import { QuotaUnit, unitToBytes, formatQuotaAuto, UNIT_BYTES } from '@/utils/quotaUnitUtils';

const MAX_REQUESTED_ADDITIONAL_BYTES = 8191 * UNIT_BYTES.TB;

export interface EditQuotaRequestModalProps {
  request: QuotaRequestDto;
  onClose: () => void;
  onSuccess: (updated: QuotaRequestDto) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

/** Modal chỉnh sửa yêu cầu tăng quota đang ở trạng thái Pending */
export const EditQuotaRequestModal: React.FC<EditQuotaRequestModalProps> = ({
  request,
  onClose,
  onSuccess,
  onShowToast,
}) => {
  const initUnit: QuotaUnit =
    request.requestedAdditionalBytes < UNIT_BYTES.GB
      ? 'MB'
      : request.requestedAdditionalBytes >= UNIT_BYTES.TB
        ? 'TB'
        : 'GB';
  const initAmount =
    initUnit === 'MB'
      ? Math.max(1, Math.ceil(request.requestedAdditionalBytes / UNIT_BYTES.MB))
      : initUnit === 'TB'
        ? Math.ceil(request.requestedAdditionalBytes / UNIT_BYTES.TB)
        : Math.ceil(request.requestedAdditionalBytes / UNIT_BYTES.GB);

  const [amount, setAmount] = useState<number>(initAmount);
  const [unit, setUnit] = useState<QuotaUnit>(initUnit);
  const [reason, setReason] = useState(request.reason);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateReason = (value: string): string | null => {
    if (!value.trim()) {
      return 'Vui lòng nhập lý do yêu cầu tăng dung lượng.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const rawBytes = unitToBytes(amount, unit);
    const bytes = Math.round(rawBytes);

    if (!Number.isFinite(rawBytes) || !Number.isSafeInteger(bytes) || bytes > MAX_REQUESTED_ADDITIONAL_BYTES) {
      setError('Dung lượng yêu cầu thêm không được vượt quá 8,191 TB.');
      return;
    }

    if (!amount || bytes <= 0) {
      setError(`Vui lòng nhập dung lượng muốn xin thêm lớn hơn 0 ${unit}.`);
      return;
    }

    const reasonValidationError = validateReason(reason);
    if (reasonValidationError) {
      setReasonError(reasonValidationError);
      return;
    }
    setReasonError(null);

    try {
      setIsSaving(true);
      const updated = await quotaApi.updateRequest(request.id, {
        requestedAdditionalBytes: bytes,
        reason: reason.trim(),
      });
      onSuccess(updated);
      onShowToast?.('Đã cập nhật yêu cầu thành công.', 'success');
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Không thể cập nhật yêu cầu.';
      setError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Chỉnh sửa yêu cầu</h3>
              <p className="text-[11px] text-slate-500">Đổi dung lượng hoặc lý do xin thêm</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Dung lượng mới muốn xin thêm
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={0.01}
                step="any"
                required
                value={amount || ''}
                onChange={(e) => setAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder={`Nhập số ${unit} cần thêm...`}
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as QuotaUnit)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold text-slate-700 bg-white cursor-pointer"
                aria-label="Đơn vị dung lượng"
              >
                <option value="MB">MB</option>
                <option value="GB">GB</option>
                <option value="TB">TB</option>
              </select>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Tương đương {formatQuotaAuto(unitToBytes(amount || 0, unit))}
            </div>
          </div>

          <div>
            <label htmlFor="edit-quota-reason" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Lý do <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="edit-quota-reason"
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
              aria-describedby={reasonError ? 'edit-quota-reason-error' : undefined}
              className={`w-full px-3 py-2 text-xs border rounded-xl focus:outline-none focus:ring-2 focus:border-transparent resize-none ${
                reasonError
                  ? 'border-rose-400 bg-rose-50/30 focus:ring-rose-500'
                  : 'border-slate-200 focus:ring-blue-500'
              }`}
            />
            {reasonError && (
              <p id="edit-quota-reason-error" role="alert" className="mt-1.5 flex items-start gap-1.5 text-[11px] text-rose-600">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{reasonError}</span>
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-full shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                'Lưu thay đổi'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
