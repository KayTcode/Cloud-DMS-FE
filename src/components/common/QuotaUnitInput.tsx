import React, { useId } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  QuotaUnit,
  UNIT_BYTES,
  unitToBytes,
  bytesToUnit,
  convertBetweenUnits,
  formatQuotaAuto,
  formatQuotaWithUnit,
} from '@/utils/quotaUnitUtils';

export interface QuotaUnitInputProps {
  value: number | null;
  unit: QuotaUnit;
  onChange: (value: number, unit: QuotaUnit, bytes: number) => void;
  onEmpty?: (unit: QuotaUnit) => void;
  preservePrecision?: boolean;
  showHints?: boolean;
  allowedUnits?: QuotaUnit[];
  maxBytes?: number;
  minBytes?: number;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  helperText?: string;
  error?: string | null;
  className?: string;
  placeholder?: string;
  autoConvertOnUnitChange?: boolean;
}

export const QuotaUnitInput: React.FC<QuotaUnitInputProps> = ({
  value,
  unit,
  onChange,
  onEmpty,
  preservePrecision = false,
  showHints = true,
  allowedUnits = ['MB', 'GB', 'TB'],
  maxBytes,
  minBytes = 0,
  label,
  required = false,
  disabled = false,
  helperText,
  error,
  className = '',
  placeholder = 'Nhập dung lượng...',
  autoConvertOnUnitChange = true,
}) => {
  const inputId = useId();
  const currentBytes = unitToBytes(value ?? 0, unit);
  const isOverMax = maxBytes !== undefined && maxBytes >= 0 && value !== null && currentBytes > maxBytes;
  const isUnderMin = value !== null && currentBytes < minBytes;
  const hasError = !!error || isOverMax || isUnderMin;

  // Sử lý khi nhập số rồi đổi qua bye
  const handleValueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const num = raw.trim() === '' ? NaN : Number(raw);
    if (!Number.isFinite(num) && onEmpty) { onEmpty(unit); return; }
    let safeNum = Number.isFinite(num) ? num : 0;
    if (minBytes >= 0 && safeNum < 0) safeNum = 0;
    const bytes = unitToBytes(safeNum, unit);
    onChange(safeNum, unit, bytes);
  };

  // Sử lý khi đổi đơn vị
  const handleUnitChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newUnit = e.target.value as QuotaUnit;
    if (newUnit === unit) return;

    if (value === null) { onEmpty?.(newUnit); return; }
    if (autoConvertOnUnitChange && value > 0) {
      const converted = preservePrecision ? value * UNIT_BYTES[unit] / UNIT_BYTES[newUnit]
        : convertBetweenUnits(value, unit, newUnit, newUnit === 'MB' ? 0 : 2);
      const bytes = unitToBytes(converted, newUnit);
      onChange(converted, newUnit, bytes);
    } else {
      const bytes = unitToBytes(value, newUnit);
      onChange(value, newUnit, bytes);
    }
  };

  // Quy đổi tương đương để hiển thị phụ
  let equivalentText = '';
  if (value !== null && value > 0) {
    if (unit === 'MB' && value >= 100) {
      equivalentText = `≈ ${(value / 1024).toFixed(2)} GB`;
    } else if (unit === 'TB') {
      equivalentText = `≈ ${(value * 1024).toLocaleString()} GB`;
    } else if (unit === 'GB' && value >= 1024) {
      equivalentText = `≈ ${(value / 1024).toFixed(2)} TB`;
    }
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="flex items-center justify-between">
          <label htmlFor={inputId} className="block text-[11px] font-bold text-slate-700">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          {showHints && maxBytes !== undefined && maxBytes > 0 && (
            <span className="text-[10px] text-slate-500 font-mono">
              Tối đa: <strong className="text-emerald-700">{formatQuotaWithUnit(maxBytes, unit, unit === 'MB' ? 0 : 1)}</strong>
              {unit !== 'GB' && ` (${formatQuotaAuto(maxBytes)})`}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <input
            id={inputId}
            type="number"
            min={0}
            step="any"
            value={value !== null && Number.isFinite(value) ? value : ''}
            required={required}
            onKeyDown={(e) => {
              if (minBytes >= 0 && (e.key === '-' || e.key === 'e' || e.key === 'E')) {
                e.preventDefault();
              }
            }}
            onChange={handleValueChange}
            disabled={disabled}
            placeholder={placeholder}
            className={`w-full text-xs border rounded-lg px-3 py-2 bg-white text-slate-900 font-mono focus:outline-none focus:ring-2 transition-all ${hasError
                ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500 text-rose-700 font-bold'
                : 'border-slate-200 focus:ring-blue-500/20 focus:border-blue-500'
              } disabled:bg-slate-100 disabled:text-slate-400`}
          />
          {showHints && equivalentText && !hasError && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 font-mono pointer-events-none">
              {equivalentText}
            </span>
          )}
        </div>

        {/* Unit Selector */}
        <div className="w-24 shrink-0">
          <select
            aria-label="Đơn vị dung lượng"
            value={unit}
            onChange={handleUnitChange}
            disabled={disabled}
            className="w-full text-xs font-bold border border-slate-200 rounded-lg px-2.5 py-2 bg-slate-50 hover:bg-slate-100 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer font-mono"
          >
            {allowedUnits.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
      </div>

      {/* Validation / Helper Text */}
      {error ? (
        <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : isOverMax ? (
        <p className="text-[11px] text-rose-600 font-medium flex items-center gap-1 mt-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Vượt quá dung lượng khả dụng ({formatQuotaWithUnit(maxBytes!, unit, unit === 'MB' ? 0 : 1)}
            {unit !== 'GB' && ` ~ ${formatQuotaAuto(maxBytes!)}`}). Vui lòng giảm bớt.
          </span>
        </p>
      ) : isUnderMin ? (
        <p className="text-[11px] text-amber-600 font-medium flex items-center gap-1 mt-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Hạn mức tối thiểu yêu cầu là {formatQuotaWithUnit(minBytes, unit)}.</span>
        </p>
      ) : showHints && helperText ? (
        <p className="text-[11px] text-slate-400 mt-1">{helperText}</p>
      ) : null}
    </div>
  );
};
export default QuotaUnitInput;

