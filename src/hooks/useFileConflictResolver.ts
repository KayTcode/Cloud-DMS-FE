import { useState, useCallback } from 'react';
import {
  checkFileNameConflict,
  generateUniqueFileName,
  formatFriendlyFileSize,
} from '../utils/fileNameUtils';
import {
  ConflictingFileItem,
  ConflictResolutionChoice,
} from '../components/upload/FileConflictModal';

export interface PreparedUploadItem {
  file: File;
  replaceFileId?: string;
}

export interface UseFileConflictResolverOptions {
  onReadyToUpload: (items: PreparedUploadItem[]) => void;
}

export function useFileConflictResolver({ onReadyToUpload }: UseFileConflictResolverOptions) {
  const [conflictQueue, setConflictQueue] = useState<ConflictingFileItem[]>([]);
  const [nonConflictingItems, setNonConflictingItems] = useState<PreparedUploadItem[]>([]);
  const [resolvedItems, setResolvedItems] = useState<PreparedUploadItem[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  /**
   * Bắt đầu kiểm tra xung đột trước khi upload
   * @param incomingFiles Danh sách file người dùng chọn tải lên
   * @param existingItems Danh sách file hiện hữu trong thư mục hiện tại
   */
  const inspectAndResolveConflicts = useCallback(
    (
      incomingFiles: FileList | File[],
      existingItems: Array<{ id: string; name: string; sizeBytes?: number; updatedAt?: string | Date; documentVersion?: number }>
    ) => {
      const filesArray = Array.from(incomingFiles);
      if (filesArray.length === 0) return;

      const conflicts: ConflictingFileItem[] = [];
      const nonConflicts: PreparedUploadItem[] = [];

      // Tập hợp các tên đã tồn tại (để tính toán tên (1), (2) chính xác)
      const currentNames = existingItems.map((item) => item.name);

      for (const file of filesArray) {
        const { hasConflict, conflictingItem } = checkFileNameConflict(file.name, existingItems);

        if (hasConflict && conflictingItem) {
          const suggestedName = generateUniqueFileName(file.name, currentNames);
          // Đưa tên gợi ý vào danh sách hiện tại để nếu có file thứ 2 trùng thì nó sẽ thành (2)
          currentNames.push(suggestedName);

          conflicts.push({
            file,
            existingItem: conflictingItem,
            suggestedKeepBothName: suggestedName,
          });
        } else {
          nonConflicts.push({ file });
          currentNames.push(file.name);
        }
      }

      if (conflicts.length === 0) {
        // Không có xung đột nào -> Tiến hành upload ngay
        onReadyToUpload(nonConflicts);
      } else {
        // Có xung đột -> Mở modal xử lý từng file hoặc áp dụng tất cả
        setConflictQueue(conflicts);
        setNonConflictingItems(nonConflicts);
        setResolvedItems([]);
        setIsModalOpen(true);
      }
    },
    [onReadyToUpload]
  );

  /**
   * Xử lý khi người dùng chọn Thay thế hoặc Giữ cả hai trên Modal
   */
  const handleResolveConflict = useCallback(
    (choice: ConflictResolutionChoice, applyToAll: boolean) => {
      if (conflictQueue.length === 0) return;

      const currentItem = conflictQueue[0];
      const remainingItems = conflictQueue.slice(1);

      const resolveItem = (item: ConflictingFileItem, itemChoice: ConflictResolutionChoice): PreparedUploadItem => {
        if (itemChoice === 'replace') {
          return {
            file: item.file,
            replaceFileId: item.existingItem.id,
          };
        } else {
          // Giữ cả hai: Đổi tên file nhị phân thành tên có hậu tố (1)
          const renamedFile = new File([item.file], item.suggestedKeepBothName, {
            type: item.file.type,
            lastModified: item.file.lastModified,
          });
          return {
            file: renamedFile,
          };
        }
      };

      if (applyToAll) {
        // Áp dụng lựa chọn cho toàn bộ các file còn lại trong queue
        const allResolved = conflictQueue.map((item) => resolveItem(item, choice));
        const finalItems = [...nonConflictingItems, ...resolvedItems, ...allResolved];

        setConflictQueue([]);
        setIsModalOpen(false);
        onReadyToUpload(finalItems);
      } else {
        // Chỉ áp dụng cho file hiện tại
        const newResolved = [...resolvedItems, resolveItem(currentItem, choice)];

        if (remainingItems.length > 0) {
          setResolvedItems(newResolved);
          setConflictQueue(remainingItems);
        } else {
          // Đã resolve hết queue -> Hoàn tất
          const finalItems = [...nonConflictingItems, ...newResolved];
          setConflictQueue([]);
          setIsModalOpen(false);
          onReadyToUpload(finalItems);
        }
      }
    },
    [conflictQueue, nonConflictingItems, resolvedItems, onReadyToUpload]
  );

  /**
   * Hủy bỏ quá trình upload khi gặp xung đột
   */
  const handleCancelConflict = useCallback(() => {
    setIsModalOpen(false);
    setConflictQueue([]);
    setNonConflictingItems([]);
    setResolvedItems([]);
  }, []);

  return {
    inspectAndResolveConflicts,
    conflictModalProps: {
      isOpen: isModalOpen,
      conflictingItem: conflictQueue[0] || null,
      totalConflictsRemaining: conflictQueue.length,
      onResolve: handleResolveConflict,
      onCancel: handleCancelConflict,
    },
  };
}
