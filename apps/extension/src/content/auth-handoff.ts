import type { AuthSession } from '../shared/messages';

/**
 * Vercel 웹 로그인 완료 탭에서 발급된 OAuth 토큰을 받아
 * 크롬/네이버 웨일 확장 프로그램의 Background Service Worker로 안전하게 전달합니다.
 * (chrome.identity 대신 이 방식을 써서 크롬·웨일 호환성과 다중 PC 확장 ID 문제를 해결합니다.)
 */
function initAuthHandoff() {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data?.type !== 'RIVERSCRAP_EXT_TOKENS') return;

    const session = event.data.payload as AuthSession | undefined;
    if (!session?.accessToken || !session?.email) return;

    chrome.runtime.sendMessage({ type: 'SAVE_AUTH_TOKENS', session }, () => {
      window.postMessage({ type: 'RIVERSCRAP_EXT_ACK' }, window.location.origin);
    });
  });

  // 콜백 페이지가 먼저 로드되었을 수 있으므로 준비 완료 신호 전송
  window.postMessage({ type: 'RIVERSCRAP_EXT_READY' }, window.location.origin);
}

initAuthHandoff();
