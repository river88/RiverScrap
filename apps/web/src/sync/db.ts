import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ScrapItem } from '@riverscrap/shared';

interface CachedImageRecord {
  driveFileId: string;
  blob: Blob;
  lastAccessedAt: number;
}

interface MetaRecord {
  key: string;
  value: string;
}

interface RiverScrapDB extends DBSchema {
  scraps: {
    key: string; // scrap.id
    value: ScrapItem;
    indexes: { 'by-createdAt': string };
  };
  images: {
    key: string; // driveFileId
    value: CachedImageRecord;
    indexes: { 'by-accessed': number };
  };
  meta: {
    key: string;
    value: MetaRecord;
  };
}

const DB_NAME = 'riverscrap-cache-v1';
const MAX_CACHED_IMAGES = 250;
// 이미지 조회마다 Blob 전체를 다시 쓰지 않도록 1시간 이상 지난 경우에만 LRU 시각 갱신
const IMAGE_LRU_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

let dbPromise: Promise<IDBPDatabase<RiverScrapDB>> | null = null;

function getDb(): Promise<IDBPDatabase<RiverScrapDB>> {
  if (!dbPromise) {
    dbPromise = openDB<RiverScrapDB>(DB_NAME, 1, {
      upgrade(db) {
        const scrapStore = db.createObjectStore('scraps', { keyPath: 'id' });
        scrapStore.createIndex('by-createdAt', 'createdAt');

        const imageStore = db.createObjectStore('images', { keyPath: 'driveFileId' });
        imageStore.createIndex('by-accessed', 'lastAccessedAt');

        db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function getAllCachedScraps(): Promise<ScrapItem[]> {
  const db = await getDb();
  const list = await db.getAll('scraps');
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function putCachedScrap(scrap: ScrapItem): Promise<void> {
  const db = await getDb();
  await db.put('scraps', scrap);
}

export async function putCachedScraps(scraps: ScrapItem[]): Promise<void> {
  if (scraps.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('scraps', 'readwrite');
  for (const scrap of scraps) {
    await tx.store.put(scrap);
  }
  await tx.done;
}

export async function deleteCachedScrap(scrapId: string): Promise<void> {
  const db = await getDb();
  await db.delete('scraps', scrapId);
}

export async function getCachedImage(driveFileId: string): Promise<Blob | null> {
  const db = await getDb();
  const record = await db.get('images', driveFileId);
  if (!record) return null;
  const now = Date.now();
  if (now - record.lastAccessedAt > IMAGE_LRU_TOUCH_INTERVAL_MS) {
    await db.put('images', { ...record, lastAccessedAt: now });
  }
  return record.blob;
}

export async function putCachedImage(driveFileId: string, blob: Blob): Promise<void> {
  const db = await getDb();
  await db.put('images', { driveFileId, blob, lastAccessedAt: Date.now() });

  // 모바일 스토리지 과점유 방지를 위한 오래된 이미지 캐시 정리
  const count = await db.count('images');
  if (count > MAX_CACHED_IMAGES) {
    const excess = count - MAX_CACHED_IMAGES;
    const tx = db.transaction('images', 'readwrite');
    let cursor = await tx.store.index('by-accessed').openCursor();
    let removed = 0;
    while (cursor && removed < excess) {
      await cursor.delete();
      removed += 1;
      cursor = await cursor.continue();
    }
    await tx.done;
  }
}

export async function getLastSyncTime(): Promise<string | null> {
  const db = await getDb();
  const rec = await db.get('meta', 'lastSyncTime');
  return rec?.value ?? null;
}

export async function setLastSyncTime(iso: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'lastSyncTime', value: iso });
}

export async function clearAllCache(): Promise<void> {
  const db = await getDb();
  await Promise.all([db.clear('scraps'), db.clear('images'), db.clear('meta')]);
}
