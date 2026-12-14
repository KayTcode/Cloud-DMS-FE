/**
 * Mapper dùng chung để chuyển response GET /drive/children thành DriveItem[].
 * Thay thế mapFileEntryToDriveItem (driveApi.ts) và mapDriveChildrenToItems (departmentDriveItems.ts).
 */
import { DriveItem } from '../types';
import { formatBytes, detectFileType } from './driveApi';

export interface DriveChildrenResponseLike {
  folders?: any[];
  files?: any[];
  breadcrumb?: any[];
  isReadOnly?: boolean;
  currentFolderId?: string | null;
}

export interface MapDriveItemsOptions {
  /** Nhãn hiển thị khi tệp/thư mục không có tác giả riêng. Mặc định: "Tôi". */
  ownerFallback?: string;
  /** Đánh dấu tệp là đang trong thùng rác (dùng khi gọi từ Trash view). */
  isTrash?: boolean;
}

const viDate = (raw?: string | null): string =>
  raw ? new Date(raw).toLocaleDateString('vi-VN') : new Date().toLocaleDateString('vi-VN');

const viDateTime = (raw?: string | null): string =>
  raw
    ? new Date(raw).toLocaleDateString('vi-VN') +
      ' ' +
      new Date(raw).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    : '';

/** Chuyển một response DriveChildren (folder + file) thành mảng DriveItem. */
export function mapDriveResponseToItems(
  res: DriveChildrenResponseLike,
  opts: MapDriveItemsOptions = {}
): DriveItem[] {
  const { ownerFallback = 'Tôi', isTrash = false } = opts;

  const folders: DriveItem[] = (res?.folders ?? []).map((f: any) => ({
    id: f.id,
    name: f.name,
    type: 'folder' as const,
    size: 0,
    sizeFormatted: '0 mục',
    updatedAt: viDate(f.updatedAt ?? f.createdAt),
    createdAt: viDate(f.createdAt),
    owner: { name: ownerFallback, email: '' },
    parentId: f.parentFolderId ?? null,
    starred: false,
    trashed: false,
    sharedWith: [],
    tags: ['Thư mục'],
    isPendingHandover: f.isPendingHandover ?? false,
  }));

  const files: DriveItem[] = (res?.files ?? []).map((f: any) => {
    const name = f.name || f.fileName || 'Tệp không tên';
    const { type: fileType, ext } = detectFileType(name, f.contentType);
    const isArchiveFolder = f.archiveKind === 'folder' || f.archiveKind === 'batch';
    const size = f.originalSizeBytes ?? f.sizeBytes ?? f.size ?? 0;

    return {
      id: f.id,
      archiveKind: f.archiveKind,
      originalSizeBytes: f.originalSizeBytes,
      name,
      type: 'file' as const,
      fileType: isArchiveFolder ? 'folder' : fileType,
      extension: ext || 'file',
      size,
      sizeFormatted: formatBytes(size),
      // updatedAt ưu tiên: deletedAt (Trash) → updatedAt (backend mới) → createdAt
      updatedAt: f.deletedAt
        ? viDateTime(f.deletedAt)
        : viDate(f.updatedAt ?? f.createdAt),
      createdAt: viDate(f.createdAt),
      deletedAt: f.deletedAt ? viDateTime(f.deletedAt) : undefined,
      deletedBy: f.deletedByName || undefined,
      storageProvider: f.storageProviderName || f.storageProvider || undefined,
      owner: {
        name: f.authorName || f.ownerName || ownerFallback,
        email: f.ownerEmail || '',
      },
      parentId: f.folderId ?? null,
      starred: false,
      trashed: isTrash || Boolean(f.isDeleted),
      sharedWith: f.isShared ? ['shared'] : (f.sharedWith ?? []),
      tags: [],
      metadata: mapMetadata(f.metadata, f.id),
      department: f.departmentName || '',
      authorName: f.authorName || undefined,
      expiresAt: f.expiresAt || null,
      scanStatus: f.scanStatus ?? null,
    } as DriveItem;
  });

  return [...folders, ...files];
}

/** Chuyển một DTO tệp đơn lẻ thành DriveItem (dùng cho màn hình Trash, SharedFiles…). */
export function mapSingleFileToItem(
  dto: any,
  opts: MapDriveItemsOptions = {}
): DriveItem {
  const { ownerFallback = 'Tôi', isTrash = false } = opts;
  return mapDriveResponseToItems({ files: [dto] }, { ownerFallback, isTrash })[0];
}

function mapMetadata(meta: any, fallbackFileId?: string): DriveItem['metadata'] {
  if (!meta) return null;
  return {
    id: meta.id || '',
    fileEntryId: meta.fileEntryId || fallbackFileId || '',
    title: meta.title,
    otherTitle: meta.otherTitle,
    author: meta.author,
    releaseYear: meta.issueYear || meta.releaseYear || 0,
    issueYear: meta.issueYear || meta.releaseYear || 0,
    releaseMonth: meta.issueMonth ?? meta.releaseMonth ?? null,
    issueMonth: meta.issueMonth ?? meta.releaseMonth ?? null,
    releaseDay: meta.issueDay ?? meta.releaseDay ?? null,
    issueDay: meta.issueDay ?? meta.releaseDay ?? null,
    keywords: meta.keywords ?? null,
    abstract: meta.abstract ?? null,
    description: meta.description ?? null,
  };
}
