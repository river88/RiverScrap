import {
  computeContentHash,
  computeUrlHash,
  createScrapId,
  extractYearMonth,
  formatLocalIsoTimestamp,
  GoogleDriveClient,
  normalizeTagList,
  normalizeUrl,
  type DuplicateCheckResult,
  type ScrapImage,
  type ScrapItem,
} from '@riverscrap/shared';
import type {
  AuthSession,
  ExtensionMessage,
  ExtensionSettings,
  RecentScrapSummary,
  ScrapDraft,
} from '../shared/messages';
import { fetchAndOptimizeImage } from './image-optimizer';

const DEFAULT_APP_URL =
  ((import.meta.env.VITE_APP_URL as string | undefined) || 'https://riverscrap.vercel.app').replace(
    /\/+$/,
    '',
  );

/**
 * refreshToken이 비암호화 외부 서버로 유출되지 않도록 https:// 또는 로컬 개발용 http://localhost만 허용합니다.
 */
function normalizeSafeAppUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

interface StoredState {
  authSession?: AuthSession;
  settings?: ExtensionSettings;
  recentTags?: string[];
  recentScraps?: RecentScrapSummary[];
  localTestIndex?: Array<{
    id: string;
    name: string;
    urlHash: string;
    contentHash: string;
    createdAt: string;
  }>;
}

async function readState(): Promise<StoredState> {
  return (await chrome.storage.local.get([
    'authSession',
    'settings',
    'recentTags',
    'recentScraps',
    'localTestIndex',
  ])) as StoredState;
}

async function getSettings(): Promise<ExtensionSettings> {
  const { settings } = await readState();
  const safeUrl = (settings?.appUrl ? normalizeSafeAppUrl(settings.appUrl) : null) ?? DEFAULT_APP_URL;
  return {
    appUrl: safeUrl,
    showSelectionButton: settings?.showSelectionButton ?? true,
    pinnedTags: normalizeTagList(settings?.pinnedTags ?? []),
  };
}

let refreshPromise: Promise<string> | null = null;

