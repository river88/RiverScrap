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

interface ShareGChatPayload {
  webhookUrl?: string;
  title?: string;
  content?: string;
  memo?: string;
  sourceUrl?: string;
  author?: string;
  createdAt?: string;
  tags?: string[];
  imageCount?: number;
}

const GCHAT_WEBHOOK_PATH_REGEX = /^\/v1\/spaces\/[A-Za-z0-9_-]+\/messages$/;
const PREVIEW_CHAR_LIMIT = 240;
const COLLAPSE_THRESHOLD_CHARS = 300;
const COLLAPSE_THRESHOLD_LINES = 5;
const WIDGET_CHUNK_LIMIT = 3400;

/**
 * SSRF 방어: 단순 prefix 검사가 아니라 URL을 엄격히 파싱하여
 * 공식 Google Chat Incoming Webhook 엔드포인트만 허용합니다.
 */
function parseSafeGChatWebhook(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..')) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.hostname.toLowerCase() !== 'chat.googleapis.com') return null;
  if (parsed.port !== '') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.hash) return null;
  if (!GCHAT_WEBHOOK_PATH_REGEX.test(parsed.pathname)) return null;

  const key = parsed.searchParams.get('key')?.trim();
  const token = parsed.searchParams.get('token')?.trim();
  if (!key || !token) return null;

  return parsed.toString();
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

async function verifyBearerUser(req: VercelRequest): Promise<{ ok: boolean; detail?: string }> {
  const allowedEmail = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  if (!allowedEmail) {
    return { ok: false, detail: 'ALLOWED_EMAIL 환경 변수가 설정되지 않았습니다.' };
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, detail: 'Google 로그인 인증 토큰이 필요합니다.' };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
  });
  if (!res.ok) {
    return { ok: false, detail: '인증 토큰이 만료되었거나 유효하지 않습니다.' };
  }

  const data = (await res.json()) as { email?: string; email_verified?: boolean };
  const email = (data.email ?? '').trim().toLowerCase();
  if (!email || !data.email_verified || email !== allowedEmail) {
    return { ok: false, detail: '허용된 개인 계정이 아닙니다.' };
  }

  return { ok: true };
}

function escapeChatHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatParagraphHtml(text: string): string {
  return escapeChatHtml(text).replace(/\r\n|\r|\n/g, '<br>');
}

/**
 * 긴 텍스트를 Google Chat 단일 textParagraph 위젯 제한(4,000자)에 맞게 안전하게 분할합니다.
 */
