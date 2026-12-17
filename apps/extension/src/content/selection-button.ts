import { extractFromSelection } from './extractors/element';
import type { ScrapDraft } from '../shared/messages';

/**
 * 텍스트 드래그 시 선택 영역 옆에 작게 뜨는 원클릭 'RiverScrap' 퀵 버튼입니다.
 */
export function initSelectionQuickButton(
  isEnabled: () => boolean,
  onScrap: (draft: ScrapDraft) => void,
): void {
  let host: HTMLDivElement | null = null;

  const hide = () => {
    if (host) {
      host.remove();
      host = null;
    }
  };

  const showAt = (x: number, y: number, draft: ScrapDraft) => {
    hide();

    host = document.createElement('div');
    host.id = 'riverscrap-selection-btn';
    host.style.cssText = `position:fixed;left:${Math.min(x, window.innerWidth - 130)}px;top:${Math.max(8, y - 42)}px;z-index:2147483645;`;

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        button {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 12px;
          border: 1px solid rgba(56, 189, 248, 0.5);
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.95);
          color: #f8fafc;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
        }
        button:hover {
          background: #0ea5e9;
          border-color: #38bdf8;
        }
      </style>
      <button type="button">📌 RiverScrap</button>
    `;

    const btn = shadow.querySelector('button')!;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hide();
      onScrap(draft);
    });

    document.documentElement.appendChild(host);
  };

  document.addEventListener('mouseup', (e) => {
    if (!isEnabled()) return;
    // 자체 팝오버/피커/입력창 내부 드래그는 무시
    const target = e.target as HTMLElement | null;
    if (
      target?.id?.startsWith('riverscrap-') ||
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable
    ) {
      return;
    }

    setTimeout(() => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? '';
      if (text.length < 4) {
        hide();
        return;
      }

      const draft = extractFromSelection(text);
      if (!draft) {
        hide();
        return;
      }

      showAt(e.clientX + 8, e.clientY, draft);
    }, 20);
  });

  document.addEventListener('mousedown', (e) => {
    if (host && e.target !== host) {
      hide();
    }
  });
}
