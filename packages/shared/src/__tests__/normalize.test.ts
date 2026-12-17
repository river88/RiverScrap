import { describe, expect, it } from 'vitest';
import {
  buildScrapFilename,
  computeContentHash,
  computeUrlHash,
  extractYearMonth,
  normalizeUrl,
} from '../normalize';

describe('normalizeUrl', () => {
  it('removes tracking query parameters and hash fragments', () => {
    const raw =
      'https://News.Example.com/article/123/?utm_source=facebook&fbclid=IwAR123&id=42#comments';
    expect(normalizeUrl(raw)).toBe('https://news.example.com/article/123?id=42');
  });

  it('normalizes Facebook post URLs by stripping __cft__ and __tn__ params', () => {
    const a =
      'https://www.facebook.com/user/posts/pfbid02abc?__cft__[0]=AZX123&__tn__=%2CO%2CP-R';
    const b = 'https://www.facebook.com/user/posts/pfbid02abc/';
    expect(normalizeUrl(a)).toBe(normalizeUrl(b));
    expect(normalizeUrl(a)).toBe('https://www.facebook.com/user/posts/pfbid02abc');
  });

  it('sorts remaining query parameters deterministically', () => {
    const a = 'https://example.com/view?b=2&a=1';
    const b = 'https://example.com/view?a=1&b=2';
    expect(normalizeUrl(a)).toBe(normalizeUrl(b));
  });
});

describe('hashing and filename helpers', () => {
  it('computes identical urlHash regardless of tracking parameters', async () => {
    const h1 = await computeUrlHash('https://example.com/post/1?utm_medium=social');
    const h2 = await computeUrlHash('https://example.com/post/1/');
    expect(h1).toHaveLength(32);
    expect(h1).toBe(h2);
  });

  it('computes identical contentHash regardless of extra whitespace', async () => {
    const h1 = await computeContentHash('안녕하세요   반갑습니다\n\n테스트입니다.');
    const h2 = await computeContentHash('  안녕하세요 반갑습니다 테스트입니다. ');
    expect(h1).toBe(h2);
  });

  it('sanitizes special characters in Korean filenames', () => {
    const name = buildScrapFilename(
      '20261217_103021_a1b2',
      'facebook',
      'AI: "트렌드" 정리 / 2026년?',
    );
    expect(name).toBe('20261217_103021_a1b2_facebook_AI_트렌드_정리_2026년.md');
  });

  it('extracts YYYY-MM from ISO timestamp', () => {
    expect(extractYearMonth('2026-12-17T10:30:21+09:00')).toBe('2026-12');
  });
});
