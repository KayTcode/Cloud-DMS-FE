import { useCallback, useEffect, useRef, useState } from 'react';
import { useDebounce } from '@/hooks';
import { invitationsApi } from '../api/invitationsApi';
import type {
  CancelInvitationResultDto,
  GetPendingInvitationsFilter,
  PendingInvitationDto,
  ResendInvitationResultDto,
} from '../types/invitation.types';

const PAGE_SIZE = 20;

export function usePendingInvitations(initial: GetPendingInvitationsFilter = {}) {
  const { tenantId, departmentId, roleName } = initial;

  const [items, setItems] = useState<PendingInvitationDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [pageNumber, setPageNumber] = useState(initial.pageNumber ?? 1);
  const [searchTerm, setSearchTermState] = useState(initial.searchTerm ?? '');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchTerm);

  // Chỉ request mới nhất được phép ghi state — request bị bỏ rơi không ghi đè
  const requestId = useRef(0);

  // Load các lời mời đang chờ
  const load = useCallback(async (): Promise<PendingInvitationDto[]> => {
    const id = ++requestId.current;
    setIsLoading(true);
    setError(null);
    try {
      const res = await invitationsApi.getPending({
        tenantId,
        departmentId,
        roleName,
        searchTerm: debouncedSearch,
        pageNumber,
        pageSize: PAGE_SIZE,
      });
      if (id !== requestId.current) return [];
      setItems(res.items);
      setTotalCount(res.totalCount);
      setTotalPages(res.totalPages);
      return res.items;
    } catch (e) {
      if (id !== requestId.current) return [];
      setError((e as Error).message);
      return [];
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, [tenantId, departmentId, roleName, debouncedSearch, pageNumber]);

  useEffect(() => {
    // While a debounce is pending, wait: the fetch that carries the new term is the only one we want.
    if (searchTerm !== debouncedSearch) return;
    void load();
  }, [load, searchTerm, debouncedSearch]);

  // Search lời mời đang chờ 
  const setSearchTerm = useCallback((term: string) => {
    setSearchTermState(term);
    setPageNumber(1);
  }, []);

  // Gửi lại lời mời 
  const resend = useCallback(
    async (userId: string): Promise<ResendInvitationResultDto> => {
      try {
        const result = await invitationsApi.resend(userId);
        await load();
        return result;
      } catch (e) {
        setError((e as Error).message);
        throw e;
      }
    },
    [load],
  );

  // Hủy lời mời 
  const cancel = useCallback(
    async (userId: string): Promise<CancelInvitationResultDto> => {
      try {
        return await invitationsApi.cancel(userId);
      } catch (e) {
        setError((e as Error).message);
        throw e;
      }
    },
    [],
  );

  return {
    items,
    totalCount,
    pageNumber,
    totalPages,
    isLoading,
    error,
    searchTerm,
    setSearchTerm,
    setPageNumber,
    reload: load,
    resend,
    cancel,
  };
}
