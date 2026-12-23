import { normalizeTag, normalizeTagList } from '@riverscrap/shared';
import type {
  CheckDuplicatesResponse,
  SaveScrapResponse,
  ScrapDraft,
  ScrapDraftImage,
} from '../shared/messages';

let activePopoverCleanup: (() => void) | null = null;

export function closePreviewPopover(): void {
  if (activePopoverCleanup) {
    const fn = activePopoverCleanup;
    fn();
  }
}

/**
 * 저장 직전 1초 미리보기 & 빠른 태깅 팝오버 (Shadow DOM 완전 격리).
 * - 중복 URL/본문 자동 감지 배너
 * - 불필요한 이미지 썸네일 1클릭(×) 제외
 * - 기존 태그 추천 + Enter / Ctrl+Enter 빠른 저장 + ESC 닫기
 */
export function openPreviewPopover(
  draft: ScrapDraft,
  recentTags: string[] = [],
  initialPinnedTags: string[] = [],
): void {
  closePreviewPopover();

  const host = document.createElement('div');
  host.id = 'riverscrap-popover-host';
  host.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:2147483647;width:390px;max-width:calc(100vw - 32px);';
  const shadow = host.attachShadow({ mode: 'open' });

  let images: ScrapDraftImage[] = [...draft.images];
  let tags: string[] = normalizeTagList(draft.tags ?? []);
  let pinned: string[] = normalizeTagList(initialPinnedTags);

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', 'Segoe UI', sans-serif; }
      .panel {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 16px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
        overflow: hidden;
        display: flex;
        flex-direction: column;
        max-height: calc(100vh - 32px);
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
        background: rgba(30, 41, 59, 0.6);
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        font-weight: 700;
      }
      .source-badge {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(14, 165, 233, 0.18);
        color: #38bdf8;
      }
      .close-btn {
        background: transparent;
        border: none;
        color: #94a3b8;
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 6px;
        border-radius: 6px;
      }
      .close-btn:hover { background: rgba(148, 163, 184, 0.16); color: #fff; }
      .dup-banner {
        display: none;
        padding: 9px 14px;
        font-size: 12px;
        line-height: 1.4;
      }
      .dup-banner.exact {
        display: block;
        background: rgba(244, 63, 94, 0.16);
        color: #fecdd3;
        border-bottom: 1px solid rgba(244, 63, 94, 0.35);
      }
      .dup-banner.url {
        display: block;
        background: rgba(245, 158, 11, 0.15);
        color: #fde68a;
        border-bottom: 1px solid rgba(245, 158, 11, 0.3);
      }
      .body {
        padding: 12px 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      label {
        display: block;
        font-size: 11px;
        color: #94a3b8;
        margin-bottom: 4px;
      }
      input[type="text"], textarea {
        width: 100%;
        background: #020617;
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.22);
        border-radius: 10px;
        padding: 8px 10px;
        font-size: 13px;
        outline: none;
      }
      input[type="text"]:focus, textarea:focus {
        border-color: #38bdf8;
      }
      textarea {
        resize: vertical;
        line-height: 1.45;
      }
      .img-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
      }
      .img-item {
        position: relative;
        aspect-ratio: 4 / 3;
        border-radius: 8px;
        overflow: hidden;
        background: #1e293b;
        border: 1px solid rgba(148, 163, 184, 0.2);
      }
      .img-item img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .img-remove {
        position: absolute;
        top: 4px;
        right: 4px;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: none;
        background: rgba(15, 23, 42, 0.85);
        color: #fff;
        font-size: 13px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .img-remove:hover { background: #e11d48; }
      .tags-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-bottom: 6px;
      }
      .tag-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(14, 165, 233, 0.2);
        color: #7dd3fc;
        font-size: 11px;
      }
      .tag-chip button {
        border: none;
        background: transparent;
        color: #7dd3fc;
        cursor: pointer;
        padding: 0;
        font-size: 12px;
      }
      .suggest-row {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 5px;
      }
      .suggest-chip {
        border: 1px solid rgba(148, 163, 184, 0.2);
        background: rgba(30, 41, 59, 0.8);
        color: #cbd5e1;
        border-radius: 6px;
        padding: 2px 7px;
        font-size: 11px;
        cursor: pointer;
      }
      .suggest-chip:hover { border-color: #38bdf8; color: #fff; }
      .suggest-chip.pinned {
        border-color: rgba(251, 191, 36, 0.45);
        background: rgba(245, 158, 11, 0.14);
        color: #fde68a;
      }
      .suggest-chip.pinned:hover {
        border-color: #fbbf24;
        background: rgba(245, 158, 11, 0.25);
        color: #fff;
      }
      .pin-toggle {
        border: none;
        background: transparent;
        color: #94a3b8;
        cursor: pointer;
        padding: 0 2px;
        font-size: 11px;
      }
      .pin-toggle.active { color: #fbbf24; }
      .footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 14px;
        border-top: 1px solid rgba(148, 163, 184, 0.16);
        background: rgba(30, 41, 59, 0.45);
      }
      .status {
        font-size: 11px;
        color: #94a3b8;
        flex: 1;
      }
      .status.ok { color: #4ade80; font-weight: 600; }
      .status.err { color: #fb7185; }
      .save-btn {
        border: none;
        border-radius: 10px;
        padding: 8px 16px;
        background: #0ea5e9;
        color: #fff;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .save-btn:hover { background: #38bdf8; }
      .save-btn:disabled { opacity: 0.5; cursor: wait; }
    </style>
    <div class="panel">
      <div class="header">
        <div class="brand">
          <span>📌 RiverScrap</span>
          <span class="source-badge"></span>
        </div>
        <button class="close-btn" title="닫기 (ESC)">×</button>
      </div>
      <div class="dup-banner"></div>
      <div class="body">
        <div>
          <label>제목</label>
          <input type="text" class="title-input" />
        </div>
        <div class="images-section" style="display:none;">
          <label class="images-label">첨부 이미지 (불필요한 이미지는 ×로 제외)</label>
          <div class="img-grid"></div>
        </div>
        <div>
          <label>본문 내용</label>
          <textarea class="content-input" rows="4"></textarea>
        </div>
        <div>
          <label>태그 폴더 (예: 개발/AI — Enter로 추가)</label>
          <div class="tags-wrap"></div>
          <input type="text" class="tag-input" placeholder="태그 입력 후 Enter (비워두면 미분류)" />
          <div class="suggest-row"></div>
        </div>
        <div>
          <label>메모 (선택)</label>
          <input type="text" class="memo-input" placeholder="짧은 메모를 남길 수 있습니다" />
        </div>
      </div>
      <div class="footer">
        <span class="status">Ctrl+Enter로 즉시 저장</span>
        <button class="save-btn">저장하기</button>
      </div>
    </div>
  `;

  document.documentElement.appendChild(host);

  const sourceBadge = shadow.querySelector<HTMLSpanElement>('.source-badge')!;
  const dupBanner = shadow.querySelector<HTMLDivElement>('.dup-banner')!;
  const titleInput = shadow.querySelector<HTMLInputElement>('.title-input')!;
  const contentInput = shadow.querySelector<HTMLTextAreaElement>('.content-input')!;
  const imagesSection = shadow.querySelector<HTMLDivElement>('.images-section')!;
  const imagesLabel = shadow.querySelector<HTMLLabelElement>('.images-label')!;
  const imgGrid = shadow.querySelector<HTMLDivElement>('.img-grid')!;
  const tagsWrap = shadow.querySelector<HTMLDivElement>('.tags-wrap')!;
  const tagInput = shadow.querySelector<HTMLInputElement>('.tag-input')!;
  const suggestRow = shadow.querySelector<HTMLDivElement>('.suggest-row')!;
  const memoInput = shadow.querySelector<HTMLInputElement>('.memo-input')!;
  const statusEl = shadow.querySelector<HTMLSpanElement>('.status')!;
  const saveBtn = shadow.querySelector<HTMLButtonElement>('.save-btn')!;
  const closeBtn = shadow.querySelector<HTMLButtonElement>('.close-btn')!;

  sourceBadge.textContent = draft.sourceType;
  titleInput.value = draft.title;
  contentInput.value = draft.content;
  memoInput.value = draft.memo ?? '';

  const renderImages = () => {
    if (images.length === 0) {
      imagesSection.style.display = 'none';
      return;
    }
    imagesSection.style.display = 'block';
    imagesLabel.textContent = `첨부 이미지 ${images.length}장 (불필요한 이미지는 ×로 제외)`;
    imgGrid.innerHTML = '';

    images.forEach((img, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'img-item';
      const el = document.createElement('img');
      el.src = img.src;
      el.alt = img.alt ?? '';

      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'img-remove';
      rm.textContent = '×';
      rm.title = '이미지 제외';
      rm.addEventListener('click', () => {
        images = images.filter((_, i) => i !== idx);
        renderImages();
      });

      wrap.appendChild(el);
      wrap.appendChild(rm);
      imgGrid.appendChild(wrap);
    });
  };

  const togglePinTag = (tag: string) => {
    const nextPinned = pinned.includes(tag)
      ? pinned.filter((t) => t !== tag)
      : normalizeTagList([...pinned, tag]).slice(0, 12);
    pinned = nextPinned;
    chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      patch: { pinnedTags: nextPinned },
    });
    renderTags();
  };

  const renderTags = () => {
    tagsWrap.innerHTML = '';
    for (const tag of tags) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';

      const isPinned = pinned.includes(tag);
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `pin-toggle${isPinned ? ' active' : ''}`;
      pinBtn.textContent = isPinned ? '★' : '☆';
      pinBtn.title = isPinned ? '고정 즐겨찾기 해제' : '즐겨찾기 태그로 고정';
      pinBtn.addEventListener('click', () => togglePinTag(tag));

      const label = document.createElement('span');
      label.textContent = `#${tag}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '×';
      btn.addEventListener('click', () => {
        tags = tags.filter((t) => t !== tag);
        renderTags();
      });

      chip.appendChild(pinBtn);
      chip.appendChild(label);
      chip.appendChild(btn);
      tagsWrap.appendChild(chip);
    }

    suggestRow.innerHTML = '';
    // 1) 고정 즐겨찾기 태그 최우선 표시
    const pinnedSuggestions = pinned.filter((t) => !tags.includes(t));
    for (const sug of pinnedSuggestions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggest-chip pinned';
      btn.textContent = `★ ${sug}`;
      btn.title = '고정 즐겨찾기 태그 원클릭 추가';
      btn.addEventListener('click', () => {
        tags = normalizeTagList([...tags, sug]);
        renderTags();
      });
      suggestRow.appendChild(btn);
    }

    // 2) 최근 사용 태그 보강 표시
    const recentSuggestions = recentTags
      .filter((t) => !tags.includes(t) && !pinned.includes(t))
      .slice(0, Math.max(0, 8 - pinnedSuggestions.length));
    for (const sug of recentSuggestions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggest-chip';
      btn.textContent = `+ ${sug}`;
      btn.addEventListener('click', () => {
        tags = normalizeTagList([...tags, sug]);
        renderTags();
      });
      suggestRow.appendChild(btn);
    }
  };

  renderImages();
  renderTags();

  let isSaving = false;
  let isSaved = false;
  let closed = false;
  let closeTimer: number | null = null;
  let focusTimer: number | null = null;

  tagInput.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const clean = normalizeTag(tagInput.value);
      if (clean) {
        tags = normalizeTagList([...tags, clean]);
        tagInput.value = '';
        renderTags();
      } else {
        // 태그 입력이 비어 있을 때 Enter를 누르면 1초 즉시 저장
        void performSave();
      }
    }
  });

  // 백그라운드 중복 체크 (2단계: urlHash + contentHash)
  chrome.runtime.sendMessage(
    {
      type: 'CHECK_DUPLICATES',
      sourceUrl: draft.sourceUrl,
      content: draft.content,
    },
    (res: CheckDuplicatesResponse | undefined) => {
      if (closed || !res?.ok || !res.result) return;
      if (res.result.exactMatch) {
        dupBanner.className = 'dup-banner exact';
        dupBanner.textContent = `⚠️ 이미 완전히 동일한 내용이 저장되어 있습니다 (${res.result.exactMatch.name})`;
      } else if (res.result.urlMatches.length > 0) {
        dupBanner.className = 'dup-banner url';
        dupBanner.textContent = `ℹ️ 이 페이지에서 이미 저장한 스크랩이 ${res.result.urlMatches.length}건 있습니다. (다른 부분을 추가로 저장할 수 있습니다)`;
      }
    },
  );

  const performSave = async () => {
    // 저장 진행 중이거나 이미 저장 완료된 상태에서는 Ctrl+Enter / Enter 중복 호출 차단
    if (isSaving || isSaved || closed) return;
    isSaving = true;
    saveBtn.disabled = true;
    statusEl.className = 'status';
    statusEl.textContent =
      images.length > 0 ? '이미지 최적화 및 저장 중...' : '저장 중...';

    // 입력창에 아직 Enter 안 누른 태그가 있으면 자동 포함
    const pendingTag = normalizeTag(tagInput.value);
    const finalTags = pendingTag ? normalizeTagList([...tags, pendingTag]) : tags;

    const finalDraft: ScrapDraft = {
      ...draft,
      title: titleInput.value.trim() || draft.title || '웹 스크랩',
      content: contentInput.value.trim(),
      memo: memoInput.value.trim(),
      tags: finalTags,
      images,
    };

    chrome.runtime.sendMessage(
      { type: 'SAVE_SCRAP', draft: finalDraft },
      (res: SaveScrapResponse | undefined) => {
        if (closed) return;
        if (chrome.runtime.lastError || !res?.ok) {
          isSaving = false;
          saveBtn.disabled = false;
          statusEl.className = 'status err';
          statusEl.textContent =
            res?.error || chrome.runtime.lastError?.message || '저장에 실패했습니다.';
          return;
        }

        isSaving = false;
        isSaved = true;
        statusEl.className = 'status ok';
        statusEl.textContent =
          res.savedTo === 'drive'
            ? '✓ Google Drive에 저장 완료!'
            : '✓ 로컬 테스트 저장 완료 (로그인 시 Drive 저장)';
        closeTimer = window.setTimeout(() => cleanup(), 1100);
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void performSave();
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (focusTimer !== null) {
      window.clearTimeout(focusTimer);
      focusTimer = null;
    }
    window.removeEventListener('keydown', onKeyDown, true);
    host.remove();
    if (activePopoverCleanup === cleanup) {
      activePopoverCleanup = null;
    }
  };

  saveBtn.addEventListener('click', () => void performSave());
  closeBtn.addEventListener('click', cleanup);
  window.addEventListener('keydown', onKeyDown, true);

  activePopoverCleanup = cleanup;
  focusTimer = window.setTimeout(() => {
    if (!closed) tagInput.focus();
  }, 50);
}