async function getValidAccessToken(): Promise<string> {
  const { authSession } = await readState();
  if (!authSession?.accessToken) {
    throw new Error('Google 로그인이 필요합니다.');
  }

  if (Date.now() < authSession.expiresAt - 120_000) {
    return authSession.accessToken;
  }

  if (!authSession.refreshToken) {
    await chrome.storage.local.remove('authSession');
    throw new Error('로그인 세션이 만료되었습니다. 팝업에서 다시 로그인해 주세요.');
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      const settings = await getSettings();
      const res = await fetch(`${settings.appUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: authSession.refreshToken }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        accessToken?: string;
        expiresAt?: number;
        email?: string;
        detail?: string;
      };

      if (!res.ok || !data.accessToken) {
        await chrome.storage.local.remove('authSession');
        throw new Error(data.detail ?? '토큰 갱신에 실패했습니다. 다시 로그인해 주세요.');
      }

      const nextSession: AuthSession = {
        accessToken: data.accessToken,
        refreshToken: authSession.refreshToken,
        expiresAt: data.expiresAt ?? Date.now() + 3500 * 1000,
        email: data.email ?? authSession.email,
      };
      await chrome.storage.local.set({ authSession: nextSession });
      return nextSession.accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

const driveClient = new GoogleDriveClient({
  getAccessToken: getValidAccessToken,
});

async function sendToActiveTab(message: ExtensionMessage): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    // 확장 설치 직후 열려있던 탭 등 Content Script가 아직 없는 경우 즉시 주입 후 재시도
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
    await chrome.tabs.sendMessage(tab.id, message);
  }
}

// 우클릭 컨텍스트 메뉴 등록 (크롬 · 네이버 웨일 공용)
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'riverscrap-selection',
      title: 'RiverScrap: 선택한 텍스트 스크랩',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'riverscrap-image',
      title: 'RiverScrap: 이 이미지 스크랩',
      contexts: ['image'],
    });
    chrome.contextMenus.create({
      id: 'riverscrap-picker',
      title: 'RiverScrap: 게시물 · 요소 선택 모드 (Alt+R)',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'riverscrap-article',
      title: 'RiverScrap: 기사 본문 전체 스크랩',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'riverscrap-capture',
      title: 'RiverScrap: 화면 영역 캡처',
      contexts: ['page'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === 'riverscrap-selection') {
    void sendToActiveTab({ type: 'SCRAP_SELECTION', selectionText: info.selectionText });
  } else if (info.menuItemId === 'riverscrap-image' && info.srcUrl) {
    void sendToActiveTab({ type: 'SCRAP_IMAGE', imageUrl: info.srcUrl });
  } else if (info.menuItemId === 'riverscrap-picker') {
    void sendToActiveTab({ type: 'START_PICKER' });
  } else if (info.menuItemId === 'riverscrap-article') {
    void sendToActiveTab({ type: 'SCRAP_ARTICLE' });
  } else if (info.menuItemId === 'riverscrap-capture') {
    void sendToActiveTab({ type: 'START_CAPTURE' });
  }
});

// 단축키 처리 (Alt+R, Alt+Shift+R)
chrome.commands.onCommand.addListener((command) => {
  if (command === 'start-picker') {
    void sendToActiveTab({ type: 'START_PICKER' });
  } else if (command === 'start-capture') {
    void sendToActiveTab({ type: 'START_CAPTURE' });
  }
});

async function handleCheckDuplicates(
  sourceUrl: string,
  content: string,
): Promise<DuplicateCheckResult> {
  const urlHash = await computeUrlHash(sourceUrl);
  const contentHash = content.trim() ? await computeContentHash(content) : '';
  const state = await readState();

  if (state.authSession?.accessToken) {
    try {
      return await driveClient.checkDuplicates(urlHash, contentHash || undefined);
    } catch {
      // 인증 만료 등 일시 오류 시 팝오버를 막지 않음
      return { exactMatch: null, urlMatches: [] };
    }
  }

  // 미로그인(로컬 테스트) 상태에서도 중복 감지 UX를 체험할 수 있도록 로컬 인덱스 대조
  const localIndex = state.localTestIndex ?? [];
  let exactMatch: DuplicateCheckResult['exactMatch'] = null;
  const urlMatches: DuplicateCheckResult['urlMatches'] = [];

  for (const item of localIndex) {
    const isExact = Boolean(contentHash && item.contentHash === contentHash);
    const isUrl = Boolean(urlHash && item.urlHash === urlHash);
    if (isExact && !exactMatch) {
      exactMatch = {
        driveFileId: item.id,
        scrapId: item.id,
        name: item.name,
        modifiedTime: item.createdAt,
        matchType: 'exact',
      };
    }
    if (isUrl) {
      urlMatches.push({
        driveFileId: item.id,
        scrapId: item.id,
        name: item.name,
        modifiedTime: item.createdAt,
        matchType: isExact ? 'exact' : 'url',
      });
    }
  }

  return { exactMatch, urlMatches };
}

async function handleSaveScrap(draft: ScrapDraft): Promise<{
  ok: boolean;
  savedTo?: 'drive' | 'local';
  scrapId?: string;
  error?: string;
}> {
  const now = new Date();
  const scrapId = createScrapId(now);
  const createdAt = formatLocalIsoTimestamp(now);
  const yearMonth = extractYearMonth(createdAt);
  const normalizedUrl = normalizeUrl(draft.sourceUrl);
  const urlHash = await computeUrlHash(draft.sourceUrl);
  const tags = normalizeTagList(draft.tags ?? []);

  const state = await readState();
  const isLoggedIn = Boolean(state.authSession?.accessToken);

  // 1) 이미지 다운로드 및 WebP(최대 2000px) 최적화
  const optimizedImages: Array<{
    filename: string;
    blob: Blob;
    mimeType: string;
    width?: number;
    height?: number;
    hash: string;
  }> = [];

  for (let i = 0; i < draft.images.length; i++) {
    const img = draft.images[i];
    try {
      const opt = await fetchAndOptimizeImage(img.src, {
        highQuality: draft.sourceType === 'capture',
      });
      optimizedImages.push({
        filename: `${scrapId}_${i + 1}.${opt.extension}`,
        blob: opt.blob,
        mimeType: opt.mimeType,
        width: opt.width ?? img.width,
        height: opt.height ?? img.height,
        hash: opt.hash,
      });
    } catch (err) {
      console.warn('[RiverScrap] Image skipped:', img.src, err);
    }
  }

  const contentHash = await computeContentHash(
    draft.content,
    optimizedImages.map((i) => i.hash),
  );

  let savedTo: 'drive' | 'local' = 'local';

  if (isLoggedIn) {
    // 2) Google Drive 업로드 (이미지 병렬 업로드 -> .md 저장)
    const uploadedImages: ScrapImage[] = await Promise.all(
      optimizedImages.map(async (img) => {
        const driveFileId = await driveClient.uploadImage(
          yearMonth,
          img.filename,
          img.blob,
          img.mimeType,
        );
        return {
          filename: img.filename,
          driveFileId,
          width: img.width,
          height: img.height,
          mimeType: img.mimeType,
          sizeBytes: img.blob.size,
        };
      }),
    );

    const scrapItem: ScrapItem = {
      id: scrapId,
      title: draft.title,
      createdAt,
      updatedAt: createdAt,
      sourceUrl: draft.sourceUrl,
      normalizedUrl,
      sourceType: draft.sourceType,
      author: draft.author,
      tags,
      favorite: false,
      urlHash,
      contentHash,
      images: uploadedImages,
      content: draft.content,
      memo: draft.memo ?? '',
    };

    await driveClient.saveScrap(scrapItem);
    savedTo = 'drive';
  } else {
    // 미로그인 시 로컬 테스트 인덱스에 기록
    const localTestIndex = [
      {
        id: scrapId,
        name: draft.title,
        urlHash,
        contentHash,
        createdAt,
      },
      ...(state.localTestIndex ?? []),
    ].slice(0, 100);
    await chrome.storage.local.set({ localTestIndex });
  }

  // 3) 최근 태그 & 최근 스크랩 목록 갱신
  const recentTags = normalizeTagList([...tags, ...(state.recentTags ?? [])]).slice(0, 20);
  const recentScraps: RecentScrapSummary[] = [
    {
      id: scrapId,
      title: draft.title,
      sourceType: draft.sourceType,
      createdAt,
      tags,
      imageCount: optimizedImages.length,
      savedTo,
    },
    ...(state.recentScraps ?? []),
  ].slice(0, 10);

  await chrome.storage.local.set({ recentTags, recentScraps });

  return { ok: true, savedTo, scrapId };
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (message.type === 'CAPTURE_VISIBLE_TAB') {
    const windowId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ ok: false, error: chrome.runtime.lastError?.message });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  if (message.type === 'CHECK_DUPLICATES') {
    handleCheckDuplicates(message.sourceUrl, message.content)
      .then((result) => sendResponse({ ok: true, result }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'SAVE_SCRAP') {
    handleSaveScrap(message.draft)
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.',
        }),
      );
    return true;
  }

  if (message.type === 'SAVE_AUTH_TOKENS') {
    chrome.storage.local
      .set({ authSession: message.session })
      .then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === 'LOGOUT') {
    chrome.storage.local.remove('authSession').then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === 'GET_STATE') {
    Promise.all([readState(), getSettings()]).then(([state, settings]) => {
      sendResponse({
        ok: true,
        email: state.authSession?.email ?? null,
        settings,
        recentScraps: state.recentScraps ?? [],
        recentTags: state.recentTags ?? [],
      });
    });
    return true;
  }

  if (message.type === 'UPDATE_SETTINGS') {
    getSettings().then(async (current) => {
      let nextAppUrl = current.appUrl;
      if (message.patch.appUrl !== undefined) {
        const validated = normalizeSafeAppUrl(message.patch.appUrl);
        if (!validated) {
          sendResponse({
            ok: false,
            error: '보안상 https:// 주소(또는 http://localhost)만 입력할 수 있습니다.',
          });
          return;
        }
        nextAppUrl = validated;
      }

      const next: ExtensionSettings = {
        appUrl: nextAppUrl,
        showSelectionButton: message.patch.showSelectionButton ?? current.showSelectionButton,
        pinnedTags:
          message.patch.pinnedTags !== undefined
            ? normalizeTagList(message.patch.pinnedTags).slice(0, 12)
            : current.pinnedTags,
      };
      await chrome.storage.local.set({ settings: next });
      sendResponse({ ok: true, settings: next });
    });
    return true;
  }

  if (message.type === 'OPEN_LOGIN') {
    getSettings().then((settings) => {
      void chrome.tabs.create({ url: `${settings.appUrl}/auth/extension` });
      sendResponse({ ok: true });
    });
    return true;
  }

  if (message.type === 'OPEN_VIEWER') {
    getSettings().then((settings) => {
      void chrome.tabs.create({ url: settings.appUrl });
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});
