import { describe, expect, it } from 'vitest';
import {
  countOldDocBuckets,
  getOldDocBucket,
  matchesEngagementFilter,
} from '../collections';
import type { ScrapItem } from '../types';

function makeScrap(id: string, createdAt: string, viewCount = 0, shareCount = 0): ScrapItem {
  return {
    id,
    title: `Scrap ${id}`,
    createdAt,
    updatedAt: createdAt,
    sourceUrl: `https://example.com/${id}`,
    normalizedUrl: `https://example.com/${id}`,
    sourceType: 'web',
    tags: [],
    favorite: false,
    viewCount,
    shareCount,
    urlHash: id,
    contentHash: id,
    images: [],
    content: 'body',
    memo: '',
  };
}

describe('old document buckets and engagement filters', () => {
  const now = new Date('2026-12-17T12:00:00+09:00');

  it('classifies scraps into 1m, 6m, 1y, and older buckets accurately', () => {
    expect(getOldDocBucket('2026-12-10T10:00:00+09:00', now)).toBeNull(); // 7일 전 -> 최근
    expect(getOldDocBucket('2026-10-15T10:00:00+09:00', now)).toBe('1m'); // 2개월 전
    expect(getOldDocBucket('2026-04-01T10:00:00+09:00', now)).toBe('6m'); // 8개월 전
    expect(getOldDocBucket('2025-09-01T10:00:00+09:00', now)).toBe('1y'); // 1년 3개월 전
    expect(getOldDocBucket('2024-05-01T10:00:00+09:00', now)).toBe('older'); // 2년 7개월 전
  });

  it('counts old document buckets properly', () => {
    const scraps = [
      makeScrap('recent', '2026-12-15T10:00:00+09:00'),
      makeScrap('m1', '2026-10-15T10:00:00+09:00'),
      makeScrap('m6', '2026-03-10T10:00:00+09:00'),
      makeScrap('y1', '2025-08-20T10:00:00+09:00'),
      makeScrap('old', '2023-11-01T10:00:00+09:00'),
    ];

    const stats = countOldDocBuckets(scraps, now);
    expect(stats.total).toBe(4);
    expect(stats.counts).toEqual({ '1m': 1, '6m': 1, '1y': 1, older: 1 });
  });

  it('filters frequently viewed and shared scraps accurately', () => {
    const frequentOnly = makeScrap('1', '2026-12-15T10:00:00+09:00', 5, 0);
    const sharedOnly = makeScrap('2', '2026-12-15T10:00:00+09:00', 1, 2);
    const untouched = makeScrap('3', '2026-12-15T10:00:00+09:00', 1, 0);

    expect(matchesEngagementFilter(frequentOnly, 'frequent')).toBe(true);
    expect(matchesEngagementFilter(frequentOnly, 'shared')).toBe(false);
    expect(matchesEngagementFilter(frequentOnly, 'all')).toBe(true);

    expect(matchesEngagementFilter(sharedOnly, 'frequent')).toBe(false);
    expect(matchesEngagementFilter(sharedOnly, 'shared')).toBe(true);
    expect(matchesEngagementFilter(sharedOnly, 'all')).toBe(true);

    expect(matchesEngagementFilter(untouched, 'all')).toBe(false);
  });
});
