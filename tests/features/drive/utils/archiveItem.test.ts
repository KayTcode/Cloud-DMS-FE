import { describe, expect, it } from 'vitest';
import { displayFileName, isArchivePackage, isOpenableArchive } from '@/features/drive/utils/archiveItem';

const item = (name: string, archiveKind?: string | null) => ({ name, archiveKind }) as never;

describe('archiveItem', () => {
  it('goi folder/batch la thu muc tai len, tep thuong thi khong', () => {
    expect(isArchivePackage(item('A.zip', 'folder'))).toBe(true);
    expect(isArchivePackage(item('A.zip', 'batch'))).toBe(true);
    expect(isArchivePackage(item('a.pdf', 'file'))).toBe(false);
    expect(isArchivePackage(item('a.zip'))).toBe(false);
  });

  it('ZIP nguoi dung tu tai len cung mo duoc nhung khong phai goi', () => {
    expect(isOpenableArchive(item('a.ZIP'))).toBe(true);
    expect(isOpenableArchive(item('a.zip', 'file'))).toBe(false);
    expect(isOpenableArchive(item('a.pdf'))).toBe(false);
  });

  it('chi bo duoi .zip cua goi thu muc', () => {
    expect(displayFileName(item('Hop dong.zip', 'folder'))).toBe('Hop dong');
    expect(displayFileName(item('backup.zip'))).toBe('backup.zip');
  });
});
