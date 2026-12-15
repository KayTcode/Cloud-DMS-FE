import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Database,
  HardDrive,
  PlusCircle,
  Users,
  CheckCircle2,
  Sparkles,
  Info,
  FolderOpen,
  Pencil,
} from 'lucide-react';
import { DepartmentInfo } from '../types';
import {
  PendingQuotaTable,
  QuotaHistoryTable,
  MyQuotaRequestsPanel,
  RequestQuotaModal,
} from '@/features/quota';
import { getSharedStoreQuotaApi, setSharedStoreQuotaApi, getQuotaBreakdown, DepartmentQuotaBreakdownDto } from '../api/departmentApi';
import { useDepartment } from '../context/DepartmentContext';
import { formatBytes } from '../utils/quotaUtils';
import { QuotaUnitInput } from '@/components/common';
import { QuotaUnit, UNIT_BYTES, unitToBytes, bytesToUnit, formatQuotaAuto } from '@/utils/quotaUnitUtils';

const formatBytesSimple = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / (1024 ** 2);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(2)} KB`;
};

interface SharedQuotaRowProps {
  departmentId: string;
  maxAdditionalBytes?: number;
  onShowToast?: (type: 'success' | 'error' | 'info', message: string) => void;
}

const SharedQuotaRow: React.FC<SharedQuotaRowProps> = ({ departmentId, maxAdditionalBytes, onShowToast }) => {
  const [sharedQuota, setSharedQuota] = useState<{ quotaBytes: number; usedBytes: number; uploadableBytes?: number } | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [newQuotaValue, setNewQuotaValue] = useState<number | null>(0);
  const [newQuotaUnit, setNewQuotaUnit] = useState<QuotaUnit>('GB');
  const [isSaving, setIsSaving] = useState(false);

  const loadSharedQuota = async () => {
    try {
      const data = await getSharedStoreQuotaApi(departmentId);
      setSharedQuota(data);
    } catch {
      setSharedQuota({ quotaBytes: 0, usedBytes: 0 });
    }
  };

  useEffect(() => {
    loadSharedQuota();
  }, [departmentId]);

  const targetBytes = unitToBytes(newQuotaValue ?? 0, newQuotaUnit);
  const maxAllowableBytes =
    sharedQuota && maxAdditionalBytes !== undefined
      ? sharedQuota.quotaBytes + Math.max(0, maxAdditionalBytes)
      : undefined;
  const isLowerThanUsed = sharedQuota ? targetBytes < sharedQuota.usedBytes : false;
  const isExceedingAvailable = maxAllowableBytes !== undefined && targetBytes > maxAllowableBytes;
  const isInvalidInput = newQuotaValue === null || !Number.isFinite(newQuotaValue) || newQuotaValue < 0;

  const handleSave = async () => {
    if (isInvalidInput || isLowerThanUsed || isExceedingAvailable) return;
    setIsSaving(true);
    try {
      await setSharedStoreQuotaApi(departmentId, targetBytes);
      onShowToast?.('success', `Đã cập nhật hạn mức Kho chung phòng lên ${formatQuotaAuto(targetBytes)}.`);
      setIsEditOpen(false);
      await loadSharedQuota();
    } catch (err: any) {
      const msg = err?.message || err?.response?.data?.detail || err?.response?.data?.message || 'Không thể cập nhật hạn mức kho chung.';
      onShowToast?.('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const openEdit = () => {
    const currentBytes = sharedQuota?.quotaBytes ?? 0;
    if (currentBytes >= UNIT_BYTES.TB) {
      setNewQuotaUnit('TB');
      setNewQuotaValue(bytesToUnit(currentBytes, 'TB', 2));
    } else if (currentBytes >= UNIT_BYTES.GB || currentBytes === 0) {
      setNewQuotaUnit('GB');
      setNewQuotaValue(bytesToUnit(currentBytes, 'GB', 2));
    } else {
      setNewQuotaUnit('MB');
      setNewQuotaValue(bytesToUnit(currentBytes, 'MB', 0));
    }
    setIsEditOpen(true);
  };

  if (!sharedQuota) return null;

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-100">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">Kho chung phòng</p>
              <p className="text-xs text-slate-500">Lưu trữ dùng chung cho toàn bộ phòng ban</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-8 text-xs">
            <div className="text-center">
              <p className="text-slate-500 mb-0.5">Hạn mức</p>
              <p className="font-bold text-slate-900">{formatBytesSimple(sharedQuota.quotaBytes)}</p>
            </div>
            <div className="text-center">
              <p className="text-slate-500 mb-0.5">Đã dùng</p>
              <p className="font-bold text-slate-900">{formatBytesSimple(sharedQuota.usedBytes)}</p>
            </div>
            <div className="text-center">
              <p className="text-slate-500 mb-0.5">Còn có thể tải lên</p>
              <p className="font-bold text-slate-900">
                {formatBytesSimple(sharedQuota.uploadableBytes !== undefined ? sharedQuota.uploadableBytes : Math.max(0, sharedQuota.quotaBytes - sharedQuota.usedBytes))}
              </p>
              {sharedQuota.uploadableBytes === 0 && sharedQuota.usedBytes >= sharedQuota.quotaBytes && (
                <p className="text-[10px] text-rose-600 mt-0.5 font-semibold">Đã vượt hạn mức</p>
              )}
              {sharedQuota.uploadableBytes === 0 && sharedQuota.usedBytes < sharedQuota.quotaBytes && (
                <p className="text-[10px] text-amber-600 mt-0.5 font-semibold">Kho đang đầy</p>
              )}
            </div>
          </div>
          <button
            onClick={openEdit}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-blue-600 text-xs font-semibold border border-slate-200/80 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Sửa</span>
          </button>
        </div>
      </div>

      {isEditOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FolderOpen className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">Hạn mức Kho chung phòng</h3>
              </div>
              <button onClick={() => setIsEditOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
                <span className="text-base">✕</span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <QuotaUnitInput
                label="Hạn mức mới"
                value={newQuotaValue}
                unit={newQuotaUnit}
                onChange={(val, u) => {
                  setNewQuotaValue(Number.isFinite(val) && val >= 0 ? val : 0);
                  setNewQuotaUnit(u);
                }}
                onEmpty={(u) => {
                  setNewQuotaValue(null);
                  setNewQuotaUnit(u);
                }}
                allowedUnits={['MB', 'GB', 'TB']}
                preservePrecision
                maxBytes={maxAllowableBytes}
                minBytes={sharedQuota.usedBytes}
                placeholder="Nhập hạn mức..."
                error={
                  isInvalidInput
                    ? 'Vui lòng nhập hạn mức dung lượng.'
                    : isLowerThanUsed
                      ? `Không thể thấp hơn dung lượng đã sử dụng (${formatBytesSimple(sharedQuota.usedBytes)}).`
                      : null
                }
              />
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button onClick={() => setIsEditOpen(false)} disabled={isSaving} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50">Huỷ</button>
                <button onClick={handleSave} disabled={isSaving || isInvalidInput || isLowerThanUsed || isExceedingAvailable} className="px-4 py-2 text-xs font-semibold rounded-lg text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
                  {isSaving ? 'Đang lưu...' : 'Cập nhật'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface DepartmentQuotaViewProps {
  department: DepartmentInfo;
  availableQuotaGB: number;
  onBackToHub: () => void;
  onQuotaUpdated?: () => void;
  onShowToast?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const DepartmentQuotaView: React.FC<DepartmentQuotaViewProps> = ({
  department,
  availableQuotaGB,
  onBackToHub,
  onQuotaUpdated,
  onShowToast,
}) => {
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [topUpBytes, setTopUpBytes] = useState<number | undefined>(undefined);
  const [activeSubTab, setActiveSubTab] = useState<'pending' | 'history' | 'my_requests'>('pending');
  const [breakdown, setBreakdown] = useState<DepartmentQuotaBreakdownDto | null>(null);
  const { departmentId } = useDepartment();

  const loadBreakdown = async () => {
    if (!departmentId) return;
    try {
      const data = await getQuotaBreakdown(departmentId);
      setBreakdown(data);
    } catch {
      // non-critical: leave breakdown null
    }
  };

  useEffect(() => {
    loadBreakdown();
  }, [departmentId]);

  const percentUsed =
    department.totalAllocatedGB > 0
      ? Math.min(100, Math.round((department.usedSpaceGB / department.totalAllocatedGB) * 100))
      : 0;

  const handleRequestCreated = () => {
    setIsRequestModalOpen(false);
    onShowToast?.('success', 'Đã gửi yêu cầu tăng hạn mức phòng ban thành công!');
    onQuotaUpdated?.();
    loadBreakdown();
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* 1. Header Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Quản lý Hạn mức Phòng ban
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              Department Approver
            </span>
          </div>
        </div>

        {/* Nút yêu cầu xin thêm hạn ngạch phòng ban */}
        <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
          <button
            onClick={() => { setTopUpBytes(undefined); setIsRequestModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs hover:shadow-sm transition-all cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Xin thêm dung lượng phòng ban</span>
          </button>
        </div>
      </div>

      {/* 2. Overview Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Tổng hạn mức được cấp */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">Tổng hạn mức phòng ban</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {department.totalAllocatedGB}{' '}
            <span className="text-xs font-semibold text-slate-500">GB</span>
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-500" />
            <span>Hạn mức từ Doanh nghiệp</span>
          </div>
        </div>

        {/* Card 2: Đã sử dụng */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">Đã sử dụng</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <HardDrive className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {department.usedSpaceGB}{' '}
            <span className="text-xs font-semibold text-slate-500">GB</span>
            <span className="text-xs font-semibold text-slate-400 ml-2">({percentUsed}%)</span>
          </p>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-3 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                percentUsed > 85 ? 'bg-rose-500' : percentUsed > 60 ? 'bg-amber-500' : 'bg-blue-600'
              }`}
              style={{ width: `${percentUsed}%` }}
            />
          </div>
        </div>

        {/* Card 3: Còn khả dụng để phân phối */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
            <span className="font-medium">Còn khả dụng</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-600">
            {availableQuotaGB}{' '}
            <span className="text-xs font-semibold text-slate-500">GB</span>
          </p>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Có thể cấp phát cho nhân viên</span>
          </div>
        </div>
      </div>

      {/* 3. Phân bổ quota phòng — 4 phần */}
      {breakdown !== null && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-3">
          <p className="text-sm font-bold text-slate-900">Phân bổ quota phòng</p>
          {breakdown.totalBytes === 0 ? (
            <p className="text-xs text-slate-500">Phòng chưa được cấp hạn mức.</p>
          ) : (
            <>
              {/* Stacked bar */}
              <div className="flex rounded-full overflow-hidden h-4 w-full">
                {breakdown.leadBytes > 0 && (
                  <div
                    className="bg-purple-500 h-full"
                    style={{ width: `${(breakdown.leadBytes / breakdown.totalBytes) * 100}%` }}
                    title={`Trưởng phòng: ${formatBytes(breakdown.leadBytes)}`}
                  />
                )}
                {breakdown.employeesBytes > 0 && (
                  <div
                    className="bg-blue-500 h-full"
                    style={{ width: `${(breakdown.employeesBytes / breakdown.totalBytes) * 100}%` }}
                    title={`Nhân viên: ${formatBytes(breakdown.employeesBytes)}`}
                  />
                )}
                {breakdown.sharedBytes > 0 && (
                  <div
                    className="bg-indigo-400 h-full"
                    style={{ width: `${(breakdown.sharedBytes / breakdown.totalBytes) * 100}%` }}
                    title={`Kho chung: ${formatBytes(breakdown.sharedBytes)}`}
                  />
                )}
                {breakdown.freeBytes > 0 && (
                  <div
                    className="bg-slate-100 h-full"
                    style={{ width: `${(breakdown.freeBytes / breakdown.totalBytes) * 100}%` }}
                    title={`Còn trống: ${formatBytes(breakdown.freeBytes)}`}
                  />
                )}
              </div>
              {/* Legend */}
              <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-purple-500 shrink-0" />
                  <span>Trưởng phòng</span>
                  <span className="font-semibold text-slate-800">{formatBytes(breakdown.leadBytes)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 shrink-0" />
                  <span>Nhân viên</span>
                  <span className="font-semibold text-slate-800">{formatBytes(breakdown.employeesBytes)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400 shrink-0" />
                  <span>Kho chung</span>
                  <span className="font-semibold text-slate-800">{formatBytes(breakdown.sharedBytes)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-200 border border-slate-300 shrink-0" />
                  <span>Còn trống</span>
                  <span className="font-semibold text-emerald-700">{formatBytes(breakdown.freeBytes)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. Kho chung phòng row */}
      {departmentId && (
        <SharedQuotaRow
          departmentId={departmentId}
          maxAdditionalBytes={breakdown?.freeBytes}
          onShowToast={(type, msg) => { onShowToast?.(type, msg); loadBreakdown(); }}
        />
      )}

      {/* 5. Sub Tabs & Content */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
          <button
            onClick={() => setActiveSubTab('pending')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all cursor-pointer border ${
              activeSubTab === 'pending'
                ? 'bg-blue-50 text-blue-700 border-blue-200/80 shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <span>Yêu cầu chờ phê duyệt</span>
          </button>
          <button
            onClick={() => setActiveSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all cursor-pointer border ${
              activeSubTab === 'history'
                ? 'bg-blue-50 text-blue-700 border-blue-200/80 shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <span>Lịch sử cấp phát Quota</span>
          </button>
          <button
            onClick={() => setActiveSubTab('my_requests')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-all cursor-pointer border ${
              activeSubTab === 'my_requests'
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <span>Yêu cầu tôi đã gửi</span>
          </button>
        </div>

        {activeSubTab === 'pending' && (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Info className="w-4 h-4 text-purple-600" />
                <span>
                  Các yêu cầu quá hạn 7 ngày sẽ tự động được leo thang lên Quản trị viên cấp cao hơn (Escalated).
                </span>
              </div>
            </div>
            <PendingQuotaTable
              onShowToast={(msg, type) => onShowToast?.(type, msg)}
              onRequestTopUp={(bytes) => { setTopUpBytes(bytes); setIsRequestModalOpen(true); }}
              onDecisionSuccess={() => {
                onQuotaUpdated?.();
                loadBreakdown();
              }}
            />
          </div>
        )}

        {activeSubTab === 'history' && (
          <QuotaHistoryTable onShowToast={(msg, type) => onShowToast?.(type, msg)} />
        )}

        {activeSubTab === 'my_requests' && (
          <MyQuotaRequestsPanel
            onShowToast={(msg, type) => onShowToast?.(type, msg)}
            onMutateSuccess={() => onQuotaUpdated?.()}
          />
        )}
      </div>

      {/* Request Quota Modal */}
      <RequestQuotaModal
        isOpen={isRequestModalOpen}
        initialRequestedBytes={topUpBytes}
        onClose={() => setIsRequestModalOpen(false)}
        onSuccess={handleRequestCreated}
      />
    </div>
  );
};
