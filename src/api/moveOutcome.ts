export class MoveOutcomeError extends Error {
  constructor(message: string, public readonly needsCheck: boolean, public readonly operationId?: string) {
    super(message); this.name = 'MoveOutcomeError';
  }
}

// Opt-in for move requests only; do not discard uncertain outcomes while normalizing Axios errors.
export function moveResponseError(status?: number, data?: { code?: string; operationId?: string }): MoveOutcomeError | null {
  if (data?.code === 'STORAGE_MOVE_RECOVERY_REQUIRED') return new MoveOutcomeError(
    'Di chuyển chưa hoàn tất. Hệ thống đang khôi phục; hãy tải lại và kiểm tra trước khi thử lại.', true, data.operationId);
  if (data?.code === 'STORAGE_MOVE_ROLLED_BACK') return new MoveOutcomeError(
    'Di chuyển không thành công. Hệ thống đã khôi phục vị trí cũ.', false, data.operationId);
  if (status === undefined || status >= 500) return new MoveOutcomeError(
    'Chưa xác nhận được kết quả di chuyển. Hãy tải lại và kiểm tra vị trí tệp trước khi thử lại.', true);
  return null;
}
