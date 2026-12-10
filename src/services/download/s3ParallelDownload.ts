import { downloadRangesParallel } from './parallelRangeDownload';

export interface ReadAccessInfo { url: string; sizeBytes: number; supportsRange: boolean }

export type FileSystemFileHandleLike = {
  createWritable(): Promise<{
    write(chunk: { type: 'write'; position: number; data: Uint8Array }): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
};

export interface S3ParallelDeps {
  getReadAccess(fileId: string): Promise<ReadAccessInfo>;
  showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<FileSystemFileHandleLike>;
  fetchFn?: typeof fetch;
}

export async function tryParallelS3Download(
  fileId: string,
  saveAsName: string,
  deps: S3ParallelDeps
): Promise<'done' | 'cancelled' | 'unsupported'> {
  if (!deps.showSaveFilePicker) return 'unsupported';

  let info: ReadAccessInfo;
  try {
    info = await deps.getReadAccess(fileId);
  } catch {
    return 'unsupported';
  }
  if (!info.supportsRange) return 'unsupported';

  let handle: FileSystemFileHandleLike;
  try {
    handle = await deps.showSaveFilePicker({ suggestedName: saveAsName });
  } catch (e: any) {
    if (e?.name === 'AbortError') return 'cancelled';
    throw e;
  }

  const writable = await handle.createWritable();
  let written = 0;
  try {
    await downloadRangesParallel({
      sizeBytes: info.sizeBytes,
      fetchFn: deps.fetchFn,
      getUrl: async (forceRefresh) => (forceRefresh ? (await deps.getReadAccess(fileId)).url : info.url),
      sink: {
        write: async (position, data) => {
          await writable.write({ type: 'write', position, data });
          written += data.byteLength;
        },
      },
    });
    await writable.close();
    return 'done';
  } catch (e) {
    await writable.abort().catch(() => {});
    if (written === 0) return 'unsupported';
    throw e;
  }
}
