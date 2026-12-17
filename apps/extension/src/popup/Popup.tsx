import { useEffect, useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  ExternalLink,
  LogIn,
  LogOut,
  MousePointerClick,
  Newspaper,
  Settings,
} from 'lucide-react';
import type { ExtensionMessage, ExtensionSettings, RecentScrapSummary } from '../shared/messages';

interface PopupState {
  email: string | null;
  settings: ExtensionSettings;
  recentScraps: RecentScrapSummary[];
}

export default function Popup() {
  const [state, setState] = useState<PopupState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [appUrlInput, setAppUrlInput] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const loadState = () => {
    chrome.runtime.sendMessage(
      { type: 'GET_STATE' } satisfies ExtensionMessage,
      (res: { ok?: boolean } & Partial<PopupState>) => {
        if (!res?.ok || !res.settings) return;
        setState({
          email: res.email ?? null,
          settings: res.settings,
          recentScraps: res.recentScraps ?? [],
        });
        setAppUrlInput(res.settings.appUrl);
      },
    );
  };

  useEffect(() => {
    loadState();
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
    chrome.runtime.sendMessage(
      { type: 'UPDATE_SETTINGS', patch } satisfies ExtensionMessage,
      (res: { ok?: boolean; settings?: ExtensionSettings }) => {
        if (res?.ok && res.settings) {
          setState((prev) => (prev ? { ...prev, settings: res.settings! } : prev));
          setSavedNotice(true);
          setTimeout(() => setSavedNotice(false), 1800);
        }
      },
    );
  };

  return (
    <div className="bg-slate-950 text-slate-100 p-4 space-y-3.5">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center">
            <Bookmark className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm text-white">RiverScrap</span>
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

      {/* 설정 패널 (Vercel 주소 변경) */}
      {showSettings && (
        <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <label className="block text-[11px] text-slate-400">
            RiverScrap 웹 주소 (Vercel URL)
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={appUrlInput}
              onChange={(e) => setAppUrlInput(e.target.value)}
              placeholder="https://river-scrap.vercel.app"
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
        </div>
      )}

      {/* 수집 실행 버튼 3종 */}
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
                Alt+S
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
                Alt+Shift+S
              </kbd>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              마우스 드래그로 보이는 화면을 WebP 이미지로 저장
            </p>
          </div>
        </button>
      </div>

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
