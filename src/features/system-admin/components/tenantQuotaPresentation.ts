import type { TenantQuotaData } from '@/features/tenants/api';
import type { StorageProviderItem } from '../types';

export const quotaBytes = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

// Presentation only. Allocation limits and writes continue to use unrounded integer bytes.
export function formatQuotaGB(value: number | null | undefined): string {
  const bytes = quotaBytes(value);
  if (bytes === null) return '—';
  return `${(bytes / 1024 ** 3).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} GB`;
}

export function remainingQuota(total: number | null | undefined, used: number | null | undefined): number | null {
  const t = quotaBytes(total), u = quotaBytes(used);
  return t === null || u === null ? null : Math.max(0, t - u);
}

export function tenantProviderGrant(quota: TenantQuotaData | null, providerId: string): number | null {
  return tenantProviderTotal(quota, providerId, 'grantedBytes');
}

export function tenantProviderTotal(quota: TenantQuotaData | null, providerId: string,
  field: 'grantedBytes' | 'allocatedToChildrenBytes' | 'usedBytes'): number | null {
  if (!providerId || !quota?.allocations) return null;
  const allocations = quota.allocations.filter(a => a.storageProviderId === providerId);
  if (allocations.some(a => quotaBytes(a[field]) === null)) return null;
  return quotaBytes(allocations.reduce((sum, a) => sum + a[field], 0));
}

export function providerStatus(provider: StorageProviderItem): string {
  if (provider.isActive === false) return 'Đã tắt';
  switch (provider.status) {
    case 'Connected': return 'Đã kết nối';
    case 'Degraded': return 'Kết nối suy giảm';
    case 'Offline': return 'Mất kết nối';
    case 'ReconnectRequired': return 'Cần kết nối lại';
    default: return provider.status || 'Chưa rõ';
  }
}

export function providerQuotaMinimum(quota: TenantQuotaData | null, providerId: string): number | null {
  const granted = tenantProviderGrant(quota, providerId);
  if (granted === 0) return 0;
  const limit = quota?.providerLimits?.find(l => l.storageProviderId === providerId);
  const min = quotaBytes(limit?.minimumQuotaBytes), free = quotaBytes(limit?.reducibleBytes);
  return granted !== null && limit?.grantedBytes === granted && min !== null && free !== null
    && min <= granted && free === granted - min ? min : null;
}
