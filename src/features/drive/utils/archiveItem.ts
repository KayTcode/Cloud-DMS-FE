import type { DriveItem } from '@/features/drive/types';

type ArchiveLike = Pick<DriveItem, 'archiveKind' | 'name'>;

/** Upload cả thư mục/nhiều tệp được đóng gói thành một ZIP trong suốt ('folder' | 'batch'). */
export const isArchivePackage = (item: ArchiveLike): boolean =>
  item.archiveKind === 'folder' || item.archiveKind === 'batch';

/** Mục bấm vào thì mở trình xem ZIP thay vì tải về (gồm cả ZIP người dùng tự tải lên). */
export const isOpenableArchive = (item: ArchiveLike): boolean =>
  isArchivePackage(item) || (!item.archiveKind && item.name.toLowerCase().endsWith('.zip'));

/** Gói thư mục hiển thị như thư mục thật: bỏ đuôi .zip do hệ thống thêm vào. */
export const displayFileName = (item: ArchiveLike): string =>
  isArchivePackage(item) ? item.name.replace(/\.zip$/i, '') : item.name;
