/**
 * Ghép bản ghi vừa tạo vào đầu danh sách nếu server chưa kịp trả về
 * (backend còn khoá IsUpdating ~1-2s sau khi tạo).
 *
 * Chỉ gọi khi lần nạp đã thành công.
 * Luôn xoá ref sau khi chạy dù có ghép hay không.
 */
export function mergeJustCreated<T extends { id: string }>(
  items: T[],
  pendingRef: { current: T | null },
): { items: T[]; merged: boolean } {
  const pending = pendingRef.current;
  // Luôn xoá ref để tránh ghép lại lần sau
  pendingRef.current = null;

  if (!pending) return { items, merged: false };

  // Nếu server đã trả về bản ghi này rồi thì dùng dữ liệu từ server
  const alreadyPresent = items.some((item) => item.id === pending.id);
  if (alreadyPresent) return { items, merged: false };

  // Ghép vào đầu danh sách
  return { items: [pending, ...items], merged: true };
}
