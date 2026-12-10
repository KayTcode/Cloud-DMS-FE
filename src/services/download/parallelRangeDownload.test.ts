import { describe, expect, it, vi } from 'vitest';
import {
  downloadRangesParallel,
  ParallelDownloadError,
  type ParallelRangeOptions,
} from './parallelRangeDownload';

const makeSource = (size: number) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + 3) % 251);

function setup(size: number, handler?: (n: number, range: [number, number], url: string) => Response | undefined) {
  const source = makeSource(size);
  const out = new Uint8Array(size);
  let writes = 0;
  let active = 0;
  let maxActive = 0;
  const ranges: string[] = [];
  const calls: Array<{ url: string; range: string }> = [];
  const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const range = (init?.headers as Record<string, string>).Range;
    ranges.push(range);
    calls.push({ url: String(url), range });
    const [a, b] = range.replace('bytes=', '').split('-').map(Number);
    active++;
    maxActive = Math.max(maxActive, active);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    active--;
    const custom = handler?.(calls.length, [a, b], String(url));
    if (custom) return custom;
    return new Response(source.slice(a, b + 1), { status: 206 });
  }) as unknown as typeof fetch;
  const opts: ParallelRangeOptions = {
    sizeBytes: size,
    partSizeBytes: 8,
    concurrency: 3,
    retryDelayMs: 0,
    getUrl: vi.fn(async (force: boolean) => (force ? 'https://s3/new' : 'https://s3/old')),
    sink: { write: async (pos, data) => { writes++; out.set(data, pos); } },
    fetchFn,
  };
  return { source, out, opts, ranges, fetchFn, writes: () => writes, maxActive: () => maxActive };
}

const codeOf = async (p: Promise<void>) => {
  try { await p; } catch (e) { return (e as ParallelDownloadError).code; }
  return 'NO_ERROR';
};

describe('downloadRangesParallel', () => {
  it('ghep dung noi dung khi tai 3 part song song', async () => {
    const t = setup(20);
    const progress: number[] = [];
    await downloadRangesParallel({ ...t.opts, onProgress: (n) => progress.push(n) });
    expect(Array.from(t.out)).toEqual(Array.from(t.source));
    expect(t.maxActive()).toBe(3);
    expect(progress[progress.length - 1]).toBe(20);
  });

  it('part cuoi ngan hon part size', async () => {
    const t = setup(17);
    await downloadRangesParallel(t.opts);
    expect(t.ranges).toContain('bytes=16-16');
    expect(Array.from(t.out)).toEqual(Array.from(t.source));
  });

  it('403 thi xin URL moi mot lan roi tiep tuc', async () => {
    let denied = false;
    const t = setup(20, (_n, [a]) => {
      if (a === 8 && !denied) { denied = true; return new Response('', { status: 403 }); }
    });
    await downloadRangesParallel(t.opts);
    expect(t.opts.getUrl).toHaveBeenCalledWith(true);
    expect((t.opts.getUrl as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0] === true)).toHaveLength(1);
    expect(Array.from(t.out)).toEqual(Array.from(t.source));
  });

  it('server tra 200 thay vi 206 thi nem RANGE_UNSUPPORTED', async () => {
    const t = setup(20, () => new Response(new Uint8Array(20), { status: 200 }));
    expect(await codeOf(downloadRangesParallel(t.opts))).toBe('RANGE_UNSUPPORTED');
    expect(t.writes()).toBe(0);
    expect(t.fetchFn).toHaveBeenCalledTimes(3);
  });

  it('part tra thieu byte thi coi la loi PART_FAILED', async () => {
    const t = setup(8, () => new Response(new Uint8Array(3), { status: 206 }));
    expect(await codeOf(downloadRangesParallel({ ...t.opts, maxRetries: 2 }))).toBe('PART_FAILED');
    expect(t.fetchFn).toHaveBeenCalledTimes(3);
    expect(t.writes()).toBe(0);
  });

  it('loi mang thoang qua duoc thu lai roi thanh cong', async () => {
    let failed = false;
    const t = setup(8);
    const real = t.opts.fetchFn!;
    const fetchFn = vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => {
      if (!failed) { failed = true; throw new TypeError('network'); }
      return real(u, i);
    }) as unknown as typeof fetch;
    await downloadRangesParallel({ ...t.opts, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(Array.from(t.out)).toEqual(Array.from(t.source));
  });

  it('abort signal thi nem ABORTED', async () => {
    const t = setup(20);
    const ac = new AbortController();
    ac.abort();
    expect(await codeOf(downloadRangesParallel({ ...t.opts, signal: ac.signal }))).toBe('ABORTED');
    expect(t.writes()).toBe(0);
  });
});
