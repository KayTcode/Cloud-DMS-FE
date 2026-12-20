import { driveApi } from '@/features/drive/api/driveApi';
import apiClient from '@/api/axiosClient';
import { API_ENDPOINTS } from '@/api/endpoints';

export interface FileItemDto {
  archiveKind?: 'file' | 'folder' | 'batch' | null;
  originalSizeBytes?: number | null;
  id: string;
  tenantId: string;
  ownerId: string;
  ownerName: string;
  folderId?: string | null;
  name: string;
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  hash?: string | null;
  scanStatus: string;
  storageProviderId?: string | null;
  storageProviderName?: string | null;
  storageProviderType?: string | null;
  createdAt: string;
  departmentId?: string | null;
  departmentName?: string | null;
  expiresAt?: string | null;
}

export interface FolderItemDto {
  id: string;
  name: string;
  parentFolderId?: string | null;
  departmentId?: string | null;
  ownerId?: string | null;
  cloudFolderId?: string | null;
  createdAt: string;
}

export interface TenantStorageSummaryDto {
  departmentId?: string;
  departmentName?: string;
  tenantId?: string;
  tenantName?: string;
  quotaBytes?: number;
  usedBytes?: number;
  availableBytes?: number;
  usagePercentage?: number;
  storageProviderId?: string | null;
  storageProviderName?: string | null;
  storageProviderType?: string | null;
  files: FileItemDto[];
  folders?: FolderItemDto[];
  totalCount?: number;
  pageNumber?: number;
  pageSize?: number;
  hasMore?: boolean;
  sharedFolderName?: string;
  personalFolderName?: string;
  currentUserId?: string;
}

export interface FileUploadFailureDto {
  fileName: string;
  fileSize: number;
  error: string;
}

export interface MultipleFileUploadResultDto {
  uploaded: FileItemDto[];
  failed: FileUploadFailureDto[];
  allSucceeded: boolean;
  totalFiles: number;
}

export interface ExpiringFileItemDto {
  archiveKind?: 'file' | 'folder' | 'batch' | null;
  originalSizeBytes?: number | null;
  id: string;
  name: string;
  sizeBytes: number;
  formattedSize: string;
  contentType: string;
  createdAt: string;
  expiresAt: string;
  daysRemaining: number;
  ownerId: string;
  ownerName: string;
  departmentId?: string | null;
  departmentName?: string | null;
  // "Personal" hoặc "DepartmentShared"
  driveKind?: string | null;
}

export interface ExpiringFilesSummaryDto {
  totalCount: number;
  totalSizeBytes: number;
  formattedTotalSize: string;
  items: ExpiringFileItemDto[];
  pageNumber: number;
  pageSize: number;
  hasMore: boolean;
  sharedCount?: number | null;
  personalCount?: number | null;
}

export interface GetTenantFilesParams {
  tenantId?: string;
  departmentId?: string;
  folderId?: string;
  searchTerm?: string;
  pageNumber?: number;
  pageSize?: number;
}

export async function getTenantFilesApi(
  tenantIdOrParams?: string | GetTenantFilesParams, 
  folderId?: string,
  pageNumber: number = 1,
  pageSize: number = 20,
  searchTerm?: string,
  departmentId?: string
): Promise<TenantStorageSummaryDto> {
  const params: Record<string, any> = {};

  if (typeof tenantIdOrParams === 'object' && tenantIdOrParams !== null) {
    if (tenantIdOrParams.tenantId) params.tenantId = tenantIdOrParams.tenantId;
    if (tenantIdOrParams.departmentId) params.departmentId = tenantIdOrParams.departmentId;
    if (tenantIdOrParams.folderId) params.folderId = tenantIdOrParams.folderId;
    if (tenantIdOrParams.searchTerm) params.searchTerm = tenantIdOrParams.searchTerm;
    params.pageNumber = tenantIdOrParams.pageNumber ?? 1;
    params.pageSize = tenantIdOrParams.pageSize ?? 20;
  } else {
    if (tenantIdOrParams) params.tenantId = tenantIdOrParams;
    if (departmentId) params.departmentId = departmentId;
    if (folderId) params.folderId = folderId;
    if (searchTerm) params.searchTerm = searchTerm;
    params.pageNumber = pageNumber;
    params.pageSize = pageSize;
  }

  const response = await apiClient.get<any, any>(API_ENDPOINTS.FILES.LIST, {
    params,
  });

  if (response?.value) return response.value;
  return response?.data || response;
}

