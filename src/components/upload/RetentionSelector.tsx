import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export const DEFAULT_RETENTION_DAYS = 30;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 3650;

export const RETENTION_PRESETS = [
  { label: '7 ngày', value: 7 },
  { label: '30 ngày (Mặc định)', value: 30 },
  { label: '90 ngày (3 tháng)', value: 90 },
  { label: '180 ngày (6 tháng)', value: 180 },
  { label: '365 ngày (1 năm)', value: 365 },
] as const;

export type CustomRetentionUnit = 'days' | 'months' | 'years';

export function clampRetentionDays(days: number): number {
  if (!Number.isFinite(days)) return DEFAULT_RETENTION_DAYS;
  return Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, Math.round(days)));
}

export function customToRetentionDays(value: number, unit: CustomRetentionUnit): number {
  const safeVal = Math.max(1, Math.floor(Number.isFinite(value) ? value : 1));
  const target = new Date();
  const now = target.getTime();
  if (unit === 'years') {
    target.setFullYear(target.getFullYear() + safeVal);
  } else if (unit === 'months') {
    target.setMonth(target.getMonth() + safeVal);
  } else {
    target.setDate(target.getDate() + safeVal);
  }
  const diffDays = Math.round((target.getTime() - now) / (1000 * 60 * 60 * 24));
  return clampRetentionDays(diffDays);
}

export function computeExpiryDateFromDays(days: number, baseDate: Date = new Date()): Date {
  const result = new Date(baseDate.getTime());
  result.setDate(result.getDate() + clampRetentionDays(days));
  return result;
}

export interface RetentionBadgeInfo {
  label: string;
  title: string;
  tone: 'expired' | 'urgent' | 'warning' | 'normal';
}

export function getRetentionBadgeInfo(expiresAt?: string | null): RetentionBadgeInfo | null {
  if (!expiresAt) return null;
  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) return null;

  const diffMs = expiry.getTime() - Date.now();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const formattedDate = expiry.toLocaleDateString('vi-VN');

  if (daysLeft <= 0) {
    return {
      label: 'Đến hạn hôm nay',
      title: `Hết hạn lưu trữ: ${formattedDate}`,
      tone: 'expired',
    };
  }
  if (daysLeft <= 3) {
    return {
      label: `Còn ${daysLeft} ngày`,
      title: `Hết hạn lưu trữ: ${formattedDate}`,
      tone: 'urgent',
    };
  }
  if (daysLeft <= 7) {
    return {
      label: `Còn ${daysLeft} ngày`,
      title: `Hết hạn lưu trữ: ${formattedDate}`,
      tone: 'warning',
    };
  }
  return {
    label: `Hạn: ${formattedDate}`,
    title: `Hết hạn sau ${daysLeft} ngày (${formattedDate})`,
    tone: 'normal',
  };
}

export interface RetentionSelectorProps {
  value: number;
  onChange: (days: number) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
  compact?: boolean;
}

