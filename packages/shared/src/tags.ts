import type { ScrapItem, TagTreeNode } from './types';

/**
 * 단일 태그 문자열을 정규화합니다.
 * 예: " #개발 / AI//트렌드 " -> "개발/AI/트렌드"
 */
export function normalizeTag(raw: string): string {
  const segments = raw
    .split('/')
    .map((seg) => seg.trim().replace(/^#+/, '').trim())
    .filter(Boolean);
  return segments.join('/');
}

/**
 * 태그 배열을 정규화하고 중복을 제거합니다(순서 유지).
 */
export function normalizeTagList(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      result.push(tag);
    }
  }
  return result;
}

/**
 * 스크랩이 선택된 태그(또는 그 하위 태그)에 속하는지 판별합니다.
 * 예: selectedTag="개발" -> "개발", "개발/AI" 모두 일치 ("개발자"는 불일치)
 */
export function matchesTagFilter(scrapTags: string[], selectedTag: string): boolean {
  const target = normalizeTag(selectedTag);
  if (!target) return true;
  const prefix = `${target}/`;
  return scrapTags.some((raw) => {
    const tag = normalizeTag(raw);
    return tag === target || tag.startsWith(prefix);
  });
}

/**
 * 여러 스크랩의 다중/계층형 태그를 폴더형 트리 구조로 집계합니다.
 * 하나의 스크랩이 같은 상위 폴더 아래 여러 하위 태그를 가져도 상위 폴더 totalCount는 1로 집계됩니다.
 */
export function buildTagTree(scraps: ScrapItem[]): TagTreeNode[] {
  interface InternalNode {
    name: string;
    fullPath: string;
    directIds: Set<string>;
    allIds: Set<string>;
    children: Map<string, InternalNode>;
  }

  const roots = new Map<string, InternalNode>();

  for (const scrap of scraps) {
    const uniqueTags = normalizeTagList(scrap.tags);
    for (const tag of uniqueTags) {
      const segments = tag.split('/');
      let currentMap = roots;
      let pathSoFar = '';

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        pathSoFar = pathSoFar ? `${pathSoFar}/${seg}` : seg;

        let node = currentMap.get(seg);
        if (!node) {
          node = {
            name: seg,
            fullPath: pathSoFar,
            directIds: new Set(),
            allIds: new Set(),
            children: new Map(),
          };
          currentMap.set(seg, node);
        }

        node.allIds.add(scrap.id);
        if (i === segments.length - 1) {
          node.directIds.add(scrap.id);
        }

        currentMap = node.children;
      }
    }
  }

  const toPublicTree = (map: Map<string, InternalNode>): TagTreeNode[] =>
    Array.from(map.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
      .map((node) => ({
        name: node.name,
        fullPath: node.fullPath,
        directCount: node.directIds.size,
        totalCount: node.allIds.size,
        children: toPublicTree(node.children),
      }));

  return toPublicTree(roots);
}

/**
 * 스크랩의 태그 목록에서 oldTag(및 하위 태그)를 newTag로 변경합니다.
 * 변경 사항이 있었는지 여부(changed)도 함께 반환해 수정된 파일만 Drive에 저장할 수 있게 합니다.
 */
export function renameTagInList(
  tags: string[],
  oldTag: string,
  newTag: string,
): { tags: string[]; changed: boolean } {
  const from = normalizeTag(oldTag);
  const to = normalizeTag(newTag);
  // 자기 자신 또는 자신의 하위 경로(예: 개발 -> 개발/AI)로 이동/병합하면 경로가 무한 중첩되므로 차단
  if (!from || !to || from === to || to.startsWith(`${from}/`)) {
    return { tags: normalizeTagList(tags), changed: false };
  }

  const fromPrefix = `${from}/`;
  let changed = false;

  const mapped = normalizeTagList(tags).map((tag) => {
    if (tag === from) {
      changed = true;
      return to;
    }
    if (tag.startsWith(fromPrefix)) {
      changed = true;
      return `${to}/${tag.slice(fromPrefix.length)}`;
    }
    return tag;
  });

  const deduped = normalizeTagList(mapped);
  return { tags: deduped, changed };
}

/**
 * sourceTag를 targetTag로 병합합니다 (renameTagInList와 동일하되 의도를 명확히 표현).
 */
export function mergeTagsInList(
  tags: string[],
  sourceTag: string,
  targetTag: string,
): { tags: string[]; changed: boolean } {
  return renameTagInList(tags, sourceTag, targetTag);
}

/**
 * 태그 목록에서 targetTag를 제거합니다. includeChildren=true면 하위 태그도 함께 제거합니다.
 */
export function deleteTagInList(
  tags: string[],
  targetTag: string,
  includeChildren = false,
): { tags: string[]; changed: boolean } {
  const target = normalizeTag(targetTag);
  if (!target) {
    return { tags: normalizeTagList(tags), changed: false };
  }

  const prefix = `${target}/`;
  const normalized = normalizeTagList(tags);
  const filtered = normalized.filter((tag) => {
    if (tag === target) return false;
    if (includeChildren && tag.startsWith(prefix)) return false;
    return true;
  });

  return {
    tags: filtered,
    changed: filtered.length !== normalized.length,
  };
}
