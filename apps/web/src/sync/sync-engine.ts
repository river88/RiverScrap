import {
  computeContentHash,
  computeSafeSyncCheckpoint,
  computeUrlHash,
  createScrapId,
  formatLocalIsoTimestamp,
  GoogleDriveClient,
  normalizeTagList,
  normalizeUrl,
  parseScrapMarkdown,
  type ScrapItem,
  type SourceType,
  type SyncFileOutcome,
} from '@riverscrap/shared';
import { getValidAccessToken } from '../auth/oauth';
import { optimizeBrowserImage } from './image-optimizer';
import {
  deleteCachedScrap,
  getAllCachedScraps,
  getCachedImage,
  getLastSyncTime,
  putCachedImage,
  putCachedScrap,
  putCachedScraps,
  setLastSyncTime,
} from './db';

const driveClient = new GoogleDriveClient({
  getAccessToken: getValidAccessToken,
});

/**
 * 로컬 IndexedDB 캐시 오류(사파리 용량 제한·프라이빗 모드 등)가
 * 이미 성공한 원격 Google Drive 저장/조회 작업을 실패로 뒤집지 않도록 분리합니다.
 */
async function safePutCachedScrap(scrap: ScrapItem): Promise<void> {
  try {
    await putCachedScrap(scrap);
  } catch (err) {
    console.warn('[RiverScrap] 로컬 스크랩 캐시 저장 실패 (원격 Drive는 정상):', err);
  }
}

async function safeDeleteCachedScrap(scrapId: string): Promise<void> {
  try {
    await deleteCachedScrap(scrapId);
  } catch (err) {
    console.warn('[RiverScrap] 로컬 스크랩 캐시 삭제 실패 (원격 Drive는 정상):', err);
  }
}

async function safeGetCachedImage(driveFileId: string): Promise<Blob | null> {
  try {
    return await getCachedImage(driveFileId);
  } catch (err) {
    console.warn('[RiverScrap] 로컬 이미지 캐시 읽기 실패 (Drive에서 직접 로드):', err);
    return null;
  }
}

async function safePutCachedImage(driveFileId: string, blob: Blob): Promise<void> {
  try {
    await putCachedImage(driveFileId, blob);
  } catch (err) {
    console.warn('[RiverScrap] 로컬 이미지 캐시 저장 실패 (원격 Drive는 정상):', err);
  }
}

/**
 * Google Drive와 로컬 IndexedDB를 증분 동기화합니다.
 * 1) 마지막 동기화 이후 추가/수정된 파일만 다운로드
 * 2) Drive에서 직접 삭제된 파일은 활성 ID 목록과 비교해 로컬 캐시에서도 제거
 */
export async function syncWithGoogleDrive(forceFull = false): Promise<ScrapItem[]> {
  const lastSync = forceFull ? null : await getLastSyncTime();
  const [changedFiles, activeIds, currentCached] = await Promise.all([
    driveClient.listScrapFiles(lastSync ?? undefined),
    driveClient.listActiveScrapIds(),
    getAllCachedScraps(),
  ]);

  // 1. Google Drive에서 삭제된 항목 정리
  for (const item of currentCached) {
    if (item.driveFileId && !activeIds.has(item.driveFileId)) {
      await deleteCachedScrap(item.id);
    }
  }

  // 2. 변경된 파일만 병렬(동시 5개 제한)로 내려받아 파싱
  const updatedScraps: ScrapItem[] = [];
  const outcomes: SyncFileOutcome[] = [];
  const batchSize = 5;
  for (let i = 0; i < changedFiles.length; i += batchSize) {
    const batch = changedFiles.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map(async (file) => {
        const md = await driveClient.downloadTextFile(file.id);
        return parseScrapMarkdown(md, {
          driveFileId: file.id,
          driveModifiedTime: file.modifiedTime,
        });
      }),
    );

    settled.forEach((result, idx) => {
      const file = batch[idx];
      if (result.status === 'fulfilled') {
        updatedScraps.push(result.value);
        outcomes.push({ modifiedTime: file.modifiedTime, ok: true });
      } else {
        console.warn('[RiverScrap] 동기화 파일 다운로드/파싱 실패 (다음 동기화에서 재시도):', file.id, result.reason);
        outcomes.push({ modifiedTime: file.modifiedTime, ok: false });
      }
    });
  }

  if (updatedScraps.length > 0) {
    await putCachedScraps(updatedScraps);
  }

  // 실패 파일 이전까지의 연속 성공 서버 시각만 체크포인트로 반영 (변경 0건이면 기존 시각 유지)
  const nextCheckpoint = computeSafeSyncCheckpoint(lastSync, outcomes);
  if (nextCheckpoint && nextCheckpoint !== lastSync) {
    await setLastSyncTime(nextCheckpoint);
  }

  return getAllCachedScraps();
}

