import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Send,
  Settings,
  Share2,
  X,
} from 'lucide-react';
import type { ScrapItem } from '@riverscrap/shared';
import {
  exportElementAsPdf,
  exportElementAsPng,
  exportScrapAsTextFile,
  exportScrapText,
} from '../export/exporter';
import {
  loadGChatWebhooks,
  sendScrapToGoogleChat,
  type GChatWebhookConfig,
} from '../export/gchat';
import { DriveImage } from './DriveImage';

interface ExportModalProps {
  scrap: ScrapItem;
  isDemo: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onExported?: (scrap: ScrapItem) => void;
  onOpenSettings?: () => void;
}

export function ExportModal({
  scrap,
  isDemo,
  onClose,
  onNotify,
  onExported,
  onOpenSettings,
}: ExportModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [includeMemo, setIncludeMemo] = useState(false);
  const [includeSourceUrl, setIncludeSourceUrl] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [doneAction, setDoneAction] = useState<string | null>(null);
  const [webhooks] = useState<GChatWebhookConfig[]>(() => loadGChatWebhooks());
  const [selectedWebhookId, setSelectedWebhookId] = useState<string>(
    () => loadGChatWebhooks()[0]?.id ?? '',
  );
  const [gchatComment, setGchatComment] = useState('');

  const hasImages = scrap.images.length > 0;
  const isLongText =
    scrap.content.trim().length > 300 || scrap.content.trim().split(/\r?\n/).length > 5;
  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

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

  const runAction = async (key: string, fn: () => Promise<string>) => {
    setBusyAction(key);
    setDoneAction(null);
    try {
      const msg = await fn();
      setDoneAction(key);
      onNotify(msg);
      onExported?.(scrap);
      setTimeout(() => setDoneAction((prev) => (prev === key ? null : prev)), 2500);
    } catch (err) {
      // 사용자가 OS 공유 시트를 닫아 취소한 경우(AbortError)는 조용히 무시
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify(err instanceof Error ? err.message : '내보내기 중 오류가 발생했습니다.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 pt-safe">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-sky-400" />
              외부 내보내기 및 공유
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {hasImages
                ? '이미지가 포함된 스크랩입니다. 클립보드 복사, 파일 저장(PNG·PDF·TXT·MD), 바로 공유를 선택하세요.'
                : '텍스트 스크랩입니다. 클립보드 복사, 파일 저장(TXT·MD·PNG·PDF), 바로 공유를 선택하세요.'}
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

        {/* 옵션 & 액션 그룹 */}
        <div className="px-5 py-4 border-b border-slate-800 space-y-3.5 bg-slate-900/70">
          <div className="flex items-center gap-5 flex-wrap text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeMemo}
                onChange={(e) => setIncludeMemo(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-sky-500"
              />
              <span>내 개인 메모 포함</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSourceUrl}
                onChange={(e) => setIncludeSourceUrl(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-sky-500"
              />
              <span>출처 URL 포함</span>
            </label>
          </div>

          {/* 1. 클립보드에 복사하기 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">클립보드에 복사하기</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('text-copy', async () => {
                    await exportScrapText(scrap, { includeMemo, includeSourceUrl }, 'copy');
                    return '텍스트를 클립보드에 복사했습니다.';
                  })
                }
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                  !hasImages
                    ? 'bg-sky-500 hover:bg-sky-400 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {doneAction === 'text-copy' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                텍스트 복사
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('png-copy', async () => {
                    if (!cardRef.current) throw new Error('미리보기 카드를 찾을 수 없습니다.');
                    const res = await exportElementAsPng(cardRef.current, scrap.title, 'copy');
                    return res === 'copied'
                      ? 'PNG 이미지를 클립보드에 복사했습니다. (카톡·문서에 바로 붙여넣기 가능)'
                      : '브라우저 제한으로 PNG 파일로 저장했습니다.';
                  })
                }
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                  hasImages
                    ? 'bg-sky-500 hover:bg-sky-400 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {busyAction === 'png-copy' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : doneAction === 'png-copy' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5" />
                )}
                PNG 이미지 복사
              </button>
            </div>
          </div>

          {/* 2. 파일로 저장하기 (직접 다운로드) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">파일로 저장하기</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('png-download', async () => {
                    if (!cardRef.current) throw new Error('미리보기 카드를 찾을 수 없습니다.');
                    await exportElementAsPng(cardRef.current, scrap.title, 'download');
                    return 'PNG 이미지 파일을 저장했습니다.';
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                {busyAction === 'png-download' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-sky-400" />
                )}
                PNG 저장
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('pdf-download', async () => {
                    if (!cardRef.current) throw new Error('미리보기 카드를 찾을 수 없습니다.');
                    await exportElementAsPdf(cardRef.current, scrap.title, 'download');
                    return 'PDF 파일을 저장했습니다.';
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                {busyAction === 'pdf-download' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-indigo-400" />
                )}
                PDF 저장
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('txt-download', async () => {
                    exportScrapAsTextFile(scrap, { includeMemo, includeSourceUrl }, 'txt');
                    return '텍스트(.txt) 파일을 저장했습니다.';
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                TXT 저장
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('md-download', async () => {
                    exportScrapAsTextFile(scrap, { includeMemo, includeSourceUrl }, 'md');
                    return '마크다운(.md) 파일을 저장했습니다.';
                  })
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                <FileCode2 className="w-3.5 h-3.5 text-amber-400" />
                MD 저장
              </button>
            </div>
          </div>

          {/* 3. Google Chat으로 보내기 (Webhook · 긴 글 자동 접기 카드) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-400 inline-flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                Google Chat으로 보내기
                {isLongText && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-normal">
                    긴 글 자동 접기(더 보기)
                  </span>
                )}
              </span>
            </div>

            {webhooks.length === 0 ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400">
                <span>스페이스 Webhook을 등록하면 1클릭으로 카드를 보낼 수 있습니다.</span>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 shrink-0"
                  >
                    <Settings className="w-3 h-3" />
                    설정에서 등록
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="text"
                  value={gchatComment}
                  onChange={(e) => setGchatComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && busyAction === null) {
                      e.preventDefault();
                      void runAction('gchat', async () => {
                        if (isDemo) {
                          throw new Error('Google 계정 로그인 후 Google Chat으로 전송할 수 있습니다.');
                        }
                        const target =
                          webhooks.find((w) => w.id === selectedWebhookId) ?? webhooks[0];
                        if (!target) throw new Error('전송할 스페이스를 선택해 주세요.');
                        await sendScrapToGoogleChat(target, scrap, {
                          includeMemo,
                          includeSourceUrl,
                          extraComment: gchatComment,
                        });
                        setGchatComment('');
                        return `Google Chat [${target.name}]으로 전송했습니다.`;
                      });
                    }
                  }}
                  placeholder="전송 시 카드 위에 덧붙일 한 줄 코멘트 (선택 · 원본 메모는 유지됨)"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={selectedWebhookId}
                    onChange={(e) => setSelectedWebhookId(e.target.value)}
                    className="flex-1 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                  >
                    {webhooks.map((hook) => (
                      <option key={hook.id} value={hook.id}>
                        {hook.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('gchat', async () => {
                        if (isDemo) {
                          throw new Error('Google 계정 로그인 후 Google Chat으로 전송할 수 있습니다.');
                        }
                        const target =
                          webhooks.find((w) => w.id === selectedWebhookId) ?? webhooks[0];
                        if (!target) throw new Error('전송할 스페이스를 선택해 주세요.');
                        await sendScrapToGoogleChat(target, scrap, {
                          includeMemo,
                          includeSourceUrl,
                          extraComment: gchatComment,
                        });
                        setGchatComment('');
                        return `Google Chat [${target.name}]으로 전송했습니다.`;
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0 transition-colors"
                  >
                    {busyAction === 'gchat' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : doneAction === 'gchat' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    전송
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 4. 시스템 공유 시트 (아이폰/모바일 및 지원 브라우저) */}
          {canWebShare && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400">앱으로 바로 공유하기</div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('text-share', async () => {
                      const res = await exportScrapText(
                        scrap,
                        { includeMemo, includeSourceUrl },
                        'share',
                      );
                      return res === 'shared' ? '텍스트를 공유했습니다.' : '텍스트를 복사했습니다.';
                    })
                  }
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  텍스트 공유
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('png-share', async () => {
                      if (!cardRef.current) throw new Error('미리보기 카드를 찾을 수 없습니다.');
                      const res = await exportElementAsPng(cardRef.current, scrap.title, 'share');
                      return res === 'shared'
                        ? 'PNG 이미지를 공유했습니다.'
                        : 'PNG 이미지를 저장했습니다.';
                    })
                  }
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
                >
                  {busyAction === 'png-share' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-sky-400" />
                  )}
                  PNG 공유
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('pdf-share', async () => {
                      if (!cardRef.current) throw new Error('미리보기 카드를 찾을 수 없습니다.');
                      const res = await exportElementAsPdf(cardRef.current, scrap.title, 'share');
                      return res === 'shared'
                        ? 'PDF 파일을 공유했습니다.'
                        : 'PDF 파일을 저장했습니다.';
                    })
                  }
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors"
                >
                  {busyAction === 'pdf-share' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  PDF 공유
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 실시간 공유 카드 미리보기 (이 영역이 PNG / PDF로 변환됨) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-950/80 pb-safe">
          <div className="text-[11px] text-slate-500 mb-2 flex items-center justify-between">
            <span>이미지 / PDF 출력 미리보기</span>
            <span className="inline-flex items-center gap-1">
              <Download className="w-3 h-3" /> 보이는 모습 그대로 변환됩니다
            </span>
          </div>

          <div
            ref={cardRef}
            className="rs-export-paper bg-white text-slate-900 rounded-xl p-6 shadow-md space-y-4"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-200 pb-3">
              <span className="font-semibold text-sky-600">RiverScrap</span>
              <span>
                {scrap.createdAt.slice(0, 10)}
                {scrap.author ? ` · ${scrap.author}` : ''}
              </span>
            </div>

            {scrap.title && (
              <h3 className="text-lg font-bold text-slate-900 leading-snug">{scrap.title}</h3>
            )}

            {scrap.content && (
              <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                {scrap.content}
              </div>
            )}

            {scrap.images.length > 0 && (
              <div className="space-y-3 pt-1">
                {scrap.images.map((img, idx) => (
                  <DriveImage
                    key={img.driveFileId}
                    driveFileId={img.driveFileId}
                    alt={`${scrap.title} 이미지 ${idx + 1}`}
                    isDemo={isDemo}
                    className="w-full rounded-lg border border-slate-200 object-contain"
                  />
                ))}
              </div>
            )}

            {includeMemo && scrap.memo.trim() && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 whitespace-pre-wrap">
                <div className="font-semibold text-amber-800 mb-1">메모</div>
                {scrap.memo}
              </div>
            )}

            {includeSourceUrl && scrap.sourceUrl && (
              <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 break-all">
                출처: {scrap.sourceUrl}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
