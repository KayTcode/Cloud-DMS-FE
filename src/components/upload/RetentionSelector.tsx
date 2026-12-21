import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import apiClient from '@/api/axiosClient';

/**
 * Giá trị đặc biệt của RetentionSelector: người dùng chọn lưu trữ vô thời hạn (BE: neverExpires = true).
 * Không còn thời hạn mặc định — người dùng bắt buộc chọn rõ (null = chưa chọn).
 */
export const NEVER_EXPIRES_DAYS = -1;
export const isNeverExpires = (days: number | null | undefined): boolean => days === NEVER_EXPIRES_DAYS;

/** Chuyển lựa chọn của selector thành trường gửi lên BE (retentionDays hoặc neverExpires, loại trừ nhau). */
export function toRetentionFields(days: number | null | undefined): { retentionDays?: number; neverExpires?: boolean } {
  if (isNeverExpires(days)) return { neverExpires: true };
  if (typeof days === 'number' && days > 0) return { retentionDays: days };
  return {};
}

export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 36500; // ~100 năm; fallback khi API không trả về policy

export interface RetentionPolicy {
  maxRetentionDays: number;
  warningDaysBeforeExpiry: number;
}

let cachedPolicy: RetentionPolicy | null = null;
let policyPromise: Promise<RetentionPolicy> | null = null;

// Gọi Api để lấy cấy hình về thời hạn 
export async function fetchRetentionPolicy(): Promise<RetentionPolicy> {
  if (cachedPolicy) return cachedPolicy;
  if (!policyPromise) {
    policyPromise = apiClient
      .get<RetentionPolicy>('/files/retention-policy')
      .then((res) => {
        const data = res.data;
        cachedPolicy = {
          maxRetentionDays: data.maxRetentionDays || MAX_RETENTION_DAYS,
          warningDaysBeforeExpiry: data.warningDaysBeforeExpiry || 7,
        };
        return cachedPolicy;
      })
      .catch((err) => {
        return {
          maxRetentionDays: MAX_RETENTION_DAYS,
          warningDaysBeforeExpiry: 7,
        };
      });
  }
  return policyPromise;
}

export function useRetentionPolicy(): RetentionPolicy {
  const [policy, setPolicy] = useState<RetentionPolicy>(() => cachedPolicy ?? {
    maxRetentionDays: MAX_RETENTION_DAYS,
    warningDaysBeforeExpiry: 7,
  });

  useEffect(() => {
    fetchRetentionPolicy().then(setPolicy);
  }, []);

  return policy;
}

export type CustomRetentionUnit = 'days' | 'months' | 'years';

export function clampRetentionDays(days: number, maxAllowedDays = cachedPolicy?.maxRetentionDays ?? MAX_RETENTION_DAYS): number {
  if (!Number.isFinite(days)) return MIN_RETENTION_DAYS;
  return Math.min(maxAllowedDays, Math.max(MIN_RETENTION_DAYS, Math.round(days)));
}

