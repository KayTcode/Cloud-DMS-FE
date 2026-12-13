import React, { useState } from 'react';
import type { PersonalStorageQuotaDto } from '../types';

export function PersonalQuotaNotice({ quota, onRefresh }: {
  quota: PersonalStorageQuotaDto | null;
  onRefresh: () => Promise<void>;
}) {
  const [refreshing, setRefreshing] = useState(false);
  if (!quota) return null;
  const zero = quota.quotaBytes === 0;
  const full = quota.usedBytes >= quota.quotaBytes || quota.uploadableBytes === 0;
  if (!zero && !full) return null;
  return <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
    <p>{zero ? 'Bạn chưa được cấp hạn mức lưu trữ (0 GB).' : 'Hạn mức lưu trữ khả dụng đã hết.'}{' '}
      Vui lòng liên hệ Trưởng phòng để được cấp thêm dung lượng trước khi tải lên.</p>
    <button type="button" disabled={refreshing} className="shrink-0 text-xs font-semibold hover:underline disabled:opacity-50"
      onClick={async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } }}>
      {refreshing ? 'Đang cập nhật…' : 'Cập nhật hạn mức'}
    </button>
  </div>;
}