export const RetentionSelector: React.FC<RetentionSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  label = 'Thời hạn lưu trữ chủ động',
  hint = '* Hệ thống sẽ gửi thông báo nhắc trước 7 ngày khi tệp sắp đến hạn (tối đa 3.650 ngày / 10 năm).',
  compact = false,
}) => {
  const isPresetValue = RETENTION_PRESETS.some((p) => p.value === value);
  const [isCustomMode, setIsCustomMode] = useState<boolean>(() => !isPresetValue);
  const [customValue, setCustomValue] = useState<number>(() => clampRetentionDays(value));
  const [customUnit, setCustomUnit] = useState<CustomRetentionUnit>('days');

  useEffect(() => {
    const matchesPreset = RETENTION_PRESETS.some((p) => p.value === value);
    if (!matchesPreset) {
      setIsCustomMode(true);
      setCustomUnit('days');
      setCustomValue(clampRetentionDays(value));
    } else if (value === DEFAULT_RETENTION_DAYS && isCustomMode && customValue === DEFAULT_RETENTION_DAYS) {
      setIsCustomMode(false);
    }
  }, [value]);

  const effectiveDays = clampRetentionDays(value);
  const estimatedExpiryDate = computeExpiryDateFromDays(effectiveDays);

  const handleSelectPreset = (presetDays: number) => {
    setIsCustomMode(false);
    onChange(presetDays);
  };

  const handleSelectCustom = () => {
    setIsCustomMode(true);
    setCustomUnit('days');
    setCustomValue(effectiveDays);
  };

  const handleCustomValueChange = (nextRaw: number) => {
    const safeRaw = Math.max(1, Number.isFinite(nextRaw) ? Math.floor(nextRaw) : 1);
    const maxForUnit = customUnit === 'years' ? 10 : customUnit === 'months' ? 120 : MAX_RETENTION_DAYS;
    const boundedRaw = Math.min(maxForUnit, safeRaw);
    setCustomValue(boundedRaw);
    onChange(customToRetentionDays(boundedRaw, customUnit));
  };

  const handleCustomUnitChange = (nextUnit: CustomRetentionUnit) => {
    setCustomUnit(nextUnit);
    const maxForUnit = nextUnit === 'years' ? 10 : nextUnit === 'months' ? 120 : MAX_RETENTION_DAYS;
    const boundedRaw = Math.min(maxForUnit, Math.max(1, customValue));
    setCustomValue(boundedRaw);
    onChange(customToRetentionDays(boundedRaw, nextUnit));
  };

  return (
    <div className={`${compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'} rounded-xl bg-blue-50/60 border border-blue-100`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-blue-600 shrink-0" />
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            {label}
          </span>
        </div>
        <span className="text-xs font-semibold text-blue-700" data-testid="retention-estimated-expiry">
          Hết hạn: {estimatedExpiryDate.toLocaleDateString('vi-VN')} ({effectiveDays} ngày)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {RETENTION_PRESETS.map((opt) => {
          const active = !isCustomMode && effectiveDays === opt.value;
          return (
            <button
              type="button"
              key={opt.value}
              disabled={disabled}
              onClick={() => handleSelectPreset(opt.value)}
              className={`px-3 py-2 text-xs font-semibold rounded-full border transition-all cursor-pointer text-center disabled:opacity-50 ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          onClick={handleSelectCustom}
          className={`px-3 py-2 text-xs font-semibold rounded-full border transition-all cursor-pointer text-center disabled:opacity-50 ${
            isCustomMode
              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          Tùy chỉnh...
        </button>
      </div>

      {isCustomMode && (
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <label htmlFor="retention-custom-value" className="text-xs text-slate-600 font-medium">
            Nhập thời hạn:
          </label>
          <input
            id="retention-custom-value"
            type="number"
            min={1}
            max={customUnit === 'years' ? 10 : customUnit === 'months' ? 120 : MAX_RETENTION_DAYS}
            value={customValue}
            disabled={disabled}
            onChange={(e) => handleCustomValueChange(Number(e.target.value))}
            className="w-24 px-3 py-1.5 rounded-full border border-slate-300 bg-white text-sm text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-center shadow-2xs font-semibold"
          />
          <select
            aria-label="Đơn vị thời hạn lưu trữ"
            value={customUnit}
            disabled={disabled}
            onChange={(e) => handleCustomUnitChange(e.target.value as CustomRetentionUnit)}
            className="px-3 py-1.5 rounded-full border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none cursor-pointer shadow-2xs"
          >
            <option value="days">Ngày</option>
            <option value="months">Tháng</option>
            <option value="years">Năm</option>
          </select>
        </div>
      )}

      {hint && (
        <p className="text-[11px] text-slate-500 leading-relaxed">{hint}</p>
      )}
    </div>
  );
};

export const RetentionBadge: React.FC<{ expiresAt?: string | null; className?: string }> = ({
  expiresAt,
  className = '',
}) => {
  const info = getRetentionBadgeInfo(expiresAt);
  if (!info) return null;

  const toneClass =
    info.tone === 'expired'
      ? 'bg-rose-50 text-rose-700 border-rose-200/80'
      : info.tone === 'urgent'
        ? 'bg-rose-50 text-rose-600 border-rose-200/60'
        : info.tone === 'warning'
          ? 'bg-amber-50 text-amber-700 border-amber-200/70'
          : 'bg-slate-100 text-slate-600 border-slate-200/70';

  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border rounded text-[9px] font-medium ${toneClass} ${className}`}
      title={info.title}
    >
      <Clock className="w-2.5 h-2.5 shrink-0" />
      {info.label}
    </span>
  );
};
