import { useCallback, useEffect, useRef, useState } from 'react';
import { getTenantStorageQuota, TenantQuotaData } from '@/features/tenants/api';
import { getStorageProvidersApi, getStorageProviderAvailableQuotaApi } from '../api/systemAdminQueries';
import { allocateTenantStorageQuotaApi } from '../api/systemAdminCommands';
import { StorageProviderItem, SystemTenant } from '../types';
import { QuotaUnit, UNIT_BYTES, unitToBytes } from '@/utils/quotaUnitUtils';
import { formatQuotaGB, providerQuotaMinimum, tenantProviderGrant } from './tenantQuotaPresentation';
import { minimumTenantQuotaBytes } from './tenantQuotaLimits';

type Availability = { totalCapacityBytes: number; cloudFreeBytes: number; alreadyAllocatedBytes: number; availableToAllocateBytes: number };
const inputFor = (bytes: number) => {
  const unit: QuotaUnit = 'GB';
  return { value: bytes / UNIT_BYTES[unit], unit };
};
const message = (e: unknown) => e instanceof Error ? e.message : 'Không thể cập nhật quota.';
const validQuota = (q: TenantQuotaData | null | undefined): q is TenantQuotaData => !!q && Number.isSafeInteger(q.storageQuotaBytes) && q.storageQuotaBytes >= 0;

