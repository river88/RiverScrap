import {
  GoogleDriveClient,
  parseScrapMarkdown,
  type ScrapItem,
} from '@riverscrap/shared';
import { getValidAccessToken } from '../auth/oauth';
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

    for (const result of settled) {
      if (result.status === 'fulfilled') {
        updatedScraps.push(result.value);
      }
    }
  }

  if (updatedScraps.length > 0) {
    await putCachedScraps(updatedScraps);
  }

  // 최신 수정 시각 기록
  const newestTime = changedFiles[0]?.modifiedTime ?? new Date().toISOString();
  await setLastSyncTime(newestTime);

  return getAllCachedScraps();
}

export async function updateDriveScrap(scrap: ScrapItem): Promise<ScrapItem> {
  const updated: ScrapItem = {
    ...scrap,
    updatedAt: new Date().toISOString(),
  };
  const saved = await driveClient.saveScrap(updated);
  const finalItem: ScrapItem = {
    ...updated,
    driveFileId: saved.driveFileId,
    driveModifiedTime: saved.modifiedTime,
  };
  await putCachedScrap(finalItem);
  return finalItem;
}

export async function deleteDriveScrap(scrap: ScrapItem): Promise<void> {
  await driveClient.trashScrapWithImages(scrap);
  await deleteCachedScrap(scrap.id);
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
  await putCachedScrap(scrap);
}

export async function permanentlyDeleteDriveScrap(scrap: ScrapItem): Promise<void> {
  await driveClient.permanentlyDeleteScrapWithImages(scrap);
}

/**
 * Drive 이미지를 OAuth 인증으로 안전하게 내려받아 IndexedDB에 캐싱하고 Blob을 반환합니다.
 */
export async function loadDriveImageBlob(driveFileId: string): Promise<Blob> {
  const cached = await getCachedImage(driveFileId);
  if (cached) return cached;

  const blob = await driveClient.downloadBinaryFile(driveFileId);
  await putCachedImage(driveFileId, blob);
  return blob;
}
