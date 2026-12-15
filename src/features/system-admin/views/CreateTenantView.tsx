import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, Building2, Mail, User, ShieldCheck, HardDrive,
  Sparkles, AlertTriangle, CheckSquare, Square, Trash2, Loader2, Check, Plus,
} from 'lucide-react';
import { CreateSystemTenantPayload, StorageProviderItem } from '../types';
import { getStorageProvidersApi } from '../api';
import { QuotaUnitInput } from '@/components/common';
import { QuotaUnit, unitToBytes, formatQuotaAuto } from '@/utils/quotaUnitUtils';

// Lấy dung lượng có thể cấp từ provider
const getAvailableQuotaBytes = (p: StorageProviderItem): number => {
  if (typeof p.availableToGrantBytes === 'number') return Math.max(0, p.availableToGrantBytes);
  if (typeof p.unallocatedCapacityBytes === 'number') return Math.max(0, p.unallocatedCapacityBytes);
  if (p.totalCapacityBytes) {
    return Math.max(0, p.totalCapacityBytes - (p.allocatedToTenantsBytes ?? 0) - (p.externalUsedBytes ?? 0));
  }
  return 0;
};

const formatDisplayQuota = (bytes: number | null | undefined): string => {
  if (!bytes || bytes <= 0) return '0 GB';
  return formatQuotaAuto(bytes, 1);
};

const PROVIDER_TYPE_COLORS: Record<string, string> = {
  googledrive: 'bg-blue-50 text-blue-700 border-blue-200',
  onedrive: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  local: 'bg-slate-100 text-slate-600 border-slate-300',
};

const getTypeColor = (type: string) =>
  PROVIDER_TYPE_COLORS[type?.toLowerCase()] ?? 'bg-slate-100 text-slate-600 border-slate-300';

interface ProviderAllocation {
  providerId: string;
  quotaValue: number | null;
  quotaUnit: QuotaUnit;
}

interface CreateTenantViewProps {
  /** Quay lại danh sách Tenant */
  onBack: () => void;
  /** Gọi API tạo Tenant và trả về sau khi thành công */
  onCreate: (payload: CreateSystemTenantPayload) => Promise<void>;
}

