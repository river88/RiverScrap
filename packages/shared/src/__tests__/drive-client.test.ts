import { describe, expect, it } from 'vitest';
import { GoogleDriveClient } from '../drive-client';
import type { ScrapItem } from '../types';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GoogleDriveClient', () => {
  it('deduplicates concurrent folder creation calls', async () => {
    let createCalls = 0;
    let folderSeq = 1;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/drive/v3/files?')) {
        return jsonResponse({ files: [] });
      }
      if (method === 'POST' && url.includes('/drive/v3/files?fields=id')) {
        createCalls += 1;
        return jsonResponse({ id: `folder-${folderSeq++}` });
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    // 이미지 3장 동시 업로드 상황을 시뮬레이션
    const [r1, r2, r3] = await Promise.all([
      client.ensureMonthFolders('2026-12'),
      client.ensureMonthFolders('2026-12'),
      client.ensureMonthFolders('2026-12'),
    ]);

    expect(r1).toEqual(r2);
    expect(r2).toEqual(r3);
    // RiverScrap, 2026-12, images 딱 3번만 생성되어야 함 (9번이 아님!)
    expect(createCalls).toBe(3);
  });

  it('detects exactMatch and urlMatches via appProperties query', async () => {
    const mockFetch: typeof fetch = async () =>
      jsonResponse({
        files: [
          {
            id: 'drive-1',
            name: '20261217_100000_news_기사.md',
            modifiedTime: '2026-12-17T01:00:00.000Z',
            appProperties: {
              rsType: 'scrap',
              rsId: 'scrap-1',
              urlHash: 'url-aaa',
              contentHash: 'content-bbb',
            },
          },
          {
            id: 'drive-2',
            name: '20261217_090000_news_기사.md',
            modifiedTime: '2026-12-17T00:00:00.000Z',
            appProperties: {
              rsType: 'scrap',
              rsId: 'scrap-2',
              urlHash: 'url-aaa',
              contentHash: 'content-other',
            },
          },
        ],
      });

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    const result = await client.checkDuplicates('url-aaa', 'content-bbb');
    expect(result.exactMatch?.driveFileId).toBe('drive-1');
    expect(result.urlMatches).toHaveLength(2);
  });

  it('trashes both markdown file and all attached images safely', async () => {
    const trashedIds: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method === 'PATCH') {
        const match = url.match(/\/files\/([^?]+)/);
        if (match) trashedIds.push(match[1]);
        return jsonResponse({ id: match?.[1] });
      }
      throw new Error(`Unexpected call: ${init?.method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    const scrap: Pick<ScrapItem, 'driveFileId' | 'images'> = {
      driveFileId: 'md-file-1',
      images: [
        { filename: '1.webp', driveFileId: 'img-file-1' },
        { filename: '2.webp', driveFileId: 'img-file-2' },
      ],
    };

    await client.trashScrapWithImages(scrap);
    expect(trashedIds.sort()).toEqual(['img-file-1', 'img-file-2', 'md-file-1']);
  });

  it('restores and permanently deletes both markdown file and all attached images', async () => {
    const restoredIds: string[] = [];
    const deletedIds: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const match = url.match(/\/files\/([^?]+)/);
      const id = match?.[1] ?? '';

      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { trashed?: boolean };
        if (body.trashed === false) restoredIds.push(id);
        return jsonResponse({ id });
      }
      if (init?.method === 'DELETE') {
        deletedIds.push(id);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected call: ${init?.method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    const scrap: Pick<ScrapItem, 'driveFileId' | 'images'> = {
      driveFileId: 'md-file-9',
      images: [{ filename: '1.webp', driveFileId: 'img-file-9' }],
    };

    await client.restoreScrapWithImages(scrap);
    expect(restoredIds.sort()).toEqual(['img-file-9', 'md-file-9']);

    await client.permanentlyDeleteScrapWithImages(scrap);
    expect(deletedIds.sort()).toEqual(['img-file-9', 'md-file-9']);
  });

  it('rolls back already-uploaded images if a later image upload fails', async () => {
    const deletedIds: string[] = [];
    let imageUploadAttempt = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/drive/v3/files?')) {
        return jsonResponse({ files: [{ id: 'folder-existing' }] });
      }
      if (method === 'POST' && url.includes('uploadType=multipart')) {
        imageUploadAttempt += 1;
        if (imageUploadAttempt === 1) {
          return jsonResponse({ id: 'orphan-img-1' });
        }
        return new Response('quota exceeded', { status: 500 });
      }
      if (method === 'DELETE') {
        const match = url.match(/\/files\/([^?]+)/);
        if (match) deletedIds.push(match[1]);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    await expect(
      client.createScrapWithImages(
        {
          id: 'scrap-fail-img',
          title: '이미지 실패 테스트',
          createdAt: '2026-12-23T15:00:00+09:00',
          updatedAt: '2026-12-23T15:00:00+09:00',
          sourceUrl: 'https://example.com',
          normalizedUrl: 'https://example.com',
          sourceType: 'web',
          tags: [],
          favorite: false,
          urlHash: 'u1',
          contentHash: 'c1',
          content: '본문',
          memo: '',
        },
        [
          { filename: '1.webp', blob: new Blob(['a']), mimeType: 'image/webp' },
          { filename: '2.webp', blob: new Blob(['b']), mimeType: 'image/webp' },
        ],
      ),
    ).rejects.toThrow();

    expect(deletedIds).toEqual(['orphan-img-1']);
  });

  it('rolls back all uploaded images if saving the markdown file fails', async () => {
    const deletedIds: string[] = [];
    let uploadSeq = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/drive/v3/files?')) {
        return jsonResponse({ files: [{ id: 'folder-existing' }] });
      }
      if (method === 'POST' && url.includes('uploadType=multipart')) {
        uploadSeq += 1;
        // 첫 2건은 이미지 업로드 성공, 3번째(.md 저장)에서 실패 시뮬레이션
        if (uploadSeq <= 2) {
          return jsonResponse({ id: `orphan-img-${uploadSeq}` });
        }
        return new Response('drive error', { status: 503 });
      }
      if (method === 'DELETE') {
        const match = url.match(/\/files\/([^?]+)/);
        if (match) deletedIds.push(match[1]);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
    });

    await expect(
      client.createScrapWithImages(
        {
          id: 'scrap-fail-md',
          title: 'MD 실패 테스트',
          createdAt: '2026-12-23T15:00:00+09:00',
          updatedAt: '2026-12-23T15:00:00+09:00',
          sourceUrl: 'https://example.com',
          normalizedUrl: 'https://example.com',
          sourceType: 'web',
          tags: [],
          favorite: false,
          urlHash: 'u1',
          contentHash: 'c1',
          content: '본문',
          memo: '',
        },
        [
          { filename: '1.webp', blob: new Blob(['a']), mimeType: 'image/webp' },
          { filename: '2.webp', blob: new Blob(['b']), mimeType: 'image/webp' },
        ],
      ),
    ).rejects.toThrow();

    expect(deletedIds.sort()).toEqual(['orphan-img-1', 'orphan-img-2']);
  });

  it('scopes root folder lookup to root in parents and tolerates 404 images on delete', async () => {
    const queries: string[] = [];
    const trashedIds: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/drive/v3/files?')) {
        const parsed = new URL(url);
        queries.push(parsed.searchParams.get('q') ?? '');
        return jsonResponse({ files: [{ id: `folder-${queries.length}` }] });
      }
      if (method === 'PATCH') {
        const match = url.match(/\/files\/([^?]+)/);
        const id = match?.[1] ?? '';
        if (id === 'missing-img') {
          return new Response('File not found', { status: 404 });
        }
        trashedIds.push(id);
        return jsonResponse({ id });
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
      retryBaseDelayMs: 0,
    });

    await client.ensureMonthFolders('2026-12');
    expect(queries[0]).toContain("'root' in parents");

    await client.trashScrapWithImages({
      driveFileId: 'md-1',
      images: [
        { filename: 'missing.webp', driveFileId: 'missing-img' },
        { filename: 'ok.webp', driveFileId: 'ok-img' },
      ],
    });
    expect(trashedIds.sort()).toEqual(['md-1', 'ok-img']);
  });

  it('retries idempotent requests on 429/503 but never retries POST creations', async () => {
    let getAttempts = 0;
    let postAttempts = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/drive/v3/files?')) {
        return jsonResponse({ files: [{ id: 'folder-ok' }] });
      }
      if (method === 'GET') {
        getAttempts += 1;
        if (getAttempts < 3) {
          return new Response('rate limit', { status: 429 });
        }
        return new Response('hello markdown', { status: 200 });
      }
      if (method === 'POST') {
        postAttempts += 1;
        return new Response('server busy', { status: 503 });
      }
      throw new Error(`Unexpected call: ${method} ${url}`);
    };

    const client = new GoogleDriveClient({
      getAccessToken: async () => 'test-token',
      fetchImpl: mockFetch,
      retryBaseDelayMs: 0,
    });

    const text = await client.downloadTextFile('file-1');
    expect(text).toBe('hello markdown');
    expect(getAttempts).toBe(3);

    // POST(파일 업로드)는 중복 생성 방지를 위해 503에서도 정확히 1회만 시도하고 재시도하지 않아야 함
    await expect(
      client.uploadImage('2026-12', 'a.webp', new Blob(['x']), 'image/webp'),
    ).rejects.toThrow();
    expect(postAttempts).toBe(1);
  });
});
