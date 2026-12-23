import YAML from 'yaml';
import type { ScrapFrontmatter, ScrapImage, ScrapItem, SourceType } from './types';
import { normalizeTagList } from './tags';

const MEMO_MARKER = '<!-- riverscrap:memo -->';
const IMAGES_MARKER = '<!-- riverscrap:images -->';

const VALID_SOURCE_TYPES = new Set<SourceType>(['facebook', 'news', 'web', 'image', 'capture']);

/**
 * 사용자 본문/메모 안에 RiverScrap 예약 마커가 들어있어도 섹션이 잘리지 않도록 가역 이스케이프합니다.
 */
function escapeReservedMarkers(text: string): string {
  return text.replace(
    /<!--\s*((?:escaped:)*riverscrap:(?:memo|images))\s*-->/g,
    '<!-- escaped:$1 -->',
  );
}

function unescapeReservedMarkers(text: string): string {
  return text.replace(
    /<!--\s*escaped:((?:escaped:)*riverscrap:(?:memo|images))\s*-->/g,
    '<!-- $1 -->',
  );
}

/**
 * ScrapItem을 Google Drive에 저장할 사람이 읽기 쉬운 Markdown(.md) 문자열로 직렬화합니다.
 */
export function serializeScrapMarkdown(scrap: ScrapItem): string {
  const frontmatter: ScrapFrontmatter = {
    id: scrap.id,
    title: scrap.title,
    createdAt: scrap.createdAt,
    updatedAt: scrap.updatedAt,
    sourceUrl: scrap.sourceUrl,
    normalizedUrl: scrap.normalizedUrl,
    sourceType: scrap.sourceType,
    ...(scrap.author ? { author: scrap.author } : {}),
    tags: normalizeTagList(scrap.tags),
    favorite: Boolean(scrap.favorite),
    ...(scrap.viewCount && scrap.viewCount > 0 ? { viewCount: scrap.viewCount } : {}),
    ...(scrap.shareCount && scrap.shareCount > 0 ? { shareCount: scrap.shareCount } : {}),
    ...(scrap.lastViewedAt ? { lastViewedAt: scrap.lastViewedAt } : {}),
    ...(scrap.lastSharedAt ? { lastSharedAt: scrap.lastSharedAt } : {}),
    urlHash: scrap.urlHash,
    contentHash: scrap.contentHash,
    images: scrap.images.map((img) => ({
      filename: img.filename,
      driveFileId: img.driveFileId,
      ...(img.hash ? { hash: img.hash } : {}),
      ...(img.width !== undefined ? { width: img.width } : {}),
      ...(img.height !== undefined ? { height: img.height } : {}),
      ...(img.mimeType ? { mimeType: img.mimeType } : {}),
      ...(img.sizeBytes !== undefined ? { sizeBytes: img.sizeBytes } : {}),
    })),
  };

  const yamlText = YAML.stringify(frontmatter, { lineWidth: 0 }).trimEnd();
  const sections: string[] = [`---\n${yamlText}\n---`];

  const body = scrap.content.trim();
  if (body) {
    sections.push(escapeReservedMarkers(body));
  }

  const memo = scrap.memo.trim();
  if (memo) {
    sections.push(`${MEMO_MARKER}\n## 메모\n\n${escapeReservedMarkers(memo)}`);
  }

  if (scrap.images.length > 0) {
    const imageLines = scrap.images.map(
      (img, idx) => `![image ${idx + 1}](./images/${encodeURI(img.filename)})`,
    );
    sections.push(`${IMAGES_MARKER}\n## 이미지\n\n${imageLines.join('\n\n')}`);
  }

  return `${sections.join('\n\n')}\n`;
}

/**
 * Google Drive에서 읽어온 Markdown(.md) 문자열을 ScrapItem 객체로 파싱합니다.
 */
