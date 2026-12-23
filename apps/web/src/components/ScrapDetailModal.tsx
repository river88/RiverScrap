import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pencil,
  Plus,
  Save,
  Share2,
  Star,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { normalizeTag, normalizeTagList, type ScrapItem } from '@riverscrap/shared';
import type { FontSizePreference } from '../hooks/usePreferences';
import { DriveImage } from './DriveImage';

interface ScrapDetailModalProps {
  scrap: ScrapItem;
  allTags: string[];
  isDemo: boolean;
  fontSize: FontSizePreference;
  onCycleFontSize: () => void;
  /** 위에 다른 모달(예: 내보내기)이 떠 있을 때 ESC 키가 중복 처리되지 않도록 일시 중지 */
  suspendEscape?: boolean;
  onClose: () => void;
  onSave: (updated: ScrapItem) => Promise<void>;
  onDelete: (scrap: ScrapItem) => Promise<void>;
  onOpenExport: (scrap: ScrapItem) => void;
}

export function ScrapDetailModal({
  scrap,
  allTags,
  isDemo,
  fontSize,
  onCycleFontSize,
  suspendEscape = false,
  onClose,
  onSave,
  onDelete,
  onOpenExport,
}: ScrapDetailModalProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(scrap.title);
  const [content, setContent] = useState(scrap.content);
  const [memo, setMemo] = useState(scrap.memo);
  const [tags, setTags] = useState<string[]>(scrap.tags);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (suspendEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (lightboxIdx !== null) {
          setLightboxIdx(null);
        } else {
          onClose();
        }
      } else if (lightboxIdx !== null && scrap.images.length > 1) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setLightboxIdx((lightboxIdx - 1 + scrap.images.length) % scrap.images.length);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setLightboxIdx((lightboxIdx + 1) % scrap.images.length);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [suspendEscape, lightboxIdx, scrap.images.length, onClose]);

  const suggestedTags = allTags
    .filter(
      (t) =>
        !tags.includes(t) &&
        (!tagInput.trim() || t.toLowerCase().includes(tagInput.trim().toLowerCase())),
    )
    .slice(0, 6);

  const addTag = (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean) return;
    const next = normalizeTagList([...tags, clean]);
    setTags(next);
    setTagInput('');
    if (!editing) {
      // 보기 모드에서도 태그 추가 시 즉시 저장
      void persistQuickPatch({ tags: next });
    }
  };

  const removeTag = (target: string) => {
    const next = tags.filter((t) => t !== target);
    setTags(next);
    if (!editing) {
      void persistQuickPatch({ tags: next });
    }
  };

  const persistQuickPatch = async (patch: Partial<ScrapItem>) => {
    setSaving(true);
    try {
      await onSave({ ...scrap, ...patch });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({
        ...scrap,
        title: title.trim(),
        content,
        memo,
        tags,
      });
      setEditing(false);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await onDelete(scrap);
      onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[94dvh] flex flex-col bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        {/* 상단 바 */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-slate-800 pt-safe">
          <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
              {scrap.sourceType}
            </span>
            <span>{scrap.createdAt.slice(0, 16).replace('T', ' ')}</span>
            {scrap.author && <span className="truncate">· {scrap.author}</span>}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onCycleFontSize}
              className="px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-sky-400 inline-flex items-center gap-1 text-xs"
              title="본문 글자 크기 전환 (보통 / 크게 / 아주 크게)"
            >
              <Type className="w-3.5 h-3.5" />
              <span className="text-[10px]">
                {fontSize === 'xlarge' ? '특대' : fontSize === 'large' ? '크게' : '보통'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => persistQuickPatch({ favorite: !scrap.favorite })}
              className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-amber-400"
              title="즐겨찾기"
            >
              <Star className={`w-4 h-4 ${scrap.favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onOpenExport(scrap)}
              className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-sky-400"
              title="외부 내보내기 / 공유"
            >
              <Share2 className="w-4 h-4" />
            </button>

            {scrap.sourceUrl && (
              <a
                href={scrap.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-sky-400"
                title="원본 링크 열기"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
                title="편집"
              >
                <Pencil className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-medium"
              >
                <Save className="w-3.5 h-3.5" />
                저장
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              aria-label="닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {/* 제목 */}
          {editing ? (
            <div>
              <label className="block text-xs text-slate-400 mb-1">제목</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-sky-500"
              />
            </div>
          ) : (
            <h2 className="text-lg sm:text-xl font-bold text-white leading-snug">
              {scrap.title || '(제목 없음)'}
            </h2>
          )}

          {/* 태그 편집기 (보기 모드에서도 바로 태그 추가/제거 가능) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-500/30 text-xs text-sky-300"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="hover:text-white"
                    aria-label={`${tag} 제거`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}

              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag(tagInput);
                    }
                  }}
                  placeholder="+ 태그 (예: 개발/AI)"
                  className="w-40 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
                {tagInput.trim() && (
                  <button
                    type="button"
                    onClick={() => addTag(tagInput)}
                    className="p-1 rounded-full bg-sky-500 text-white hover:bg-sky-400"
                    aria-label="태그 추가"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {tagInput.trim() && suggestedTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-500">추천:</span>
                {suggestedTags.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => addTag(sug)}
                    className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300"
                  >
                    #{sug}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 이미지 갤러리 */}
          {scrap.images.length > 0 && (
            <div
              className={`grid gap-3 ${
                scrap.images.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {scrap.images.map((img, idx) => (
                <div
                  key={img.driveFileId}
                  className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 cursor-zoom-in"
                >
                  <DriveImage
                    driveFileId={img.driveFileId}
                    alt={`${scrap.title} 이미지 ${idx + 1}`}
                    isDemo={isDemo}
                    onClick={() => setLightboxIdx(idx)}
                    className="w-full max-h-[420px] object-contain"
                  />
                </div>
              ))}
            </div>
          )}

          {/* 본문 내용 */}
          {editing ? (
            <div>
              <label className="block text-xs text-slate-400 mb-1">본문</label>
              <textarea
                rows={8}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-sm leading-relaxed focus:outline-none focus:border-sky-500"
              />
            </div>
          ) : (
            <div className="rs-reading-body text-slate-200 whitespace-pre-wrap">
              {scrap.content}
            </div>
          )}

          {/* 개인 메모 */}
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-4">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-amber-300">내 메모</span>
              {!editing && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="text-[11px] text-amber-300/80 hover:text-amber-200"
                >
                  {scrap.memo ? '수정' : '+ 메모 추가'}
                </button>
              )}
            </div>
            {editing ? (
              <textarea
                rows={3}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="나중에 참고할 메모를 남겨두세요..."
                className="w-full px-3 py-2 rounded-lg bg-slate-950/90 border border-amber-500/30 text-sm text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            ) : scrap.memo ? (
              <p className="text-sm text-amber-100 whitespace-pre-wrap">{scrap.memo}</p>
            ) : (
              <p className="text-xs text-slate-500">작성된 메모가 없습니다.</p>
            )}
          </div>

          {/* 원본 링크 */}
          {scrap.sourceUrl && (
            <div className="text-xs text-slate-500 break-all">
              원본 주소:{' '}
              <a
                href={scrap.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-400 hover:underline"
              >
                {scrap.sourceUrl}
              </a>
            </div>
          )}
        </div>

        {/* 하단 액션 바 */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-t border-slate-800 bg-slate-900/90 pb-safe">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              삭제 (휴지통)
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">이미지도 함께 휴지통으로 이동할까요?</span>
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
              >
                삭제 확인
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs"
              >
                취소
              </button>
            </div>
          )}

          {editing ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTitle(scrap.title);
                  setContent(scrap.content);
                  setMemo(scrap.memo);
                  setTags(scrap.tags);
                  setEditing(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
              >
                취소
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveEdit}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-white"
              >
                {saving ? '저장 중...' : '변경 저장'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenExport(scrap)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-medium text-sky-300"
            >
              <Share2 className="w-3.5 h-3.5" />
              외부로 내보내기 (텍스트·이미지·PDF)
            </button>
          )}
        </div>
      </div>

      {/* 전체 화면 이미지 라이트박스 */}
      {lightboxIdx !== null && scrap.images[lightboxIdx] && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="이미지 닫기"
          >
            <X className="w-6 h-6" />
          </button>

          {scrap.images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((lightboxIdx - 1 + scrap.images.length) % scrap.images.length);
                }}
                className="absolute left-3 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20"
                aria-label="이전 이미지"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((lightboxIdx + 1) % scrap.images.length);
                }}
                className="absolute right-3 p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20"
                aria-label="다음 이미지"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div onClick={(e) => e.stopPropagation()} className="max-w-full max-h-[90dvh]">
            <DriveImage
              driveFileId={scrap.images[lightboxIdx].driveFileId}
              alt={`이미지 ${lightboxIdx + 1}`}
              isDemo={isDemo}
              className="max-w-full max-h-[85dvh] object-contain rounded-lg"
            />
            <p className="text-center text-xs text-slate-400 mt-2">
              {lightboxIdx + 1} / {scrap.images.length} · {scrap.images[lightboxIdx].filename}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
