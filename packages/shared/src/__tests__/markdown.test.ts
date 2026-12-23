import { describe, expect, it } from 'vitest';
import { parseScrapMarkdown, serializeScrapMarkdown } from '../markdown';
import type { ScrapItem } from '../types';

describe('markdown serialization and parsing', () => {
  it('round-trips a full scrap including special YAML chars and body headings', () => {
    const scrap: ScrapItem = {
      id: '20261217_103021_a8f3',
      title: 'AI: "에이전트" 트렌드 #2026 정리',
      createdAt: '2026-12-17T10:30:21+09:00',
      updatedAt: '2026-12-17T10:35:00+09:00',
      sourceUrl: 'https://www.facebook.com/example/posts/pfbid02',
      normalizedUrl: 'https://www.facebook.com/example/posts/pfbid02',
      sourceType: 'facebook',
      author: '홍길동',
      tags: ['개발/AI', '투자', '개발/AI'],
      favorite: true,
      urlHash: '9f86d081884c7d659a2feaa0c55ad015',
      contentHash: 'e3b0c44298fc1c149afbf4c8996fb924',
      images: [
        {
          filename: '20261217_103021_1.webp',
          driveFileId: 'drive-img-1',
          width: 1440,
          height: 1080,
          mimeType: 'image/webp',
        },
      ],
      content: '첫 번째 문단입니다.\n\n## 메모\n원문 안에 메모라는 제목이 있어도 깨지면 안 됩니다!',
      memo: '주말에 다시 읽어볼 개인 메모',
    };

    const md = serializeScrapMarkdown(scrap);
    expect(md).toContain('## 메모');
    expect(md).toContain('![image 1](./images/20261217_103021_1.webp)');

    const parsed = parseScrapMarkdown(md, {
      driveFileId: 'drive-md-1',
      driveModifiedTime: '2026-12-17T01:35:00.000Z',
    });

    expect(parsed.id).toBe(scrap.id);
    expect(parsed.title).toBe(scrap.title);
    expect(parsed.author).toBe('홍길동');
    expect(parsed.tags).toEqual(['개발/AI', '투자']);
    expect(parsed.favorite).toBe(true);
    expect(parsed.content).toBe(scrap.content);
    expect(parsed.memo).toBe(scrap.memo);
    expect(parsed.images).toEqual(scrap.images);
    expect(parsed.driveFileId).toBe('drive-md-1');
  });

  it('handles text-only scraps without memo or images', () => {
    const scrap: ScrapItem = {
      id: '20261217_110000_beef',
      title: '간단한 텍스트 스크랩',
      createdAt: '2026-12-17T11:00:00+09:00',
      updatedAt: '2026-12-17T11:00:00+09:00',
      sourceUrl: 'https://news.example.com/1',
      normalizedUrl: 'https://news.example.com/1',
      sourceType: 'news',
      tags: [],
      favorite: false,
      urlHash: 'abcd',
      contentHash: 'efgh',
      images: [],
      content: '핵심 문장만 발췌했습니다.',
      memo: '',
    };

    const md = serializeScrapMarkdown(scrap);
    const parsed = parseScrapMarkdown(md);
    expect(parsed.content).toBe('핵심 문장만 발췌했습니다.');
    expect(parsed.memo).toBe('');
    expect(parsed.images).toEqual([]);
  });

  it('preserves reserved section markers inside content and memo without truncation', () => {
    const trickyContent = [
      '본문 시작',
      '<!-- riverscrap:images -->',
      '중간 내용 <!-- riverscrap:memo --> 계속',
      '<!-- escaped:riverscrap:images -->',
      '본문 끝',
    ].join('\n');
    const trickyMemo = '메모 안의 <!-- riverscrap:images --> 마커도 유지되어야 함';

    const scrap: ScrapItem = {
      id: '20261223_160000_abcd',
      title: '마커 이스케이프 테스트',
      createdAt: '2026-12-23T16:00:00+09:00',
      updatedAt: '2026-12-23T16:00:00+09:00',
      sourceUrl: 'https://example.com/markers',
      normalizedUrl: 'https://example.com/markers',
      sourceType: 'web',
      tags: ['테스트'],
      favorite: false,
      urlHash: 'u1',
      contentHash: 'c1',
      images: [
        {
          filename: '1.webp',
          driveFileId: 'img-1',
          hash: 'img-sha256-deadbeef',
        },
      ],
      content: trickyContent,
      memo: trickyMemo,
    };

    const md = serializeScrapMarkdown(scrap);
    const parsed = parseScrapMarkdown(md);

    expect(parsed.content).toBe(trickyContent);
    expect(parsed.memo).toBe(trickyMemo);
    expect(parsed.images[0]?.hash).toBe('img-sha256-deadbeef');
  });

  it('falls back to driveFileId when frontmatter id is missing, and rejects completely missing id', () => {
    const mdWithoutId = [
      '---',
      'title: ID 누락 문서',
      'createdAt: 2026-12-23T16:00:00+09:00',
      '---',
      '본문 내용',
    ].join('\n');

    const withDriveId = parseScrapMarkdown(mdWithoutId, { driveFileId: 'drive-fallback-123' });
    expect(withDriveId.id).toBe('drive-fallback-123');

    expect(() => parseScrapMarkdown(mdWithoutId)).toThrow(/missing scrap id/i);
  });
});
