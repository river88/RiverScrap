import type { IncomingMessage, ServerResponse } from 'node:http';

type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
};

export default function handler(_req: IncomingMessage, res: VercelResponse) {
  res.status(200).json({
    ok: true,
    service: 'RiverScrap API',
    timestamp: new Date().toISOString(),
    env: {
      googleClientId: Boolean(process.env.GOOGLE_CLIENT_ID),
      googleClientSecret: Boolean(process.env.GOOGLE_CLIENT_SECRET),
      allowedEmail: Boolean(process.env.ALLOWED_EMAIL),
    },
  });
}
