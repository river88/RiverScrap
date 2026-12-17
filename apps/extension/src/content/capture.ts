import { normalizeUrl } from '@riverscrap/shared';
import type { ScrapDraft } from '../shared/messages';

let activeCaptureCleanup: (() => void) | null = null;

export function cancelAreaCapture(): void {
  if (activeCaptureCleanup) {
    activeCaptureCleanup();
    activeCaptureCleanup = null;
  }
}

async function cropScreenshotToWebp(
  screenshotDataUrl: string,
  rect: { x: number; y: number; width: number; height: number },
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('스크린샷 이미지를 읽지 못했습니다.'));
    img.src = screenshotDataUrl;
  });

  // 실제 캡처 해상도와 CSS 뷰포트 비율 계산 (HiDPI / Retina 대응)
  const scaleX = img.naturalWidth / window.innerWidth;
  const scaleY = img.naturalHeight / window.innerHeight;

  const srcX = Math.max(0, Math.round(rect.x * scaleX));
  const srcY = Math.max(0, Math.round(rect.y * scaleY));
  const srcW = Math.min(img.naturalWidth - srcX, Math.round(rect.width * scaleX));
  const srcH = Math.min(img.naturalHeight - srcY, Math.round(rect.height * scaleY));

  // 긴 변 최대 2000px 제한으로 화질과 용량 최적화
  const maxDim = 2000;
  let outW = srcW;
  let outH = srcH;
  if (outW > maxDim || outH > maxDim) {
    const ratio = Math.min(maxDim / outW, maxDim / outH);
    outW = Math.round(outW * ratio);
    outH = Math.round(outH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, outW);
  canvas.height = Math.max(1, outH);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas를 초기화하지 못했습니다.');

  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height);

  // 캡처 이미지는 텍스트 가독성을 위해 높은 품질(0.92)의 WebP로 변환
  const dataUrl = canvas.toDataURL('image/webp', 0.92);
  return { dataUrl, width: canvas.width, height: canvas.height };
}

/**
 * 마우스 드래그로 화면 영역을 캡처해 WebP 이미지 스크랩 초안을 생성합니다.
 */
export function startAreaCapture(onCaptured: (draft: ScrapDraft) => void): void {
  cancelAreaCapture();

  const host = document.createElement('div');
  host.id = 'riverscrap-capture-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.35);
        cursor: crosshair;
        user-select: none;
      }
      .selection {
        position: fixed;
        border: 2px solid #38bdf8;
        background: rgba(56, 189, 248, 0.12);
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.45);
        display: none;
        pointer-events: none;
      }
      .banner {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        padding: 9px 16px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.94);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 13px;
        pointer-events: none;
      }
    </style>
    <div class="backdrop"></div>
    <div class="selection"></div>
    <div class="banner">캡처할 영역을 마우스로 드래그하세요 (ESC: 취소)</div>
  `;

  document.documentElement.appendChild(host);

  const backdrop = shadow.querySelector<HTMLDivElement>('.backdrop')!;
  const selectionBox = shadow.querySelector<HTMLDivElement>('.selection')!;

  let startX = 0;
  let startY = 0;
  let dragging = false;

  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    host.remove();
    activeCaptureCleanup = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    }
  };

  backdrop.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    selectionBox.style.display = 'block';
    selectionBox.style.left = `${startX}px`;
    selectionBox.style.top = `${startY}px`;
    selectionBox.style.width = '0px';
    selectionBox.style.height = '0px';
  });

  backdrop.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const x = Math.min(startX, e.clientX);
    const y = Math.min(startY, e.clientY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    selectionBox.style.left = `${x}px`;
    selectionBox.style.top = `${y}px`;
    selectionBox.style.width = `${w}px`;
    selectionBox.style.height = `${h}px`;
  });

  backdrop.addEventListener('mouseup', async (e) => {
    if (!dragging) return;
    dragging = false;

    const rect = {
      x: Math.min(startX, e.clientX),
      y: Math.min(startY, e.clientY),
      width: Math.abs(e.clientX - startX),
      height: Math.abs(e.clientY - startY),
    };

    // 캡처 이미지에 어두운 오버레이가 찍히지 않도록 먼저 숨김
    cleanup();

    if (rect.width < 12 || rect.height < 12) return;

    // 브라우저 리페인트 대기 (오버레이 완전 제거)
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 60)));

    chrome.runtime.sendMessage(
      { type: 'CAPTURE_VISIBLE_TAB' },
      async (res: { ok?: boolean; dataUrl?: string } | undefined) => {
        if (!res?.ok || !res.dataUrl) return;
        try {
          const cropped = await cropScreenshotToWebp(res.dataUrl, rect);
          onCaptured({
            title: `${document.title.trim() || '화면 캡처'} (영역 캡처)`,
            content: '',
            sourceUrl: normalizeUrl(window.location.href),
            sourceType: 'capture',
            images: [
              {
                src: cropped.dataUrl,
                alt: '화면 영역 캡처',
                width: cropped.width,
                height: cropped.height,
              },
            ],
          });
        } catch (err) {
          console.error('[RiverScrap] Area capture failed:', err);
        }
      },
    );
  });

  window.addEventListener('keydown', onKeyDown, true);
  activeCaptureCleanup = cleanup;
}
