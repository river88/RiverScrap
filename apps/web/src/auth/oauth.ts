export interface AuthSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  email: string;
}

const SESSION_KEY = 'riverscrap_auth_session';
const PKCE_KEY = 'riverscrap_oauth_pkce';
const PKCE_TTL_MS = 10 * 60 * 1000; // 10분 초과 PKCE 임시 데이터 자동 만료
const GOOGLE_SCOPES = 'openid email https://www.googleapis.com/auth/drive.file';

let refreshInFlight: Promise<AuthSession> | null = null;

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge };
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

export function getStoredSession(): AuthSession | null {
  try {
    // 중단된 로그인에서 남은 만료 PKCE 임시값 정리
    const rawPkce = localStorage.getItem(PKCE_KEY);
    if (rawPkce) {
      const pkce = JSON.parse(rawPkce) as { createdAt?: number };
      if (typeof pkce.createdAt !== 'number' || Date.now() - pkce.createdAt > PKCE_TTL_MS) {
        localStorage.removeItem(PKCE_KEY);
      }
    }

    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.accessToken || !parsed.email) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt ?? 0,
      email: parsed.email,
    };
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(PKCE_KEY);
}

/**
 * 동일 창 리다이렉트 방식으로 Google OAuth 로그인을 시작합니다 (iPhone PWA 팝업 차단 회피).
 */
export async function startGoogleLogin(forExtension = false): Promise<void> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      'VITE_GOOGLE_CLIENT_ID가 설정되지 않았습니다. docs/setup-guide.md Step 3~4 설정을 먼저 진행해 주세요.',
    );
  }

  const { verifier, challenge } = await createPkcePair();
  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  const state = base64UrlEncode(stateBytes);

  // iPhone PWA에서 리다이렉트 시 sessionStorage가 초기화될 수 있어 localStorage에 임시 보관 후 즉시 삭제합니다.
  localStorage.setItem(
    PKCE_KEY,
    JSON.stringify({
      verifier,
      state,
      forExtension,
      createdAt: Date.now(),
    }),
  );

  const redirectUri = `${window.location.origin}/auth/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/**
 * /auth/callback 페이지에서 code를 받아 Vercel API(/api/auth/exchange)로 토큰을 교환합니다.
 */
export async function completeOAuthCallback(search: string): Promise<{
  session: AuthSession;
  forExtension: boolean;
}> {
  const params = new URLSearchParams(search);
  const error = params.get('error');
  if (error) {
    throw new Error(`Google 로그인이 취소되었거나 실패했습니다: ${error}`);
  }

  const code = params.get('code');
  const state = params.get('state');
  const rawPkce = localStorage.getItem(PKCE_KEY);
  localStorage.removeItem(PKCE_KEY);

  if (!code || !rawPkce) {
    throw new Error('로그인 인증 정보가 유효하지 않습니다. 다시 시도해 주세요.');
  }

  const pkce = JSON.parse(rawPkce) as {
    verifier: string;
    state: string;
    forExtension: boolean;
    createdAt?: number;
  };

  if (typeof pkce.createdAt !== 'number' || Date.now() - pkce.createdAt > PKCE_TTL_MS) {
    throw new Error('로그인 요청이 만료되었습니다(10분 초과). 다시 로그인해 주세요.');
  }

  if (state !== pkce.state) {
    throw new Error('보안 상태값(state)이 일치하지 않습니다. 다시 로그인해 주세요.');
  }

  const redirectUri = `${window.location.origin}/auth/callback`;
  const res = await fetch('/api/auth/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      codeVerifier: pkce.verifier,
      redirectUri,
    }),
  });

  const rawText = await res.text().catch(() => '');
  let data: Partial<AuthSession> & { error?: string; detail?: string } = {};
  try {
    data = rawText ? (JSON.parse(rawText) as typeof data) : {};
  } catch {
    data = {};
  }

  if (!res.ok || !data.accessToken || !data.email) {
    const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
    const fallback = snippet ? `HTTP ${res.status}: ${snippet}` : `HTTP ${res.status}`;
    throw new Error(data.detail ?? data.error ?? `토큰 발급에 실패했습니다. (${fallback})`);
  }

  const session: AuthSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken ?? null,
    expiresAt: data.expiresAt ?? Date.now() + 3500 * 1000,
    email: data.email,
  };

  saveSession(session);
  return { session, forExtension: Boolean(pkce.forExtension) };
}

/**
 * 유효한 Access Token을 반환합니다. 만료 임박 시 Refresh Token으로 자동 갱신합니다.
 */
export async function getValidAccessToken(): Promise<string> {
  const session = getStoredSession();
  if (!session) {
    throw new Error('로그인이 필요합니다.');
  }

  // 만료까지 2분 이상 남았으면 그대로 사용
  if (Date.now() < session.expiresAt - 120_000) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    clearSession();
    throw new Error('세션이 만료되었습니다. 다시 로그인해 주세요.');
  }

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });

      const rawText = await res.text().catch(() => '');
      let data: Partial<AuthSession> & { error?: string; detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.accessToken) {
        clearSession();
        const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
        throw new Error(
          data.detail ?? data.error ?? `토큰 갱신에 실패했습니다. (HTTP ${res.status}: ${snippet})`,
        );
      }

      const updated: AuthSession = {
        accessToken: data.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: data.expiresAt ?? Date.now() + 3500 * 1000,
        email: data.email ?? session.email,
      };
      saveSession(updated);
      return updated;
    })().finally(() => {
      refreshInFlight = null;
    });
  }

  const refreshed = await refreshInFlight;
  return refreshed.accessToken;
}
