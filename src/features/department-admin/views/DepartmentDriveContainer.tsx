import React from 'react';
import { DepartmentFilesView } from './DepartmentFilesView';
import { useDepartmentDrive, UseDepartmentDriveOptions } from '../hooks/useDepartmentDrive';

interface DepartmentDriveContainerProps extends UseDepartmentDriveOptions {
  availableQuotaGB: number;
  onNavigateToReport?: () => void;
}

/**
 * Container: gọi useDepartmentDrive và truyền kết quả vào DepartmentFilesView (pure view).
 * DepartmentAdminPortal chỉ import component này, không import DepartmentFilesView trực tiếp.
 */
export const DepartmentDriveContainer: React.FC<DepartmentDriveContainerProps> = ({
  availableQuotaGB,
  onNavigateToReport,
  ...hookOptions
}) => {
  const driveData = useDepartmentDrive(hookOptions);

  return (
    <DepartmentFilesView
      department={hookOptions.department}
      availableQuotaGB={availableQuotaGB}
      onNavigateToReport={onNavigateToReport}
      onAddToast={hookOptions.onAddToast}
      onQuotaUpdated={hookOptions.onQuotaUpdated}
      {...driveData}
    />
  );
};
