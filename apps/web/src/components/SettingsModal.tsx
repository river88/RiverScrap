import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Keyboard,
  MessageSquare,
  Monitor,
  Moon,
  Plus,
  Puzzle,
  Settings,
  Sun,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { APP_UPDATED_AT, APP_VERSION } from '@riverscrap/shared';
import {
  isValidGChatWebhookUrl,
  loadGChatWebhooks,
  saveGChatWebhooks,
  type GChatWebhookConfig,
} from '../export/gchat';
import type { FontSizePreference, ThemePreference } from '../hooks/usePreferences';

interface SettingsModalProps {
  isDemo: boolean;
  userEmail: string;
  theme: ThemePreference;
  fontSize: FontSizePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeFontSize: (fontSize: FontSizePreference) => void;
  onClose: () => void;
}

const SHORTCUT_ROWS: Array<{
  scope: '확장' | '웹';
  action: string;
  win: string;
  mac: string;
}> = [
  { scope: '확장', action: '게시물 · 요소 원클릭 선택', win: 'Alt + R', mac: '⌥ + R' },
  { scope: '확장', action: '화면 영역 캡처', win: 'Alt + Shift + R', mac: '⌥ + ⇧ + R' },
  { scope: '확장', action: '여러 영역/이미지 묶어 선택', win: 'Shift + 클릭', mac: '⇧ + 클릭' },
  { scope: '확장', action: '팝오버에서 즉시 저장', win: 'Ctrl + Enter', mac: '⌘ + Enter' },
  { scope: '웹', action: '클립보드 내용 즉시 스크랩', win: 'Ctrl + V', mac: '⌘ + V' },
  { scope: '웹', action: '상세 / 모달 / 이미지 닫기', win: 'ESC', mac: 'ESC' },
  { scope: '웹', action: '이미지 확대 시 이전 / 다음', win: '← / →', mac: '← / →' },
];