function splitIntoChunks(text: string, maxLen = WIDGET_CHUNK_LIMIT): string[] {
  const chunks: string[] = [];
  let remaining = text.trim();

  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf('\n', maxLen);
    if (splitAt < maxLen * 0.5) {
      splitAt = remaining.lastIndexOf(' ', maxLen);
    }
    if (splitAt < maxLen * 0.5) {
      splitAt = maxLen;
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

/**
 * 긴 본문을 앞부분 요약(항상 표시)과 나머지 본문(더 보기/접기)으로 나눕니다.
 */
function splitPreviewAndRest(content: string): { preview: string; rest: string } {
  const trimmed = content.trim();
  const lines = trimmed.split(/\r?\n/);

  let previewEnd = Math.min(trimmed.length, PREVIEW_CHAR_LIMIT);
  if (lines.length > COLLAPSE_THRESHOLD_LINES) {
    const firstLines = lines.slice(0, 4).join('\n');
    previewEnd = Math.min(previewEnd, firstLines.length);
  }

  if (previewEnd < trimmed.length) {
    const nlIdx = trimmed.lastIndexOf('\n', previewEnd);
    const spIdx = trimmed.lastIndexOf(' ', previewEnd);
    const breakAt = Math.max(nlIdx, spIdx);
    if (breakAt > previewEnd * 0.6) {
      previewEnd = breakAt;
    }
  }

  const preview = trimmed.slice(0, previewEnd).trim();
  const rest = trimmed.slice(previewEnd).trim();
  return { preview, rest };
}

function buildCardsV2Payload(payload: ShareGChatPayload) {
  const title = (payload.title ?? 'RiverScrap 공유').trim().slice(0, 140);
  const content = (payload.content ?? '').trim();
  const memo = (payload.memo ?? '').trim();
  const sourceUrl = (payload.sourceUrl ?? '').trim();
  const imageCount = payload.imageCount ?? 0;

  const subtitleParts: string[] = [];
  if (payload.createdAt) subtitleParts.push(payload.createdAt.slice(0, 10));
  if (payload.author) subtitleParts.push(payload.author);
  if (Array.isArray(payload.tags) && payload.tags.length > 0) {
    subtitleParts.push(payload.tags.slice(0, 4).map((t) => `#${t}`).join(' '));
  }

  const lineCount = content ? content.split(/\r?\n/).length : 0;
  const shouldCollapse =
    content.length > COLLAPSE_THRESHOLD_CHARS || lineCount > COLLAPSE_THRESHOLD_LINES;

  const mainWidgets: Array<Record<string, unknown>> = [];

  if (content) {
    if (shouldCollapse) {
      const { preview, rest } = splitPreviewAndRest(content);
      // 1번 위젯: 접힌 상태에서도 항상 노출되는 앞부분 요약
      mainWidgets.push({
        textParagraph: {
          text: `${formatParagraphHtml(preview)}...`,
        },
      });
      // 2번 이후 위젯: Google Chat '더 보기 / 접기'로 펼쳐지는 나머지 본문
      for (const chunk of splitIntoChunks(rest)) {
        mainWidgets.push({
          textParagraph: {
            text: formatParagraphHtml(chunk),
          },
        });
      }
    } else {
      mainWidgets.push({
        textParagraph: {
          text: formatParagraphHtml(content),
        },
      });
    }
  } else {
    mainWidgets.push({
      textParagraph: {
        text: '<i>(본문 텍스트가 없는 스크랩입니다)</i>',
      },
    });
  }

  if (imageCount > 0) {
    mainWidgets.push({
      textParagraph: {
        text: `<i>🖼️ 첨부 이미지 ${imageCount}장 포함 (이미지는 웹 뷰어에서 PNG 복사 후 붙여넣기)</i>`,
      },
    });
  }

  const sections: Array<Record<string, unknown>> = [
    {
      collapsible: shouldCollapse,
      ...(shouldCollapse ? { uncollapsibleWidgetsCount: 1 } : {}),
      widgets: mainWidgets,
    },
  ];

  if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
    sections.push({
      widgets: [
        {
          buttonList: {
            buttons: [
              {
                text: '원문 링크 열기',
                onClick: {
                  openLink: {
                    url: sourceUrl,
                  },
                },
              },
            ],
          },
        },
      ],
    });
  }

  return {
    // 개인 메모가 포함된 경우 카드 위 최상단 메시지로 먼저 표시해 실제 게시물 카드와 시각적으로 구별
    ...(memo ? { text: memo } : {}),
    cardsV2: [
      {
        cardId: `riverscrap-${Date.now()}`,
        card: {
          header: {
            title,
            subtitle: subtitleParts.join(' · ') || 'RiverScrap',
          },
          sections,
        },
      },
    ],
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const auth = await verifyBearerUser(req);
    if (!auth.ok) {
      res.status(403).json({ error: 'unauthorized', detail: auth.detail });
      return;
    }

    const payload = await readJsonBody<ShareGChatPayload>(req);
    const safeWebhookUrl = parseSafeGChatWebhook(payload.webhookUrl ?? '');

    if (!safeWebhookUrl) {
      res.status(400).json({
        error: 'invalid_webhook',
        detail:
          '올바른 Google Chat Webhook URL(https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...)이 아닙니다.',
      });
      return;
    }

    const cardPayload = buildCardsV2Payload(payload);
    const chatRes = await fetch(safeWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(cardPayload),
      redirect: 'error',
    });

    if (!chatRes.ok) {
      const errText = await chatRes.text().catch(() => '');
      res.status(502).json({
        error: 'gchat_failed',
        detail: `Google Chat 전송 실패 (HTTP ${chatRes.status}): ${errText.slice(0, 160)}`,
      });
      return;
    }

    res.status(200).json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: 'server_error', detail: message });
  }
}
