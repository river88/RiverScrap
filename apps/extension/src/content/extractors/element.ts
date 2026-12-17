import { normalizeUrl } from '@riverscrap/shared';
import type { ScrapDraft, ScrapDraftImage } from '../../shared/messages';
import { extractFacebookPost, isFacebookHost } from './facebook';

function getPageUrl(): string {
  if (isFacebookHost()) return normalizeUrl(window.location.href);
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  return normalizeUrl(canonical || window.location.href);
}

function collectImagesFromElement(el: HTMLElement): ScrapDraftImage[] {
  const images: ScrapDraftImage[] = [];
  const seen = new Set<string>();

  const targets: HTMLImageElement[] = [];
  if (el instanceof HTMLImageElement) {
    targets.push(el);
  }
  targets.push(...Array.from(el.querySelectorAll<HTMLImageElement>('img')));

  for (const img of targets) {
    const src = img.currentSrc || img.src || img.getAttribute('data-src') || '';
    if (!src || src.startsWith('data:image/svg') || seen.has(src)) continue;

    const rect = img.getBoundingClientRect();
    const w = img.naturalWidth || Math.round(rect.width);
    const h = img.naturalHeight || Math.round(rect.height);

    // 단독 이미지를 직접 찍은 경우가 아니면 아이콘(80px 미만) 제외
    if (el !== img && (w < 80 || h < 80)) continue;

    seen.add(src);
    images.push({ src, alt: img.alt || undefined, width: w, height: h });
  }

  return images;
}

/**
 * 사용자가 원클릭 피커(또는 Shift+클릭 멀티 선택)로 고른 1개 이상의 DOM 요소에서
 * 텍스트와 이미지를 깔끔하게 추출합니다.
 */
export async function extractFromElements(elements: HTMLElement[]): Promise<ScrapDraft> {
  if (elements.length === 1 && isFacebookHost()) {
    return extractFacebookPost(elements[0]);
  }

  const textParts: string[] = [];
  const images: ScrapDraftImage[] = [];
  const seenImg = new Set<string>();

  for (const el of elements) {
    const text = (el.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
    if (text) textParts.push(text);

    for (const img of collectImagesFromElement(el)) {
      if (!seenImg.has(img.src)) {
        seenImg.add(img.src);
        images.push(img);
      }
    }
  }

  const content = textParts.join('\n\n').trim();
  const isImageOnly = !content && images.length > 0;
  const firstLine = content.split('\n').find((l) => l.trim().length > 0) ?? '';
  const title = document.title.trim() || firstLine.slice(0, 60) || '웹 스크랩';

  return {
    title,
    content,
    sourceUrl: getPageUrl(),
    sourceType: isImageOnly ? 'image' : 'web',
    images: images.slice(0, 15),
  };
}

/**
 * 현재 드래그 선택된 텍스트(및 선택 범위에 포함된 이미지)를 추출합니다.
 */
export function extractFromSelection(fallbackText?: string): ScrapDraft | null {
  const sel = window.getSelection();
  const text = (sel?.toString() || fallbackText || '').trim();
  const images: ScrapDraftImage[] = [];

  if (sel && sel.rangeCount > 0) {
    const fragment = sel.getRangeAt(0).cloneContents();
    const imgEls = Array.from(fragment.querySelectorAll<HTMLImageElement>('img'));
    const seen = new Set<string>();
    for (const img of imgEls) {
      const src = img.src || img.getAttribute('data-src') || '';
      if (src && !src.startsWith('data:image/svg') && !seen.has(src)) {
        seen.add(src);
        images.push({ src, alt: img.alt || undefined });
      }
    }
  }

  if (!text && images.length === 0) return null;

  return {
    title: document.title.trim() || text.slice(0, 60),
    content: text,
    sourceUrl: getPageUrl(),
    sourceType: isFacebookHost() ? 'facebook' : 'web',
    images,
  };
}
