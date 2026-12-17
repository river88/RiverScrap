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
});
