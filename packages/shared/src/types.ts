export type SourceType = 'facebook' | 'news' | 'web' | 'image' | 'capture';

export interface ScrapImage {
  /** Google Drive images 폴더 내 파일명 (예: 20261217_103021_1.webp) */
  filename: string;
  /** Google Drive 파일 ID (Drive API 인증 기반 로딩에 사용) */
  driveFileId: string;
  /** 이미지 콘텐츠 SHA-256 해시 (본문 수정 시 contentHash 일관 재계산용) */
  hash?: string;
  width?: number;
  height?: number;
  mimeType?: string;
  sizeBytes?: number;
}

export interface ScrapFrontmatter {
  id: string;
  title: string;
  createdAt: string; // ISO 8601 (예: 2026-12-17T10:30:21+09:00)
  updatedAt: string;
  sourceUrl: string;
  normalizedUrl: string;
  sourceType: SourceType;
  author?: string;
  tags: string[];
  favorite: boolean;
  /** 열람 횟수 (자주 읽어본 문서 분류용) */
  viewCount?: number;
  /** 외부 내보내기/공유 횟수 (공유한 문서 분류용) */
  shareCount?: number;
  lastViewedAt?: string;
  lastSharedAt?: string;
  urlHash: string;
  contentHash: string;
  images: ScrapImage[];
}

export interface ScrapItem extends ScrapFrontmatter {
  /** Google Drive .md 파일 ID (저장 후 부여됨) */
  driveFileId?: string;
  /** Google Drive 파일 수정 시각 (증분 동기화용) */
  driveModifiedTime?: string;
  /** 스크랩된 본문 텍스트 */
  content: string;
  /** 사용자가 추가한 개인 메모 */
  memo: string;
}

export interface DuplicateHit {
  driveFileId: string;
  scrapId: string;
  name: string;
  modifiedTime?: string;
  matchType: 'exact' | 'url';
}

export interface DuplicateCheckResult {
  /** 본문/이미지 해시까지 완전히 동일한 항목 */
  exactMatch: DuplicateHit | null;
  /** 같은 정규화 URL에서 스크랩된 기존 항목들 */
  urlMatches: DuplicateHit[];
}

export interface TagTreeNode {
  /** 현재 계층 이름 (예: "개발/AI" -> "AI") */
  name: string;
  /** 전체 태그 경로 (예: "개발/AI") */
  fullPath: string;
  /** 정확히 이 태그가 달린 스크랩 수 */
  directCount: number;
  /** 하위 태그를 포함한 전체 고유 스크랩 수 */
  totalCount: number;
  children: TagTreeNode[];
}

export interface DriveFileSummary {
  id: string;
  name: string;
  modifiedTime: string;
  appProperties?: Record<string, string>;
}
