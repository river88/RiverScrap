import { useEffect, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Inbox,
  LogOut,
  RotateCcw,
  Settings2,
  Star,
  Tag,
  X,
} from 'lucide-react';
import type { SourceType, TagTreeNode } from '@riverscrap/shared';

export type SpecialFolder = 'all' | 'favorites' | 'untagged';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  isDemo: boolean;
  userEmail: string;
  totalCount: number;
  favoriteCount: number;
  untaggedCount: number;
  tagTree: TagTreeNode[];
  selectedFolder: SpecialFolder;
  selectedTag: string | null;
  selectedSource: SourceType | 'all';
  onSelectFolder: (folder: SpecialFolder) => void;
  onSelectTag: (tagPath: string) => void;
  onSelectSource: (source: SourceType | 'all') => void;
  onOpenTagManager: () => void;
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
  tagTree,
  selectedFolder,
  selectedTag,
  selectedSource,
  onSelectFolder,
  onSelectTag,
  onSelectSource,
  onOpenTagManager,
  onResetDemo,
  onLogout,
}: SidebarProps) {
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set(['개발', '투자', '생활']));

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

  const renderTagNode = (node: TagTreeNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedPaths.has(node.fullPath);
    const isSelected = selectedTag === node.fullPath;

    return (
      <div key={node.fullPath}>
        <div
          className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm cursor-pointer transition-colors ${
            isSelected
              ? 'bg-sky-500/20 text-sky-300 font-medium'
              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => {
            onSelectTag(node.fullPath);
            onClose();
          }}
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

          {isSelected || (hasChildren && isExpanded) ? (
            <FolderOpen className="w-4 h-4 shrink-0 text-sky-400" />
          ) : (
            <Folder className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-sky-400" />
          )}

          <span className="truncate flex-1">{node.name}</span>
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
          <div>
            <h1 className="text-base font-bold text-white leading-tight">RiverScrap</h1>
            <p className="text-[11px] text-slate-400 truncate max-w-[160px]">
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
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* 기본 폴더 */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              onSelectFolder('all');
              onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              !selectedTag && selectedFolder === 'all'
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
            onClick={() => {
              onSelectFolder('favorites');
              onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              !selectedTag && selectedFolder === 'favorites'
                ? 'bg-amber-500/20 text-amber-300 font-medium'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Star className="w-4 h-4 text-amber-400" />
            <span className="flex-1 text-left">즐겨찾기</span>
            <span className="text-xs text-slate-500 tabular-nums">{favoriteCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectFolder('untagged');
              onClose();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors ${
              !selectedTag && selectedFolder === 'untagged'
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
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-rose-300 hover:bg-slate-800/80 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          {isDemo ? '로그인 화면으로 이동' : '로그아웃'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* 데스크톱 고정 사이드바 */}
      <aside className="hidden lg:block shrink-0 h-dvh sticky top-0">{content}</aside>

      {/* 모바일 드로어 사이드바 */}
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
