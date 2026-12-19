import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import apiClient from '@/api/axiosClient';
import { MoveOutcomeError } from '@/api/moveOutcome';
import { useResourceRename } from '@/features/drive/hooks/useResourceRename';
vi.mock('@/api/axiosClient', () => ({ default: { get: vi.fn() } }));
beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); });
it('blocks duplicate submissions and preserves the exact intent across timeout and remount', async () => {
 const move = vi.fn().mockRejectedValueOnce(new MoveOutcomeError('timeout', true)).mockResolvedValue(undefined);
 const done = vi.fn();
 const first = renderHook(() => useResourceRename('actor:drive', move, move, done));
 await act(() => first.result.current.submit(false, 'file', 'New.pdf'));
 const key = move.mock.calls[0][2];
 expect(first.result.current.needsCheck).toBe(true); expect(done).not.toHaveBeenCalled();
 await act(() => first.result.current.submit(false, 'other', 'Other'));
 expect(move).toHaveBeenCalledTimes(1);
 first.unmount();
 const second = renderHook(() => useResourceRename('actor:drive', move, move, done));
 expect(second.result.current.needsCheck).toBe(true);
 vi.mocked(apiClient.get).mockResolvedValue([{resourceId:'file',isFolder:false,kind:'Rename',requestedName:'New.pdf',state:'Completed'}]);
 await act(() => second.result.current.check());
 expect(move).toHaveBeenLastCalledWith('file','New.pdf',key); expect(done).toHaveBeenCalledTimes(1);
 expect(sessionStorage.length).toBe(0);
});
it.each(['Preparing','Moving','Recovering','RecoveryRequired'])('blocks retry while %s', async state => {
 const move = vi.fn().mockRejectedValue(new MoveOutcomeError('timeout',true));
 const {result} = renderHook(() => useResourceRename('scope',move,move,vi.fn()));
 await act(() => result.current.submit(true,'folder','New'));
 vi.mocked(apiClient.get).mockResolvedValue([{resourceId:'folder',isFolder:true,kind:'Rename',requestedName:'New',state}]);
 await act(() => result.current.check());
 expect(result.current.needsCheck).toBe(true); expect(move).toHaveBeenCalledTimes(1);
});
it('retains the same request after NotFound and starts a new key only after rollback', async () => {
 const move = vi.fn().mockRejectedValue(new MoveOutcomeError('timeout',true));
 const {result} = renderHook(() => useResourceRename('scope',move,move,vi.fn()));
 await act(() => result.current.submit(false,'file','New'));
 const key=move.mock.calls[0][2];
 vi.mocked(apiClient.get).mockResolvedValue([]); await act(() => result.current.check());
 await act(() => result.current.submit(false,'file','Other'));
 expect(move).toHaveBeenLastCalledWith('file','New',key);
 vi.mocked(apiClient.get).mockResolvedValue([{resourceId:'file',isFolder:false,kind:'Rename',requestedName:'New',state:'RolledBack'}]);
 await act(() => result.current.check()); await act(() => result.current.submit(false,'file','Other'));
 expect(move.mock.calls[2][2]).not.toBe(key);
});
it('does not adopt another actor scope or a mismatched journal', async () => {
 const move=vi.fn().mockRejectedValue(new MoveOutcomeError('timeout',true));
 const first=renderHook(() => useResourceRename('actor-a',move,move,vi.fn()));
 await act(() => first.result.current.submit(false,'file','New'));
 const other=renderHook(() => useResourceRename('actor-b',move,move,vi.fn())); expect(other.result.current.intent).toBeNull();
 vi.mocked(apiClient.get).mockResolvedValue([{resourceId:'other',isFolder:false,kind:'Rename',requestedName:'New',state:'Completed'}]);
 await act(() => first.result.current.check()); expect(first.result.current.needsCheck).toBe(true);
 expect(move).toHaveBeenCalledTimes(1);
});
it('does not close the editor after a definite failure', async () => {
 const done=vi.fn(); const move=vi.fn().mockRejectedValue(new Error('Forbidden'));
 const {result}=renderHook(() => useResourceRename('scope',move,move,done));
 await act(() => result.current.submit(false,'file','New'));
 expect(done).not.toHaveBeenCalled(); expect(result.current.error).toBe('Forbidden');
});
