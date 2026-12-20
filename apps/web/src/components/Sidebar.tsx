import { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Folder,
  FolderOpen,
  Inbox,
  LogOut,
  Plus,
  RotateCcw,
  Settings,
  Settings2,
  Share2,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  APP_UPDATED_AT,
  APP_VERSION,
  OLD_DOC_BUCKETS,
  type EngagementFilter,
  type OldDocBucket,
  type SourceType,
  type TagTreeNode,
} from '@riverscrap/shared';

export type SidebarSelection =
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'untagged' }
  | { type: 'engagement'; filter: EngagementFilter }
  | { type: 'old'; bucket: OldDocBucket | 'all' }
  | { type: 'tag'; tagPath: string }
  | { type: 'trash' };

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isDemo: boolean;
  userEmail: string;
  totalCount: number;
  favoriteCount: number;
  untaggedCount: number;
  engagementCounts: { all: number; frequent: number; shared: number };
  oldDocStats: { total: number; counts: Record<OldDocBucket, number> };
  trashCount: number | null;
  tagTree: TagTreeNode[];
  selection: SidebarSelection;
  extraTags: string[];
  selectedSource: SourceType | 'all';
  onSelect: (selection: SidebarSelection) => void;
  onToggleExtraTag: (tagPath: string) => void;
  onSelectSource: (source: SourceType | 'all') => void;
  onOpenTagManager: () => void;
  onOpenSettings: () => void;
  onResetDemo?: () => void;
  onLogout: () => void;
}

const SOURCE_OPTIONS: Array<{ value: SourceType | 'all'; label: string }> = [
  { value: 'all', label: '전체 출처' },
  { value: 'facebook', label: '페이스북' },
  { value: 'news', label: '뉴스' },
  { value: 'web', label: '일반 웹' },
  { value: 'capture', label: '영역 캡처' },
  { value: 'image', label: '이미지' },
];

