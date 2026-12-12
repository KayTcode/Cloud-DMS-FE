import apiClient from '@/api/axiosClient';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { resourceReference } from '../types/resourceReference';

export interface FileMoveResult { id: string; name: string; folderId: string | null }

export const fileMoveApi = {
  async move(fileId: string, targetFolderId: string | null, requestKey: string): Promise<FileMoveResult> {
    if (resourceReference(fileId).kind !== 'file' || !requestKey) throw new Error('Tệp này không hỗ trợ di chuyển bằng kéo thả.');
    const config = { timeout: 180000, headers: { 'Idempotency-Key': requestKey }, moveOutcomeSensitive: true };
    const response: any = await apiClient.post(`/files/${encodeURIComponent(fileId)}/move`, { targetFolderId }, config);
    const value = response?.value ?? response?.data ?? response;
    if (!value || value.id?.toLowerCase() !== fileId.toLowerCase() || typeof value.name !== 'string'
      || (value.folderId ?? null) !== targetFolderId) {
      throw new MoveOutcomeError('Phản hồi di chuyển chưa được xác nhận. Hãy tải lại và kiểm tra vị trí tệp.', true);
    }
    return { id: value.id, name: value.name, folderId: value.folderId ?? null };
  },

  // User-triggered SQL journal check, not cloud verification or background polling.
  async check(fileId: string, operationId?: string): Promise<void> {
    const response: any = await apiClient.get(operationId ? `/storage-moves/${encodeURIComponent(operationId)}` : '/storage-moves');
    const value = response?.value ?? response?.data ?? response;
    const records = operationId ? [value] : value;
    if (!Array.isArray(records)) throw new Error('Không thể kiểm tra trạng thái di chuyển. Vui lòng thử tải lại.');
    const relevant = records.filter(row => row?.resourceId === fileId && row.isFolder === false);
    if (operationId && relevant.length !== 1) throw new Error('Không thể xác nhận trạng thái của thao tác di chuyển.');
    if (relevant.some(row => !['Completed', 'RolledBack'].includes(row.state))) {
      throw new Error('Thao tác di chuyển vẫn đang xử lý hoặc khôi phục. Vui lòng kiểm tra lại sau.');
    }
  },
};
