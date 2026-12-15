import { useCallback, useEffect, useRef, useState } from 'react';

interface WatchOpts {
  /** Khoảng cách giữa các lần fetch, mặc định 1000ms */
  intervalMs?: number;
  /** Số lần thử tối đa trước khi hiện thông báo timeout, mặc định 6 */
  maxAttempts?: number;
}

/**
 * Hook theo dõi userId cho đến khi biến mất khỏi kết quả server.
 * Dùng chung cho mọi màn có thao tác "Hủy và chờ server xác nhận".
 *
 * @param fetchAndUpdate Hàm fetch trả về danh sách mới nhất VÀ cập nhật state hiển thị.
 * @param getUserId      Lấy ID nhận dạng từ một phần tử trong danh sách.
 * @param opts           Tùy chọn khoảng thời gian và số lần thử.
 */
export function useRefetchUntilGone<T>(
  fetchAndUpdate: () => Promise<T[]>,
  getUserId: (item: T) => string,
  opts?: WatchOpts,
) {
  const intervalMs = opts?.intervalMs ?? 1000;
  const maxAttempts = opts?.maxAttempts ?? 6;


  const [cancellingIds, setCancellingIds] = useState<ReadonlySet<string>>(new Set());
  const [timedOutIds, setTimedOutIds] = useState<ReadonlySet<string>>(new Set());

  // Giữ hàm fetch mới nhất mà không làm vỡ dependency array của watchUntilGone
  const fetchRef = useRef(fetchAndUpdate);
  fetchRef.current = fetchAndUpdate;

  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const isMountedRef = useRef(true);

  // Dọn timer khi component unmount để không gây "update after unmount"
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current.clear();
    };
  }, []);

  const watchUntilGone = useCallback(
    (targetUserId: string) => {
      // Hủy vòng polling cũ nếu gọi lại trước khi xong
      const existing = timersRef.current.get(targetUserId);
      if (existing) clearTimeout(existing);

      if (!isMountedRef.current) return;
      setCancellingIds((prev) => new Set([...prev, targetUserId]));

      let attempts = 0;

      const tryOnce = async () => {
        if (!isMountedRef.current) return;
        attempts += 1;

        let items: T[] = [];
        try {
          items = await fetchRef.current();
        } catch {
          // Giữ badge, thử lại lần sau
        }

        if (!isMountedRef.current) return;

        const stillPresent = items.some((item) => getUserId(item) === targetUserId);

        if (!stillPresent) {
          // Server đã xác nhận xóa — xóa badge Đang hủy
          setCancellingIds((prev) => {
            const n = new Set(prev);
            n.delete(targetUserId);
            return n;
          });
          timersRef.current.delete(targetUserId);
          return;
        }

        if (attempts >= maxAttempts) {
          // Hết lần thử — hiển thị thông báo để người dùng bấm Làm mới thủ công
          setCancellingIds((prev) => {
            const n = new Set(prev);
            n.delete(targetUserId);
            return n;
          });
          setTimedOutIds((prev) => new Set([...prev, targetUserId]));
          timersRef.current.delete(targetUserId);
          return;
        }

        // Lên lịch thử lại sau intervalMs
        const timer = setTimeout(() => {
          void tryOnce();
        }, intervalMs);
        timersRef.current.set(targetUserId, timer);
      };

      void tryOnce();
    },
    [getUserId, intervalMs, maxAttempts],
  );

  const clearTimedOut = useCallback((userId: string) => {
    setTimedOutIds((prev) => {
      const n = new Set(prev);
      n.delete(userId);
      return n;
    });
  }, []);

  return { cancellingIds, timedOutIds, watchUntilGone, clearTimedOut };
}