export function useTenantQuotaEditor(tenant: SystemTenant | null, onUpdated?: (id: string, bytes: number) => void | Promise<void>) {
  const tenantId = tenant?.id ?? '';
  const [entry, setEntry] = useState<{ tenantId: string; quota: TenantQuotaData; providers: StorageProviderItem[] } | null>(null);
  const [selection, setSelection] = useState({ tenantId: '', id: '' });
  const [input, setInput] = useState<{ tenantId: string; value: number | null; unit: QuotaUnit }>({ tenantId: '', value: null, unit: 'GB' });
  const [available, setAvailable] = useState<{ tenantId: string; providerId: string; data: Availability } | null>(null);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [quotaErrorMessage, setQuotaErrorMessage] = useState<string | null>(null);
  const [quotaSuccessMessage, setQuotaSuccessMessage] = useState<string | null>(null);
  const [isSavingQuota, setIsSavingQuota] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [providerPoolError, setProviderPoolError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const live = useRef({ tenantId: '', providerId: '', ready: false });
  const mounted = useRef(true), busy = useRef(false), quotaSequence = useRef(0), availabilitySequence = useRef(0);
  const realQuota = entry?.tenantId === tenantId ? entry.quota : null;
  const providers = entry?.tenantId === tenantId ? entry.providers : [];
  const selectedProviderId = selection.tenantId === tenantId ? selection.id : '';
  const quotaValue = input.tenantId === tenantId ? input.value : null;
  const quotaUnit = input.tenantId === tenantId ? input.unit : 'GB';
  live.current = { tenantId, providerId: selectedProviderId, ready: !!realQuota };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; quotaSequence.current++; availabilitySequence.current++; }; }, []);

  useEffect(() => {
    const sequence = ++quotaSequence.current;
    const preferredProvider = live.current.tenantId === tenantId ? live.current.providerId : '';
    setNeedsReload(false); setProviderPoolError(null); setEntry(null); setAvailable(null); setSelection({ tenantId, id: '' });
    setInput({ tenantId, value: null, unit: 'GB' }); setQuotaErrorMessage(null); setQuotaSuccessMessage(null);
    if (!tenantId) return;
    void Promise.allSettled([getTenantStorageQuota(tenantId), getStorageProvidersApi(true)]).then(([q, p]) => {
      if (!mounted.current || quotaSequence.current !== sequence || live.current.tenantId !== tenantId) return;
      if (q.status !== 'fulfilled' || !validQuota(q.value)) {
        setQuotaErrorMessage('Không thể tải quota hiện tại. Vui lòng tải lại dữ liệu.'); return;
      }
      const list = p.status === 'fulfilled' && Array.isArray(p.value) ? p.value : [];
      const providerId = (list.some(p => p.id === preferredProvider) ? preferredProvider : '')
        || q.value.storageProviderId || q.value.allocations?.[0]?.storageProviderId || list.find(p => p.isActive !== false)?.id || list[0]?.id || '';
      setEntry({ tenantId, quota: q.value, providers: list }); setSelection({ tenantId, id: providerId });
      setInput({ tenantId, ...inputFor(tenantProviderGrant(q.value, providerId) ?? 0) });
      if (p.status === 'rejected') setProviderPoolError('Không thể tải danh sách kho lưu trữ.');
    });
    return () => { quotaSequence.current++; };
  }, [tenantId, reload]);

  const refreshAvailability = useCallback(async () => {
    const context = { ...live.current }, sequence = ++availabilitySequence.current;
    const current = () => mounted.current && sequence === availabilitySequence.current
      && live.current.tenantId === context.tenantId && live.current.providerId === context.providerId;
    setAvailable(null); setAvailabilityError(null);
    if (!context.tenantId || !context.providerId || !context.ready) { setAvailabilityLoading(false); return false; }
    setAvailabilityLoading(true);
    try {
      const data = await getStorageProviderAvailableQuotaApi(context.providerId);
      if (!data || !['totalCapacityBytes', 'cloudFreeBytes', 'alreadyAllocatedBytes', 'availableToAllocateBytes']
        .every(k => Number.isSafeInteger(data[k]) && data[k] >= 0)) throw new Error('Dữ liệu dung lượng kho lưu trữ không hợp lệ.');
      if (!current()) return false;
      setAvailable({ tenantId: context.tenantId, providerId: context.providerId, data }); return true;
    } catch (e) {
      if (current()) setAvailabilityError('Không thể tải dung lượng khả dụng. ' + message(e));
      return false;
    } finally { if (current()) setAvailabilityLoading(false); }
  }, []);
  useEffect(() => { void refreshAvailability(); return () => { availabilitySequence.current++; }; }, [tenantId, selectedProviderId, !!realQuota, refreshAvailability]);

  const providerAvailable = available?.tenantId === tenantId && available.providerId === selectedProviderId ? available.data : null;
  const currentProviderQuotaBytes = tenantProviderGrant(realQuota, selectedProviderId);
  const targetQuotaBytes = quotaValue === null ? null : unitToBytes(quotaValue, quotaUnit);
  const validInput = quotaValue !== null && Number.isFinite(quotaValue) && quotaValue >= 0
    && Number.isSafeInteger(targetQuotaBytes) && targetQuotaBytes! >= 0;
  const deltaBytes = targetQuotaBytes === null || currentProviderQuotaBytes === null ? 0 : targetQuotaBytes - currentProviderQuotaBytes;
  const projectedTenantQuotaBytes = realQuota ? realQuota.storageQuotaBytes + deltaBytes : null;
  const isChanged = validInput && deltaBytes !== 0;
  const isTenantSuspended = realQuota?.isActive === false || tenant?.status === 'Suspended';
  const providerRemainingBytes = providerAvailable?.availableToAllocateBytes ?? 0;
  const selectedProvider = providers.find(p => p.id === selectedProviderId);
  const maxAllowedBytes = currentProviderQuotaBytes === null ? null
    : Math.min(Number.MAX_SAFE_INTEGER, currentProviderQuotaBytes + (selectedProvider?.isActive === false ? 0 : providerRemainingBytes));
  const isAboveMax = deltaBytes > 0 && !!providerAvailable && deltaBytes > providerRemainingBytes;
  const minAllowedBytes = providerQuotaMinimum(realQuota, selectedProviderId);
  const tenantMinAllowedBytes = minimumTenantQuotaBytes(realQuota);
  const isBelowMin = deltaBytes < 0 && targetQuotaBytes !== null && minAllowedBytes !== null && targetQuotaBytes < minAllowedBytes;
  let validationError: string | null = null;
  if (!realQuota) validationError = 'Không thể tải quota hiện tại. Vui lòng tải lại dữ liệu.';
  else if (!selectedProviderId || !selectedProvider) validationError = 'Vui lòng chọn kho lưu trữ cần điều chỉnh quota.';
  else if (currentProviderQuotaBytes === null) validationError = 'Không thể xác định quota trên kho đã chọn. Vui lòng tải lại dữ liệu.';
  else if (isTenantSuspended) validationError = 'Tenant đang tạm ngưng. Không thể điều chỉnh quota.';
  else if (!validInput) validationError = quotaValue === null ? 'Vui lòng nhập hạn mức quota trên kho đã chọn.'
    : quotaValue < 0 ? 'Hạn mức quota không được âm.' : 'Hạn mức quota không hợp lệ hoặc vượt giới hạn số cho phép.';
  else if (!Number.isSafeInteger(projectedTenantQuotaBytes) || projectedTenantQuotaBytes! < 0) validationError = 'Tổng quota Tenant sau điều chỉnh vượt giới hạn số cho phép.';
  else if (deltaBytes > 0 && selectedProvider.isActive === false) validationError = 'Kho lưu trữ đã bị vô hiệu hóa. Không thể cấp thêm quota từ kho này.';
  else if (deltaBytes > 0 && (needsReload || !providerAvailable || availabilityLoading)) validationError = 'Chưa xác nhận được dung lượng khả dụng của kho đã chọn. Vui lòng tải lại dữ liệu trước khi cấp thêm.';
  else if (isAboveMax) validationError = `Kho đã chọn chỉ còn ${formatQuotaGB(providerRemainingBytes)} có thể cấp thêm. Hạn mức tối đa trên kho này: ${formatQuotaGB(maxAllowedBytes)}.`;
  else if (deltaBytes < 0 && minAllowedBytes === null) validationError = 'Không thể tải giới hạn thu hồi của kho đã chọn. Vui lòng tải lại dữ liệu.';
  else if (isBelowMin) validationError = `Không thể thu hồi quota đã cấp cho phòng ban/cấp dưới hoặc đang dùng. Hạn mức tối thiểu trên kho này: ${formatQuotaGB(minAllowedBytes)}. Không thu hồi từ kho khác.`;
  const canSave = !validationError && isChanged && !isSavingQuota;
  const setQuotaValueAndUnit = (value: number | null, unit: QuotaUnit) => {
    setInput({ tenantId, value, unit }); setQuotaErrorMessage(null); setQuotaSuccessMessage(null);
  };
  const handleResetQuota = () => { if (realQuota) { setInput({ tenantId, ...inputFor(currentProviderQuotaBytes ?? 0) }); setQuotaErrorMessage(null); setQuotaSuccessMessage(null); } };
  const selectProvider = (id: string) => { setSelection({ tenantId, id }); setInput({ tenantId, ...inputFor(tenantProviderGrant(realQuota, id) ?? 0) }); setQuotaErrorMessage(null); setQuotaSuccessMessage(null); };
  const handleSaveQuota = async () => {
    if (busy.current) return;
    if (!canSave || targetQuotaBytes === null) {
      setQuotaErrorMessage(validationError ?? 'Hạn mức trên kho đã chọn chưa thay đổi.'); return;
    }
    if (currentProviderQuotaBytes === null || !realQuota) return;
    const id = tenantId, target = targetQuotaBytes, generation = quotaSequence.current;
    const providerId = selectedProviderId, expectedQuotaBytes = currentProviderQuotaBytes;
    const providerName = selectedProvider?.name ?? 'kho đã chọn';
    const currentTenant = () => mounted.current && live.current.tenantId === id && quotaSequence.current === generation;
    busy.current = true; setIsSavingQuota(true); setQuotaErrorMessage(null); setQuotaSuccessMessage(null);
    try {
      const written = await allocateTenantStorageQuotaApi(id, { storageProviderId: providerId, quotaBytes: target, expectedQuotaBytes });
      let refreshed: TenantQuotaData | null = null, refreshFailed = false;
      try { refreshed = await getTenantStorageQuota(id); if (!validQuota(refreshed)) refreshFailed = true; }
      catch { refreshFailed = true; }
      // Legacy mutation DTOs do not contain GET usage/floor fields. Keep known usage rather
      // than replacing it with their default zeros when the explicit GET refresh fails.
      const confirmed = validQuota(refreshed) ? refreshed : validQuota(written) ? {
        ...realQuota, storageQuotaBytes: written.storageQuotaBytes, allocations: written.allocations,
        providerLimits: written.providerLimits?.length ? written.providerLimits : null,
      } : null;
      if (currentTenant()) {
        if (confirmed) {
          setEntry(previous => previous?.tenantId === id ? { ...previous, quota: confirmed } : previous);
          setInput({ tenantId: id, ...inputFor(tenantProviderGrant(confirmed, live.current.providerId) ?? 0) });
        } else setEntry(null);
      }
      // Refresh the pool after changing one provider so allocations and availability stay consistent.
      // Fetch for the CURRENT tenant/provider even if selection changed while the write was pending.
      const poolContext = { ...live.current }, poolGeneration = quotaSequence.current;
      const [availabilityResult, poolResult] = await Promise.allSettled([
        mounted.current ? refreshAvailability() : Promise.resolve(false), getStorageProvidersApi(true),
      ]);
      const availabilityRefreshed = availabilityResult.status === 'fulfilled' && availabilityResult.value;
      const poolValid = poolResult.status === 'fulfilled' && Array.isArray(poolResult.value);
      if (mounted.current && live.current.tenantId === poolContext.tenantId && quotaSequence.current === poolGeneration) {
        setEntry(previous => previous?.tenantId === poolContext.tenantId ? { ...previous, providers: poolValid ? poolResult.value : [] } : previous);
        setProviderPoolError(poolValid ? null : 'Không thể làm mới danh sách kho lưu trữ.');
      }
      if (!poolValid) refreshFailed = true;
      try { await onUpdated?.(id, confirmed?.storageQuotaBytes ?? projectedTenantQuotaBytes!); } catch { refreshFailed = true; }
      if (currentTenant()) {
        setNeedsReload(refreshFailed || !availabilityRefreshed);
        setQuotaSuccessMessage(`Đã cập nhật quota Tenant trên ${providerName}: ${formatQuotaGB(target)}.`);
        if (refreshFailed || !availabilityRefreshed) setQuotaErrorMessage('Quota đã được lưu nhưng chưa thể làm mới đầy đủ dữ liệu. Vui lòng tải lại dữ liệu trước khi cấp thêm.');
      }
    } catch (e) { if (currentTenant()) setQuotaErrorMessage(message(e)); }
    finally { busy.current = false; if (mounted.current) setIsSavingQuota(false); }
  };
  return { realQuota, providers, selectedProviderId, selectProvider, quotaValue, quotaUnit, setQuotaValueAndUnit,
    quotaErrorMessage, quotaSuccessMessage, isSavingQuota, isTenantSuspended, providerAvailable, availabilityError,
    availabilityLoading, providerPoolError, quotaLoading: !!tenantId && !realQuota, validInput, targetQuotaBytes, deltaBytes,
    isChanged, isAboveMax, isBelowMin, minAllowedBytes, tenantMinAllowedBytes, currentProviderQuotaBytes, validationError, canSave, maxAllowedBytes, providerRemainingBytes,
    handleResetQuota, handleSaveQuota, refreshAvailability,
    clearQuotaSuccessMessage: () => setQuotaSuccessMessage(null), clearQuotaErrorMessage: () => setQuotaErrorMessage(null), retry: () => setReload(v => v + 1) };
}