export function SettingsModal({
  isDemo,
  userEmail,
  theme,
  fontSize,
  onChangeTheme,
  onChangeFontSize,
  onClose,
}: SettingsModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [webhooks, setWebhooks] = useState<GChatWebhookConfig[]>(() => loadGChatWebhooks());
  const [hookName, setHookName] = useState('');
  const [hookUrl, setHookUrl] = useState('');
  const [hookError, setHookError] = useState<string | null>(null);

  const handleAddWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    const name = hookName.trim();
    const url = hookUrl.trim();
    if (!name) {
      setHookError('스페이스 이름을 입력해 주세요.');
      return;
    }
    if (!isValidGChatWebhookUrl(url)) {
      setHookError('https://chat.googleapis.com/v1/spaces/... 형식의 Webhook URL을 입력해 주세요.');
      return;
    }
    const next = [...webhooks, { id: `gchat-${Date.now()}`, name, url }];
    setWebhooks(next);
    saveGChatWebhooks(next);
    setHookName('');
    setHookUrl('');
    setHookError(null);
  };

  const handleDeleteWebhook = (id: string) => {
    const next = webhooks.filter((w) => w.id !== id);
    setWebhooks(next);
    saveGChatWebhooks(next);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const copyAddress = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 pt-safe">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-sky-400" />
            설정 및 안내
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            aria-label="설정 닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 pb-safe">
          {/* 화면 테마 & 본문 글자 크기 */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3.5 text-xs">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                <Sun className="w-3.5 h-3.5 text-sky-400" />
                화면 테마
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['system', '시스템', Monitor],
                    ['dark', '다크', Moon],
                    ['light', '라이트', Sun],
                  ] as const
                ).map(([val, label, Icon]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeTheme(val)}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-medium transition-colors ${
                      theme === val
                        ? 'bg-sky-500 text-white border-sky-400'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                <Type className="w-3.5 h-3.5 text-sky-400" />
                본문 글자 크기 (모바일 가독성)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['normal', '보통'],
                    ['large', '크게'],
                    ['xlarge', '아주 크게'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onChangeFontSize(val)}
                    className={`py-2 rounded-lg border text-xs font-medium transition-colors ${
                      fontSize === val
                        ? 'bg-sky-500 text-white border-sky-400'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 계정 및 저장소 정보 */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-slate-200 font-semibold mb-1">
              <HardDrive className="w-3.5 h-3.5 text-sky-400" />
              저장소 정보
            </div>
            <p className="text-slate-400">
              앱 버전:{' '}
              <span className="text-sky-300 font-semibold">v{APP_VERSION}</span>{' '}
              <span className="text-slate-500">({APP_UPDATED_AT} 업데이트)</span>
            </p>
            <p className="text-slate-400">
              연결 상태:{' '}
              <span className="text-slate-200">
                {isDemo ? '로컬 데모 모드 (브라우저 임시 저장)' : `Google Drive (${userEmail})`}
              </span>
            </p>
            {!isDemo && (
              <p className="text-slate-400">
                저장 경로: <code className="text-sky-300">내 드라이브/RiverScrap/YYYY-MM/</code>
              </p>
            )}
          </section>

          {/* 단축키 안내 (Windows / macOS) */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Keyboard className="w-3.5 h-3.5 text-sky-400" />
              단축키 안내 (Windows · macOS)
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-500">
                    <th className="py-1.5 pr-2 font-medium">기능</th>
                    <th className="py-1.5 px-2 font-medium">Windows</th>
                    <th className="py-1.5 pl-2 font-medium">macOS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {SHORTCUT_ROWS.map((row) => (
                    <tr key={row.action}>
                      <td className="py-2 pr-2 text-slate-300">
                        <span
                          className={`inline-block mr-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            row.scope === '확장'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                          }`}
                        >
                          {row.scope}
                        </span>
                        {row.action}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[10px]">
                          {row.win}
                        </kbd>
                      </td>
                      <td className="py-2 pl-2 whitespace-nowrap">
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[10px]">
                          {row.mac}
                        </kbd>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 크롬 · 네이버 웨일 단축키 확인/변경 방법 */}
            <div className="pt-2 border-t border-slate-800/80 space-y-2 text-[11px] text-slate-400">
              <p className="text-slate-300 font-medium">
                단축키가 다른 기능과 겹칠 때 확인 · 변경 방법
              </p>
              <p className="leading-relaxed">
                브라우저 보안 정책상 아래 주소는 직접 클릭이 안 되므로,{' '}
                <strong className="text-slate-200">복사 버튼</strong>을 눌러 주소창에 붙여넣어 이동한 뒤
                RiverScrap 항목의 연필 아이콘으로 원하는 키를 지정하세요.
              </p>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="min-w-0">
                    <span className="text-slate-400 mr-1.5">Chrome:</span>
                    <code className="text-sky-300 text-[11px]">chrome://extensions/shortcuts</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyAddress('chrome', 'chrome://extensions/shortcuts')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 shrink-0"
                  >
                    {copiedKey === 'chrome' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" /> 복사됨
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> 복사
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="min-w-0">
                    <span className="text-slate-400 mr-1.5">네이버 웨일:</span>
                    <code className="text-emerald-300 text-[11px]">whale://extensions/shortcuts</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyAddress('whale', 'whale://extensions/shortcuts')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 shrink-0"
                  >
                    {copiedKey === 'whale' ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" /> 복사됨
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> 복사
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Google Chat 스페이스 연동 (Webhook) */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3 text-xs">
            <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
              Google Chat 스페이스 공유 연동 (Webhook)
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Google Workspace 스페이스 상단 메뉴 → <strong className="text-slate-300">앱 및 통합 → 웹후크</strong>에서
              URL을 등록하면, 긴 글도 <strong className="text-slate-300">더 보기/접기 카드</strong>로 바로 보낼 수 있습니다.
            </p>

            {webhooks.length > 0 && (
              <div className="space-y-1.5">
                {webhooks.map((hook) => (
                  <div
                    key={hook.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-200 truncate">{hook.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{hook.url}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteWebhook(hook.id)}
                      className="p-1 text-slate-400 hover:text-rose-400 shrink-0"
                      title="Webhook 삭제"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddWebhook} className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <input
                  type="text"
                  value={hookName}
                  onChange={(e) => setHookName(e.target.value)}
                  placeholder="스페이스 이름 (예: 팀 공유)"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
                />
                <input
                  type="url"
                  value={hookUrl}
                  onChange={(e) => setHookUrl(e.target.value)}
                  placeholder="https://chat.googleapis.com/v1/spaces/..."
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              {hookError && <p className="text-[11px] text-rose-400">{hookError}</p>}
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Webhook 추가
              </button>
            </form>
          </section>

          {/* PC 확장 프로그램 다운로드 */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Puzzle className="w-3.5 h-3.5 text-sky-400" />
                PC 확장 프로그램 (Chrome · 웨일)
              </div>
              <span className="text-[11px] text-slate-500">v{APP_VERSION}</span>
            </div>

            <ol className="text-xs text-slate-400 space-y-1 list-decimal list-inside leading-relaxed">
              <li>
                아래 압축 파일을 받아 PC 폴더에 압축 해제 (예:{' '}
                <code className="text-slate-300">C:\RiverScrap\</code>)
              </li>
              <li>
                <code className="text-slate-300">chrome://extensions</code> 또는{' '}
                <code className="text-slate-300">whale://extensions</code> →{' '}
                <strong className="text-slate-200">개발자 모드</strong> 켜기
              </li>
              <li>
                <strong className="text-slate-200">압축해제된 확장 프로그램 로드</strong>로 폴더 선택
                <span className="block text-[11px] text-slate-500 pl-4">
                  (업데이트 시 같은 폴더에 덮어쓰기 후 새로고침 ↻)
                </span>
              </li>
            </ol>

            <a
              href="/riverscrap-extension.zip"
              download={`riverscrap-extension-v${APP_VERSION}.zip`}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white bg-sky-500 hover:bg-sky-400 transition-colors"
            >
              <Download className="w-4 h-4" />
              확장 프로그램 다운로드 (.zip)
            </a>
          </section>
        </div>
      </div>
    </div>
  );
}