export function customToRetentionDays(value: number, unit: CustomRetentionUnit, maxAllowedDays?: number): number {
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
  return clampRetentionDays(diffDays, maxAllowedDays);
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
  // Tệp không có hạn (ExpiresAt = null) là tệp lưu trữ vô thời hạn
  if (!expiresAt) {
    return { label: 'Vô thời hạn', title: 'Tệp được lưu trữ vô thời hạn', tone: 'normal' };
  }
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
  /** null = chưa chọn; NEVER_EXPIRES_DAYS = vô thời hạn */
  value: number | null;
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
  hint,
  compact = false,
}) => {
  const policy = useRetentionPolicy();
  const maxDays = policy.maxRetentionDays;
  const warningDays = policy.warningDaysBeforeExpiry;
  const maxYears = Math.max(1, Math.round(maxDays / 365));
  const maxMonths = Math.max(1, Math.round(maxDays / 30));

  const effectiveHint =
    hint ??
    `* Hệ thống sẽ gửi thông báo nhắc trước ${warningDays} ngày khi tệp sắp đến hạn (tối đa ${maxDays.toLocaleString('vi-VN')} ngày / ${maxYears} năm).`;

  const neverSelected = isNeverExpires(value);
  const hasChoice = value !== null && value !== undefined;
  const hasTimedChoice = hasChoice && !neverSelected;
  const [isCustomMode, setIsCustomMode] = useState<boolean>(() => hasTimedChoice);
  const [customInput, setCustomInput] = useState<string>(() =>
    String(clampRetentionDays(hasTimedChoice ? (value as number) : MIN_RETENTION_DAYS, maxDays))
  );
  const [customUnit, setCustomUnit] = useState<CustomRetentionUnit>('days');
  const lastEmittedDaysRef = useRef<number | null>(null);

  useEffect(() => {
    if (!hasChoice) {
      lastEmittedDaysRef.current = null;
      setIsCustomMode(false);
      return;
    }
    if (neverSelected) {
      lastEmittedDaysRef.current = NEVER_EXPIRES_DAYS;
      setIsCustomMode(false);
      return;
    }
    // Không ghi đè đơn vị (Tháng/Năm) khi cha chỉ truyền lại số ngày vừa tính từ selector này
    if (value === lastEmittedDaysRef.current) return;

    const clamped = clampRetentionDays(value as number, maxDays);
    setIsCustomMode(true);
    setCustomUnit('days');
    setCustomInput(String(clamped));
  }, [value, hasChoice, neverSelected, maxDays]);

  const effectiveDays = hasTimedChoice ? clampRetentionDays(value as number, maxDays) : MIN_RETENTION_DAYS;
  const estimatedExpiryDate = computeExpiryDateFromDays(effectiveDays);

  const emitDays = (days: number) => {
    lastEmittedDaysRef.current = days;
    onChange(days);
  };

  const getMaxForUnit = (unit: CustomRetentionUnit) =>
    unit === 'years' ? maxYears : unit === 'months' ? maxMonths : maxDays;

  const handleSelectNever = () => {
    setIsCustomMode(false);
    emitDays(NEVER_EXPIRES_DAYS);
  };

  const handleSelectCustom = () => {
    setIsCustomMode(true);
    const parsed = Number.parseInt(customInput, 10);
    const maxForUnit = getMaxForUnit(customUnit);
    const safeVal = Number.isFinite(parsed) && parsed >= 1 ? Math.min(maxForUnit, parsed) : MIN_RETENTION_DAYS;
    setCustomInput(String(safeVal));
    emitDays(customToRetentionDays(safeVal, customUnit, maxDays));
  };

  const handleCustomValueChange = (rawText: string) => {
    if (rawText === '') {
      setCustomInput('');
      return;
    }
    const digitsOnly = rawText.replace(/\D+/g, '');
    if (digitsOnly === '') {
      setCustomInput('');
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setCustomInput(digitsOnly);
      return;
    }
    const maxForUnit = getMaxForUnit(customUnit);
    const bounded = Math.min(maxForUnit, parsed);
    setCustomInput(String(bounded));
    emitDays(customToRetentionDays(bounded, customUnit, maxDays));
  };

  const handleCustomInputBlur = () => {
    const parsed = Number.parseInt(customInput, 10);
    const maxForUnit = getMaxForUnit(customUnit);
    const safeVal = Number.isFinite(parsed) && parsed >= 1 ? Math.min(maxForUnit, parsed) : MIN_RETENTION_DAYS;
    setCustomInput(String(safeVal));
    emitDays(customToRetentionDays(safeVal, customUnit, maxDays));
  };

  const handleCustomUnitChange = (nextUnit: CustomRetentionUnit) => {
    setCustomUnit(nextUnit);
    const parsed = Number.parseInt(customInput, 10);
    const maxForUnit = getMaxForUnit(nextUnit);
    const boundedRaw = Math.min(maxForUnit, Math.max(1, Number.isFinite(parsed) ? parsed : 1));
    setCustomInput(String(boundedRaw));
    emitDays(customToRetentionDays(boundedRaw, nextUnit, maxDays));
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
          {neverSelected
            ? 'Lưu trữ vô thời hạn'
            : hasChoice
              ? `Hết hạn: ${estimatedExpiryDate.toLocaleDateString('vi-VN')} (${effectiveDays} ngày)`
              : 'Vui lòng chọn thời hạn lưu trữ'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={handleSelectCustom}
          className={`px-3 py-2 text-xs font-semibold rounded-full border transition-all cursor-pointer text-center disabled:opacity-50 ${isCustomMode && !neverSelected
              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
        >
          Chọn thời hạn
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={handleSelectNever}
          className={`px-3 py-2 text-xs font-semibold rounded-full border transition-all cursor-pointer text-center disabled:opacity-50 ${neverSelected
              ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
        >
          Vô thời hạn
        </button>
      </div>

      {isCustomMode && !neverSelected && (
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <label htmlFor="retention-custom-value" className="text-xs text-slate-600 font-medium">
            Nhập thời hạn:
          </label>
          <input
            id="retention-custom-value"
            type="number"
            min={1}
            max={getMaxForUnit(customUnit)}
            value={customInput}
            disabled={disabled}
            onChange={(e) => handleCustomValueChange(e.target.value)}
            onBlur={handleCustomInputBlur}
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

      {effectiveHint && (
        <p className="text-[11px] text-slate-500 leading-relaxed">{effectiveHint}</p>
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
