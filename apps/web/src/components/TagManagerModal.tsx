import { useEffect, useState } from 'react';
import { GitMerge, Pencil, Trash2, X } from 'lucide-react';
import { normalizeTag } from '@riverscrap/shared';

interface TagManagerModalProps {
  allTags: string[];
  onClose: () => void;
  onRenameTag: (oldTag: string, newTag: string) => Promise<void>;
  onMergeTags: (sourceTag: string, targetTag: string) => Promise<void>;
  onDeleteTag: (targetTag: string, includeChildren: boolean) => Promise<void>;
}

export function TagManagerModal({
  allTags,
  onClose,
  onRenameTag,
  onMergeTags,
  onDeleteTag,
}: TagManagerModalProps) {
  const [mode, setMode] = useState<'rename' | 'merge' | 'delete'>('rename');
  const [selectedTag, setSelectedTag] = useState(allTags[0] ?? '');
  const [newName, setNewName] = useState('');
  const [targetTag, setTargetTag] = useState(allTags[1] ?? allTags[0] ?? '');
  const [includeChildren, setIncludeChildren] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTag) return;
    setErrorMsg(null);

    const from = normalizeTag(selectedTag);
    if (mode === 'rename') {
      const to = normalizeTag(newName);
      if (!to) return;
      if (to === from || to.startsWith(`${from}/`)) {
        setErrorMsg('상위 태그를 자기 자신이나 하위 경로로 변경할 수 없습니다.');
        return;
      }
    } else if (mode === 'merge') {
      const to = normalizeTag(targetTag);
      if (!to || to === from || to.startsWith(`${from}/`)) {
        setErrorMsg('상위 태그를 자신의 하위 태그로 병합할 수 없습니다.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'rename' && newName.trim()) {
        await onRenameTag(selectedTag, newName.trim());
        onClose();
      } else if (mode === 'merge' && targetTag && targetTag !== selectedTag) {
        await onMergeTags(selectedTag, targetTag);
        onClose();
      } else if (mode === 'delete') {
        await onDeleteTag(selectedTag, includeChildren);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <h2 className="text-base font-bold text-white">태그 폴더 일괄 관리</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {allTags.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-400">
            관리할 태그가 아직 없습니다.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('rename')}
                className={`flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'rename' ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" /> 이름 변경
              </button>
              <button
                type="button"
                onClick={() => setMode('merge')}
                className={`flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'merge' ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <GitMerge className="w-3.5 h-3.5" /> 병합
              </button>
              <button
                type="button"
                onClick={() => setMode('delete')}
                className={`flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-medium transition-colors ${
                  mode === 'delete' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" /> 삭제
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                {mode === 'merge' ? '합칠 원본 태그' : '대상 태그 선택'}
              </label>
              <select
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
              >
                {allTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'rename' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  새 태그 이름 (하위 태그 경로도 함께 변경됩니다)
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="예: 테크/AI"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            {mode === 'merge' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">어느 태그로 합칠까요?</label>
                <select
                  value={targetTag}
                  onChange={(e) => setTargetTag(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
                >
                  {allTags
                    .filter((t) => t !== selectedTag)
                    .map((tag) => (
                      <option key={tag} value={tag}>
                        #{tag}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {mode === 'delete' && (
              <div className="space-y-2">
                <p className="text-xs text-slate-400">
                  스크랩 본문은 삭제되지 않고, 선택한 태그 이름표만 제거됩니다.
                </p>
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeChildren}
                    onChange={(e) => setIncludeChildren(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-rose-500"
                  />
                  하위 태그({selectedTag}/...)도 함께 제거
                </label>
              </div>
            )}

            {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs text-slate-300 hover:bg-slate-700"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white ${
                  mode === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-sky-500 hover:bg-sky-400'
                }`}
              >
                {busy ? '적용 중...' : '일괄 적용'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
