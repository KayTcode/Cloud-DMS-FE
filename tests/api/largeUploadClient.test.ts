import axios, { AxiosError } from 'axios';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/api/authClient', () => ({
  getAuthClient: () => ({ accessToken: () => null, refresh: async () => false }),
}));

import { largeUploadClient, ApiCodeError } from '@/api/largeUploadClient';
import { createTransport } from '@/services/upload/large/createTransport';

describe('largeUploadClient response interceptor & createTransport.abort', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves axios cancel error instead of converting it to a network error', async () => {
    const adapter = vi.fn(async () => {
      throw new axios.CanceledError('canceled');
    });

    await expect(
      largeUploadClient.post('/documents/init-submission', {}, { adapter })
    ).rejects.toSatisfy((err: unknown) => axios.isCancel(err));
  });

  it('surfaces ApiCodeError with code, status, and retryAfterSeconds for 503 PROVIDER_LIMITED and 409 codes', async () => {
    const adapter503 = vi.fn(async (config) => {
      throw new AxiosError('503', undefined, config, {}, {
        status: 503,
        statusText: 'Service Unavailable',
        data: { code: 'PROVIDER_LIMITED', retryAfterSeconds: 15, message: 'Provider busy' },
        headers: {},
        config,
      });
    });

    await expect(
      largeUploadClient.post('/documents/init-submission', {}, { adapter: adapter503 })
    ).rejects.toMatchObject({
      name: 'ApiCodeError',
      code: 'PROVIDER_LIMITED',
      status: 503,
      retryAfterSeconds: 15,
      message: 'Provider busy',
    });

    const adapter409 = vi.fn(async (config) => {
      throw new AxiosError('409', undefined, config, {}, {
        status: 409,
        statusText: 'Conflict',
        data: { code: 'UPLOAD_OBJECT_MISMATCH', message: 'Tệp không khớp phiên upload.' },
        headers: {},
        config,
      });
    });

    const caught = await largeUploadClient
      .post('/documents/submissions/s1/complete', {}, { adapter: adapter409 })
      .catch((e) => e);
    expect(caught).toBeInstanceOf(ApiCodeError);
    expect(caught.code).toBe('UPLOAD_OBJECT_MISMATCH');
    expect(caught.status).toBe(409);
  });

  it('extracts Result.Failure errors array on 400 responses without code', async () => {
    const adapter400 = vi.fn(async (config) => {
      throw new AxiosError('400', undefined, config, {}, {
        status: 400,
        statusText: 'Bad Request',
        data: { isSuccess: false, errors: ['Bạn không có quyền hoàn tất phiên nộp tài liệu này.'] },
        headers: {},
        config,
      });
    });

    await expect(
      largeUploadClient.post('/documents/submissions/s1/complete', {}, { adapter: adapter400 })
    ).rejects.toThrow('Bạn không có quyền hoàn tất phiên nộp tài liệu này.');
  });

  it('createTransport.abort forwards boolean false from server when session is already Completing/Completed', async () => {
    const deleteSpy = vi.spyOn(largeUploadClient, 'delete').mockResolvedValueOnce(false as any);

    const transport = createTransport(
      {
        sessionId: 'sess-123',
        fileId: 'file-1',
        documentVersion: 1,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        reservedBytes: 100,
        protocol: 'S3Multipart',
        recommendedChunkSizeBytes: 8 * 1024 * 1024,
        isLargeFile: true,
        partSizeBytes: 8 * 1024 * 1024,
        totalParts: 1,
        maxConcurrency: 1,
        idleExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        absoluteExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
      {} as any,
      'idem-1'
    );

    const aborted = await transport.abort();
    expect(deleteSpy).toHaveBeenCalledOnce();
    expect(aborted).toBe(false);
  });
});
