import React from 'react';
import { Check, Loader2, RefreshCw } from 'lucide-react';
import { QuotaUnitInput } from '@/components/common/QuotaUnitInput';
import { useTenantQuotaEditor } from './useTenantQuotaEditor';
import { formatQuotaGB, providerStatus, quotaBytes, remainingQuota, tenantProviderGrant, tenantProviderTotal } from './tenantQuotaPresentation';

type Props = { editor: ReturnType<typeof useTenantQuotaEditor> };

function RecordRow({ label, children, accent = false }: { label: string; children: React.ReactNode; accent?: boolean }) {
  return <div className="grid grid-cols-2 items-baseline gap-x-4 text-sm sm:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
    <dt className="font-medium text-slate-600 after:content-[':']">{label}</dt>
    <dd className={`font-semibold tabular-nums break-words ${accent ? 'text-blue-700' : 'text-slate-900'}`}>{children}</dd>
  </div>;
}
function Metric({ label, value, accent }: { label: string; value: number | null | undefined; accent?: boolean }) {
  return <RecordRow label={label} accent={accent}>{formatQuotaGB(value)}</RecordRow>;
}

export function TenantQuotaWorkspace({ editor: e }: Props) {
  const q = e.realQuota;
  const selected = e.providers.find(p => p.id === e.selectedProviderId);
  const extra = selected?.isActive === false ? 0 : quotaBytes(e.providerAvailable?.availableToAllocateBytes);
  const maximum = q && extra !== null ? quotaBytes(q.storageQuotaBytes + extra) : null;
  const granted = tenantProviderGrant(q, e.selectedProviderId);
  const assigned = tenantProviderTotal(q, e.selectedProviderId, 'allocatedToChildrenBytes');
  const used = tenantProviderTotal(q, e.selectedProviderId, 'usedBytes');
  const issues = [e.quotaErrorMessage, e.availabilityError, e.providerPoolError].filter(Boolean);

  return <section role="tabpanel" id="tenant-quota-panel" aria-labelledby="tenant-quota-tab" aria-busy={e.quotaLoading || e.availabilityLoading} className="space-y-5">
    <div className="flex items-center justify-between gap-3">
      <h4 className="text-base font-semibold text-slate-900">Quản lý quota</h4>
      <button type="button" onClick={e.retry} disabled={e.isSavingQuota}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50">
        <RefreshCw className="h-4 w-4" /> Làm mới
      </button>
    </div>
    {e.quotaSuccessMessage && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{e.quotaSuccessMessage}</div>}
    {issues.map((issue, index) => <div key={index} role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{issue}</div>)}
    {e.isTenantSuspended && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-800">Tenant đã tạm ngưng. Không thể điều chỉnh hạn mức.</div>}
    {e.quotaLoading && !e.quotaErrorMessage && <div role="status" className="flex items-center gap-2 py-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Đang tải hạn mức…</div>}

    <fieldset className="space-y-2">
      <legend className="mb-3 text-sm font-semibold text-slate-900">Kho lưu trữ</legend>
      {e.providers.map(provider => <label key={provider.id}
        className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${provider.id === e.selectedProviderId ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
        <input type="radio" name="tenant-quota-source" aria-label={`Chọn ${provider.name}`} checked={provider.id === e.selectedProviderId}
          onChange={() => e.selectProvider(provider.id)} disabled={e.isSavingQuota || e.isTenantSuspended || !q} className="h-4 w-4 accent-blue-600" />
        <span className="min-w-0 flex-1 break-words font-medium text-slate-900">{provider.name}</span>
        <span className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
          <span className="text-slate-500">{provider.type}</span>
          <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${provider.isActive === false ? 'bg-slate-100 text-slate-600' : provider.status === 'Connected' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{providerStatus(provider)}</span>
        </span>
      </label>)}
      {e.providers.length === 0 && <p className="py-3 text-sm text-slate-500">{e.providerPoolError ? 'Không tải được kho lưu trữ.' : e.quotaLoading ? 'Đang tải kho lưu trữ…' : 'Không có kho lưu trữ.'}</p>}
    </fieldset>

    <div className="space-y-3" aria-label="Quota theo kho lưu trữ">
      <h5 className="text-sm font-semibold text-slate-900">{selected?.name ?? 'Chưa chọn kho lưu trữ'}</h5>
      <dl className="space-y-3 py-1">
        <RecordRow label="Trạng thái kho lưu trữ">{selected ? providerStatus(selected) : '—'}</RecordRow>
        <Metric label="Tổng dung lượng kho" value={e.providerAvailable?.totalCapacityBytes ?? selected?.totalCapacityBytes} />
        <Metric label="Đã cấp Tenant trên kho này" value={granted} accent />
        <Metric label="Đã cấp Tenant khác trên kho này" value={remainingQuota(e.providerAvailable?.alreadyAllocatedBytes ?? selected?.allocatedToTenantsBytes, granted)} />
        <Metric label="Đã phân bổ cấp dưới trên kho này" value={assigned} />
        <Metric label="Dữ liệu Tenant trên kho này" value={used} />
        <Metric label="Dung lượng Tenant chưa dùng trên kho này" value={remainingQuota(granted, used)} />
        <Metric label="Quota Tenant chưa phân bổ trên kho này" value={remainingQuota(granted, assigned)} />
        <Metric label="Có thể cấp thêm từ kho này" value={extra} accent />
        <Metric label="Có thể thu hồi từ kho này" value={remainingQuota(granted, e.minAllowedBytes)} accent />
        <Metric label="Hạn mức tối thiểu trên kho này" value={e.minAllowedBytes} />
        <Metric label="Hạn mức tối đa trên kho này" value={e.providerAvailable ? e.maxAllowedBytes : null} />
      </dl>
    </div>

    <div className="space-y-3" aria-label="Quota toàn Tenant">
      <h5 className="text-sm font-semibold text-slate-900">Tổng Tenant</h5>
      <dl className="space-y-3 py-1">
        <Metric label="Tổng hạn mức Tenant hiện tại" value={q?.storageQuotaBytes} />
        <Metric label="Tổng hạn mức tối đa từ kho đã chọn" value={maximum} accent />
        <Metric label="Dữ liệu toàn Tenant" value={q?.actualStorageUsedBytes} />
        <Metric label="Dung lượng chưa dùng của Tenant" value={remainingQuota(q?.storageQuotaBytes, q?.actualStorageUsedBytes)} />
        <Metric label="Có thể thu hồi toàn Tenant" value={q ? remainingQuota(q.storageQuotaBytes, e.tenantMinAllowedBytes) : null} accent />
        <Metric label="Đã cấp phòng ban" value={q?.allocatedToDepartmentsBytes} />
        <Metric label="Dữ liệu phòng ban" value={q?.departmentsStorageUsedBytes} />
        <Metric label="Chưa dùng trong phòng ban" value={remainingQuota(q?.allocatedToDepartmentsBytes, q?.departmentsStorageUsedBytes)} />
        <Metric label="Tổng hạn mức tối thiểu" value={q ? e.tenantMinAllowedBytes : null} />
      </dl>
    </div>

    <form onSubmit={event => { event.preventDefault(); void e.handleSaveQuota(); }} className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="w-full sm:max-w-sm">
          <QuotaUnitInput label="Hạn mức Tenant trên kho đã chọn" value={e.quotaValue} unit={e.quotaUnit}
            onChange={e.setQuotaValueAndUnit} onEmpty={unit => e.setQuotaValueAndUnit(null, unit)}
            preservePrecision showHints={false} allowedUnits={['GB']} placeholder="" required
            minBytes={e.minAllowedBytes ?? undefined} maxBytes={e.maxAllowedBytes ?? undefined}
            error={!e.quotaLoading ? e.validationError : null}
            disabled={e.isTenantSuspended || e.isSavingQuota || e.quotaLoading} />
        </div>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={e.handleResetQuota} disabled={!e.isChanged || e.isSavingQuota}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40">Hủy thay đổi</button>
          <button type="submit" disabled={!e.canSave}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-40">
            {e.isSavingQuota ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {e.isSavingQuota ? 'Đang lưu…' : 'Lưu hạn mức'}
          </button>
        </div>
      </div>
    </form>
  </section>;
}
