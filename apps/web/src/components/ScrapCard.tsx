import { Camera, Check, Eye, FileText, Globe, Image as ImageIcon, Newspaper, Share2, Star, StickyNote } from 'lucide-react';
import type { ScrapItem, SourceType } from '@riverscrap/shared';
import { DriveImage } from './DriveImage';

interface ScrapCardProps {
  scrap: ScrapItem;
  isDemo: boolean;
  viewMode: 'grid' | 'list';
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (scrap: ScrapItem) => void;
  onOpen: (scrap: ScrapItem) => void;
  onToggleFavorite: (scrap: ScrapItem) => void;
  onClickTag: (tag: string) => void;
  onOpenExport: (scrap: ScrapItem) => void;
}

const SOURCE_META: Record<SourceType, { label: string; color: string; icon: typeof Globe }> = {
  facebook: { label: '페이스북', color: 'text-blue-400 bg-blue-500/15', icon: Globe },
  news: { label: '뉴스', color: 'text-emerald-400 bg-emerald-500/15', icon: Newspaper },
  web: { label: '웹', color: 'text-sky-400 bg-sky-500/15', icon: FileText },
  capture: { label: '캡처', color: 'text-amber-400 bg-amber-500/15', icon: Camera },
  image: { label: '이미지', color: 'text-purple-400 bg-purple-500/15', icon: ImageIcon },
};