export async function updateDriveScrap(scrap: ScrapItem): Promise<ScrapItem> {
  const normalizedUrl = normalizeUrl(scrap.sourceUrl);
  const urlHash = await computeUrlHash(scrap.sourceUrl);
  const imageFingerprints = scrap.images
    .map((img) => img.hash ?? img.driveFileId)
    .filter(Boolean);
  const contentHash = await computeContentHash(scrap.content, imageFingerprints);

  const updated: ScrapItem = {
    ...scrap,
    normalizedUrl,
    urlHash,
    contentHash,
    tags: normalizeTagList(scrap.tags),
    updatedAt: new Date().toISOString(),
  };
  const saved = await driveClient.saveScrap(updated);
  const finalItem: ScrapItem = {
    ...updated,
    driveFileId: saved.driveFileId,
    driveModifiedTime: saved.modifiedTime,
  };
  await safePutCachedScrap(finalItem);
  return finalItem;
}

export interface NewScrapInput {
  title: string;
  content: string;
  sourceUrl: string;
  sourceType: SourceType;
  tags: string[];
  memo: string;
  imageBlobs: Blob[];
}

/**
 * 웹 뷰어(클립보드 붙여넣기 / 새 스크랩)에서 신규 스크랩과 이미지를 최적화해 Google Drive에 저장합니다.
 * 이미지/문서 저장 도중 실패 시 이미 업로드된 고아 이미지를 자동 정리하고,
 * 로컬 캐시 오류는 원격 저장 결과와 분리해 중복 저장을 방지합니다.
 */
export async function createDriveScrap(input: NewScrapInput): Promise<ScrapItem> {
  const now = new Date();
  const scrapId = createScrapId(now);
  const createdAt = formatLocalIsoTimestamp(now);
  const normalizedUrl = normalizeUrl(input.sourceUrl);
  const urlHash = await computeUrlHash(input.sourceUrl);
  const tags = normalizeTagList(input.tags);

  const optimizedImages = await Promise.all(
    input.imageBlobs.map((blob) => optimizeBrowserImage(blob)),
  );

  const contentHash = await computeContentHash(
    input.content,
    optimizedImages.map((o) => o.hash),
  );

  const { scrap: finalItem, uploadedImages } = await driveClient.createScrapWithImages(
    {
      id: scrapId,
      title: input.title.trim() || '클립보드 스크랩',
      createdAt,
      updatedAt: createdAt,
      sourceUrl: input.sourceUrl.trim(),
      normalizedUrl,
      sourceType: input.sourceType,
      tags,
      favorite: false,
      urlHash,
      contentHash,
      content: input.content.trim(),
      memo: input.memo.trim(),
    },
    optimizedImages.map((opt, idx) => ({
      filename: `${scrapId}_${idx + 1}.${opt.extension}`,
      blob: opt.blob,
      mimeType: opt.mimeType,
      hash: opt.hash,
      width: opt.width,
      height: opt.height,
    })),
  );

  // 원격 저장이 확정된 뒤 로컬 IndexedDB 캐시 갱신 (실패해도 원격 저장 성공 유지)
  await Promise.all(
    uploadedImages.map((item) => safePutCachedImage(item.meta.driveFileId, item.blob)),
  );
  await safePutCachedScrap(finalItem);
  return finalItem;
}

export async function deleteDriveScrap(scrap: ScrapItem): Promise<void> {
  await driveClient.trashScrapWithImages(scrap);
  await safeDeleteCachedScrap(scrap.id);
}

/**
 * Google Drive 휴지통에 보관된 스크랩 목록을 불러옵니다 (휴지통 폴더 진입 시 지연 로딩).
 */
export async function loadTrashedScrapsFromDrive(): Promise<ScrapItem[]> {
  const files = await driveClient.listTrashedScrapFiles();
  const items: ScrapItem[] = [];
  const batchSize = 5;

  for (let i = 0; i < files.length; i += batchSize) {
    const batch = files.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map(async (file) => {
        const md = await driveClient.downloadTextFile(file.id);
        return parseScrapMarkdown(md, {
          driveFileId: file.id,
          driveModifiedTime: file.modifiedTime,
        });
      }),
    );

    for (const res of settled) {
      if (res.status === 'fulfilled') {
        items.push(res.value);
      }
    }
  }

  return items.sort((a, b) =>
    (b.driveModifiedTime ?? b.updatedAt).localeCompare(a.driveModifiedTime ?? a.updatedAt),
  );
}

export async function restoreDriveScrap(scrap: ScrapItem): Promise<void> {
  await driveClient.restoreScrapWithImages(scrap);
  await safePutCachedScrap(scrap);
}

export async function permanentlyDeleteDriveScrap(scrap: ScrapItem): Promise<void> {
  await driveClient.permanentlyDeleteScrapWithImages(scrap);
}

/**
 * Drive 이미지를 OAuth 인증으로 안전하게 내려받아 IndexedDB에 캐싱하고 Blob을 반환합니다.
 */
export async function loadDriveImageBlob(driveFileId: string): Promise<Blob> {
  const cached = await safeGetCachedImage(driveFileId);
  if (cached) return cached;

  const blob = await driveClient.downloadBinaryFile(driveFileId);
  await safePutCachedImage(driveFileId, blob);
  return blob;
}
