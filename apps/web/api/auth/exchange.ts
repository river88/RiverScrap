import {
  applyCors,
  getRequiredOAuthEnv,
  readJsonBody,
  verifyAllowedUser,
  type VercelRequest,
  type VercelResponse,
} from './_helpers';

interface ExchangePayload {
  code?: string;
  codeVerifier?: string;
  redirectUri?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { clientId, clientSecret, allowedEmail } = getRequiredOAuthEnv();
    const { code, codeVerifier, redirectUri } = await readJsonBody<ExchangePayload>(req);

    if (!code || !codeVerifier || !redirectUri) {
      res.status(400).json({ error: 'code, codeVerifier, redirectUri are required' });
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

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      res.status(401).json({
        error: tokenData.error ?? 'token_exchange_failed',
        detail: tokenData.error_description,
      });
      return;
    }

    const verification = await verifyAllowedUser(tokenData.access_token, allowedEmail);
    if (!verification.ok) {
      res.status(403).json({
        error: 'unauthorized_email',
        detail: '허용된 개인 계정이 아닙니다.',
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
