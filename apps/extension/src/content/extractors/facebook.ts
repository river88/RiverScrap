import { normalizeUrl } from '@riverscrap/shared';
import type { ScrapDraft, ScrapDraftImage } from '../../shared/messages';

const FB_UI_NOISE = new Set([
  '좋아요',
  '댓글',
  '댓글 달기',
  '공유하기',
  '보내기',
  '더 보기',
  '간략히 보기',
  '번역 보기',
  '원문 보기',
  'Like',
  'Comment',
  'Share',
  'Send',
  'See more',
  'See less',
]);

export function isFacebookHost(hostname = window.location.hostname): boolean {
  const host = hostname.toLowerCase();
  return host === 'facebook.com' || host.endsWith('.facebook.com');
}

/**
 * 페이스북에서 클릭한 요소로부터 가장 가까운 게시물 카드([role="article"])를 찾습니다.
 * (댓글 안의 article이 아니라 최상위 게시물 카드를 우선 선택)
 */
export function findFacebookPostElement(target: Element | null): HTMLElement | null {
  if (!target) return null;
  let current: Element | null = target;
  let candidate: HTMLElement | null = null;

  while (current && current !== document.body) {
    if (current instanceof HTMLElement && current.getAttribute('role') === 'article') {
      const ariaLabel = (current.getAttribute('aria-label') ?? '').toLowerCase();
      // 댓글(comment) article은 건너뛰고 본 게시물 article을 찾음
      if (!ariaLabel.includes('댓글') && !ariaLabel.includes('comment')) {
        candidate = current;
        break;
      }
      if (!candidate) candidate = current;
    }
    current = current.parentElement;
  }

  return candidate;
}

function isDirectPostDescendant(el: Element, postEl: HTMLElement): boolean {
  const parentArticle = el.closest('[role="article"]');
  return !parentArticle || parentArticle === postEl;
}

async function expandSeeMoreButtons(postEl: HTMLElement): Promise<void> {
  const buttons = postEl.querySelectorAll<HTMLElement>('[role="button"], button');
  let clicked = false;
  for (const btn of buttons) {
    // 중첩 댓글 안의 '더 보기' 버튼은 건드리지 않고 본문 영역만 펼침
    if (!isDirectPostDescendant(btn, postEl)) continue;
    const label = btn.textContent?.trim();
    if (label === '더 보기' || label === 'See more') {
      btn.click();
      clicked = true;
    }
  }
  if (clicked) {
    await new Promise((resolve) => setTimeout(resolve, 180));
  }
}

