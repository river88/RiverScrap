import { normalizeUrl } from '@riverscrap/shared';
import type { ExtensionMessage, ExtensionSettings, ScrapDraft } from '../shared/messages';
import { cancelAreaCapture, startAreaCapture } from './capture';
import { extractFromElements, extractFromSelection } from './extractors/element';
import { extractArticlePage } from './extractors/news';
import { cancelPicker, startElementPicker } from './picker';
import { openPreviewPopover } from './popover';
import { initSelectionQuickButton } from './selection-button';

let showSelectionButton = true;
let pinnedTags: string[] = [];
let recentTags: string[] = [];

// 초기 설정 및 최근 태그 로드
chrome.storage.local.get(['settings', 'recentTags'], (data) => {
  const settings = data.settings as Partial<ExtensionSettings> | undefined;
  if (typeof settings?.showSelectionButton === 'boolean') {
    showSelectionButton = settings.showSelectionButton;
  }
  if (Array.isArray(settings?.pinnedTags)) {
    pinnedTags = settings.pinnedTags;
  }
  if (Array.isArray(data.recentTags)) {
    recentTags = data.recentTags as string[];
  }
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings?.newValue) {
    const next = changes.settings.newValue as Partial<ExtensionSettings>;
    if (typeof next.showSelectionButton === 'boolean') {
      showSelectionButton = next.showSelectionButton;
    }
    if (Array.isArray(next.pinnedTags)) {
      pinnedTags = next.pinnedTags;
    }
  }
  if (changes.recentTags?.newValue) {
    recentTags = changes.recentTags.newValue as string[];
  }
});

const openWithDraft = (draft: ScrapDraft) => {
  openPreviewPopover(draft, recentTags, pinnedTags);
};

// 텍스트 드래그 퀵 버튼 초기화
initSelectionQuickButton(() => showSelectionButton, openWithDraft);

// Background / Popup에서 오는 수집 명령 처리
chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type === 'START_PICKER') {
    cancelAreaCapture();
    startElementPicker(async (elements) => {
      const draft = await extractFromElements(elements);
      openWithDraft(draft);
    });
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'START_CAPTURE') {
    cancelPicker();
    startAreaCapture(openWithDraft);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'SCRAP_ARTICLE') {
    const draft = extractArticlePage();
    openWithDraft(draft);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'SCRAP_SELECTION') {
    const draft = extractFromSelection(message.selectionText);
    if (draft) openWithDraft(draft);
    sendResponse({ ok: Boolean(draft) });
    return false;
  }

  if (message.type === 'SCRAP_IMAGE') {
    openWithDraft({
      title: document.title.trim() || '이미지 스크랩',
      content: '',
      sourceUrl: normalizeUrl(window.location.href),
      sourceType: 'image',
      images: [{ src: message.imageUrl }],
    });
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
