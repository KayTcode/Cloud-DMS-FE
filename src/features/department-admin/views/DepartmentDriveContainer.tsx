import React, { useState } from 'react';
import { Trash2, ArrowLeft } from 'lucide-react';
import { DepartmentInfo } from '../types';
import { usePersonalDrive } from '@/features/drive';
import { PersonalDriveScreen } from '@/features/drive/components';
import { useAuth } from '@/context/AuthContext';

interface DepartmentDriveContainerProps {
  department: DepartmentInfo;
  availableQuotaGB?: number;
  onNavigateToReport?: () => void;
  initialTab?: 'files' | 'trash';
  onQuotaUpdated?: () => void;
  onAddToast?: (type: 'success' | 'error' | 'info', message: string) => void;
  searchFilter?: string;
  onSearchChange?: (query: string) => void;
}

/**
 * Container: ổ Drive cá nhân của Trưởng phòng, dùng chung usePersonalDrive + PersonalDriveScreen với UserPortal.
 */
export const DepartmentDriveContainer: React.FC<DepartmentDriveContainerProps> = ({
  department,
  initialTab = 'files',
  onQuotaUpdated,
  onAddToast,
  searchFilter,
  onSearchChange,
}) => {
  // Trạng thái tab (files / trash) quản lý ở container để đồng bộ với initialTab từ Portal
  const [driveView, setDriveView] = useState<'files' | 'trash'>(initialTab);

  // Dùng user ID từ AuthContext (không phụ thuộc vào department.adminId có thể undefined)
  const { user } = useAuth();
  const adminId = user?.id ?? department.adminId ?? '';

  const drive = usePersonalDrive({
    ownerId: adminId,
    departmentId: department.id,
    historyKey: 'dmsFolderNav',
    // onAddToast đã theo thứ tự (type, message) giống notify — không cần đổi chiều
    notify: (type, message) => onAddToast?.(type, message),
    onQuotaChanged: onQuotaUpdated,
    externalSearchQuery: searchFilter,
    onSearchQueryChange: onSearchChange,
    ownerFallback: department.adminName ?? department.name,
  });

  // Nút chuyển đổi giữa "Tài liệu của tôi" và "Thùng rác cá nhân"
  const trashToggle = driveView === 'files' ? (
    <div className="flex justify-end mb-1">
      <button
        onClick={() => setDriveView('trash')}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-full text-xs font-semibold transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Thùng rác cá nhân</span>
      </button>
    </div>
  ) : (
    // Khi đang xem thùng rác: nút quay lại tài liệu
    <div className="mb-3">
      <button
        onClick={() => setDriveView('files')}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full text-xs font-semibold transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Tài liệu của tôi</span>
      </button>
    </div>
  );

  return (
    <>
      {driveView === 'trash' && trashToggle}
      <PersonalDriveScreen
        drive={drive}
        rootLabel="Tài liệu của tôi"
        view={driveView}
        onViewChange={setDriveView}
        quotaNotice={driveView === 'files' ? trashToggle : undefined}
        currentUser={{
          id: adminId,
          fullName: user?.fullName ?? department.adminName ?? '',
          email: user?.email ?? department.adminEmail ?? '',
        }}
        ownerId={adminId}
        userDepartment={department.name}
      />
    </>
  );
};
