import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Download,
  RefreshCw,
  CheckCircle2,
  CalendarPlus,
  Trash2,
  FolderOpen,
  HardDrive,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  getDepartmentExpiringFilesApi,
  downloadTenantFileApi,
  deleteTenantFileApi,
  ExpiringFileItemDto,
} from '@/features/tenants/api/fileApi';
import { ExtendRetentionModal } from '@/features/document-submission/components/ExtendRetentionModal';

interface DepartmentExpiringFilesViewProps {
  departmentId: string;
  departmentName: string;
  onShowToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

type DriveFilter = 'DepartmentShared' | 'Personal';

const DAY_OPTIONS = [3, 7, 14, 30];
const PAGE_SIZE = 20;

export const DepartmentExpiringFilesView: React.FC<DepartmentExpiringFilesViewProps> = ({
  departmentId,
  departmentName,
  onShowToast,
}) => {
  const [days, setDays] = useState<number>(7);
  const [driveFilter, setDriveFilter] = useState<DriveFilter>('DepartmentShared');
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [files, setFiles] = useState<ExpiringFileItemDto[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [sharedCount, setSharedCount] = useState<number>(0);
  const [personalCount, setPersonalCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [extendingFile, setExtendingFile] = useState<ExpiringFileItemDto | null>(null);

  const fetchFiles = useCallback(async () => {
    if (!departmentId) return;
    setIsLoading(true);
    try {
      const res = await getDepartmentExpiringFilesApi(departmentId, days, pageNumber, PAGE_SIZE, driveFilter);
      const items = res?.items ?? [];
      setFiles(items);
      setTotalCount(res?.totalCount ?? items.length);
      setHasMore(Boolean(res?.hasMore));
      if (typeof res?.sharedCount === 'number') setSharedCount(res.sharedCount);
      if (typeof res?.personalCount === 'number') setPersonalCount(res.personalCount);
    } catch (err) {
      console.error('Lỗi khi tải tệp sắp hết hạn:', err);
    } finally {
      setIsLoading(false);
    }
  }, [departmentId, days, pageNumber, driveFilter]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  const handleDaysChange = (nextDays: number) => {
    if (nextDays === days) return;
    setDays(nextDays);
    setPageNumber(1);
  };

  const handleDriveFilterChange = (nextDrive: DriveFilter) => {
    if (nextDrive === driveFilter) return;
    setDriveFilter(nextDrive);
    setPageNumber(1);
  };

  const handleDownload = async (file: ExpiringFileItemDto) => {
    try {
      onShowToast('info', `Đang tải về bản sao lưu: ${file.name}...`);
      await downloadTenantFileApi(file.id, file.name, file.archiveKind);
      onShowToast('success', `Đã tải về sao lưu thành công tệp ${file.name}`);
    } catch {
      onShowToast('error', 'Không thể tải về tệp tin.');
    }
  };

  const handleExtend = (file: ExpiringFileItemDto) => {
    setExtendingFile(file);
  };

  const handleMoveToTrash = async (file: ExpiringFileItemDto) => {
    try {
      await deleteTenantFileApi(file.id);
      onShowToast('success', `Đã chuyển tệp '${file.name}' vào thùng rác.`);
      if (files.length === 1 && pageNumber > 1) {
        setPageNumber((p) => Math.max(1, p - 1));
      } else {
        fetchFiles();
      }
    } catch {
      onShowToast('error', 'Không thể xóa tệp tin.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const activeDriveLabel = driveFilter === 'DepartmentShared' ? 'Kho chung' : 'Kho riêng';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-2xs space-y-4 p-5">
      {/* Tiêu đề + bộ lọc ngày */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-rose-600" />
            Tệp sắp hết hạn — {departmentName}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Kho chung phòng ban và kho riêng của bạn. Khi hết hạn, hệ thống tự động chuyển tệp vào Thùng rác và xóa vĩnh viễn sau 30 ngày.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span className="text-xs text-slate-500">Khung thời gian:</span>
          {DAY_OPTIONS.map((d) => (
            <button
              key={d}
              onClick={() => handleDaysChange(d)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                days === d
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {d} ngày
            </button>
          ))}
        </div>
      </div>

      {/* Bộ lọc phân biệt Kho chung / Kho riêng */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleDriveFilterChange('DepartmentShared')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              driveFilter === 'DepartmentShared'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-indigo-600'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Kho chung</span>
            <span
              className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono ${
                driveFilter === 'DepartmentShared'
                  ? 'bg-indigo-500/50 text-white'
                  : 'bg-indigo-50 text-indigo-600'
              }`}
            >
              {sharedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleDriveFilterChange('Personal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              driveFilter === 'Personal'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-600'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Kho riêng</span>
            <span
              className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono ${
                driveFilter === 'Personal'
                  ? 'bg-emerald-500/50 text-white'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {personalCount}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => fetchFiles()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          title="Làm mới danh sách"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Nội dung */}
      {isLoading ? (
        <div className="p-8 text-center text-xs text-slate-500">
          <RefreshCw className="w-5 h-5 animate-spin text-rose-600 mx-auto mb-2" />
          <span>Đang kiểm tra tệp tin...</span>
        </div>
      ) : files.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <p className="font-semibold text-slate-700 text-sm">
            Không có tệp nào sắp hết hạn trong {activeDriveLabel} ({days} ngày tới).
          </p>
          <p className="text-slate-400">{activeDriveLabel} hiện đang trong trạng thái an toàn.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Tên tệp tin</th>
                  <th className="py-2.5 px-3">Dung lượng</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Người upload</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Kho</th>
                  <th className="py-2.5 px-3">Ngày hết hạn</th>
                  <th className="py-2.5 px-3">Còn lại</th>
                  <th className="py-2.5 px-3 text-right">Thao tác sao lưu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {files.map((file) => (
                  <tr key={file.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 font-semibold text-slate-900 max-w-xs" title={file.name}>
                      <div className="truncate">{file.name}</div>
                      <div className="mt-1 md:hidden">
                        {file.driveKind === 'DepartmentShared' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-600">
                            <FolderOpen className="w-3 h-3" /> Kho chung
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-600">
                            <HardDrive className="w-3 h-3" /> Kho riêng
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {file.formattedSize}
                    </td>
                    <td className="py-3 px-3 text-slate-500 hidden sm:table-cell">
                      {file.ownerName}
                    </td>
                    <td className="py-3 px-3 hidden md:table-cell">
                      {file.driveKind === 'DepartmentShared' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-600">
                          <FolderOpen className="w-3 h-3" /> Kho chung
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-600">
                          <HardDrive className="w-3 h-3" /> Kho riêng
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">
                      {new Date(file.expiresAt).toLocaleDateString('vi-VN')}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                        file.daysRemaining <= 3
                          ? 'bg-rose-100 text-rose-700 border border-rose-200'
                          : 'bg-amber-100 text-amber-700 border border-amber-200'
                      }`}>
                        {file.daysRemaining === 0 ? 'Hôm nay' : `${file.daysRemaining} ngày`}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => handleDownload(file)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition-colors cursor-pointer"
                        title="Tải về sao lưu"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Tải backup</span>
                      </button>
                      <button
                        onClick={() => handleExtend(file)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold transition-colors cursor-pointer"
                        title="Gia hạn lưu trữ"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>Gia hạn</span>
                      </button>
                      <button
                        onClick={() => handleMoveToTrash(file)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Chuyển vào thùng rác"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phân trang */}
          {(totalPages > 1 || hasMore || pageNumber > 1) && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <div>
                Trang <span className="font-semibold text-slate-900">{pageNumber}</span> trên{' '}
                <span className="font-semibold text-slate-900">{totalPages}</span> (Tổng {totalCount} tệp trong {activeDriveLabel})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                  disabled={pageNumber <= 1 || isLoading}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-slate-200 rounded-md font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Trước</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPageNumber((p) => Math.min(totalPages, p + 1))}
                  disabled={(!hasMore && pageNumber >= totalPages) || isLoading}
                  className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-slate-200 rounded-md font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                >
                  <span>Sau</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <ExtendRetentionModal
        isOpen={Boolean(extendingFile)}
        fileId={extendingFile?.id}
        details={
          extendingFile
            ? {
                fileId: extendingFile.id,
                fileName: extendingFile.name,
                expiresAt: extendingFile.expiresAt,
              }
            : null
        }
        onClose={() => setExtendingFile(null)}
        onSuccess={() => {
          onShowToast('success', `Đã cập nhật thời hạn lưu trữ tệp '${extendingFile?.name ?? ''}'.`);
          fetchFiles();
        }}
      />
    </div>
  );
};