function extractFacebookPermalink(postEl: HTMLElement): string {
  const links = Array.from(postEl.querySelectorAll<HTMLAnchorElement>('a[href]'));
  const postPatterns = [/\/posts\//i, /\/permalink\.php/i, /pfbid/i, /story_fbid=/i];
  const mediaPatterns = [/\/photo/i, /\/videos\//i, /\/reel\//i];

  let mediaFallback: string | null = null;

  for (const link of links) {
    if (!isDirectPostDescendant(link, postEl)) continue;
    const href = link.href;
    if (!href || !href.startsWith('http')) continue;

    let parsed: URL;
    try {
      parsed = new URL(href);
    } catch {
      continue;
    }
    // 공유된 외부 기사 URL이 /posts/ 등을 포함할 때 오인하지 않도록 Facebook 호스트 검증
    if (!isFacebookHost(parsed.hostname)) continue;

    if (postPatterns.some((re) => re.test(href))) {
      return normalizeUrl(href);
    }
    if (!mediaFallback && mediaPatterns.some((re) => re.test(href))) {
      mediaFallback = normalizeUrl(href);
    }
  }

  return mediaFallback ?? normalizeUrl(window.location.href);
}

function extractFacebookAuthor(postEl: HTMLElement): string | undefined {
  const headerSelectors = ['h2 a', 'h3 a', 'h4 a', 'strong a', 'h2', 'h3'];
  for (const sel of headerSelectors) {
    const el = postEl.querySelector<HTMLElement>(sel);
    const name = el?.textContent?.trim();
    if (name && name.length >= 1 && name.length <= 60) {
      return name;
    }
  }
  return undefined;
}

function extractFacebookText(postEl: HTMLElement): string {
  // 페이스북 본문 영역 우선 탐색
  const messageBlocks = Array.from(
    postEl.querySelectorAll<HTMLElement>('[data-ad-preview="message"], [data-ad-comet-preview="message"]'),
  );

  const lines: string[] = [];
  const seen = new Set<string>();

  const pushText = (raw: string) => {
    const cleaned = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !FB_UI_NOISE.has(line))
      .join('\n');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      lines.push(cleaned);
    }
  };

  if (messageBlocks.length > 0) {
    for (const block of messageBlocks) {
      if (!isDirectPostDescendant(block, postEl)) continue;
      pushText(block.innerText);
    }
  } else {
    // 폴백: dir="auto" 텍스트 블록 중 댓글 영역이 아닌 본문 수집
    const autoBlocks = Array.from(postEl.querySelectorAll<HTMLElement>('div[dir="auto"]'));
    for (const block of autoBlocks) {
      if (!isDirectPostDescendant(block, postEl)) continue; // 하위 댓글 제외
      const text = block.innerText?.trim();
      if (text && text.length >= 4 && !FB_UI_NOISE.has(text)) {
        pushText(text);
      }
    }
  }

  return lines.join('\n\n').trim();
}

function extractFacebookImages(postEl: HTMLElement): ScrapDraftImage[] {
  const images: ScrapDraftImage[] = [];
  const seen = new Set<string>();

  // 1) 일반 첨부 이미지 (프로필 아바타·이모지 아이콘 제외를 위해 최소 크기 필터 적용)
  const imgs = Array.from(postEl.querySelectorAll<HTMLImageElement>('img'));
  for (const img of imgs) {
    if (!isDirectPostDescendant(img, postEl)) continue;

    const src = img.currentSrc || img.src;
    if (!src || src.startsWith('data:image/svg') || seen.has(src)) continue;

    const rect = img.getBoundingClientRect();
    const w = img.naturalWidth || Math.round(rect.width);
    const h = img.naturalHeight || Math.round(rect.height);

    // 프로필 아이콘/리액션 이모지(보통 16~60px) 제외
    if (w < 100 || h < 100) continue;

    seen.add(src);
    images.push({
      src,
      alt: img.alt || undefined,
      width: w,
      height: h,
    });
  }

  // 2) 동영상/릴스 게시물의 대표 썸네일(poster)
  const videos = Array.from(postEl.querySelectorAll<HTMLVideoElement>('video[poster]'));
  for (const video of videos) {
    if (!isDirectPostDescendant(video, postEl)) continue;
    const poster = video.poster;
    if (poster && !seen.has(poster)) {
      seen.add(poster);
      images.push({
        src: poster,
        alt: '동영상 썸네일',
      });
    }
  }

  return images;
}

export async function extractFacebookPost(targetEl: HTMLElement): Promise<ScrapDraft> {
  const postEl = findFacebookPostElement(targetEl) ?? targetEl;
  await expandSeeMoreButtons(postEl);

  const author = extractFacebookAuthor(postEl);
  const content = extractFacebookText(postEl);
  const images = extractFacebookImages(postEl);
  const sourceUrl = extractFacebookPermalink(postEl);

  const firstLine = content.split('\n').find((line) => line.trim().length > 0) ?? '';
  const title = firstLine
    ? firstLine.slice(0, 60)
    : author
      ? `${author}님의 페이스북 게시물`
      : '페이스북 게시물';

  return {
    title,
    content,
    sourceUrl,
    sourceType: 'facebook',
    author,
    images,
  };
}
