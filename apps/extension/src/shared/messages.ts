import type { DuplicateCheckResult, SourceType } from '@riverscrap/shared';

export interface ScrapDraftImage {
  /** 원본 이미지 URL 또는 캡처된 data:image/... URL */
  src: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface ScrapDraft {
  title: string;
  content: string;
  sourceUrl: string;
  sourceType: SourceType;
  author?: string;
  images: ScrapDraftImage[];
  tags?: string[];
  memo?: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  email: string;
}

export interface ExtensionSettings {
  appUrl: string;
  showSelectionButton: boolean;
  /** 팝오버/팝업에 항상 최우선으로 표시되는 고정 즐겨찾기 태그 */
  pinnedTags: string[];
}

export interface RecentScrapSummary {
  id: string;
  title: string;
  sourceType: SourceType;
  createdAt: string;
  tags: string[];
  imageCount: number;
  savedTo: 'drive' | 'local';
}

export type ExtensionMessage =
  | { type: 'START_PICKER' }
  | { type: 'START_CAPTURE' }
  | { type: 'SCRAP_ARTICLE' }
  | { type: 'SCRAP_SELECTION'; selectionText?: string }
  | { type: 'SCRAP_IMAGE'; imageUrl: string }
  | { type: 'CAPTURE_VISIBLE_TAB' }
  | { type: 'CHECK_DUPLICATES'; sourceUrl: string; content: string }
  | { type: 'SAVE_SCRAP'; draft: ScrapDraft }
  | { type: 'GET_STATE' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'SAVE_AUTH_TOKENS'; session: AuthSession }
  | { type: 'LOGOUT' }
  | { type: 'OPEN_LOGIN' }
  | { type: 'OPEN_VIEWER' };

export interface SaveScrapResponse {
  ok: boolean;
  savedTo?: 'drive' | 'local';
  scrapId?: string;
  error?: string;
}

export interface CheckDuplicatesResponse {
  ok: boolean;
  result?: DuplicateCheckResult;
}
