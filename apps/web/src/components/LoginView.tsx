import { useState } from 'react';
import { Bookmark, HardDrive, LogIn, Play } from 'lucide-react';
import { APP_UPDATED_AT, APP_VERSION } from '@riverscrap/shared';
import { getGoogleClientId, startGoogleLogin } from '../auth/oauth';

interface LoginViewProps {
  onStartDemo: () => void;
  errorMessage?: string | null;
}

export function LoginView({ onStartDemo, errorMessage }: LoginViewProps) {
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(errorMessage ?? null);
  const hasGoogleConfig = Boolean(getGoogleClientId());

  const handleGoogleLogin = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      await startGoogleLogin(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '로그인을 시작할 수 없습니다.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl bg-slate-900/90 border border-slate-800 p-7 sm:p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center shadow-lg shadow-sky-900/40">
            <Bookmark className="w-7 h-7 text-white" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">RiverScrap</h1>
            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-xs font-semibold text-sky-300">
              v{APP_VERSION}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">업데이트: {APP_UPDATED_AT}</p>
          <p className="text-sm text-slate-400">
            Chrome · Naver Whale 웹 스크랩 &amp; Google Drive 개인 보관함
          </p>
        </div>

        {localError && (
          <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 leading-relaxed">
            {localError}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-lg shadow-sky-900/30"
          >
            <LogIn className="w-4 h-4" />
            {loading ? 'Google 로그인 이동 중...' : 'Google 계정으로 로그인'}
          </button>

          <button
            type="button"
            onClick={onStartDemo}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium transition-colors"
          >
            <Play className="w-4 h-4 text-emerald-400" />
            로컬 데모 모드로 먼저 둘러보기
          </button>
        </div>

        <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center gap-1.5 text-slate-300 font-medium">
            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
            연동 상태
          </div>
          <p>
            Google OAuth 설정:{' '}
            <span className={hasGoogleConfig ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
              {hasGoogleConfig ? '클라이언트 ID 감지됨' : '미설정 (내일 Google Cloud 설정 후 연동)'}
            </span>
          </p>
          <p className="text-[11px] text-slate-500 break-all">
            리디렉션 URI: {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}
