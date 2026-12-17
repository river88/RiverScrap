import { Readability } from '@mozilla/readability';
import { normalizeUrl } from '@riverscrap/shared';
import type { ScrapDraft, ScrapDraftImage } from '../../shared/messages';

function getCanonicalUrl(): string {
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  return normalizeUrl(canonical || window.location.href);
}

function detectIsNewsSite(): boolean {
  const host = window.location.hostname.toLowerCase();
  const ogType = document
    .querySelector<HTMLMetaElement>('meta[property="og:type"]')
    ?.content?.toLowerCase();

  return (
    ogType === 'article' ||
    host.includes('news') ||
    host.includes('chosun') ||
    host.includes('joongang') ||
    host.includes('donga') ||
    host.includes('hani') ||
    host.includes('hankyung') ||
    host.includes('mk.co.kr') ||
    host.includes('yna.co.kr') ||
    host.includes('zdnet')
  );
}

/**
 * Mozilla Readability로 뉴스/블로그 페이지에서 광고·사이드바를 제거한 본문과 대표 이미지를 추출합니다.
 */
export function extractArticlePage(): ScrapDraft {
  const cloned = document.cloneNode(true) as Document;
  const reader = new Readability(cloned);
  const article = reader.parse();

  const images: ScrapDraftImage[] = [];
  const seen = new Set<string>();

  if (article?.content) {
    const temp = document.createElement('div');
    temp.innerHTML = article.content;
    const imgEls = Array.from(temp.querySelectorAll<HTMLImageElement>('img'));

    for (const img of imgEls) {
      const rawSrc =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        '';
      if (!rawSrc || rawSrc.startsWith('data:image/svg')) continue;

      let resolved = rawSrc;
      try {
        resolved = new URL(rawSrc, window.location.href).href;
      } catch {
        continue;
      }

      if (seen.has(resolved)) continue;
      // 트래킹 픽셀 등 초소형 이미지 제외
      const attrW = Number(img.getAttribute('width') || 0);
      const attrH = Number(img.getAttribute('height') || 0);
      if ((attrW > 0 && attrW < 80) || (attrH > 0 && attrH < 80)) continue;

      seen.add(resolved);
      images.push({
        src: resolved,
        alt: img.alt || undefined,
      });
    }
  }

  // 본문 내 이미지가 없으면 og:image 대표 이미지 보강
  if (images.length === 0) {
    const ogImg = document.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content;
    if (ogImg) {
      try {
        const resolved = new URL(ogImg, window.location.href).href;
        images.push({ src: resolved, alt: '대표 이미지' });
      } catch {
        // ignore invalid og:image
      }
    }
  }

  const rawText = (article?.textContent ?? document.body.innerText ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    title: (article?.title || document.title || '웹 기사').trim(),
    content: rawText,
    sourceUrl: getCanonicalUrl(),
    sourceType: detectIsNewsSite() ? 'news' : 'web',
    author: article?.byline?.trim() || undefined,
    images: images.slice(0, 12),
  };
}