export function Sidebar({
  isOpen,
  onClose,
  isDemo,
  userEmail,
  totalCount,
  favoriteCount,
  untaggedCount,
  engagementCounts,
  oldDocStats,
  trashCount,
  tagTree,
  selection,
  extraTags,
  selectedSource,
  onSelect,
  onToggleExtraTag,
  onSelectSource,
  onOpenTagManager,
  onOpenSettings,
  onResetDemo,
  onLogout,
}: SidebarProps) {
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set(['개발', '투자', '생활']));
  const [engagementExpanded, setEngagementExpanded] = useState(true);
  const [oldDocsExpanded, setOldDocsExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const toggleExpand = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleSelect = (next: SidebarSelection) => {
    onSelect(next);
    onClose();
  };

  const renderTagNode = (node: TagTreeNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedPaths.has(node.fullPath);
    const isSelected = selection.type === 'tag' && selection.tagPath === node.fullPath;
    const isExtraActive = extraTags.includes(node.fullPath);

    return (
      <div key={node.fullPath}>
        <div
          className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm cursor-pointer transition-colors ${
            isSelected || isExtraActive
              ? 'bg-sky-500/20 text-sky-300 font-medium'
              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => handleSelect({ type: 'tag', tagPath: node.fullPath })}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(node.fullPath);
              }}
              className="p-0.5 text-slate-400 hover:text-white rounded"
              aria-label="하위 태그 펼치기"
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <span className="w-4.5" />
          )}

          {isSelected || isExtraActive || (hasChildren && isExpanded) ? (
            <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
          ) : (
            <Folder className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-sky-400" />
          )}

          <span className="truncate flex-1">{node.name}</span>
          {!isSelected && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleExtraTag(node.fullPath);
              }}
              className={`p-0.5 rounded transition-opacity ${
                isExtraActive
                  ? 'opacity-100 bg-sky-500 text-white'
                  : 'opacity-0 group-hover:opacity-100 text-slate-400 hover:text-sky-300 hover:bg-slate-700/80'
              }`}
              title="AND 교집합 필터에 추가/제거"
              aria-label={`${node.fullPath} 교집합 필터 토글`}
            >
              <Plus className="w-3 h-3" />
            </button>
          )}
          <span className="text-xs text-slate-500 tabular-nums">{node.totalCount}</span>
        </div>

        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderTagNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const content = (
    <div className="flex flex-col h-full bg-slate-900 border-r border-slate-800 w-72 max-w-[85vw]">
      {/* 헤더 */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-slate-800 pt-safe">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center shadow-sm">
            <Bookmark className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-base font-bold text-white leading-tight">RiverScrap</h1>
              <span
                className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[10px] font-semibold text-sky-300 tabular-nums"
                title={`업데이트: ${APP_UPDATED_AT}`}
              >
                v{APP_VERSION}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 tabular-nums mt-0.5">
              {APP_UPDATED_AT}
            </p>
            <p className="text-[11px] text-slate-400 truncate max-w-[165px]">
              {isDemo ? '로컬 데모 모드' : userEmail}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
          aria-label="메뉴 닫기"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 본문 스크롤 */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {/* 기본 & 스마트 분류 */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handleSelect({ type: 'all' })}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selection.type === 'all'
                ? 'bg-sky-500/20 text-sky-300 font-medium'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Bookmark className="w-4 h-4 text-sky-400" />
            <span className="flex-1 text-left">전체 스크랩</span>
            <span className="text-xs text-slate-500 tabular-nums">{totalCount}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect({ type: 'favorites' })}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selection.type === 'favorites'
                ? 'bg-amber-500/20 text-amber-300 font-medium'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Star className="w-4 h-4 text-amber-400" />
            <span className="flex-1 text-left">즐겨찾기</span>
            <span className="text-xs text-slate-500 tabular-nums">{favoriteCount}</span>
          </button>

          {/* 자주 찾는 문서 (폴더형 계층 구조) */}
          <div>
            <div
              onClick={() => handleSelect({ type: 'engagement', filter: 'all' })}
              className={`group flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm cursor-pointer transition-colors ${
                selection.type === 'engagement' && selection.filter === 'all'
                  ? 'bg-orange-500/20 text-orange-300 font-medium'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setEngagementExpanded((v) => !v);
                }}
                className="p-0.5 text-slate-400 hover:text-white rounded"
                aria-label="자주 찾는 문서 하위 펼치기"
              >
                {engagementExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
              <Flame className="w-4 h-4 shrink-0 text-orange-400" />
              <span className="flex-1 truncate">자주 찾는 문서</span>
              <span className="text-xs text-slate-500 tabular-nums">{engagementCounts.all}</span>
            </div>

            {engagementExpanded && (
              <div className="mt-0.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => handleSelect({ type: 'engagement', filter: 'frequent' })}
                  className={`w-full flex items-center gap-2 pl-8 pr-2 py-1.5 rounded-lg text-xs transition-colors ${
                    selection.type === 'engagement' && selection.filter === 'frequent'
                      ? 'bg-orange-500/20 text-orange-300 font-medium'
                      : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="flex-1 text-left">자주 읽어본 문서</span>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {engagementCounts.frequent}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelect({ type: 'engagement', filter: 'shared' })}
                  className={`w-full flex items-center gap-2 pl-8 pr-2 py-1.5 rounded-lg text-xs transition-colors ${
                    selection.type === 'engagement' && selection.filter === 'shared'
                      ? 'bg-orange-500/20 text-orange-300 font-medium'
                      : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="flex-1 text-left">공유한 문서</span>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {engagementCounts.shared}
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSelect({ type: 'untagged' })}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selection.type === 'untagged'
                ? 'bg-slate-700 text-white font-medium'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Inbox className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-left">미분류 (태그 없음)</span>
            <span className="text-xs text-slate-500 tabular-nums">{untaggedCount}</span>
          </button>
        </div>

        {/* 폴더형 태그 트리 */}
        <div>
          <div className="flex items-center justify-between px-2 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              태그 폴더
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenTagManager();
                onClose();
              }}
              className="text-xs text-slate-400 hover:text-sky-400 flex items-center gap-1 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
              관리
            </button>
          </div>

          {tagTree.length === 0 ? (
            <p className="px-3 py-2 text-xs text-slate-500">아직 등록된 태그가 없습니다.</p>
          ) : (
            <div className="space-y-0.5">{tagTree.map((node) => renderTagNode(node))}</div>
          )}
        </div>

        {/* 출처 필터 */}
        <div>
          <div className="px-2 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              출처 필터
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 px-2">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onSelectSource(opt.value);
                  onClose();
                }}
                className={`px-2.5 py-1 rounded-full text-xs transition-colors ${
                  selectedSource === opt.value
                    ? 'bg-sky-500 text-white font-medium'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 오래전 문서 (제일 아래 회고 아카이브) */}
        <div className="pt-2 border-t border-slate-800/80">
          <div
            onClick={() => handleSelect({ type: 'old', bucket: 'all' })}
            className={`group flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm cursor-pointer transition-colors ${
              selection.type === 'old' && selection.bucket === 'all'
                ? 'bg-violet-500/20 text-violet-300 font-medium'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOldDocsExpanded((v) => !v);
              }}
              className="p-0.5 text-slate-400 hover:text-white rounded"
              aria-label="오래전 문서 하위 펼치기"
            >
              {oldDocsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            <Clock className="w-4 h-4 shrink-0 text-violet-400" />
            <span className="flex-1 truncate">오래전 문서</span>
            <span className="text-xs text-slate-500 tabular-nums">{oldDocStats.total}</span>
          </div>

          {oldDocsExpanded && (
            <div className="mt-0.5 space-y-0.5">
              {OLD_DOC_BUCKETS.map((bucket) => {
                const isSelected = selection.type === 'old' && selection.bucket === bucket.key;
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    onClick={() => handleSelect({ type: 'old', bucket: bucket.key })}
                    className={`w-full flex items-center gap-2 pl-8 pr-2 py-1.5 rounded-lg text-xs transition-colors ${
                      isSelected
                        ? 'bg-violet-500/20 text-violet-300 font-medium'
                        : 'text-slate-400 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    {isSelected ? (
                      <FolderOpen className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <span className="flex-1 text-left">
                      {bucket.label}{' '}
                      <span className="text-[10px] text-slate-500">({bucket.description})</span>
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {oldDocStats.counts[bucket.key]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 휴지통 */}
          <button
            type="button"
            onClick={() => handleSelect({ type: 'trash' })}
            className={`mt-1 w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              selection.type === 'trash'
                ? 'bg-rose-500/20 text-rose-300 font-medium'
                : 'text-slate-400 hover:bg-slate-800 hover:text-rose-200'
            }`}
          >
            <Trash2 className="w-4 h-4 text-rose-400/80" />
            <span className="flex-1 text-left">휴지통</span>
            {trashCount !== null && trashCount > 0 && (
              <span className="text-xs text-rose-300/80 tabular-nums">{trashCount}</span>
            )}
          </button>
        </div>
      </div>

      {/* 하단 액션 */}
      <div className="p-3 border-t border-slate-800 space-y-1.5 pb-safe">
        {isDemo && onResetDemo && (
          <button
            type="button"
            onClick={onResetDemo}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            데모 샘플 데이터 초기화
          </button>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            설정
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800/80 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isDemo ? '로그인' : '로그아웃'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-dvh sticky top-0">{content}</aside>

      {isOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