export const CreateTenantView: React.FC<CreateTenantViewProps> = ({ onBack, onCreate }) => {
  const [tenantName, setTenantName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [allocations, setAllocations] = useState<ProviderAllocation[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Tự load providers khi mở màn — không cần truyền từ ngoài vào
  const [providers, setProviders] = useState<StorageProviderItem[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingProviders(true);
    getStorageProvidersApi()
      .then((data) => { if (!cancelled) setProviders(data ?? []); })
      .catch(() => { if (!cancelled) setProviders([]); })
      .finally(() => { if (!cancelled) setIsLoadingProviders(false); });
    return () => { cancelled = true; };
  }, []);

  const activeProviders = providers.filter(
    (p) => !p.status || p.status.toLowerCase() === 'active' || p.status.toLowerCase() === 'connected'
  );

  const toggleProvider = (providerId: string) => {
    setAllocations((prev) => {
      if (prev.some((a) => a.providerId === providerId)) return prev.filter((a) => a.providerId !== providerId);
      return [...prev, { providerId, quotaValue: null, quotaUnit: 'GB' }];
    });
  };

  const updateAllocation = (providerId: string, quotaValue: number | null, quotaUnit: QuotaUnit) => {
    const normalizedValue =
      quotaValue === null ? null : Number.isFinite(quotaValue) && quotaValue >= 0 ? quotaValue : 0;
    setAllocations((prev) =>
      prev.map((a) => a.providerId === providerId ? { ...a, quotaValue: normalizedValue, quotaUnit } : a)
    );
  };

  const invalidQuotaProviders = allocations.filter(
    (a) => a.quotaValue === null || !Number.isFinite(a.quotaValue) || a.quotaValue <= 0 || unitToBytes(a.quotaValue, a.quotaUnit) <= 0
  );

  const overQuotaProviders = allocations.filter((a) => {
    const p = activeProviders.find((p) => p.id === a.providerId);
    if (!p) return false;
    return unitToBytes(a.quotaValue ?? 0, a.quotaUnit) > getAvailableQuotaBytes(p);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const missing: string[] = [];
    if (!tenantName.trim()) missing.push('Tên tổ chức');
    if (!firstName.trim()) missing.push('Họ');
    if (!lastName.trim()) missing.push('Tên đệm và tên');
    if (!email.trim()) missing.push('Email');
    if (missing.length > 0) { setErrorMessage(`Vui lòng điền: ${missing.join(', ')}.`); return; }

    if (allocations.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất một kho lưu trữ và cấp quota cho Tenant.');
      return;
    }

    if (invalidQuotaProviders.length > 0) {
      const names = invalidQuotaProviders
        .map((a) => activeProviders.find((p) => p.id === a.providerId)?.name ?? a.providerId)
        .join(', ');
      setErrorMessage(`Hạn mức cấp cho Tenant phải lớn hơn 0 tại: ${names}.`);
      return;
    }

    if (overQuotaProviders.length > 0) {
      const names = overQuotaProviders
        .map((a) => activeProviders.find((p) => p.id === a.providerId)?.name ?? a.providerId)
        .join(', ');
      setErrorMessage(`Hạn mức vượt quá dung lượng có thể cấp tại: ${names}. Vui lòng điều chỉnh lại.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const [primary, ...additional] = allocations;
      const primaryValue = primary?.quotaValue ?? 0;
      const payload: CreateSystemTenantPayload = {
        name: tenantName.trim(),
        adminEmail: email.trim(),
        adminFirstName: firstName.trim(),
        adminLastName: lastName.trim(),
        adminPhoneNumber: phoneNumber.trim() || undefined,
        storageProviderId: primary?.providerId,
        storageQuotaBytes: primary ? unitToBytes(primaryValue, primary.quotaUnit) : undefined,
        storageAllocated: primary ? `${primaryValue} ${primary.quotaUnit}` : undefined,
        additionalAllocations: additional.map((a) => ({
          storageProviderId: a.providerId,
          quotaBytes: unitToBytes(a.quotaValue ?? 0, a.quotaUnit),
        })),
      };
      await onCreate(payload);
      // Thành công → Portal sẽ chuyển tab; ở đây không cần reset form
    } catch (err: any) {
      // Lỗi → ở lại form và hiện lỗi
      setErrorMessage(err?.message || 'Lỗi khi tạo tổ chức. Vui lòng thử lại.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-5 space-y-5 animate-in fade-in duration-200">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs">
        <button
          onClick={onBack}
          className="text-blue-600 hover:text-blue-700 hover:underline font-medium flex items-center gap-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại</span>
        </button>
        <span className="text-slate-400">/</span>
        <span className="text-slate-600 font-medium">Khởi tạo Tổ chức & Tenant Admin mới</span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Khởi tạo Tổ chức & Tenant Admin mới
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tạo Tenant, cấu hình kho lưu trữ và gửi lời mời kích hoạt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold px-3.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
          >
            Hủy
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-6">

          {/* Tên tổ chức */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Tên Tổ chức (Tenant Name) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              placeholder="Nhập tên tổ chức..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
          </div>

          {/* Kho lưu trữ & Quota */}
          <div className="p-4 bg-slate-50/80 border border-slate-200/90 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-blue-600" />
                Kho lưu trữ & Dung lượng
                <span className="text-[10px] font-semibold text-rose-500 normal-case tracking-normal">*</span>
              </h4>
              {allocations.length > 0 && (
                <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                  {allocations.length} kho đã chọn
                </span>
              )}
            </div>

            {isLoadingProviders ? (
              <div className="flex items-center justify-center py-6 gap-2 text-slate-500 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang tải danh sách kho lưu trữ...</span>
              </div>
            ) : activeProviders.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic py-2 text-center">
                Chưa có Storage Provider nào được kết nối.
              </p>
            ) : (
              <div className="space-y-2">
                {activeProviders.map((p) => {
                  const availableBytes = getAvailableQuotaBytes(p);
                  const allocation = allocations.find((a) => a.providerId === p.id);
                  const isSelected = !!allocation;
                  const allocationBytes = allocation ? unitToBytes(allocation.quotaValue ?? 0, allocation.quotaUnit) : 0;
                  const isInvalidQuota = isSelected && (
                    allocation.quotaValue === null ||
                    !Number.isFinite(allocation.quotaValue) ||
                    allocation.quotaValue <= 0 ||
                    allocationBytes <= 0
                  );
                  const isOver = isSelected && allocationBytes > availableBytes;
                  const usagePercent = p.totalCapacityBytes && p.usedCapacityBytes
                    ? Math.min(100, Math.round((p.usedCapacityBytes / p.totalCapacityBytes) * 100))
                    : null;

                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border transition-all ${
                        isSelected
                          ? isInvalidQuota
                            ? 'border-rose-300 bg-rose-50/30'
                            : isOver
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-blue-300 bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      {/* Provider row — click để bật/tắt */}
                      <div
                        className="flex items-center gap-2.5 p-3 cursor-pointer select-none"
                        onClick={() => toggleProvider(p.id)}
                      >
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                          isSelected ? 'text-blue-600' : 'text-slate-300'
                        }`}>
                          {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-slate-900 truncate">{p.name}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${getTypeColor(p.type)}`}>
                              {p.type}
                            </span>
                            {p.accountEmail && (
                              <span className="text-[10px] text-slate-400 truncate max-w-[140px]">{p.accountEmail}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1 flex-wrap">
                            <span className="text-[11px] font-semibold text-emerald-600">
                              Có thể cấp: {formatDisplayQuota(availableBytes)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              Đã dùng: {p.storageUsed || '0 GB'} / {p.capacity || 'N/A'}
                            </span>
                          </div>
                          {usagePercent !== null && (
                            <div className="mt-1.5 h-1 rounded-full bg-slate-200 overflow-hidden w-full max-w-[200px]">
                              <div
                                className={`h-full rounded-full ${
                                  usagePercent > 85 ? 'bg-rose-400' : usagePercent > 60 ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}
                                style={{ width: `${usagePercent}%` }}
                              />
                            </div>
                          )}
                        </div>

                        {isSelected && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleProvider(p.id); }}
                            className="shrink-0 p-1 rounded-md text-slate-300 hover:text-rose-400 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Quota input — chỉ hiện khi đã chọn */}
                      {isSelected && allocation && (
                        <div
                          className={`px-3 pb-3 pt-0 border-t ${
                            isInvalidQuota ? 'border-rose-200' : isOver ? 'border-amber-200' : 'border-blue-100'
                          }`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="mt-2.5">
                            <QuotaUnitInput
                              value={allocation.quotaValue}
                              unit={allocation.quotaUnit}
                              onChange={(val, u) => updateAllocation(p.id, val, u)}
                              onEmpty={(u) => updateAllocation(p.id, null, u)}
                              label="Hạn mức cấp cho Tenant"
                              required
                              placeholder="50"
                              error={isInvalidQuota ? 'Hạn mức cấp cho Tenant phải lớn hơn 0.' : null}
                            />
                          </div>
                          {!isInvalidQuota && (
                            isOver ? (
                              <p className="text-[11px] text-amber-600 mt-1.5 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Vượt quá dung lượng có thể cấp ({formatDisplayQuota(availableBytes)})
                              </p>
                            ) : (
                              <p className="text-[11px] text-emerald-600 mt-1.5 flex items-center gap-1">
                                <Sparkles className="w-3 h-3 shrink-0" />
                                Sẽ cấp {allocation.quotaValue} {allocation.quotaUnit} từ kho này
                              </p>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!isLoadingProviders && allocations.length === 0 && activeProviders.length > 0 && (
              <p className="text-[11px] text-rose-500 font-medium flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                Bắt buộc chọn ít nhất một kho lưu trữ và cấp quota trước khi tạo Tenant.
              </p>
            )}

            {allocations.length > 0 && (
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200/80 text-[11px]">
                <div className="font-semibold text-blue-900 mb-1 flex items-center gap-1.5">
                  <Plus className="w-3 h-3" />
                  Tổng quota sẽ cấp cho Tenant:
                </div>
                {allocations.map((a) => {
                  const prov = activeProviders.find((p) => p.id === a.providerId);
                  const isValid = a.quotaValue !== null && Number.isFinite(a.quotaValue) && a.quotaValue > 0 && unitToBytes(a.quotaValue, a.quotaUnit) > 0;
                  return (
                    <div key={a.providerId} className="flex items-center justify-between text-blue-800 py-0.5">
                      <span className="truncate max-w-[200px]">{prov?.name ?? a.providerId}</span>
                      <span className={`font-mono font-semibold ml-2 shrink-0 ${isValid ? '' : 'text-rose-600'}`}>
                        {isValid ? `${a.quotaValue} ${a.quotaUnit}` : 'Chưa nhập (> 0)'}
                      </span>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between text-blue-900 pt-1.5 mt-1 border-t border-blue-200 font-bold">
                  <span>Tổng cộng</span>
                  <span className="font-mono ml-2 shrink-0">
                    {formatQuotaAuto(allocations.reduce((sum, a) => sum + unitToBytes(a.quotaValue ?? 0, a.quotaUnit), 0), 1)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Thông tin Tenant Admin */}
          <div className="border-t border-slate-100 pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-blue-600" />
                Thông tin Quản trị viên đại diện (Tenant Admin)
              </h4>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <ShieldCheck className="w-3 h-3 text-indigo-600" />
                Role: Tenant Admin
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Họ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Nguyễn"
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tên đệm và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Văn An"
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Quản trị viên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Nhập email quản trị viên..."
                  className="w-full text-xs font-mono border border-slate-200 rounded-lg px-3 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Số điện thoại <span className="text-slate-400 font-normal">(Tuỳ chọn)</span>
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="Nhập số điện thoại..."
                  className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            {/* Thông báo gửi email */}
            <div className="p-3.5 bg-blue-50/80 border border-blue-200/90 rounded-xl flex items-start gap-3">
              <div className="p-2 bg-blue-100/80 text-blue-700 rounded-lg shrink-0 mt-0.5">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-blue-950">
                  Gửi lời mời & Thiết lập mật khẩu qua Email
                </h4>
                <p className="text-[11px] text-blue-800/80 leading-relaxed mt-0.5">
                  Hệ thống sẽ tự động gửi email kích hoạt đến{' '}
                  <strong>{email || 'địa chỉ email trên'}</strong>{' '}
                  để Tenant Admin tự thiết lập mật khẩu bảo mật và kích hoạt tài khoản.
                </p>
              </div>
            </div>
          </div>

          {/* Nút hành động */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onBack}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>

            <button
              type="submit"
              disabled={isSubmitting || invalidQuotaProviders.length > 0 || overQuotaProviders.length > 0 || allocations.length === 0 || isLoadingProviders}
              className="px-5 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-2xs flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tạo & Gửi email...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Khởi tạo Tenant & Gửi thư mời</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