export interface GetDepartmentFilesParams {
  departmentId: string;
  folderId?: string;
  pageNumber?: number;
  pageSize?: number;
  searchTerm?: string;
}

export async function getDepartmentFilesApi(
  departmentIdOrParams: string | GetDepartmentFilesParams,
  folderId?: string,
  pageNumber: number = 1,
  pageSize: number = 20,
  searchTerm?: string
): Promise<TenantStorageSummaryDto> {
  let deptId = '';
  const params: Record<string, any> = {};

  if (typeof departmentIdOrParams === 'object' && departmentIdOrParams !== null) {
    deptId = departmentIdOrParams.departmentId;
    if (departmentIdOrParams.folderId) params.folderId = departmentIdOrParams.folderId;
    if (departmentIdOrParams.searchTerm) params.searchTerm = departmentIdOrParams.searchTerm;
    params.pageNumber = departmentIdOrParams.pageNumber ?? 1;
    params.pageSize = departmentIdOrParams.pageSize ?? 20;
  } else {
    deptId = departmentIdOrParams;
    if (folderId) params.folderId = folderId;
    if (searchTerm) params.searchTerm = searchTerm;
    params.pageNumber = pageNumber;
    params.pageSize = pageSize;
  }

  const response = await apiClient.get<any, any>(API_ENDPOINTS.DEPARTMENT.FILES(deptId), {
    params,
  });

  if (response?.value) return response.value;
  return response?.data || response;
}

export async function downloadTenantFileApi(
  fileId: string,
  fileName: string,
  archiveKind?: string | null,
  confirmUnscanned?: () => Promise<boolean>
): Promise<void> {
  return driveApi.downloadFile(fileId, fileName, archiveKind, confirmUnscanned);
}

export async function deleteTenantFileApi(fileId: string): Promise<boolean> {
  const key = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const response = await apiClient.delete<any, any>(API_ENDPOINTS.FILES.DELETE(fileId), {
    headers: { 'Idempotency-Key': key },
  });
  return response?.value ?? true;
}

/**
 * Lấy danh sách tệp tin sắp hết hạn của phòng ban (kho chung + kho riêng trưởng phòng)
 * Khớp BE: GET /api/department/{departmentId}/files/expiring
 */
export async function getDepartmentExpiringFilesApi(
  departmentId: string,
  days: number = 7,
  pageNumber: number = 1,
  pageSize: number = 20,
  driveKind?: 'DepartmentShared' | 'Personal'
): Promise<ExpiringFilesSummaryDto> {
  const params: Record<string, any> = { days, pageNumber, pageSize };
  if (driveKind) params.driveKind = driveKind;
  const response = await apiClient.get<any, any>(API_ENDPOINTS.DEPARTMENT.EXPIRING_FILES(departmentId), {
    params,
  });
  return response?.value ?? response?.data ?? response;
}

export async function getMyExpiringFilesApi(
  days: number = 7,
  pageNumber: number = 1,
  pageSize: number = 20
): Promise<ExpiringFilesSummaryDto> {
  const response = await apiClient.get<any, any>(API_ENDPOINTS.FILES.MY_EXPIRING, {
    params: { days, pageNumber, pageSize },
  });
  return response?.value ?? response?.data ?? response;
}

export interface DepartmentStorageReportDto {
  summary: { quotaBytes: number; usedBytes: number; availableBytes: number; usagePercentage: number;
    activeFileCount: number; activeFileBytes: number; providers: { id: string; name: string }[] };
  files: FileItemDto[];
  totalCount: number; pageNumber: number; pageSize: number; hasMore: boolean;
  categoryCounts: Record<string, number>;
  uploaders: { id: string; name: string }[];
}
export async function getDepartmentStorageReportApi(departmentId: string, params: {
  pageNumber: number; pageSize: number; searchTerm?: string; ownerId?: string; category: string; sortOrder: string;
}): Promise<DepartmentStorageReportDto> {
  const response = await apiClient.get<any, any>(`/department/${departmentId}/reports/storage`, { params });
  return response?.value ?? response?.data ?? response;
}
