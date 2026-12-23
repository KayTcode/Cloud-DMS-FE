import { useEffect, useRef, useState } from 'react';
import apiClient from '@/api/axiosClient';
import { MoveOutcomeError } from '@/api/moveOutcome';

type Intent = { id: string; folder: boolean; name: string; key: string };
type Rename = (id: string, name: string, key?: string) => Promise<void>;

// Persist only an intent, never tokens. Checking is user-triggered and SQL-only.
export function useResourceRename(scope: string, file: Rename | undefined, folder: Rename | undefined, done: () => void) {
  const storageKey = 'resource-rename:' + scope;
  const liveScope = useRef(scope); liveScope.current = scope;
  const pending = useRef<Intent | null>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [error, setError] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const save = (value: Intent | null) => {
    pending.current = value; setIntent(value);
    try { if (value) sessionStorage.setItem(storageKey, JSON.stringify(value)); else sessionStorage.removeItem(storageKey); } catch { /* In-memory protection remains. */ }
  };
  useEffect(() => {
    let value: Intent | null = null;
    try {
      const raw = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
      if (raw && typeof raw.id === 'string' && typeof raw.folder === 'boolean' && typeof raw.name === 'string'
        && typeof raw.key === 'string' && raw.key.length > 0 && raw.key.length <= 128) value = raw;
    } catch { /* Ignore malformed local state. */ }
    pending.current = value; setIntent(value); setNeedsCheck(Boolean(value)); setError('');
  }, [storageKey]);
  const execute = async (value: Intent) => {
    const action = value.folder ? folder : file;
    if (!action) throw new Error('Không có quyền đổi tên mục này.');
    await action(value.id, value.name, value.key);
    if (liveScope.current !== scope) return;
    save(null); setNeedsCheck(false); done();
  };
  const failed = (failure: unknown) => {
    if (liveScope.current !== scope) return;
    const uncertain = failure instanceof MoveOutcomeError && failure.needsCheck
      || failure instanceof Error && /STORAGE_(OPERATION_BUSY|MOVE_RECOVERY_REQUIRED)|MOVE_NOT_COMPLETED/.test(failure.message);
    setNeedsCheck(uncertain);
    if (!uncertain) save(null);
    setError(uncertain ? 'Chưa xác nhận được kết quả đổi tên. Vui lòng kiểm tra trạng thái trước khi thử lại.'
      : failure instanceof Error ? failure.message : 'Đổi tên thất bại.');
  };
  const submit = async (isFolder: boolean, id: string, name: string) => {
    if (working.current || needsCheck) return;
    const value = pending.current ?? { id, folder: isFolder, name: name.trim(), key: crypto.randomUUID() };
    if (!value.name) { setError('Tên không hợp lệ.'); return; }
    working.current = true; setBusy(true); setError(''); save(value);
    try { await execute(value); } catch (failure) { failed(failure); }
    finally { working.current = false; setBusy(false); }
  };
  const check = async () => {
    if (working.current || !pending.current) return;
    working.current = true; setBusy(true); setError('');
    let completed = false;
    try {
      const value = pending.current;
      const response: any = await apiClient.get('/storage-moves', { params: { requestKey: value.key } });
      if (liveScope.current !== scope) return;
      const rows = response?.value ?? response?.data ?? response;
      if (!Array.isArray(rows) || rows.length > 1 || rows.some(r => r.resourceId !== value.id || r.isFolder !== value.folder
        || r.kind !== 'Rename' || r.requestedName !== value.name)) throw new Error('Không thể xác nhận thao tác đổi tên.');
      if (rows.length === 0) { setNeedsCheck(false); setError('Chưa có kết quả. Thử lại sẽ dùng cùng yêu cầu đổi tên.'); }
      else if (rows[0].state === 'Completed') { completed = true; await execute(value); }
      else if (rows[0].state === 'RolledBack') {
        save(null); setNeedsCheck(false); setError('Đã khôi phục tên cũ. Bạn có thể thử lại.');
      } else throw new Error('Thao tác đang xử lý hoặc khôi phục. Vui lòng kiểm tra lại sau.');
    } catch (failure) {
      if (completed) failed(failure);
      else { setNeedsCheck(true); setError(failure instanceof Error ? failure.message : 'Không thể kiểm tra trạng thái.'); }
    }
    finally { working.current = false; setBusy(false); }
  };
  const cancel = () => {
    // An unresolved provider result must keep its saved intent and request key.
    if (working.current || needsCheck || pending.current) return;
    setError(''); done();
  };
  return { submit, check, cancel, busy, needsCheck, error, intent };
}
