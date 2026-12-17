import type { ScrapItem } from './types';

export type OldDocBucket = '1m' | '6m' | '1y' | 'older';
export type EngagementFilter = 'all' | 'frequent' | 'shared';

/** 자주 읽어본 문서 기준 (열람 3회 이상) */
export const FREQUENT_VIEW_THRESHOLD = 3;

export const OLD_DOC_BUCKETS: Array<{ key: OldDocBucket; label: string; description: string }> = [
  { key: '1m', label: '1달 전', description: '1~6개월 전' },
  { key: '6m', label: '6개월 전', description: '6~12개월 전' },
  { key: '1y', label: '1년 전', description: '1~2년 전' },
  { key: 'older', label: '그 이전', description: '2년 이상 전' },
];

function subtractMonths(base: Date, months: number): Date {
  const d = new Date(base.getTime());
  d.setMonth(d.getMonth() - months);
  return d;
}

/**
 * 스크랩의 생성 시각(createdAt)이 '오래전 문서' 어느 구간에 속하는지 계산합니다.
 * 1개월 미만(최근 문서)이면 null을 반환합니다.
 */
export function getOldDocBucket(createdAt: string, now = new Date()): OldDocBucket | null {
  const createdMs = Date.parse(createdAt);
  if (Number.isNaN(createdMs)) return null;

  const oneMonthAgo = subtractMonths(now, 1).getTime();
  if (createdMs > oneMonthAgo) return null;

  const sixMonthsAgo = subtractMonths(now, 6).getTime();
  if (createdMs > sixMonthsAgo) return '1m';

  const oneYearAgo = subtractMonths(now, 12).getTime();
  if (createdMs > oneYearAgo) return '6m';

  const twoYearsAgo = subtractMonths(now, 24).getTime();
  if (createdMs > twoYearsAgo) return '1y';

  return 'older';
}

export function countOldDocBuckets(
  scraps: ScrapItem[],
  now = new Date(),
): { total: number; counts: Record<OldDocBucket, number> } {
  const counts: Record<OldDocBucket, number> = {
    '1m': 0,
    '6m': 0,
    '1y': 0,
    older: 0,
  };
  let total = 0;

  for (const scrap of scraps) {
    const bucket = getOldDocBucket(scrap.createdAt, now);
    if (bucket) {
      counts[bucket] += 1;
      total += 1;
    }
  }

  return { total, counts };
}

export function isFrequentlyViewed(scrap: ScrapItem): boolean {
  return (scrap.viewCount ?? 0) >= FREQUENT_VIEW_THRESHOLD;
}

export function isSharedScrap(scrap: ScrapItem): boolean {
  return (scrap.shareCount ?? 0) >= 1;
}

export function matchesEngagementFilter(scrap: ScrapItem, filter: EngagementFilter): boolean {
  if (filter === 'frequent') return isFrequentlyViewed(scrap);
  if (filter === 'shared') return isSharedScrap(scrap);
  return isFrequentlyViewed(scrap) || isSharedScrap(scrap);
}

/** 자주 찾는 문서 정렬용 점수 (공유에 높은 가중치 부여) */
export function getEngagementScore(scrap: ScrapItem): number {
  return (scrap.shareCount ?? 0) * 3 + (scrap.viewCount ?? 0);
}
