import { useEffect, useState } from 'react';
import { loadDemoImageBlob } from '../sync/demo-data';
import { loadDriveImageBlob } from '../sync/sync-engine';

const memoryUrlCache = new Map<string, string>();

/**
 * 데모 모드 또는 Google Drive API(IndexedDB 캐시)에서 이미지를 불러와 안전한 Blob URL을 반환합니다.
 * iPhone Safari에서 Google Drive 비공개 이미지가 엑박으로 뜨는 문제를 원천 해결합니다.
 */
export function useDriveImage(driveFileId: string | undefined, isDemo: boolean): {
  url: string | null;
  loading: boolean;
  error: boolean;
} {
  const [url, setUrl] = useState<string | null>(() =>
    driveFileId ? (memoryUrlCache.get(`${isDemo ? 'demo' : 'drive'}:${driveFileId}`) ?? null) : null,
  );
  const [loading, setLoading] = useState<boolean>(Boolean(driveFileId && !url));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!driveFileId) {
      setUrl(null);
      setLoading(false);
      return;
    }

    const cacheKey = `${isDemo ? 'demo' : 'drive'}:${driveFileId}`;
    const cachedUrl = memoryUrlCache.get(cacheKey);
    if (cachedUrl) {
      setUrl(cachedUrl);
      setLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);

    (async () => {
      try {
        const blob = isDemo
          ? loadDemoImageBlob(driveFileId)
          : await loadDriveImageBlob(driveFileId);

        if (!blob) throw new Error('Image not found');
        const objectUrl = URL.createObjectURL(blob);
        memoryUrlCache.set(cacheKey, objectUrl);

        if (!cancelled) {
          setUrl(objectUrl);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [driveFileId, isDemo]);

  return { url, loading, error };
}
