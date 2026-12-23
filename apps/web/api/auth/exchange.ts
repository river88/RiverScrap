import type { IncomingMessage, ServerResponse } from 'node:http';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  end: (chunk?: unknown) => void;
};

interface ExchangePayload {
  code?: string;
  codeVerifier?: string;
  redirectUri?: string;
}

const ALLOWED_WEB_ORIGINS = new Set([
  'https://riverscrap.vercel.app',
  'http://localhost:5173',
  ...(process.env.ALLOWED_ORIGIN ? [process.env.ALLOWED_ORIGIN.trim().replace(/\/+$/, '')] : []),
]);

function applyCors(req: VercelRequest, res: VercelResponse): boolean {
  const origin = req.headers.origin;
  if (
    origin &&
    (ALLOWED_WEB_ORIGINS.has(origin) ||
      origin.startsWith('chrome-extension://') ||
      origin.startsWith('whale-extension://'))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

async function readJsonBody<T>(req: VercelRequest): Promise<T> {
  if (req.body && typeof req.body === 'object') {
    return req.body as T;
  }
  if (typeof req.body === 'string' && req.body.length > 0) {
    return JSON.parse(req.body) as T;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return (raw ? JSON.parse(raw) : {}) as T;
}

async function verifyAllowedUser(
  accessToken: string,
  allowedEmail: string,
): Promise<{ ok: true; email: string } | { ok: false; email: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Google userinfo 조회 실패 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { email?: string; email_verified?: boolean };
  const email = (data.email ?? '').trim().toLowerCase();
  if (!email || !data.email_verified || email !== allowedEmail) {
    return { ok: false, email };
  }
  return { ok: true, email };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();

    if (!clientId || !clientSecret || !allowedEmail) {
      res.status(500).json({
        error: 'missing_env',
        detail: 'Vercel 환경 변수(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ALLOWED_EMAIL)가 누락되었습니다.',
      });
      return;
    }

    const { code, codeVerifier, redirectUri } = await readJsonBody<ExchangePayload>(req);
    if (!code || !codeVerifier || !redirectUri) {
      res.status(400).json({
        error: 'invalid_request',
        detail: 'code, codeVerifier, redirectUri 값이 필요합니다.',
      });
      return;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      res.status(401).json({
        error: tokenData.error ?? 'token_exchange_failed',
        detail: tokenData.error_description ?? `Google 토큰 교환 실패 (HTTP ${tokenRes.status})`,
      });
      return;
    }

    const verification = await verifyAllowedUser(tokenData.access_token, allowedEmail);
    if (!verification.ok) {
      res.status(403).json({
        error: 'unauthorized_email',
        detail: `허용된 개인 계정이 아닙니다. (로그인 계정: ${verification.email || '알 수 없음'})`,
      });
      return;
    }

    const expiresInMs = Math.max((tokenData.expires_in ?? 3600) - 60, 60) * 1000;
    res.status(200).json({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? null,
      expiresAt: Date.now() + expiresInMs,
      email: verification.email,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: 'server_error', detail: message });
  }
}
