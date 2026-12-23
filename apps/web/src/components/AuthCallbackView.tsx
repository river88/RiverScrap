import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { completeOAuthCallback, startGoogleLogin, type AuthSession } from '../auth/oauth';

interface AuthCallbackViewProps {
  mode: 'callback' | 'extension-start';
  onSuccess: (session: AuthSession) => void;
  onBackToLogin: (error: string) => void;
}

const HANDOFF_TIMEOUT_MS = 30_000;

export function AuthCallbackView({ mode, onSuccess, onBackToLogin }: AuthCallbackViewProps) {
  const [status, setStatus] = useState<'working' | 'extension-done' | 'error'>('working');
  const [message, setMessage] = useState('Google 로그인을 처리하고 있습니다...');

  useEffect(() => {
    let cancelled = false;
    let cleanupHandoff: (() => void) | null = null;

    if (mode === 'extension-start') {
      setMessage('브라우저 확장 프로그램용 Google 로그인을 시작합니다...');
      startGoogleLogin(true).catch((err) => {
        if (!cancelled) {
          setStatus('error');
          setMessage(err instanceof Error ? err.message : '로그인 시작에 실패했습니다.');
        }
      });
      return () => {
        cancelled = true;
      };
    }

    completeOAuthCallback(window.location.search)
      .then(({ session, forExtension }) => {
        if (cancelled) return;
        window.history.replaceState({}, '', '/');

        if (forExtension) {
          // 크롬/웨일 확장 프로그램의 Content Script와 일회성 안전 핸드셰이크
          setStatus('extension-done');
          setMessage('확장 프로그램에 로그인 정보를 전달하고 있습니다...');

          let pendingSession: AuthSession | null = session;
          let closeTimer: number | null = null;
          let expireTimer: number | null = null;

          const teardown = () => {
            pendingSession = null;
            window.removeEventListener('message', onMsg);
            if (expireTimer !== null) {
              window.clearTimeout(expireTimer);
              expireTimer = null;
            }
          };

          const sendTokens = () => {
            if (!pendingSession) return;
            window.postMessage(
              {
                type: 'RIVERSCRAP_EXT_TOKENS',
                payload: pendingSession,
              },
              window.location.origin,
            );
          };

          const onMsg = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            if (event.data?.type === 'RIVERSCRAP_EXT_READY') {
              sendTokens();
            } else if (event.data?.type === 'RIVERSCRAP_EXT_ACK') {
              teardown();
              if (!cancelled) {
                setMessage('로그인 완료! 이 탭은 자동으로 닫히거나 닫으셔도 됩니다.');
              }
              closeTimer = window.setTimeout(() => window.close(), 800);
            }
          };

          window.addEventListener('message', onMsg);
          expireTimer = window.setTimeout(() => {
            teardown();
            if (!cancelled) {
              setStatus('error');
              setMessage(
                '확장 프로그램 응답 시간이 초과되었습니다. RiverScrap 확장이 활성화되어 있는지 확인 후 다시 시도해 주세요.',
              );
            }
          }, HANDOFF_TIMEOUT_MS);

          cleanupHandoff = () => {
            teardown();
            if (closeTimer !== null) {
              window.clearTimeout(closeTimer);
              closeTimer = null;
            }
          };

          sendTokens();
          return;
        }

        onSuccess(session);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '로그인 처리에 실패했습니다.';
        setStatus('error');
        setMessage(msg);
      });

    return () => {
      cancelled = true;
      cleanupHandoff?.();
    };
  }, [mode, onSuccess]);

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4">
        {status === 'working' && <Loader2 className="w-10 h-10 text-sky-400 animate-spin mx-auto" />}
        {status === 'extension-done' && (
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
        )}
        {status === 'error' && <XCircle className="w-10 h-10 text-rose-400 mx-auto" />}

        <p className="text-sm text-slate-200 leading-relaxed">{message}</p>

        {status === 'error' && (
          <button
            type="button"
            onClick={() => {
              window.history.replaceState({}, '', '/');
              onBackToLogin(message);
            }}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-white"
          >
            로그인 화면으로 돌아가기
          </button>
        )}
      </div>
    </div>
  );
}
