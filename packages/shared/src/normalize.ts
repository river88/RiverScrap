import type { SourceType } from './types';

/**
 * 웹/SNS 추적용 쿼리 파라미터 목록.
 * 동일 게시물이라도 유입 경로에 따라 붙는 파라미터를 제거해 중복 감지를 정확하게 합니다.
 */
const TRACKING_PARAM_PREFIXES = ['utm_', '__cft__', 'mc_', 'ga_', 'hsa_'];

const TRACKING_PARAM_NAMES = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'yclid',
  'msclkid',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'ref_url',
  '__tn__',
  'notif_id',
  'notif_t',
  'mibextid',
  'rdid',
  'share_url',
  'spm',
  'from',
]);

/**
 * URL에서 추적 파라미터와 해시(#fragment)를 제거하고 정규화합니다.
 * 유효하지 않은 URL 문자열은 공백만 정리해 그대로 반환합니다.
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);

    // 해시 프래그먼트 제거 (#comments 등)
    parsed.hash = '';

    // 추적용 쿼리 파라미터 제거
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_value, key) => {
      const lower = key.toLowerCase();
      if (
        TRACKING_PARAM_NAMES.has(lower) ||
        TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix))
      ) {
        keysToDelete.push(key);
      }
    });
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }

    // 남은 쿼리 파라미터를 알파벳 순 정렬해 순서 차이로 인한 불일치 방지
    const sortedEntries = Array.from(parsed.searchParams.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    parsed.search = '';
    for (const [k, v] of sortedEntries) {
      parsed.searchParams.append(k, v);
    }

    // 호스트 소문자화 및 루트가 아닌 경우 끝 슬래시 제거
    parsed.hostname = parsed.hostname.toLowerCase();
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }

    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Web Crypto API(SHA-256)로 문자열의 16진수 해시를 생성합니다.
 * Chrome, Naver Whale, iPhone Safari, Node.js(v20+) 모두에서 동일하게 동작합니다.
 */
export async function sha256Hex(input: string, length = 32): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return length > 0 ? hex.slice(0, length) : hex;
}

/**
 * 바이너리(이미지 등)의 SHA-256 해시를 생성합니다.
 */
export async function sha256BytesHex(buffer: ArrayBuffer, length = 32): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return length > 0 ? hex.slice(0, length) : hex;
}

/**
 * 정규화된 URL의 짧은 SHA-256 해시(32자)를 반환합니다.
 * Google Drive appProperties의 바이트 제한(key+value <= 124B)을 안전하게 지킵니다.
 */
export async function computeUrlHash(rawUrl: string): Promise<string> {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) return '';
  return sha256Hex(normalized, 32);
}

/**
 * 본문 텍스트(공백·줄바꿈 정규화)와 이미지 해시 목록을 조합해 콘텐츠 지문을 생성합니다.
 */
export async function computeContentHash(
  content: string,
  imageHashes: string[] = [],
): Promise<string> {
  const normalizedText = content.replace(/\s+/g, ' ').trim();
  const sortedImageHashes = [...imageHashes].filter(Boolean).sort();
  const payload = JSON.stringify({
    text: normalizedText,
    images: sortedImageHashes,
  });
  return sha256Hex(payload, 32);
}

/**
 * 현재 시각 기준 로컬 타임존 오프셋(+09:00 등)이 포함된 ISO 문자열과 파일명용 타임스탬프를 생성합니다.
 */
export function formatLocalIsoTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad(Math.floor(absMin / 60));
  const offM = pad(absMin % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offH}:${offM}`;
}

/**
 * 고유 스크랩 ID를 생성합니다 (예: 20261217_103021_a8f3).
 */
export function createScrapId(date = new Date()): string {
  const stamp = formatFileTimestamp(date);
  const randBytes = new Uint8Array(2);
  crypto.getRandomValues(randBytes);
  const suffix = Array.from(randBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${stamp}_${suffix}`;
}

export function formatFileTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

/**
 * ISO 날짜 문자열에서 Google Drive 월별 폴더명(YYYY-MM)을 추출합니다.
 */
export function extractYearMonth(isoDate: string): string {
  const match = isoDate.match(/^(\d{4}-\d{2})/);
  if (match) return match[1];
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Google Drive에서 직접 열어도 깔끔하게 보이도록 파일명을 안전하게 생성합니다.
 * 예: 20261217_103021_facebook_AI트렌드정리.md
 */
export function buildScrapFilename(
  scrapId: string,
  sourceType: SourceType,
  title: string,
): string {
  const safeTitle = title
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

  const base = safeTitle ? `${scrapId}_${sourceType}_${safeTitle}` : `${scrapId}_${sourceType}`;
  return `${base}.md`;
}
