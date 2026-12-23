import { describe, expect, it } from 'vitest';
import {
  buildTagTree,
  deleteTagInList,
  matchesTagFilter,
  mergeTagsInList,
  normalizeTag,
  renameTagInList,
} from '../tags';
import type { ScrapItem } from '../types';

function makeScrap(id: string, tags: string[]): ScrapItem {
  return {
    id,
    title: `Scrap ${id}`,
    createdAt: '2026-12-17T10:00:00+09:00',
    updatedAt: '2026-12-17T10:00:00+09:00',
    sourceUrl: `https://example.com/${id}`,
    normalizedUrl: `https://example.com/${id}`,
    sourceType: 'web',
    tags,
    favorite: false,
    urlHash: id,
    contentHash: id,
    images: [],
    content: 'body',
    memo: '',
  };
}

describe('folder-style tag engine', () => {
  it('normalizes tags cleanly including spaces after hash prefixes', () => {
    expect(normalizeTag('  #개발 / AI // 에이전트/ ')).toBe('개발/AI/에이전트');
    expect(normalizeTag('개발 / # AI / ## 팁')).toBe('개발/AI/팁');
  });

  it('builds a hierarchical tag tree without double-counting parent totals', () => {
    const scraps = [
      makeScrap('1', ['개발/AI', '개발/웹']), // 같은 상위 '개발' 아래 2개 태그 -> totalCount는 1이어야 함
      makeScrap('2', ['개발', '투자']),
      makeScrap('3', ['개발/AI']),
    ];

    const tree = buildTagTree(scraps);
    const devNode = tree.find((n) => n.name === '개발');
    const investNode = tree.find((n) => n.name === '투자');

    expect(devNode?.directCount).toBe(1);
    expect(devNode?.totalCount).toBe(3); // scrap 1, 2, 3 (not 4!)
    // 한국어 정렬(localeCompare('ko'))에서는 한글('웹')이 영문('AI')보다 앞에 위치
    expect(devNode?.children.map((c) => `${c.name}:${c.totalCount}`)).toEqual(['웹:1', 'AI:2']);
    expect(investNode?.totalCount).toBe(1);
  });

  it('matches exact and child tags without false prefix matches', () => {
    expect(matchesTagFilter(['개발/AI'], '개발')).toBe(true);
    expect(matchesTagFilter(['개발자'], '개발')).toBe(false);
  });

  it('renames, merges, and deletes tags properly', () => {
    const renamed = renameTagInList(['개발/AI', '투자'], '개발', '테크');
    expect(renamed.changed).toBe(true);
    expect(renamed.tags).toEqual(['테크/AI', '투자']);

    const merged = mergeTagsInList(['AI', '인공지능', '뉴스'], '인공지능', 'AI');
    expect(merged.changed).toBe(true);
    expect(merged.tags).toEqual(['AI', '뉴스']);

    const deleted = deleteTagInList(['개발', '개발/AI', '투자'], '개발', true);
    expect(deleted.changed).toBe(true);
    expect(deleted.tags).toEqual(['투자']);
  });

  it('blocks renaming or merging a parent tag into its own descendant path', () => {
    const selfChildRename = renameTagInList(['개발', '개발/AI'], '개발', '개발/AI');
    expect(selfChildRename.changed).toBe(false);
    expect(selfChildRename.tags).toEqual(['개발', '개발/AI']);

    const selfChildMerge = mergeTagsInList(['개발', '개발/AI'], '개발', '개발/AI/LLM');
    expect(selfChildMerge.changed).toBe(false);
    expect(selfChildMerge.tags).toEqual(['개발', '개발/AI']);
  });
});
