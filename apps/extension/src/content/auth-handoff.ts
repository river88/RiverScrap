import type { AuthSession } from '../shared/messages';

const ALLOWED_ORIGINS = new Set(['https://riverscrap.vercel.app', 'http://localhost:5173']);

function isValidSessionPayload(payload: unknown): payload is AuthSession {
  if (!payload || typeof payload !== 'object') return false;
  const s = payload as Partial<AuthSession>;
  return (
    typeof s.accessToken === 'string' &&
    s.accessToken.length > 0 &&
    typeof s.email === 'string' &&
    s.email.includes('@') &&
    typeof s.expiresAt === 'number' &&
    Number.isFinite(s.expiresAt) &&
    (s.refreshToken === null || typeof s.refreshToken === 'string')
  );
}

/**
 * Vercel 웹 로그인 완료 탭에서 발급된 OAuth 토큰을 일회성으로 수신해
 * 크롬/네이버 웨일 확장 프로그램의 Background Service Worker로 안전하게 전달합니다.
 */
function initAuthHandoff() {
  if (!ALLOWED_ORIGINS.has(window.location.origin)) return;

  let handled = false;

  const onMessage = (event: MessageEvent) => {
    if (handled) return;
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (event.data?.type !== 'RIVERSCRAP_EXT_TOKENS') return;

    const session = event.data.payload;
    if (!isValidSessionPayload(session)) return;

    handled = true;
    window.removeEventListener('message', onMessage);

    chrome.runtime.sendMessage({ type: 'SAVE_AUTH_TOKENS', session }, () => {
      window.postMessage({ type: 'RIVERSCRAP_EXT_ACK' }, window.location.origin);
    });
  };

  window.addEventListener('message', onMessage);

  // 콜백 페이지가 먼저 로드되었을 수 있으므로 준비 완료 신호 전송
  window.postMessage({ type: 'RIVERSCRAP_EXT_READY' }, window.location.origin);
}

initAuthHandoff();
