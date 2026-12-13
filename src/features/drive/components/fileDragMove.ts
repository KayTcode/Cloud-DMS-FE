import type { BreadcrumbItem, FolderDto } from '../types/folder.types';
import type { DriveItem } from '../types';

export const FILE_MOVE_MIME = 'application/x-clouddms-file-move';
export const isInternalFileDrag = (data: DataTransfer) => Array.from(data.types ?? []).includes(FILE_MOVE_MIME);
export const isComputerFileDrag = (data: DataTransfer) => Array.from(data.types ?? []).includes('Files');

export function movableFile(file: DriveItem, folderId: string | null, driveKind?: string): boolean {
  return file.type === 'file' && file.parentId === folderId && !file.trashed
    && file.resourceRef?.kind !== 'archiveEntry' && !file.id.startsWith('archive-entry:')
    && file.archiveKind !== 'folder' && file.archiveKind !== 'batch' && file.fileType !== 'folder'
    && !(file.isPendingHandover && driveKind !== 'DepartmentShared')
    && !(!file.archiveKind && file.name.toLowerCase().endsWith('.zip'));
}

export function moveFolderTarget(folder: FolderDto, currentFolderId: string | null, driveKind?: string, driveOwnerId?: string): boolean {
  return folder.parentFolderId === currentFolderId && folder.id !== currentFolderId
    && folder.driveKind === driveKind && folder.driveOwnerId === driveOwnerId && !folder.isHandoverRecipient
    && !(folder.isPendingHandover && driveKind !== 'DepartmentShared');
}

// undefined means no valid upward target; null means the root of this same logical drive.
export function parentMoveTarget(currentFolderId: string | null, breadcrumb: BreadcrumbItem[]): string | null | undefined {
  if (!currentFolderId || breadcrumb.at(-1)?.id !== currentFolderId) return undefined;
  return breadcrumb.length > 1 ? breadcrumb[breadcrumb.length - 2].id : null;
}

export function moveErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Không thể di chuyển tệp.';
  if (message.includes('MOVE_SOURCE_CHANGED')) return 'Tệp hoặc quyền truy cập đã thay đổi. Hãy tải lại trước khi di chuyển.';
  if (message.includes('MOVE_DESTINATION_CHANGED')) return 'Thư mục đích đã thay đổi. Hãy tải lại và chọn lại thư mục.';
  if (message.includes('MOVE_TENANT_MISMATCH')) return 'Không thể di chuyển tệp sang Drive hoặc tổ chức khác.';
  if (message.includes('STORAGE_MAPPING_MISSING')) return 'Thư mục chưa sẵn sàng trên kho lưu trữ. Vui lòng liên hệ quản trị viên.';
  return message;
}
