import { MoveOutcomeError } from '@/api/moveOutcome';

export function renameFailure(error: unknown): never {
  if (error instanceof MoveOutcomeError) throw new MoveOutcomeError(error.needsCheck
    ? 'Chưa xác nhận được kết quả đổi tên. Vui lòng kiểm tra trạng thái trước khi thử lại.'
    : 'Đổi tên không thành công. Hệ thống đã khôi phục tên cũ.', error.needsCheck, error.operationId);
  if (['ECONNABORTED', 'ERR_NETWORK', 'ERR_CANCELED'].includes((error as {code?: string})?.code ?? ''))
    throw new MoveOutcomeError('Chưa xác nhận được kết quả đổi tên. Vui lòng kiểm tra trạng thái.', true);
  throw error;
}
