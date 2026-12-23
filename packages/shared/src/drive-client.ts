import { serializeScrapMarkdown } from './markdown';
import { buildScrapFilename, extractYearMonth } from './normalize';
import type {
  DriveFileSummary,
  DuplicateCheckResult,
  DuplicateHit,
  ScrapImage,
  ScrapItem,
} from './types';

export interface UploadableScrapImage {
  filename: string;
  blob: Blob;
  mimeType: string;
  hash?: string;
  width?: number;
  height?: number;
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveClientOptions {
  /** 유효한 OAuth Access Token을 반환하는 비동기 함수 (만료 시 자동 갱신 포함) */
  getAccessToken: () => Promise<string>;
  /** 루트 폴더명 (기본값: RiverScrap) */
  rootFolderName?: string;
  /** 테스트용 fetch 주입 (미지정 시 전역 fetch 사용) */
  fetchImpl?: typeof fetch;
  /** 일시 오류(429/5xx) 재시도 기본 대기 시간(ms, 기본 300ms) */
  retryBaseDelayMs?: number;
}

export class DriveApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string, message?: string) {
    super(message ?? `Google Drive API error (${status}): ${body}`);
    this.name = 'DriveApiError';
    this.status = status;
    this.body = body;
  }
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export class GoogleDriveClient {
  private readonly getAccessToken: () => Promise<string>;
  private readonly rootFolderName: string;
  private readonly fetchFn: typeof fetch;
  private readonly retryBaseDelayMs: number;
  private readonly folderCache = new Map<string, string>();
  private readonly folderInFlight = new Map<string, Promise<string>>();

  constructor(options: DriveClientOptions) {
    this.getAccessToken = options.getAccessToken;
    this.rootFolderName = options.rootFolderName ?? 'RiverScrap';
    this.fetchFn = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 300;
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? 'GET').toUpperCase();
    // 중복 파일 생성을 막기 위해 멱등 요청(GET/PATCH/DELETE)만 429/5xx 일시 오류 시 재시도
    const maxRetries = method === 'GET' || method === 'PATCH' || method === 'DELETE' ? 2 : 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const token = await this.getAccessToken();
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);

      const response = await this.fetchFn(url, {
        ...init,
        headers,
      });

      if (response.ok) {
        return response;
      }

      const retryable = response.status === 429 || (response.status >= 500 && response.status <= 599);
      if (retryable && attempt < maxRetries) {
        const retryAfterHeader = response.headers.get('Retry-After');
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const backoffMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 5000)
          : this.retryBaseDelayMs > 0
            ? this.retryBaseDelayMs * 2 ** attempt + Math.floor(Math.random() * 100)
            : 0;
        if (backoffMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
        continue;
      }

      const body = await response.text().catch(() => '');
      throw new DriveApiError(response.status, body);
    }

    throw new DriveApiError(500, 'Unexpected retry exhaustion');
  }

  /**
   * 특정 부모 폴더 아래에서 이름에 해당하는 하위 폴더를 찾거나 없으면 생성합니다.
   * 동일 경로에 대한 동시 요청이 들어와도 중복 폴더가 생기지 않도록 in-flight Promise를 공유합니다.
   */
  private async findOrCreateFolder(name: string, parentId?: string): Promise<string> {
    const cacheKey = `${parentId ?? 'root'}/${name}`;
    const cached = this.folderCache.get(cacheKey);
    if (cached) return cached;

    const existingPromise = this.folderInFlight.get(cacheKey);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      const qParts = [
        `mimeType = '${FOLDER_MIME}'`,
        `name = '${escapeDriveQueryValue(name)}'`,
        'trashed = false',
        parentId ? `'${escapeDriveQueryValue(parentId)}' in parents` : `'root' in parents`,
      ];

      const params = new URLSearchParams({
        q: qParts.join(' and '),
        fields: 'files(id,name)',
        pageSize: '1',
        spaces: 'drive',
      });

      const listRes = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
      const listData = (await listRes.json()) as { files?: Array<{ id: string }> };

      if (listData.files && listData.files.length > 0) {
        const id = listData.files[0].id;
        this.folderCache.set(cacheKey, id);
        return id;
      }

      const createRes = await this.request(`${DRIVE_API_BASE}/files?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mimeType: FOLDER_MIME,
          ...(parentId ? { parents: [parentId] } : {}),
        }),
      });

      const created = (await createRes.json()) as { id: string };
      this.folderCache.set(cacheKey, created.id);
      return created.id;
    })();

    this.folderInFlight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      this.folderInFlight.delete(cacheKey);
    }
  }

  /**
   * RiverScrap / YYYY-MM / images 폴더 경로를 보장하고 각 폴더 ID를 반환합니다.
   */
  async ensureMonthFolders(yearMonth: string): Promise<{
    rootFolderId: string;
    monthFolderId: string;
    imagesFolderId: string;
  }> {
    const rootFolderId = await this.findOrCreateFolder(this.rootFolderName);
    const monthFolderId = await this.findOrCreateFolder(yearMonth, rootFolderId);
    const imagesFolderId = await this.findOrCreateFolder('images', monthFolderId);
    return { rootFolderId, monthFolderId, imagesFolderId };
  }

  /**
   * Multipart/related 본문을 생성합니다 (메타데이터 JSON + 파일 바이너리).
   */
  private buildMultipartPayload(
    metadata: Record<string, unknown>,
    fileContent: Blob | string,
    contentType: string,
  ): { body: Blob; contentTypeHeader: string } {
    const boundary = `riverscrap_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const metadataPart =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`;

    const closingPart = `\r\n--${boundary}--`;
    const body = new Blob([metadataPart, fileContent, closingPart]);

    return {
      body,
      contentTypeHeader: `multipart/related; boundary=${boundary}`,
    };
  }

  /**
   * 최적화된 이미지 파일(WebP 등)을 해당 월의 images 폴더에 업로드하고 Drive 파일 ID를 반환합니다.
   */
  async uploadImage(
    yearMonth: string,
    filename: string,
    imageBlob: Blob,
    mimeType = 'image/webp',
  ): Promise<string> {
    const { imagesFolderId } = await this.ensureMonthFolders(yearMonth);
    const { body, contentTypeHeader } = this.buildMultipartPayload(
      {
        name: filename,
        parents: [imagesFolderId],
        mimeType,
        appProperties: {
          rsType: 'image',
        },
      },
      imageBlob,
      mimeType,
    );

    const res = await this.request(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
      {
        method: 'POST',
        headers: { 'Content-Type': contentTypeHeader },
        body,
      },
    );

    const data = (await res.json()) as { id: string };
    return data.id;
  }

  /**
   * 스크랩(.md)을 신규 저장하거나(driveFileId 없음) 기존 파일을 업데이트합니다(driveFileId 있음).
   */
  async saveScrap(scrap: ScrapItem): Promise<{ driveFileId: string; modifiedTime: string }> {
    const markdown = serializeScrapMarkdown(scrap);
    const filename = buildScrapFilename(scrap.id, scrap.sourceType, scrap.title);
    const appProperties: Record<string, string> = {
      rsType: 'scrap',
      rsId: scrap.id,
      ...(scrap.urlHash ? { urlHash: scrap.urlHash } : {}),
      ...(scrap.contentHash ? { contentHash: scrap.contentHash } : {}),
    };

    if (scrap.driveFileId) {
      // 기존 파일 수정 (태그/메모/즐겨찾기 편집 등)
      const { body, contentTypeHeader } = this.buildMultipartPayload(
        {
          name: filename,
          appProperties,
        },
        markdown,
        'text/markdown; charset=UTF-8',
      );

      const res = await this.request(
        `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(scrap.driveFileId)}?uploadType=multipart&fields=id,modifiedTime`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': contentTypeHeader },
          body,
        },
      );
      const data = (await res.json()) as { id: string; modifiedTime: string };
      return { driveFileId: data.id, modifiedTime: data.modifiedTime };
    }

    // 신규 파일 생성
    const yearMonth = extractYearMonth(scrap.createdAt);
    const { monthFolderId } = await this.ensureMonthFolders(yearMonth);
    const { body, contentTypeHeader } = this.buildMultipartPayload(
      {
        name: filename,
        parents: [monthFolderId],
        mimeType: 'text/markdown',
        appProperties,
      },
      markdown,
      'text/markdown; charset=UTF-8',
    );

    const res = await this.request(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,modifiedTime`,
      {
        method: 'POST',
        headers: { 'Content-Type': contentTypeHeader },
        body,
      },
    );
    const data = (await res.json()) as { id: string; modifiedTime: string };
    return { driveFileId: data.id, modifiedTime: data.modifiedTime };
  }

  /**
   * 이미지들을 동시성 제한(기본 3개)으로 업로드한 뒤 .md 스크랩을 저장합니다.
   * 중간에 이미지 업로드 또는 .md 저장이 실패하면 이미 올라간 고아 이미지를 즉시 보상 삭제합니다.
   */
  async createScrapWithImages(
    scrapWithoutImages: Omit<ScrapItem, 'images' | 'driveFileId' | 'driveModifiedTime'>,
    images: UploadableScrapImage[],
    options?: { concurrency?: number },
  ): Promise<{
    scrap: ScrapItem;
    uploadedImages: Array<{ meta: ScrapImage; blob: Blob }>;
  }> {
    const yearMonth = extractYearMonth(scrapWithoutImages.createdAt);
    const concurrency = Math.max(1, options?.concurrency ?? 3);
    const uploadedDriveIds: string[] = [];
    const uploadedImages: Array<{ meta: ScrapImage; blob: Blob }> = [];

    const rollbackOrphans = async () => {
      if (uploadedDriveIds.length === 0) return;
      await Promise.allSettled(
        uploadedDriveIds.map((id) => this.permanentlyDeleteFile(id)),
      );
    };

    try {
      for (let i = 0; i < images.length; i += concurrency) {
        const batch = images.slice(i, i + concurrency);
        const settled = await Promise.allSettled(
          batch.map(async (img) => {
            const driveFileId = await this.uploadImage(
              yearMonth,
              img.filename,
              img.blob,
              img.mimeType,
            );
            return {
              meta: {
                filename: img.filename,
                driveFileId,
                ...(img.hash ? { hash: img.hash } : {}),
                width: img.width,
                height: img.height,
                mimeType: img.mimeType,
                sizeBytes: img.blob.size,
              } satisfies ScrapImage,
              blob: img.blob,
            };
          }),
        );

        let firstError: unknown = null;
        for (const result of settled) {
          if (result.status === 'fulfilled') {
            uploadedDriveIds.push(result.value.meta.driveFileId);
            uploadedImages.push(result.value);
          } else if (firstError === null) {
            firstError = result.reason;
          }
        }

        if (firstError !== null) {
          throw firstError;
        }
      }

      const fullScrap: ScrapItem = {
        ...scrapWithoutImages,
        images: uploadedImages.map((item) => item.meta),
      };

      const saved = await this.saveScrap(fullScrap);
      return {
        scrap: {
          ...fullScrap,
          driveFileId: saved.driveFileId,
          driveModifiedTime: saved.modifiedTime,
        },
        uploadedImages,
      };
    } catch (err) {
      await rollbackOrphans();
      throw err;
    }
  }

  /**
   * 2단계 중복 체크: urlHash / contentHash가 일치하는 기존 스크랩을 단일 쿼리로 조회합니다.
   */
  async checkDuplicates(urlHash: string, contentHash?: string): Promise<DuplicateCheckResult> {
    const hashConditions: string[] = [];
    if (urlHash) {
      hashConditions.push(
        `appProperties has { key='urlHash' and value='${escapeDriveQueryValue(urlHash)}' }`,
      );
    }
    if (contentHash) {
      hashConditions.push(
        `appProperties has { key='contentHash' and value='${escapeDriveQueryValue(contentHash)}' }`,
      );
    }

    if (hashConditions.length === 0) {
      return { exactMatch: null, urlMatches: [] };
    }

    const q = [
      'trashed = false',
      `appProperties has { key='rsType' and value='scrap' }`,
      `(${hashConditions.join(' or ')})`,
    ].join(' and ');

    const params = new URLSearchParams({
      q,
      fields: 'files(id,name,modifiedTime,appProperties)',
      pageSize: '20',
      orderBy: 'modifiedTime desc',
      spaces: 'drive',
    });

    const res = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
    const data = (await res.json()) as { files?: DriveFileSummary[] };

    let exactMatch: DuplicateHit | null = null;
    const urlMatches: DuplicateHit[] = [];

    for (const file of data.files ?? []) {
      const props = file.appProperties ?? {};
      const isExact = Boolean(contentHash && props.contentHash === contentHash);
      const isUrl = Boolean(urlHash && props.urlHash === urlHash);

      const hit: DuplicateHit = {
        driveFileId: file.id,
        scrapId: props.rsId ?? file.id,
        name: file.name,
        modifiedTime: file.modifiedTime,
        matchType: isExact ? 'exact' : 'url',
      };

      if (isExact && !exactMatch) {
        exactMatch = hit;
      }
      if (isUrl) {
        urlMatches.push(hit);
      }
    }

    return { exactMatch, urlMatches };
  }

  /**
   * 스크랩 마크다운 파일 목록을 페이지네이션으로 전부 조회합니다.
   * modifiedAfter를 넘기면 해당 시각 이후 변경된 파일만 증분 동기화합니다.
   */
  async listScrapFiles(modifiedAfter?: string): Promise<DriveFileSummary[]> {
    const qParts = ['trashed = false', `appProperties has { key='rsType' and value='scrap' }`];
    if (modifiedAfter) {
      qParts.push(`modifiedTime > '${escapeDriveQueryValue(modifiedAfter)}'`);
    }

    const results: DriveFileSummary[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q: qParts.join(' and '),
        fields: 'nextPageToken,files(id,name,modifiedTime,appProperties)',
        pageSize: '100',
        orderBy: 'modifiedTime desc',
        spaces: 'drive',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: DriveFileSummary[];
      };

      if (data.files) {
        results.push(...data.files);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    return results;
  }

  /**
   * 삭제된 파일 감지를 위해 활성 스크랩 파일의 ID만 가볍게 전체 조회합니다.
   */
  async listActiveScrapIds(): Promise<Set<string>> {
    const q = `trashed = false and appProperties has { key='rsType' and value='scrap' }`;
    const ids = new Set<string>();
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id)',
        pageSize: '1000',
        spaces: 'drive',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{ id: string }>;
      };

      for (const file of data.files ?? []) {
        ids.add(file.id);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    return ids;
  }

  /**
   * 마크다운 텍스트 파일 내용을 다운로드합니다.
   */
  async downloadTextFile(fileId: string): Promise<string> {
    const res = await this.request(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    );
    return res.text();
  }

  /**
   * 이미지 바이너리를 OAuth 인증 헤더와 함께 Blob으로 다운로드합니다 (iPhone Safari 엑박 방지).
   */
  async downloadBinaryFile(fileId: string): Promise<Blob> {
    const res = await this.request(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    );
    return res.blob();
  }

  /**
   * 파일을 영구 삭제하지 않고 Google Drive 휴지통으로 안전하게 이동합니다.
   */
  async trashFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }

  private async runBatchFileOp(
    scrap: Pick<ScrapItem, 'driveFileId' | 'images'>,
    op: (fileId: string) => Promise<void>,
  ): Promise<void> {
    const targetSet = new Set<string>();
    if (scrap.driveFileId) {
      targetSet.add(scrap.driveFileId);
    }
    for (const img of scrap.images) {
      if (img.driveFileId) {
        targetSet.add(img.driveFileId);
      }
    }

    const settled = await Promise.allSettled(Array.from(targetSet).map((id) => op(id)));
    let firstFatalError: unknown = null;
    for (const result of settled) {
      if (result.status === 'rejected') {
        const reason = result.reason;
        // 이미 Drive에서 수동 삭제된 이미지(404) 때문에 나머지 파일 처리가 막히지 않도록 허용
        if (reason instanceof DriveApiError && reason.status === 404) {
          continue;
        }
        if (firstFatalError === null) {
          firstFatalError = reason;
        }
      }
    }
    if (firstFatalError !== null) {
      throw firstFatalError;
    }
  }

  /**
   * 스크랩(.md)과 연결된 모든 이미지 파일을 함께 Google Drive 휴지통으로 이동합니다.
   */
  async trashScrapWithImages(scrap: Pick<ScrapItem, 'driveFileId' | 'images'>): Promise<void> {
    await this.runBatchFileOp(scrap, (id) => this.trashFile(id));
  }

  /**
   * Google Drive 휴지통에 있는 RiverScrap 마크다운 파일 목록을 조회합니다.
   */
  async listTrashedScrapFiles(): Promise<DriveFileSummary[]> {
    const q = `trashed = true and appProperties has { key='rsType' and value='scrap' }`;
    const results: DriveFileSummary[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name,modifiedTime,appProperties)',
        pageSize: '100',
        orderBy: 'modifiedTime desc',
        spaces: 'drive',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const res = await this.request(`${DRIVE_API_BASE}/files?${params.toString()}`);
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: DriveFileSummary[];
      };

      if (data.files) {
        results.push(...data.files);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    return results;
  }

  /**
   * 휴지통에 있는 파일을 원래 위치로 복원합니다.
   */
  async restoreFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: false }),
    });
  }

  /**
   * 휴지통의 스크랩(.md)과 연결된 모든 이미지 파일을 함께 복원합니다.
   */
  async restoreScrapWithImages(scrap: Pick<ScrapItem, 'driveFileId' | 'images'>): Promise<void> {
    await this.runBatchFileOp(scrap, (id) => this.restoreFile(id));
  }

  /**
   * 파일을 Google Drive에서 영구 삭제합니다 (복구 불가).
   */
  async permanentlyDeleteFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  }

  /**
   * 스크랩(.md)과 연결된 모든 이미지 파일을 영구 삭제합니다.
   */
  async permanentlyDeleteScrapWithImages(
    scrap: Pick<ScrapItem, 'driveFileId' | 'images'>,
  ): Promise<void> {
    await this.runBatchFileOp(scrap, (id) => this.permanentlyDeleteFile(id));
  }
}