function formatTime(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

export function ScrapCard({
  scrap,
  isDemo,
  viewMode,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onOpen,
  onToggleFavorite,
  onClickTag,
  onOpenExport,
}: ScrapCardProps) {
  const source = SOURCE_META[scrap.sourceType] ?? SOURCE_META.web;
  const SourceIcon = source.icon;
  const firstImage = scrap.images[0];

  const handleCardClick = () => {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(scrap);
    } else {
      onOpen(scrap);
    }
  };

  if (viewMode === 'list') {
    return (
      <article
        onClick={handleCardClick}
        className={`group flex items-start gap-3.5 p-3.5 rounded-xl bg-slate-900/90 border cursor-pointer transition-all ${
          selected
            ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
            : 'border-slate-800 hover:border-sky-500/50'
        }`}
      >
        {selectionMode && (
          <div className="pt-1 shrink-0">
            <span
              className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                selected
                  ? 'bg-sky-500 border-sky-400 text-white'
                  : 'border-slate-600 bg-slate-950 text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
            </span>
          </div>
        )}
        {firstImage && (
          <div className="relative w-20 h-20 rounded-lg overflow-hidden shrink-0 bg-slate-800">
            <DriveImage
              driveFileId={firstImage.driveFileId}
              alt={scrap.title}
              isDemo={isDemo}
              className="w-full h-full object-cover"
            />
            {scrap.images.length > 1 && (
              <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-semibold bg-black/75 text-white rounded">
                +{scrap.images.length - 1}
              </span>
            )}
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${source.color}`}>
              <SourceIcon className="w-3 h-3" />
              {source.label}
            </span>
            {scrap.author && <span className="text-xs text-slate-400 truncate">{scrap.author}</span>}
            <span className="text-xs text-slate-500 ml-auto shrink-0">{formatTime(scrap.createdAt)}</span>
          </div>

          <h3 className="text-sm font-semibold text-white group-hover:text-sky-300 line-clamp-1 mb-1">
            {scrap.title || '(제목 없음)'}
          </h3>
          <p className="text-xs text-slate-400 line-clamp-2 mb-2">{scrap.content}</p>

          <div className="flex items-center gap-1.5 flex-wrap">
            {scrap.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClickTag(tag);
                }}
                className="px-2 py-0.5 rounded-md bg-slate-800 text-[11px] text-slate-300 hover:bg-sky-500/20 hover:text-sky-300"
              >
                #{tag}
              </button>
            ))}
            {scrap.memo && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-300/90 ml-1">
                <StickyNote className="w-3 h-3" /> 메모
              </span>
            )}
            {(scrap.viewCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 ml-1">
                <Eye className="w-3 h-3" /> {scrap.viewCount}
              </span>
            )}
            {(scrap.shareCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400/80 ml-1">
                <Share2 className="w-3 h-3" /> {scrap.shareCount}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(scrap);
            }}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-400"
            aria-label="즐겨찾기"
          >
            <Star className={`w-4 h-4 ${scrap.favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenExport(scrap);
            }}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-sky-400"
            aria-label="외부 내보내기"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={handleCardClick}
      className={`relative group flex flex-col rounded-2xl bg-slate-900/90 border overflow-hidden cursor-pointer transition-all shadow-sm hover:shadow-lg hover:shadow-sky-950/30 ${
        selected
          ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
          : 'border-slate-800 hover:border-sky-500/50'
      }`}
    >
      {selectionMode && (
        <span
          className={`absolute top-2.5 left-2.5 z-10 w-5 h-5 rounded-md border flex items-center justify-center transition-colors shadow ${
            selected
              ? 'bg-sky-500 border-sky-400 text-white'
              : 'border-slate-500 bg-slate-950/85 text-transparent'
          }`}
        >
          <Check className="w-3.5 h-3.5" />
        </span>
      )}
      {firstImage && (
        <div className="relative aspect-[16/9] w-full bg-slate-800 overflow-hidden">
          <DriveImage
            driveFileId={firstImage.driveFileId}
            alt={scrap.title}
            isDemo={isDemo}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
          {scrap.images.length > 1 && (
            <span className="absolute bottom-2 right-2 px-2 py-0.5 text-xs font-semibold bg-black/75 text-white rounded-full backdrop-blur-xs">
              +{scrap.images.length - 1}장
            </span>
          )}
        </div>
      )}

      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-center gap-2 mb-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${source.color}`}>
            <SourceIcon className="w-3 h-3" />
            {source.label}
          </span>
          {scrap.author && <span className="text-xs text-slate-400 truncate">{scrap.author}</span>}
          <span className="text-xs text-slate-500 ml-auto">{formatTime(scrap.createdAt)}</span>
        </div>

        <h3 className="text-sm font-semibold text-white group-hover:text-sky-300 line-clamp-2 mb-2 leading-snug">
          {scrap.title || '(제목 없음)'}
        </h3>

        <p className="text-xs text-slate-400 line-clamp-3 mb-3 leading-relaxed flex-1 whitespace-pre-line">
          {scrap.content}
        </p>

        {scrap.memo && (
          <div className="mb-3 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200 line-clamp-2 flex items-start gap-1.5">
            <StickyNote className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>{scrap.memo}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {scrap.tags.length === 0 ? (
              <span className="text-[11px] text-slate-500">미분류</span>
            ) : (
              scrap.tags.slice(0, 3).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClickTag(tag);
                  }}
                  className="px-2 py-0.5 rounded-md bg-slate-800 text-[11px] text-slate-300 hover:bg-sky-500/20 hover:text-sky-300 truncate max-w-[120px]"
                >
                  #{tag}
                </button>
              ))
            )}
            {scrap.tags.length > 3 && (
              <span className="text-[11px] text-slate-500">+{scrap.tags.length - 3}</span>
            )}
            {(scrap.viewCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 ml-1">
                <Eye className="w-3 h-3" /> {scrap.viewCount}
              </span>
            )}
            {(scrap.shareCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400/80 ml-0.5">
                <Share2 className="w-3 h-3" /> {scrap.shareCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenExport(scrap);
              }}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-sky-400"
              title="외부 내보내기 / 공유"
              aria-label="외부 내보내기"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(scrap);
              }}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-400"
              title="즐겨찾기"
              aria-label="즐겨찾기"
            >
              <Star className={`w-4 h-4 ${scrap.favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
