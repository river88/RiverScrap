import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  ClipboardPaste,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MousePointerClick,
  Newspaper,
  Save,
  Settings,
  X,
} from 'lucide-react';
import { APP_UPDATED_AT, APP_VERSION, normalizeTag, normalizeTagList } from '@riverscrap/shared';
import type {
  ExtensionMessage,
  ExtensionSettings,
  RecentScrapSummary,
  SaveScrapResponse,
  ScrapDraft,
  ScrapDraftImage,
} from '../shared/messages';

interface PopupState {
  email: string | null;
  settings: ExtensionSettings;
  recentScraps: RecentScrapSummary[];
  recentTags: string[];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

function looksLikeUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

export default function Popup() {
  const [state, setState] = useState<PopupState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [appUrlInput, setAppUrlInput] = useState('');
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [pinnedTagInput, setPinnedTagInput] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // 클립보드 스크랩 모드 상태
  const [clipDraft, setClipDraft] = useState<ScrapDraft | null>(null);
  const [clipTags, setClipTags] = useState<string[]>([]);
  const [clipTagInput, setClipTagInput] = useState('');
  const [clipMemo, setClipMemo] = useState('');
  const [clipBusy, setClipBusy] = useState(false);
  const [clipStatus, setClipStatus] = useState<{ type: 'info' | 'ok' | 'err'; text: string } | null>(
    null,
  );
  const clipSavingRef = useRef(false);
  const clipCloseTimerRef = useRef<number | null>(null);

  const loadState = () => {
    chrome.runtime.sendMessage(
      { type: 'GET_STATE' } satisfies ExtensionMessage,
      (res: { ok?: boolean } & Partial<PopupState>) => {
        if (!res?.ok || !res.settings) return;
        setState({
          email: res.email ?? null,
          settings: res.settings,
          recentScraps: res.recentScraps ?? [],
          recentTags: res.recentTags ?? [],
        });
        setAppUrlInput(res.settings.appUrl);
      },
    );
  };

  useEffect(() => {
    loadState();
    return () => {
      if (clipCloseTimerRef.current !== null) {
        window.clearTimeout(clipCloseTimerRef.current);
      }
    };
  }, []);

  const triggerTabAction = async (msg: ExtensionMessage) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;

    try {
      await chrome.tabs.sendMessage(tab.id, msg);
    } catch {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js'],
      });
      await chrome.tabs.sendMessage(tab.id, msg);
    }
    window.close();
  };

  const updateSettings = (patch: Partial<ExtensionSettings>) => {
    setSettingsError(null);
    chrome.runtime.sendMessage(
      { type: 'UPDATE_SETTINGS', patch } satisfies ExtensionMessage,
      (res: { ok?: boolean; settings?: ExtensionSettings; error?: string }) => {
        if (res?.ok && res.settings) {
          setState((prev) => (prev ? { ...prev, settings: res.settings! } : prev));
          setAppUrlInput(res.settings.appUrl);
          setSavedNotice(true);
          setTimeout(() => setSavedNotice(false), 1800);
        } else if (res?.error) {
          setSettingsError(res.error);
        }
      },
    );
  };

  /** 클립보드에서 이미지와 텍스트를 읽어 팝업 내 미리보기 모드로 진입 */
  const handleReadClipboard = async () => {
    setClipStatus(null);
    setClipBusy(true);
    try {
      const images: ScrapDraftImage[] = [];
      const textParts: string[] = [];

      if (typeof navigator.clipboard?.read === 'function') {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find((t) => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              const dataUrl = await blobToDataUrl(blob);
              if (dataUrl) images.push({ src: dataUrl, alt: '클립보드 이미지' });
            } else if (item.types.includes('text/plain')) {
              const blob = await item.getType('text/plain');
              const txt = (await blob.text()).trim();
              if (txt) textParts.push(txt);
            }
          }
        } catch {
          // read() 실패 시 readText() 폴백
        }
      }

      if (images.length === 0 && textParts.length === 0 && navigator.clipboard?.readText) {
        const txt = (await navigator.clipboard.readText()).trim();
        if (txt) textParts.push(txt);
      }

      const fullText = textParts.join('\n\n').trim();
      if (!fullText && images.length === 0) {
        setClipStatus({
          type: 'err',
          text: '클립보드에 복사된 텍스트나 이미지가 없습니다.',
        });
        return;
      }

      const isOnlyUrl = looksLikeUrl(fullText);
      const firstLine = fullText
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 0);

      setClipDraft({
        title: isOnlyUrl
          ? fullText.slice(0, 60)
          : firstLine?.slice(0, 60) || '클립보드 이미지 스크랩',
        content: isOnlyUrl ? '' : fullText,
        sourceUrl: isOnlyUrl ? fullText : '',
        sourceType: images.length > 0 && !fullText ? 'capture' : 'web',
        images,
      });
      setClipTags([]);
      setClipTagInput('');
      setClipMemo('');
    } catch {
      setClipStatus({
        type: 'err',
        text: '클립보드를 읽지 못했습니다. 다시 복사 후 시도해 주세요.',
      });
    } finally {
      setClipBusy(false);
    }
  };

  const handleSaveClipboardDraft = () => {
    if (!clipDraft || clipBusy || clipSavingRef.current) return;
    clipSavingRef.current = true;
    const pendingTag = normalizeTag(clipTagInput);
    const finalTags = pendingTag ? normalizeTagList([...clipTags, pendingTag]) : clipTags;

    setClipBusy(true);
    setClipStatus({
      type: 'info',
      text: clipDraft.images.length > 0 ? '이미지 WebP 최적화 및 저장 중...' : '저장 중...',
    });

    const finalDraft: ScrapDraft = {
      ...clipDraft,
      title: clipDraft.title.trim() || '클립보드 스크랩',
      content: clipDraft.content.trim(),
      tags: finalTags,
      memo: clipMemo.trim(),
    };

    chrome.runtime.sendMessage(
      { type: 'SAVE_SCRAP', draft: finalDraft } satisfies ExtensionMessage,
      (res: SaveScrapResponse | undefined) => {
        if (chrome.runtime.lastError || !res?.ok) {
          clipSavingRef.current = false;
          setClipBusy(false);
          setClipStatus({
            type: 'err',
            text: res?.error || chrome.runtime.lastError?.message || '저장에 실패했습니다.',
          });
          return;
        }

        setClipStatus({
          type: 'ok',
          text:
            res.savedTo === 'drive'
              ? '✓ Google Drive에 저장 완료!'
              : '✓ 로컬 테스트 저장 완료!',
        });
        loadState();
        clipCloseTimerRef.current = window.setTimeout(() => {
          clipSavingRef.current = false;
          setClipBusy(false);
          setClipDraft(null);
          setClipStatus(null);
          clipCloseTimerRef.current = null;
        }, 1000);
      },
    );
  };

  // 클립보드 미리보기 & 저장 화면
  if (clipDraft) {
    const pinnedSuggestions = (state?.settings.pinnedTags ?? []).filter(
      (t) => !clipTags.includes(t),
    );
    const recentSuggestions = (state?.recentTags ?? [])
      .filter((t) => !clipTags.includes(t) && !pinnedSuggestions.includes(t))
      .slice(0, 5);

    return (
      <div
        className="bg-slate-950 text-slate-100 p-4 space-y-3"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            handleSaveClipboardDraft();
          }
        }}
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setClipDraft(null);
              setClipStatus(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            뒤로
          </button>
          <span className="text-xs font-bold text-sky-300 flex items-center gap-1">
            <ClipboardPaste className="w-3.5 h-3.5" />
            클립보드 스크랩
          </span>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">제목</label>
          <input
            type="text"
            value={clipDraft.title}
            onChange={(e) => setClipDraft({ ...clipDraft, title: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
          />
        </div>

        {clipDraft.images.length > 0 && (
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              클립보드 이미지 {clipDraft.images.length}장 (WebP 자동 최적화)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {clipDraft.images.map((img, idx) => (
                <div
                  key={idx}
                  className="relative aspect-[4/3] rounded-lg overflow-hidden bg-slate-900 border border-slate-800"
                >
                  <img src={img.src} alt="" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setClipDraft({
                        ...clipDraft,
                        images: clipDraft.images.filter((_, i) => i !== idx),
                      })
                    }
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">본문 내용</label>
          <textarea
            rows={4}
            value={clipDraft.content}
            onChange={(e) => setClipDraft({ ...clipDraft, content: e.target.value })}
            placeholder="필요하면 내용을 다듬거나 추가하세요..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] text-slate-400">태그 (Enter로 추가)</label>
          {clipTags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {clipTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/20 text-[11px] text-sky-300"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => setClipTags((prev) => prev.filter((t) => t !== tag))}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <input
            type="text"
            value={clipTagInput}
            onChange={(e) => setClipTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                const clean = normalizeTag(clipTagInput);
                if (clean) {
                  setClipTags((prev) => normalizeTagList([...prev, clean]));
                  setClipTagInput('');
                } else {
                  handleSaveClipboardDraft();
                }
              }
            }}
            placeholder="예: 개발/AI (비워두고 Enter 시 즉시 저장)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
          />
          {(pinnedSuggestions.length > 0 || recentSuggestions.length > 0) && (
            <div className="flex flex-wrap gap-1">
              {pinnedSuggestions.map((sug) => (
                <button
                  key={`pin-${sug}`}
                  type="button"
                  onClick={() => setClipTags((prev) => normalizeTagList([...prev, sug]))}
                  className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 hover:border-amber-400 text-[10px] text-amber-200"
                >
                  ★ {sug}
                </button>
              ))}
              {recentSuggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setClipTags((prev) => normalizeTagList([...prev, sug]))}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 hover:border-sky-500 text-[10px] text-slate-300"
                >
                  + {sug}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">메모 (선택)</label>
          <input
            type="text"
            value={clipMemo}
            onChange={(e) => setClipMemo(e.target.value)}
            placeholder="짧은 메모"
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
          />
        </div>

        {clipStatus && (
          <p
            className={`text-[11px] ${
              clipStatus.type === 'ok'
                ? 'text-emerald-400 font-semibold'
                : clipStatus.type === 'err'
                  ? 'text-rose-400'
                  : 'text-slate-400'
            }`}
          >
            {clipStatus.text}
          </p>
        )}

        <button
          type="button"
          disabled={clipBusy}
          onClick={handleSaveClipboardDraft}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white text-xs font-semibold"
        >
          {clipBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          저장하기
        </button>
      </div>
    );
  }

  return (
    <div className="bg-slate-950 text-slate-100 p-4 space-y-3.5">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center">
            <Bookmark className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-white leading-none">RiverScrap</span>
              <span
                className="px-1.5 py-0.5 rounded bg-sky-500/15 text-[10px] font-semibold text-sky-300 leading-none"
                title={`업데이트: ${APP_UPDATED_AT}`}
              >
                v{APP_VERSION}
              </span>
            </div>
            <span className="text-[10px] text-slate-500 tabular-nums">{APP_UPDATED_AT}</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              chrome.runtime.sendMessage({ type: 'OPEN_VIEWER' } satisfies ExtensionMessage);
              window.close();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-sky-300"
            title="보관함 웹 뷰어 열기"
          >
            <ExternalLink className="w-3 h-3" />
            보관함
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={`p-1.5 rounded-lg border transition-colors ${
              showSettings
                ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
            title="Vercel 주소 설정"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 로그인 상태 바 */}
      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs">
        {state?.email ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="text-slate-200 truncate">{state.email}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                chrome.runtime.sendMessage({ type: 'LOGOUT' } satisfies ExtensionMessage, () => {
                  loadState();
                });
              }}
              className="p-1 text-slate-400 hover:text-rose-400 shrink-0"
              title="로그아웃"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              <span className="text-slate-400">로컬 테스트 모드</span>
            </div>
            <button
              type="button"
              onClick={() => {
                chrome.runtime.sendMessage({ type: 'OPEN_LOGIN' } satisfies ExtensionMessage);
                window.close();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold text-[11px]"
            >
              <LogIn className="w-3 h-3" />
              Google 로그인
            </button>
          </>
        )}
      </div>

      {/* 설정 패널 (Vercel 주소 & 고정 즐겨찾기 태그 관리) */}
      {showSettings && (
        <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="space-y-1.5">
            <label className="block text-[11px] text-slate-400">
              RiverScrap 웹 주소 (Vercel URL)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={appUrlInput}
                onChange={(e) => setAppUrlInput(e.target.value)}
                placeholder="https://riverscrap.vercel.app"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => updateSettings({ appUrl: appUrlInput.trim() })}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                {savedNotice ? <Check className="w-3.5 h-3.5" /> : '저장'}
              </button>
            </div>
            {settingsError && <p className="text-[11px] text-rose-400">{settingsError}</p>}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-800">
            <label className="block text-[11px] text-amber-300 font-medium">
              ★ 고정 즐겨찾기 태그 (팝오버 원클릭 태깅)
            </label>
            {(state?.settings.pinnedTags ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1">
                {(state?.settings.pinnedTags ?? []).map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[11px] text-amber-200"
                  >
                    ★ {tag}
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          pinnedTags: (state?.settings.pinnedTags ?? []).filter((t) => t !== tag),
                        })
                      }
                      className="hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={pinnedTagInput}
                onChange={(e) => setPinnedTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = normalizeTag(pinnedTagInput);
                    if (clean) {
                      updateSettings({
                        pinnedTags: normalizeTagList([
                          ...(state?.settings.pinnedTags ?? []),
                          clean,
                        ]),
                      });
                      setPinnedTagInput('');
                    }
                  }
                }}
                placeholder="예: 개발/AI, 투자, 맛집"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = normalizeTag(pinnedTagInput);
                  if (!clean) return;
                  updateSettings({
                    pinnedTags: normalizeTagList([...(state?.settings.pinnedTags ?? []), clean]),
                  });
                  setPinnedTagInput('');
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold"
              >
                추가
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 수집 실행 버튼 4종 */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => void triggerTabAction({ type: 'START_PICKER' })}
          className="w-full flex items-center gap-3 p-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-left transition-colors"
        >
          <div className="w-9 h-9 rounded-lg bg-sky-500/20 flex items-center justify-center shrink-0">
            <MousePointerClick className="w-5 h-5 text-sky-400" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">게시물 · 요소 원클릭 선택</span>
              <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">
                Alt+R
              </kbd>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              페이스북 카드, 문단·이미지 클릭 (Shift+클릭 다중 선택)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void triggerTabAction({ type: 'SCRAP_ARTICLE' })}
          className="w-full flex items-center gap-3 p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition-colors"
        >
          <div className="w-9 h-9 rounded-lg bg-emerald-500/15 flex items-center justify-center shrink-0">
            <Newspaper className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-xs font-semibold text-white block">기사 본문 전체 스크랩</span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              뉴스·블로그에서 광고 제외하고 본문과 이미지 추출
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => void triggerTabAction({ type: 'START_CAPTURE' })}
          className="w-full flex items-center gap-3 p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition-colors"
        >
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 flex items-center justify-center shrink-0">
            <Camera className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">화면 영역 캡처</span>
              <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950 text-slate-400 border border-slate-700">
                Alt+Shift+R
              </kbd>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              마우스 드래그로 보이는 화면을 WebP 이미지로 저장
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={clipBusy}
          onClick={() => void handleReadClipboard()}
          className="w-full flex items-center gap-3 p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition-colors"
        >
          <div className="w-9 h-9 rounded-lg bg-violet-500/15 flex items-center justify-center shrink-0">
            {clipBusy ? (
              <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
            ) : (
              <ClipboardPaste className="w-5 h-5 text-violet-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-xs font-semibold text-white block">클립보드 내용 바로 스크랩</span>
            <p className="text-[11px] text-slate-400 mt-0.5">
              복사한 텍스트·윈도우 캡처 이미지를 새 탭에서도 저장
            </p>
          </div>
        </button>
      </div>

      {clipStatus && (
        <p className="text-[11px] text-rose-400 px-1">{clipStatus.text}</p>
      )}

      {/* 텍스트 드래그 퀵 버튼 토글 */}
      <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800/80 text-xs cursor-pointer">
        <span className="text-slate-300">텍스트 드래그 시 퀵 버튼 표시</span>
        <input
          type="checkbox"
          checked={state?.settings.showSelectionButton ?? true}
          onChange={(e) => updateSettings({ showSelectionButton: e.target.checked })}
          className="rounded border-slate-600 bg-slate-800 text-sky-500"
        />
      </label>

      {/* 최근 저장 목록 */}
      {state && state.recentScraps.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
          <div className="text-[11px] font-semibold text-slate-500">최근 스크랩</div>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {state.recentScraps.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 text-[11px]"
              >
                <span className="truncate text-slate-200 flex-1">{item.title}</span>
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] ${
                    item.savedTo === 'drive'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {item.savedTo === 'drive' ? 'Drive' : '로컬'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
