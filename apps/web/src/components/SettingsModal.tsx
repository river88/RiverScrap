import { useEffect } from 'react';
import { Download, HardDrive, Puzzle, Settings, X } from 'lucide-react';
import { APP_VERSION } from '@riverscrap/shared';

interface SettingsModalProps {
  isDemo: boolean;
  userEmail: string;
  onClose: () => void;
}

export function SettingsModal({ isDemo, userEmail, onClose }: SettingsModalProps) {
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-sky-400" />
            설정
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

        <div className="p-5 space-y-5">
          {/* 계정 및 저장소 정보 */}
          <section className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-slate-200 font-semibold mb-1">
              <HardDrive className="w-3.5 h-3.5 text-sky-400" />
              저장소 정보
            </div>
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
              <li>아래 압축 파일을 받아 PC 폴더에 압축 해제 (예: <code className="text-slate-300">C:\RiverScrap\</code>)</li>
              <li>
                <code className="text-slate-300">chrome://extensions</code> 또는{' '}
                <code className="text-slate-300">whale://extensions</code> → <strong className="text-slate-200">개발자 모드</strong> 켜기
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