export function parseScrapMarkdown(
  markdown: string,
  meta?: { driveFileId?: string; driveModifiedTime?: string },
): ScrapItem {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  if (!fmMatch) {
    throw new Error('Invalid RiverScrap markdown: missing YAML frontmatter');
  }

  const rawYaml = fmMatch[1];
  const rest = fmMatch[2].trim();

  const parsed = (YAML.parse(rawYaml) ?? {}) as Partial<ScrapFrontmatter>;
  const resolvedId = String(parsed.id ?? '').trim() || meta?.driveFileId?.trim() || '';
  if (!resolvedId) {
    throw new Error('Invalid RiverScrap markdown: missing scrap id');
  }

  const sourceType: SourceType =
    parsed.sourceType && VALID_SOURCE_TYPES.has(parsed.sourceType) ? parsed.sourceType : 'web';

  const images: ScrapImage[] = Array.isArray(parsed.images)
    ? parsed.images
        .filter((img): img is ScrapImage => Boolean(img && img.filename && img.driveFileId))
        .map((img) => ({
          filename: String(img.filename),
          driveFileId: String(img.driveFileId),
          ...(typeof img.hash === 'string' && img.hash ? { hash: img.hash } : {}),
          ...(typeof img.width === 'number' ? { width: img.width } : {}),
          ...(typeof img.height === 'number' ? { height: img.height } : {}),
          ...(typeof img.mimeType === 'string' ? { mimeType: img.mimeType } : {}),
          ...(typeof img.sizeBytes === 'number' ? { sizeBytes: img.sizeBytes } : {}),
        }))
    : [];

  // 이미지 섹션 마커 이후는 Drive 직접 열람용 표시 영역이므로 파싱 시 제외
  const imagesIdx = rest.lastIndexOf(IMAGES_MARKER);
  const beforeImages = (imagesIdx >= 0 ? rest.slice(0, imagesIdx) : rest).trim();

  // 메모 섹션 마커 기준으로 본문과 개인 메모를 정확히 분리
  let content = beforeImages;
  let memo = '';

  const memoIdx = beforeImages.lastIndexOf(MEMO_MARKER);
  if (memoIdx >= 0) {
    content = beforeImages.slice(0, memoIdx).trim();
    const rawMemoSection = beforeImages.slice(memoIdx + MEMO_MARKER.length).trim();
    memo = rawMemoSection.replace(/^##\s*메모\s*\n+/, '').trim();
  }

  return {
    id: resolvedId,
    title: String(parsed.title ?? ''),
    createdAt: String(parsed.createdAt ?? ''),
    updatedAt: String(parsed.updatedAt ?? parsed.createdAt ?? ''),
    sourceUrl: String(parsed.sourceUrl ?? ''),
    normalizedUrl: String(parsed.normalizedUrl ?? parsed.sourceUrl ?? ''),
    sourceType,
    ...(parsed.author ? { author: String(parsed.author) } : {}),
    tags: Array.isArray(parsed.tags) ? normalizeTagList(parsed.tags.map(String)) : [],
    favorite: Boolean(parsed.favorite),
    ...(typeof parsed.viewCount === 'number' && parsed.viewCount > 0
      ? { viewCount: parsed.viewCount }
      : {}),
    ...(typeof parsed.shareCount === 'number' && parsed.shareCount > 0
      ? { shareCount: parsed.shareCount }
      : {}),
    ...(typeof parsed.lastViewedAt === 'string' && parsed.lastViewedAt
      ? { lastViewedAt: parsed.lastViewedAt }
      : {}),
    ...(typeof parsed.lastSharedAt === 'string' && parsed.lastSharedAt
      ? { lastSharedAt: parsed.lastSharedAt }
      : {}),
    urlHash: String(parsed.urlHash ?? ''),
    contentHash: String(parsed.contentHash ?? ''),
    images,
    content: unescapeReservedMarkers(content),
    memo: unescapeReservedMarkers(memo),
    ...(meta?.driveFileId ? { driveFileId: meta.driveFileId } : {}),
    ...(meta?.driveModifiedTime ? { driveModifiedTime: meta.driveModifiedTime } : {}),
  };
}
