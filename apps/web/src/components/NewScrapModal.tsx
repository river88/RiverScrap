import { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { normalizeTag, normalizeTagList, type SourceType } from '@riverscrap/shared';
import type { NewScrapInput } from '../sync/sync-engine';

export interface InitialPasteDraft {
  text?: string;
  imageBlobs?: Blob[];
}

interface PendingImage {
  id: string;
  blob: Blob;
  previewUrl: string;
}

interface NewScrapModalProps {
  initialDraft?: InitialPasteDraft | null;
  allTags: string[];
  onClose: () => void;
  onCreate: (input: NewScrapInput) => Promise<void>;
  onNotify: (msg: string) => void;
}

function looksLikeUrl(text: string): boolean {
  const trimmed = text.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
}

function deriveTitleFromText(text: string, hasImages: boolean): string {
  const firstLine = text
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (firstLine) {
    return firstLine.slice(0, 60);
  }
  return hasImages ? '클립보드 이미지 스크랩' : '새 메모 스크랩';
}

export function NewScrapModal({
  initialDraft,
  allTags,
  onClose,
  onCreate,
  onNotify,
}: NewScrapModalProps) {
  const initialText = initialDraft?.text?.trim() ?? '';
  const initialIsUrl = looksLikeUrl(initialText);

  const [title, setTitle] = useState(() =>
    deriveTitleFromText(initialIsUrl ? '' : initialText, (initialDraft?.imageBlobs?.length ?? 0) > 0),
  );
  const [content, setContent] = useState(initialIsUrl ? '' : initialText);
  const [sourceUrl, setSourceUrl] = useState(initialIsUrl ? initialText : '');
  const [memo, setMemo] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [images, setImages] = useState<PendingImage[]>(() =>
    (initialDraft?.imageBlobs ?? []).map((blob, idx) => ({
      id: `init-${idx}-${Date.now()}`,
      blob,
      previewUrl: URL.createObjectURL(blob),
    })),
  );
  const [saving, setSaving] = useState(false);
  const [readingClipboard, setReadingClipboard] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<PendingImage[]>(images);
  imagesRef.current = images;
  const savingRef = useRef(false);
  const submitRef = useRef<() => Promise<void>>(async () => {});

  // 언마운트 시 Object URL 정리
  useEffect(() => {
    return () => {
      for (const img of imagesRef.current) {
        URL.revokeObjectURL(img.previewUrl);
      }
    };
  }, []);

  const appendImageBlobs = (blobs: Blob[]) => {
    if (blobs.length === 0) return;
    const added: PendingImage[] = blobs.map((blob, idx) => ({
      id: `img-${Date.now()}-${idx}-${Math.random().toString(16).slice(2, 6)}`,
      blob,
      previewUrl: URL.createObjectURL(blob),
    }));
    setImages((prev) => [...prev, ...added]);
    setTitle((prev) => (prev.trim() ? prev : '클립보드 이미지 스크랩'));
  };

  const applyPastedText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (looksLikeUrl(trimmed) && !sourceUrl.trim()) {
      setSourceUrl(trimmed);
      if (!title.trim()) setTitle(trimmed.slice(0, 60));
      return;
    }
    setContent((prev) => (prev.trim() ? `${prev.trim()}\n\n${trimmed}` : trimmed));
    setTitle((prev) =>
      !prev.trim() || prev === '클립보드 이미지 스크랩' || prev === '새 메모 스크랩'
        ? deriveTitleFromText(trimmed, imagesRef.current.length > 0)
        : prev,
    );
  };

  // 모달 내부에서도 Ctrl+V / Cmd+V로 이미지 추가 및 ESC/Ctrl+Enter 지원
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void submitRef.current();
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imgBlobs: Blob[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imgBlobs.push(file);
        }
      }
      if (imgBlobs.length > 0) {
        e.preventDefault();
        appendImageBlobs(imgBlobs);
        onNotify(`클립보드 이미지 ${imgBlobs.length}장을 추가했습니다.`);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const handleReadClipboardButton = async () => {
    setReadingClipboard(true);
    try {
      let foundSomething = false;

      if (typeof navigator.clipboard?.read === 'function') {
        try {
          const clipItems = await navigator.clipboard.read();
          const imgBlobs: Blob[] = [];
          const textParts: string[] = [];

          for (const item of clipItems) {
            const imgType = item.types.find((t) => t.startsWith('image/'));
            if (imgType) {
              imgBlobs.push(await item.getType(imgType));
            } else if (item.types.includes('text/plain')) {
              const textBlob = await item.getType('text/plain');
              const txt = (await textBlob.text()).trim();
              if (txt) textParts.push(txt);
            }
          }

          if (imgBlobs.length > 0) {
            appendImageBlobs(imgBlobs);
            foundSomething = true;
          }
          if (textParts.length > 0) {
            applyPastedText(textParts.join('\n\n'));
            foundSomething = true;
          }
        } catch {
          // read() 권한 거부 또는 미지원 시 readText() 폴백
        }
      }

      if (!foundSomething && typeof navigator.clipboard?.readText === 'function') {
        const txt = (await navigator.clipboard.readText()).trim();
        if (txt) {
          applyPastedText(txt);
          foundSomething = true;
        }
      }

      if (foundSomething) {
        onNotify('클립보드 내용을 불러왔습니다.');
      } else {
        onNotify('클립보드에 읽을 수 있는 텍스트나 이미지가 없거나 권한이 거부되었습니다. Ctrl+V로 직접 붙여넣어 보세요.');
      }
    } catch {
      onNotify('클립보드 접근 권한이 필요합니다. 입력창에 직접 Ctrl+V로 붙여넣으실 수 있습니다.');
    } finally {
      setReadingClipboard(false);
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const addTag = (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean) return;
    setTags((prev) => normalizeTagList([...prev, clean]));
    setTagInput('');
  };

  const suggestedTags = allTags
    .filter(
      (t) =>
        !tags.includes(t) &&
        (!tagInput.trim() || t.toLowerCase().includes(tagInput.trim().toLowerCase())),
    )
    .slice(0, 6);

  const handleSubmit = async () => {
    if (savingRef.current) return;
    const pendingTag = normalizeTag(tagInput);
    const finalTags = pendingTag ? normalizeTagList([...tags, pendingTag]) : tags;

    if (!content.trim() && images.length === 0 && !sourceUrl.trim()) {
      onNotify('본문 텍스트, 이미지 또는 링크 중 하나 이상을 입력해 주세요.');
      return;
    }

    const sourceType: SourceType =
      images.length > 0 && !content.trim()
        ? 'capture'
        : sourceUrl.includes('facebook.com')
          ? 'facebook'
          : 'web';

    savingRef.current = true;
    setSaving(true);
    try {
      await onCreate({
        title: title.trim() || deriveTitleFromText(content, images.length > 0),
        content: content.trim(),
        sourceUrl: sourceUrl.trim(),
        sourceType,
        tags: finalTags,
        memo: memo.trim(),
        imageBlobs: images.map((i) => i.blob),
      });
      onClose();
    } catch (err) {
      savingRef.current = false;
      onNotify(err instanceof Error ? err.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };
  submitRef.current = handleSubmit;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 pt-safe">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ClipboardPaste className="w-4 h-4 text-sky-400" />
              새 스크랩 / 클립보드 붙여넣기
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Ctrl+V (Mac: ⌘+V)로 이미지·텍스트를 바로 붙여넣거나 아래 버튼으로 불러오세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            aria-label="닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 빠른 불러오기 바 */}
        <div className="px-5 py-3 bg-slate-950/60 border-b border-slate-800 flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={readingClipboard}
            onClick={() => void handleReadClipboardButton()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/35 text-xs font-medium text-sky-300"
          >
            {readingClipboard ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ClipboardPaste className="w-3.5 h-3.5" />
            )}
            클립보드에서 불러오기
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
          >
            <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
            사진/이미지 추가
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              appendImageBlobs(files);
              e.target.value = '';
            }}
          />
        </div>

        {/* 입력 폼 */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">제목</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력하세요 (비워두면 본문 첫 줄 자동 사용)"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {images.length > 0 && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                첨부 이미지 {images.length}장 (자동 WebP 최적화 저장)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-950 border border-slate-800"
                  >
                    <img
                      src={img.previewUrl}
                      alt="첨부 미리보기"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(img.id)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center"
                      aria-label="이미지 제거"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">본문 내용</label>
            <textarea
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="텍스트를 붙여넣거나 입력하세요..."
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">출처 URL (선택)</label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-slate-400">태그 폴더 (예: 개발/AI)</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-500/30 text-xs text-sky-300"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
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
                    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                      e.preventDefault();
                      addTag(tagInput);
                    }
                  }}
                  placeholder="+ 태그 입력 후 Enter"
                  className="w-44 px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                />
                {tagInput.trim() && (
                  <button
                    type="button"
                    onClick={() => addTag(tagInput)}
                    className="p-1 rounded-full bg-sky-500 text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {suggestedTags.length > 0 && (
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

          <div>
            <label className="block text-xs text-slate-400 mb-1">내 메모 (선택)</label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="짧은 메모를 함께 남길 수 있습니다"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* 하단 버튼 */}
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-800 bg-slate-900/90 pb-safe">
          <span className="text-[11px] text-slate-500">Ctrl+Enter (⌘+Enter)로 즉시 저장</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
            >
              취소
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-xs font-semibold text-white"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  저장 중...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  스크랩 저장
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
