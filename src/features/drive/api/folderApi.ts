import apiClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';
import {
  FolderChildrenResponse,
  FolderDto,
  CreateFolderPayload,
  RenameFolderPayload,
  MoveFolderPayload,
} from '../types/folder.types';

type FolderResponse = Omit<FolderDto, 'driveKind'> & { driveKind: unknown };

// ASP.NET serializes DriveKind as 0/1. Keep one canonical representation in the UI.
function normalizeFolder(folder: FolderResponse): FolderDto {
  const kind = folder.driveKind;
  const driveKind = kind === 0 || kind === 'Personal' ? 'Personal'
    : kind === 1 || kind === 'DepartmentShared' ? 'DepartmentShared' : null;
  if (!driveKind) throw new Error('Loại kho lưu trữ của thư mục không hợp lệ. Vui lòng tải lại.');
  return { ...folder, driveKind };
}

function normalizeChildren(response: any): FolderChildrenResponse {
  const data = response?.value ?? response;
  return { ...data, folders: data.folders.map(normalizeFolder) };
}

function normalizeFolderResponse(response: any): FolderDto {
  return normalizeFolder(response?.value ?? response);
}

export const folderApi = {
  getRoot: (driveKind: string, driveOwnerId: string) =>
    apiClient.get<FolderChildrenResponse>(API_ENDPOINTS.DRIVE.CHILDREN, { params: {
      drive: driveKind.toLowerCase() === 'personal' ? 'personal' : 'shared',
      departmentId: driveKind.toLowerCase() === 'personal' ? undefined : driveOwnerId,
    } })
      .then(normalizeChildren),

  getChildren: (folderId: string, driveKind = 'Personal', driveOwnerId?: string) =>
    apiClient.get<FolderChildrenResponse>(API_ENDPOINTS.DRIVE.CHILDREN, { params: {
      folderId,
      drive: driveKind.toLowerCase() === 'personal' ? 'personal' : 'shared',
      departmentId: driveKind.toLowerCase() === 'personal' ? undefined : driveOwnerId,
    } })
      .then(normalizeChildren),

  getDriveChildren: (drive: 'personal' | 'shared', opts: { departmentId?: string; folderId?: string | null }) => {
    const params: Record<string, string> = { drive };
    if (opts.departmentId) params.departmentId = opts.departmentId;
    if (opts.folderId) params.folderId = opts.folderId;
    return apiClient.get<FolderChildrenResponse>(API_ENDPOINTS.DRIVE.CHILDREN, { params })
      .then(normalizeChildren);
  },

  confirmHandover: (folderId: string): Promise<{ movedFolders: number; movedFiles: number; totalBytes: number }> =>
    apiClient.post(API_ENDPOINTS.FOLDERS.CONFIRM_HANDOVER(folderId))
      .then((r: any) => r?.value ?? r),

  createFolder: (payload: CreateFolderPayload) =>
    apiClient.post<FolderDto>(API_ENDPOINTS.FOLDERS.CREATE, {
      name: payload.name, parentId: payload.parentFolderId,
      drive: payload.driveKind === 'Personal' ? 'personal' : 'shared',
      departmentId: payload.driveKind === 'Personal' ? null : payload.driveOwnerId,
    })
      .then(normalizeFolderResponse),

  renameFolder: (folderId: string, payload: RenameFolderPayload) =>
    apiClient.patch<FolderDto>(API_ENDPOINTS.FOLDERS.RENAME(folderId), payload)
      .then(normalizeFolderResponse),

  moveFolder: (folderId: string, payload: MoveFolderPayload) =>
    apiClient.post<FolderDto>(API_ENDPOINTS.FOLDERS.MOVE(folderId), payload, { timeout: 180000 })
      .then(normalizeFolderResponse)
      .catch((error: any) => {
        if (['ECONNABORTED', 'ERR_NETWORK', 'ERR_CANCELED'].includes(error?.code)) {
          throw new Error('Chưa xác nhận được kết quả di chuyển. Vui lòng tải lại danh sách và kiểm tra trạng thái thao tác trước khi thử lại.');
        }
        throw error;
      }),

  // DELETE /folders/{id} là xoá mềm (vào thùng rác); xoá vĩnh viễn là {id}/purge.
  trashFolder: (folderId: string) =>
    apiClient.delete(API_ENDPOINTS.FOLDERS.TRASH(folderId)),

  // Thùng rác (liệt kê, khôi phục, xoá vĩnh viễn, dọn sạch) nằm ở `driveTrashApi`:
  // backend phục vụ api/drive/trash và api/folders/{id}/purge, không phải api/folders/trash.
};
