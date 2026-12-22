import type { ScrapItem } from '@riverscrap/shared';
import { getValidAccessToken } from '../auth/oauth';
import type { ExportOptions } from './exporter';

export interface GChatWebhookConfig {
  id: string;
  name: string;
  url: string;
}

const GCHAT_STORAGE_KEY = 'riverscrap_gchat_webhooks_v1';
const GCHAT_PREFIX = 'https://chat.googleapis.com/v1/spaces/';

export function isValidGChatWebhookUrl(url: string): boolean {
  return url.trim().startsWith(GCHAT_PREFIX);
}

export function loadGChatWebhooks(): GChatWebhookConfig[] {
  try {
    const raw = localStorage.getItem(GCHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GChatWebhookConfig =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.url === 'string'),
    );
  } catch {
    return [];
  }
}

export function saveGChatWebhooks(list: GChatWebhookConfig[]): void {
  localStorage.setItem(GCHAT_STORAGE_KEY, JSON.stringify(list));
}

export async function sendScrapToGoogleChat(
  webhook: GChatWebhookConfig,
  scrap: ScrapItem,
  options: ExportOptions,
): Promise<void> {
  const accessToken = await getValidAccessToken();
  const res = await fetch('/api/share/gchat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      webhookUrl: webhook.url,
      title: scrap.title,
      content: scrap.content,
      memo: options.includeMemo ? scrap.memo : '',
      sourceUrl: options.includeSourceUrl ? scrap.sourceUrl : '',
      author: scrap.author,
      createdAt: scrap.createdAt,
      tags: scrap.tags,
      imageCount: scrap.images.length,
    }),
  });

  const raw = await res.text().catch(() => '');
  let data: { ok?: boolean; detail?: string; error?: string } = {};
  try {
    data = raw ? (JSON.parse(raw) as typeof data) : {};
  } catch {
    data = {};
  }

  if (!res.ok || !data.ok) {
    throw new Error(data.detail ?? data.error ?? `Google Chat 전송 실패 (HTTP ${res.status})`);
  }
}
