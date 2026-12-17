import { useEffect, useState } from 'react';
import { APP_NAME, APP_VERSION } from '@riverscrap/shared';

interface HealthResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  env: {
    googleClientId: boolean;
    googleClientSecret: boolean;
    allowedEmail: boolean;
  };
}

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [apiState, setApiState] = useState<'loading' | 'ok' | 'offline'>('loading');

  useEffect(() => {
    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = (await res.json()) as HealthResponse;
        setHealth(data);
        setApiState('ok');
      })
      .catch(() => {
        setApiState('offline');
      });
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <main className="card">
      <div className="badge">
        <span>●</span>
        <span>v{APP_VERSION} · Vercel 연결 확인</span>
      </div>

      <h1>{APP_NAME}</h1>
      <p className="subtitle">
        Chrome · Naver Whale 웹 스크랩 &amp; Google Drive 개인 보관함
      </p>

      <section className="status-box">
        <div className="status-row">
          <span className="label">웹 페이지 배포</span>
          <span className="pill ok">정상 연결</span>
        </div>

        <div className="status-row">
          <span className="label">Vercel Serverless API</span>
          {apiState === 'loading' && <span className="pill pending">확인 중...</span>}
          {apiState === 'ok' && <span className="pill ok">정상 동작</span>}
          {apiState === 'offline' && <span className="pill pending">로컬 Vite 모드</span>}
        </div>

        <div className="status-row">
          <span className="label">Google OAuth 환경 변수</span>
          {apiState !== 'ok' ? (
            <span className="pill pending">배포 후 확인</span>
          ) : health?.env.googleClientId &&
            health?.env.googleClientSecret &&
            health?.env.allowedEmail ? (
            <span className="pill ok">설정 완료</span>
          ) : (
            <span className="pill pending">미설정 (Step 4 예정)</span>
          )}
        </div>
      </section>

      <p className="footer">
        현재 주소: {origin}
        <br />
        OAuth 리디렉션 URI: {origin}/auth/callback
      </p>
    </main>
  );
}
