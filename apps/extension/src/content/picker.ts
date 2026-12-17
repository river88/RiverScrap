import { findFacebookPostElement, isFacebookHost } from './extractors/facebook';

let activeCleanup: (() => void) | null = null;

export function cancelPicker(): void {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

/**
 * 원클릭 게시물/요소 피커를 시작합니다.
 * - 일반 클릭: 즉시 선택 완료
 * - Shift + 클릭: 여러 요소(텍스트 + 별도 이미지 등)를 하나로 묶어 다중 선택
 * - ESC: 취소
 */
export function startElementPicker(onSelect: (elements: HTMLElement[]) => void): void {
  cancelPicker();

  const host = document.createElement('div');
  host.id = 'riverscrap-picker-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      .highlight {
        position: fixed;
        pointer-events: none;
        border: 2px solid #0ea5e9;
        background: rgba(14, 165, 233, 0.14);
        border-radius: 8px;
        transition: all 60ms ease-out;
        box-sizing: border-box;
      }
      .selected-box {
        position: fixed;
        pointer-events: none;
        border: 2px solid #22c55e;
        background: rgba(34, 197, 94, 0.14);
        border-radius: 8px;
        box-sizing: border-box;
      }
      .toolbar {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 16px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.94);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        font-size: 13px;
        white-space: nowrap;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38bdf8;
      }
      .btn {
        border: none;
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-primary {
        background: #0ea5e9;
        color: #ffffff;
      }
      .btn-primary:hover { background: #38bdf8; }
      .btn-cancel {
        background: rgba(148, 163, 184, 0.2);
        color: #e2e8f0;
      }
      .btn-cancel:hover { background: rgba(148, 163, 184, 0.35); }
    </style>
    <div class="selected-container"></div>
    <div class="highlight" style="display:none;"></div>
    <div class="toolbar">
      <span class="dot"></span>
      <span class="guide">스크랩할 게시물이나 영역을 클릭하세요 (Shift+클릭: 다중 선택)</span>
      <button class="btn btn-primary done-btn" style="display:none;">선택 완료 (0)</button>
      <button class="btn btn-cancel cancel-btn">취소 (ESC)</button>
    </div>
  `;

  document.documentElement.appendChild(host);

  const highlightEl = shadow.querySelector<HTMLDivElement>('.highlight')!;
  const selectedContainer = shadow.querySelector<HTMLDivElement>('.selected-container')!;
  const doneBtn = shadow.querySelector<HTMLButtonElement>('.done-btn')!;
  const cancelBtn = shadow.querySelector<HTMLButtonElement>('.cancel-btn')!;
  const guideEl = shadow.querySelector<HTMLSpanElement>('.guide')!;

  const selectedElements: HTMLElement[] = [];
  let hoveredEl: HTMLElement | null = null;
  const onFacebook = isFacebookHost();

  const resolveTarget = (raw: EventTarget | null): HTMLElement | null => {
    if (!(raw instanceof Element)) return null;
    if (raw === host || host.contains(raw)) return null;

    if (onFacebook) {
      const fbPost = findFacebookPostElement(raw);
      if (fbPost) return fbPost;
    }

    if (raw instanceof HTMLElement) return raw;
    return raw.parentElement;
  };

  const renderSelectedBoxes = () => {
    selectedContainer.innerHTML = '';
    for (const el of selectedElements) {
      const rect = el.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'selected-box';
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      selectedContainer.appendChild(box);
    }

    if (selectedElements.length > 0) {
      doneBtn.style.display = 'inline-block';
      doneBtn.textContent = `선택 완료 (${selectedElements.length})`;
      guideEl.textContent = '추가로 Shift+클릭하거나 [선택 완료]를 누르세요';
    } else {
      doneBtn.style.display = 'none';
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    const target = resolveTarget(e.target);
    if (!target) {
      highlightEl.style.display = 'none';
      hoveredEl = null;
      return;
    }

    hoveredEl = target;
    const rect = target.getBoundingClientRect();
    highlightEl.style.display = 'block';
    highlightEl.style.left = `${rect.left}px`;
    highlightEl.style.top = `${rect.top}px`;
    highlightEl.style.width = `${rect.width}px`;
    highlightEl.style.height = `${rect.height}px`;
  };

  const finish = () => {
    const picked = [...selectedElements];
    cleanup();
    if (picked.length > 0) {
      onSelect(picked);
    }
  };

  const onClick = (e: MouseEvent) => {
    if (e.target === host || (e.composedPath && e.composedPath().includes(host))) {
      return;
    }

    const target = resolveTarget(e.target) ?? hoveredEl;
    if (!target) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    if (e.shiftKey) {
      const existingIdx = selectedElements.indexOf(target);
      if (existingIdx >= 0) {
        selectedElements.splice(existingIdx, 1);
      } else {
        selectedElements.push(target);
      }
      renderSelectedBoxes();
      return;
    }

    selectedElements.push(target);
    finish();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    } else if (e.key === 'Enter' && selectedElements.length > 0) {
      e.preventDefault();
      finish();
    }
  };

  const onScroll = () => {
    if (selectedElements.length > 0) renderSelectedBoxes();
  };

  const cleanup = () => {
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    host.remove();
    activeCleanup = null;
  };

  doneBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    finish();
  });
  cancelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cleanup();
  });

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);

  activeCleanup = cleanup;
}
