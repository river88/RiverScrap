import type { IncomingMessage, ServerResponse } from 'node:http';

export type VercelRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
};

export type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
  end: (chunk?: unknown) => void;
};

export function applyCors(req: VercelRequest, res: VercelResponse): boolean {
  const origin = req.headers.origin;
  if (
    origin &&
    (origin.startsWith('chrome-extension://') ||
      origin.startsWith('whale-extension://') ||
      origin.startsWith('http://localhost:') ||
      origin.endsWith('.vercel.app'))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export async function readJsonBody<T>(req: VercelRequest): Promise<T> {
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

export function getRequiredOAuthEnv(): {
  clientId: string;
  clientSecret: string;
  allowedEmail: string;
} {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();

  if (!clientId || !clientSecret || !allowedEmail) {
    throw new Error('Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or ALLOWED_EMAIL');
  }

  return { clientId, clientSecret, allowedEmail };
}

/**
 * 발급된 Access Token으로 Google UserInfo를 조회해 본인 이메일(ALLOWED_EMAIL)과 일치하는지 검증합니다.
 */
export async function verifyAllowedUser(
  accessToken: string,
  allowedEmail: string,
): Promise<{ ok: true; email: string } | { ok: false; email: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw new Error(`Failed to verify Google userinfo (${res.status})`);
  }

  const data = (await res.json()) as { email?: string; email_verified?: boolean };
  const email = (data.email ?? '').trim().toLowerCase();

  if (!email || !data.email_verified || email !== allowedEmail) {
    return { ok: false, email };
  }

  return { ok: true, email };
}
