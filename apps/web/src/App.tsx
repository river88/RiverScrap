import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckSquare,
  ClipboardPlus,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildTagTree,
  computeContentHash,
  computeUrlHash,
  countOldDocBuckets,
  createScrapId,
  deleteTagInList,
  formatLocalIsoTimestamp,
  getEngagementScore,
  getOldDocBucket,
  isFrequentlyViewed,
  isSharedScrap,
  matchesEngagementFilter,
  matchesTagFilter,
  mergeTagsInList,
  normalizeTag,
  normalizeTagList,
  normalizeUrl,
  OLD_DOC_BUCKETS,
  renameTagInList,
  type ScrapImage,
  type ScrapItem,
  type SourceType,
} from '@riverscrap/shared';
import { clearSession, getStoredSession, type AuthSession } from './auth/oauth';
import { AuthCallbackView } from './components/AuthCallbackView';
import { ExportModal } from './components/ExportModal';
import { LoginView } from './components/LoginView';
import { NewScrapModal, type InitialPasteDraft } from './components/NewScrapModal';
import { ScrapCard } from './components/ScrapCard';
import { ScrapDetailModal } from './components/ScrapDetailModal';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar, type SidebarSelection } from './components/Sidebar';
import { TagManagerModal } from './components/TagManagerModal';
import { usePreferences } from './hooks/usePreferences';
import { clearAllCache, getAllCachedScraps, putCachedScrap } from './sync/db';
import {
  loadDemoScraps,
  loadDemoTrashedScraps,
  registerDemoImageBlob,
  resetDemoScraps,
  saveDemoScraps,
  saveDemoTrashedScraps,
} from './sync/demo-data';
import {
  createDriveScrap,
  deleteDriveScrap,
  loadTrashedScrapsFromDrive,
  permanentlyDeleteDriveScrap,
  restoreDriveScrap,
  syncWithGoogleDrive,
  updateDriveScrap,
  type NewScrapInput,
} from './sync/sync-engine';

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
type SortOrder = 'newest' | 'oldest' | 'views' | 'shares';

function formatKoreanDateHeading(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

function getLocalYmd(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const [authRoute, setAuthRoute] = useState<'none' | 'callback' | 'extension-start'>(() => {
    if (pathname === '/auth/callback') return 'callback';
    if (pathname === '/auth/extension') return 'extension-start';
    return 'none';
  });

  const [session, setSession] = useState<AuthSession | null>(() => getStoredSession());
  const [isDemo, setIsDemo] = useState<boolean>(() => localStorage.getItem('riverscrap_demo_mode') === '1');
  const [loginError, setLoginError] = useState<string | null>(null);
  const { theme, resolvedTheme, setTheme, fontSize, setFontSize, cycleFontSize } = usePreferences();

  const [scraps, setScraps] = useState<ScrapItem[]>([]);
  const [trashedScraps, setTrashedScraps] = useState<ScrapItem[]>([]);
  const [trashLoaded, setTrashLoaded] = useState(false);
  const [trashLoading, setTrashLoading] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [confirmPermDeleteId, setConfirmPermDeleteId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // 필터 및 뷰 상태
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selection, setSelection] = useState<SidebarSelection>({ type: 'all' });
  const [extraTags, setExtraTags] = useState<string[]>([]);
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [selectedSource, setSelectedSource] = useState<SourceType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [showDateBar, setShowDateBar] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    const saved = localStorage.getItem('riverscrap_view_mode');
    return saved === 'grid' || saved === 'list' ? saved : 'list';
  });

  const handleChangeViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    localStorage.setItem('riverscrap_view_mode', mode);
  };

  // 짧은 시간 내 같은 글 중복 클릭으로 조회수가 부풀려지지 않도록 30초 쿨다운 기록
  const recentViewAtRef = useRef<Map<string, number>>(new Map());

  // 모달 상태
  const [activeScrapId, setActiveScrapId] = useState<string | null>(null);
  const [exportScrapId, setExportScrapId] = useState<string | null>(null);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newScrapOpen, setNewScrapOpen] = useState(false);
  const [initialPasteDraft, setInitialPasteDraft] = useState<InitialPasteDraft | null>(null);

  // 다중 선택 일괄 정리 모드 상태
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkTrash, setConfirmBulkTrash] = useState(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  // 데이터 로드 및 동기화
  const runSync = useCallback(
    async (forceFull = false) => {
      if (isDemo) {
        setScraps(loadDemoScraps());
        return;
      }
      if (!session) return;

      setSyncing(true);
      try {
        const cached = await getAllCachedScraps();
        if (cached.length > 0 && scraps.length === 0) {
          setScraps(cached);
        }
        const synced = await syncWithGoogleDrive(forceFull);
        setScraps(synced);
        if (forceFull) notify('Google Drive 전체 동기화를 완료했습니다.');
      } catch (err) {
        notify(err instanceof Error ? err.message : '동기화에 실패했습니다.');
      } finally {
        setSyncing(false);
      }
    },
    [isDemo, session, notify, scraps.length],
  );

  useEffect(() => {
    if (authRoute !== 'none') return;
    if (isDemo) {
      setScraps(loadDemoScraps());
      setTrashedScraps(loadDemoTrashedScraps());
      setTrashLoaded(true);
    } else if (session) {
      void runSync(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, session, authRoute]);

  // 목록 화면에서 바로 Ctrl+V / Cmd+V를 누르면 클립보드 내용으로 새 스크랩 모달을 즉시 오픈
  useEffect(() => {
    if (
      authRoute !== 'none' ||
      (!session && !isDemo) ||
      newScrapOpen ||
      activeScrapId ||
      exportScrapId ||
      tagManagerOpen ||
      settingsOpen
    ) {
      return;
    }

    const handleGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = Array.from(e.clipboardData?.items ?? []);
      const imageBlobs: Blob[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imageBlobs.push(file);
        }
      }
      const text = e.clipboardData?.getData('text/plain')?.trim() ?? '';

      if (imageBlobs.length > 0 || text) {
        e.preventDefault();
        setInitialPasteDraft({ text, imageBlobs });
        setNewScrapOpen(true);
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [
    authRoute,
    session,
    isDemo,
    newScrapOpen,
    activeScrapId,
    exportScrapId,
    tagManagerOpen,
    settingsOpen,
  ]);

  const handleCreateScrap = async (input: NewScrapInput) => {
    if (isDemo) {
      const now = new Date();
      const id = createScrapId(now);
      const createdAt = formatLocalIsoTimestamp(now);
      const images: ScrapImage[] = input.imageBlobs.map((blob, idx) => {
        const fakeId = `demo-paste-${id}-${idx + 1}`;
        registerDemoImageBlob(fakeId, blob);
        return {
          filename: `${id}_${idx + 1}.webp`,
          driveFileId: fakeId,
          mimeType: blob.type || 'image/webp',
          sizeBytes: blob.size,
        };
      });

      const created: ScrapItem = {
        id,
        driveFileId: `demo-md-${id}`,
        title: input.title,
        createdAt,
        updatedAt: createdAt,
        sourceUrl: input.sourceUrl,
        normalizedUrl: normalizeUrl(input.sourceUrl),
        sourceType: input.sourceType,
        tags: normalizeTagList(input.tags),
        favorite: false,
        urlHash: await computeUrlHash(input.sourceUrl),
        contentHash: await computeContentHash(input.content),
        images,
        content: input.content,
        memo: input.memo,
      };

      const next = [created, ...scraps];
      setScraps(next);
      saveDemoScraps(next);
      notify('클립보드 스크랩을 데모 보관함에 저장했습니다.');
      return;
    }

    const created = await createDriveScrap(input);
    setScraps((prev) => [created, ...prev]);
    notify('클립보드 스크랩을 Google Drive에 저장했습니다.');
  };

  const handleSaveScrap = async (updated: ScrapItem) => {
    if (isDemo) {
      const next = scraps.map((s) => (s.id === updated.id ? updated : s));
      setScraps(next);
      saveDemoScraps(next);
      notify('변경 사항을 저장했습니다.');
      return;
    }

    const saved = await updateDriveScrap(updated);
    setScraps((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
    notify('Google Drive에 저장했습니다.');
  };

  /** 게시물 열람 시 조회수 기록 (로컬 즉시 반영 + 3회 단위로 조용히 Drive 백그라운드 동기화) */
  const handleOpenScrap = (scrap: ScrapItem) => {
    setActiveScrapId(scrap.id);

    const nowMs = Date.now();
    const lastViewed = recentViewAtRef.current.get(scrap.id) ?? 0;
    if (nowMs - lastViewed < 30_000) return;
    recentViewAtRef.current.set(scrap.id, nowMs);

    const nextCount = (scrap.viewCount ?? 0) + 1;
    const updated: ScrapItem = {
      ...scrap,
      viewCount: nextCount,
      lastViewedAt: new Date(nowMs).toISOString(),
    };

    setScraps((prev) => {
      const next = prev.map((s) => (s.id === updated.id ? updated : s));
      if (isDemo) saveDemoScraps(next);
      return next;
    });

    if (!isDemo) {
      void putCachedScrap(updated);
      if (nextCount % 3 === 0) {
        void updateDriveScrap(updated).catch(() => {});
      }
    }
  };

  /** 외부 내보내기·공유 완료 시 공유 횟수 기록 (로컬 즉시 반영 + Drive 백그라운드 동기화) */
  const handleExportedScrap = (scrap: ScrapItem) => {
    const updated: ScrapItem = {
      ...scrap,
      shareCount: (scrap.shareCount ?? 0) + 1,
      lastSharedAt: new Date().toISOString(),
    };

    setScraps((prev) => {
      const next = prev.map((s) => (s.id === updated.id ? updated : s));
      if (isDemo) saveDemoScraps(next);
      return next;
    });

    if (!isDemo) {
      void updateDriveScrap(updated).catch(() => {
        void putCachedScrap(updated);
      });
    }
  };

  const handleDeleteScrap = async (target: ScrapItem) => {
    if (isDemo) {
      const next = scraps.filter((s) => s.id !== target.id);
      const nextTrash = [target, ...trashedScraps.filter((s) => s.id !== target.id)];
      setScraps(next);
      setTrashedScraps(nextTrash);
      setTrashLoaded(true);
      saveDemoScraps(next);
      saveDemoTrashedScraps(nextTrash);
      notify('스크랩을 휴지통으로 이동했습니다.');
      return;
    }

    await deleteDriveScrap(target);
    setScraps((prev) => prev.filter((s) => s.id !== target.id));
    setTrashedScraps((prev) => [target, ...prev.filter((s) => s.id !== target.id)]);
    setTrashLoaded(true);
    notify('스크랩과 이미지를 Google Drive 휴지통으로 이동했습니다.');
  };

  /** 휴지통 폴더 진입 시(또는 새로고침 시) Google Drive 휴지통 목록을 지연 로딩 */
  const loadTrash = useCallback(async () => {
    if (isDemo) {
      setTrashedScraps(loadDemoTrashedScraps());
      setTrashLoaded(true);
      return;
    }
    if (!session) return;
    setTrashLoading(true);
    try {
      const list = await loadTrashedScrapsFromDrive();
      setTrashedScraps(list);
      setTrashLoaded(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : '휴지통을 불러오지 못했습니다.');
    } finally {
      setTrashLoading(false);
    }
  }, [isDemo, session, notify]);

  useEffect(() => {
    if (selection.type === 'trash' && (isDemo || session) && authRoute === 'none') {
      void loadTrash();
    }
    setConfirmEmptyTrash(false);
    setConfirmPermDeleteId(null);
    if (selection.type === 'trash') {
      setSelectionMode(false);
      setSelectedIds(new Set());
      setConfirmBulkTrash(false);
    }
  }, [selection.type, isDemo, session, authRoute, loadTrash]);

  useEffect(() => {
    if (!selectionMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectionMode(false);
        setSelectedIds(new Set());
        setConfirmBulkTrash(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectionMode]);

  const toggleSelectScrap = (scrap: ScrapItem) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(scrap.id)) next.delete(scrap.id);
      else next.add(scrap.id);
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setBulkTagInput('');
    setConfirmBulkTrash(false);
  };

  const handleBulkAddTag = async (rawTag: string) => {
    const clean = normalizeTag(rawTag);
    if (!clean || selectedIds.size === 0) return;

    const targets = scraps.filter((s) => selectedIds.has(s.id) && !s.tags.includes(clean));
    if (targets.length === 0) {
      notify(`선택한 항목에 이미 #${clean} 태그가 있습니다.`);
      setBulkTagInput('');
      return;
    }

    setBulkBusy(true);
    try {
      const updatedMap = new Map<string, ScrapItem>();
      for (const item of targets) {
        const nextItem: ScrapItem = {
          ...item,
          tags: normalizeTagList([...item.tags, clean]),
          updatedAt: new Date().toISOString(),
        };
        if (isDemo) {
          updatedMap.set(item.id, nextItem);
        } else {
          const saved = await updateDriveScrap(nextItem);
          updatedMap.set(item.id, saved);
        }
      }

      setScraps((prev) => {
        const next = prev.map((s) => updatedMap.get(s.id) ?? s);
        if (isDemo) saveDemoScraps(next);
        return next;
      });
      setBulkTagInput('');
      notify(`${targets.length}건에 #${clean} 태그를 추가했습니다.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '일괄 태그 추가에 실패했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFavorite = async () => {
    if (selectedIds.size === 0) return;
    const targets = scraps.filter((s) => selectedIds.has(s.id));
    // 모두 즐겨찾기 상태면 일괄 해제, 아니면 일괄 즐겨찾기 설정
    const nextFav = targets.some((s) => !s.favorite);
    const toChange = targets.filter((s) => s.favorite !== nextFav);
    if (toChange.length === 0) return;

    setBulkBusy(true);
    try {
      const updatedMap = new Map<string, ScrapItem>();
      for (const item of toChange) {
        const nextItem: ScrapItem = {
          ...item,
          favorite: nextFav,
          updatedAt: new Date().toISOString(),
        };
        if (isDemo) {
          updatedMap.set(item.id, nextItem);
        } else {
          const saved = await updateDriveScrap(nextItem);
          updatedMap.set(item.id, saved);
        }
      }

      setScraps((prev) => {
        const next = prev.map((s) => updatedMap.get(s.id) ?? s);
        if (isDemo) saveDemoScraps(next);
        return next;
      });
      notify(
        nextFav
          ? `${toChange.length}건을 즐겨찾기에 추가했습니다.`
          : `${toChange.length}건의 즐겨찾기를 해제했습니다.`,
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : '일괄 즐겨찾기 변경에 실패했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkTrash = async () => {
    setConfirmBulkTrash(false);
    if (selectedIds.size === 0) return;
    const targets = scraps.filter((s) => selectedIds.has(s.id));
    if (targets.length === 0) return;

    setBulkBusy(true);
    try {
      if (!isDemo) {
        for (const item of targets) {
          await deleteDriveScrap(item);
        }
      }

      const idSet = new Set(targets.map((t) => t.id));
      const nextScraps = scraps.filter((s) => !idSet.has(s.id));
      const nextTrash = [...targets, ...trashedScraps.filter((t) => !idSet.has(t.id))];
      setScraps(nextScraps);
      setTrashedScraps(nextTrash);
      setTrashLoaded(true);

      if (isDemo) {
        saveDemoScraps(nextScraps);
        saveDemoTrashedScraps(nextTrash);
      }

      notify(`${targets.length}건을 휴지통으로 이동했습니다.`);
      exitSelectionMode();
    } catch (err) {
      notify(err instanceof Error ? err.message : '일괄 삭제에 실패했습니다.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleRestoreScrap = async (target: ScrapItem) => {
    if (isDemo) {
      const nextTrash = trashedScraps.filter((s) => s.id !== target.id);
      const nextScraps = [target, ...scraps.filter((s) => s.id !== target.id)].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      setTrashedScraps(nextTrash);
      setScraps(nextScraps);
      saveDemoTrashedScraps(nextTrash);
      saveDemoScraps(nextScraps);
      notify('스크랩을 원래 위치로 복원했습니다.');
      return;
    }

    setTrashLoading(true);
    try {
      await restoreDriveScrap(target);
      setTrashedScraps((prev) => prev.filter((s) => s.id !== target.id));
      setScraps((prev) =>
        [target, ...prev.filter((s) => s.id !== target.id)].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        ),
      );
      notify('스크랩과 이미지를 Google Drive에서 복원했습니다.');
    } catch (err) {
      notify(err instanceof Error ? err.message : '복원에 실패했습니다.');
    } finally {
      setTrashLoading(false);
    }
  };

  const handlePermanentlyDeleteScrap = async (target: ScrapItem) => {
    setConfirmPermDeleteId(null);
    if (isDemo) {
      const nextTrash = trashedScraps.filter((s) => s.id !== target.id);
      setTrashedScraps(nextTrash);
      saveDemoTrashedScraps(nextTrash);
      notify('스크랩을 영구 삭제했습니다.');
      return;
    }

    setTrashLoading(true);
    try {
      await permanentlyDeleteDriveScrap(target);
      setTrashedScraps((prev) => prev.filter((s) => s.id !== target.id));
      notify('스크랩과 이미지를 영구 삭제했습니다.');
    } catch (err) {
      notify(err instanceof Error ? err.message : '영구 삭제에 실패했습니다.');
    } finally {
      setTrashLoading(false);
    }
  };

  const handleEmptyTrash = async () => {
    setConfirmEmptyTrash(false);
    if (trashedScraps.length === 0) return;

    if (isDemo) {
      setTrashedScraps([]);
      saveDemoTrashedScraps([]);
      notify('휴지통을 비웠습니다.');
      return;
    }

    setTrashLoading(true);
    try {
      for (const item of trashedScraps) {
        await permanentlyDeleteDriveScrap(item);
      }
      setTrashedScraps([]);
      notify('휴지통을 모두 비웠습니다.');
    } catch (err) {
      notify(err instanceof Error ? err.message : '휴지통 비우기에 실패했습니다.');
      void loadTrash();
    } finally {
      setTrashLoading(false);
    }
  };

  const handleBulkTagUpdate = async (
    transformer: (tags: string[]) => { tags: string[]; changed: boolean },
    successMessage: string,
  ) => {
    const nextList: ScrapItem[] = [];
    const changedItems: ScrapItem[] = [];

    for (const item of scraps) {
      const { tags, changed } = transformer(item.tags);
      if (changed) {
        const updated = { ...item, tags, updatedAt: new Date().toISOString() };
        nextList.push(updated);
        changedItems.push(updated);
      } else {
        nextList.push(item);
      }
    }

    if (changedItems.length === 0) return;

    if (isDemo) {
      setScraps(nextList);
      saveDemoScraps(nextList);
      notify(`${successMessage} (${changedItems.length}건 반영)`);
      return;
    }

    setSyncing(true);
    try {
      for (const item of changedItems) {
        await updateDriveScrap(item);
      }
      setScraps(nextList);
      notify(`${successMessage} (${changedItems.length}건 Google Drive 반영)`);
    } finally {
      setSyncing(false);
    }
  };

  // 사이드바 집계
  const tagTree = useMemo(() => buildTagTree(scraps), [scraps]);
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const s of scraps) {
      for (const t of s.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [scraps]);

  const favoriteCount = useMemo(() => scraps.filter((s) => s.favorite).length, [scraps]);
  const untaggedCount = useMemo(() => scraps.filter((s) => s.tags.length === 0).length, [scraps]);
  const oldDocStats = useMemo(() => countOldDocBuckets(scraps), [scraps]);
  const engagementCounts = useMemo(() => {
    let all = 0;
    let frequent = 0;
    let shared = 0;
    for (const s of scraps) {
      const isFreq = isFrequentlyViewed(s);
      const isShr = isSharedScrap(s);
      if (isFreq) frequent += 1;
      if (isShr) shared += 1;
      if (isFreq || isShr) all += 1;
    }
    return { all, frequent, shared };
  }, [scraps]);

  // 필터링된 스크랩 목록
  const filteredScraps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = new Date();
    const todayYmd = getLocalYmd(now);
    const d7 = new Date(now);
    d7.setDate(d7.getDate() - 7);
    const d7Ymd = getLocalYmd(d7);
    const d30 = new Date(now);
    d30.setDate(d30.getDate() - 30);
    const d30Ymd = getLocalYmd(d30);

    const list = scraps.filter((item) => {
      if (selection.type === 'tag') {
        if (!matchesTagFilter(item.tags, selection.tagPath)) return false;
      } else if (selection.type === 'favorites') {
        if (!item.favorite) return false;
      } else if (selection.type === 'untagged') {
        if (item.tags.length > 0) return false;
      } else if (selection.type === 'engagement') {
        if (!matchesEngagementFilter(item, selection.filter)) return false;
      } else if (selection.type === 'old') {
        const bucket = getOldDocBucket(item.createdAt, now);
        if (!bucket) return false;
        if (selection.bucket !== 'all' && bucket !== selection.bucket) return false;
      }

      // 다중 태그 교집합(AND) 필터
      for (const reqTag of extraTags) {
        if (!matchesTagFilter(item.tags, reqTag)) return false;
      }

      if (selectedSource !== 'all' && item.sourceType !== selectedSource) {
        return false;
      }

      const itemYmd = item.createdAt.slice(0, 10);
      if (datePreset === 'today' && itemYmd !== todayYmd) return false;
      if (datePreset === '7d' && itemYmd < d7Ymd) return false;
      if (datePreset === '30d' && itemYmd < d30Ymd) return false;
      if (datePreset === 'custom') {
        if (customStartDate && itemYmd < customStartDate) return false;
        if (customEndDate && itemYmd > customEndDate) return false;
      }

      if (q) {
        const haystack = [
          item.title,
          item.content,
          item.memo,
          item.author ?? '',
          item.sourceUrl,
          ...item.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    // 정렬 적용 ('자주 찾는 문서' 기본값 또는 사용자 선택 정렬)
    if (sortOrder === 'views') {
      return [...list].sort(
        (a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0) || b.createdAt.localeCompare(a.createdAt),
      );
    }
    if (sortOrder === 'shares') {
      return [...list].sort(
        (a, b) => (b.shareCount ?? 0) - (a.shareCount ?? 0) || b.createdAt.localeCompare(a.createdAt),
      );
    }
    if (sortOrder === 'oldest') {
      return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    if (selection.type === 'engagement') {
      return [...list].sort((a, b) => {
        if (selection.filter === 'frequent') {
          return (b.viewCount ?? 0) - (a.viewCount ?? 0) || b.createdAt.localeCompare(a.createdAt);
        }
        if (selection.filter === 'shared') {
          return (
            (b.shareCount ?? 0) - (a.shareCount ?? 0) || b.createdAt.localeCompare(a.createdAt)
          );
        }
        return (
          getEngagementScore(b) - getEngagementScore(a) || b.createdAt.localeCompare(a.createdAt)
        );
      });
    }

    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [
    scraps,
    selection,
    extraTags,
    sortOrder,
    selectedSource,
    searchQuery,
    datePreset,
    customStartDate,
    customEndDate,
  ]);

  // 날짜별 타임라인 그룹핑 (최신순/오래된순 정렬 방향 반영)
  const groupedByDate = useMemo(() => {
    const map = new Map<string, ScrapItem[]>();
    for (const item of filteredScraps) {
      const ymd = item.createdAt.slice(0, 10) || '날짜 미상';
      const list = map.get(ymd) ?? [];
      list.push(item);
      map.set(ymd, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      sortOrder === 'oldest' ? a.localeCompare(b) : b.localeCompare(a),
    );
  }, [filteredScraps, sortOrder]);

  const activeScrap = useMemo(
    () => scraps.find((s) => s.id === activeScrapId) ?? null,
    [scraps, activeScrapId],
  );
  const exportScrap = useMemo(
    () => scraps.find((s) => s.id === exportScrapId) ?? null,
    [scraps, exportScrapId],
  );

  // OAuth 콜백 라우트 처리
  if (authRoute !== 'none') {
    return (
      <AuthCallbackView
        mode={authRoute}
        onSuccess={(newSession) => {
          localStorage.removeItem('riverscrap_demo_mode');
          setIsDemo(false);
          setSession(newSession);
          setAuthRoute('none');
        }}
        onBackToLogin={(err) => {
          setLoginError(err);
          setAuthRoute('none');
        }}
      />
    );
  }

  // 비로그인 상태
  if (!session && !isDemo) {
    return (
      <LoginView
        errorMessage={loginError}
        onStartDemo={() => {
          localStorage.setItem('riverscrap_demo_mode', '1');
          setIsDemo(true);
        }}
      />
    );
  }

  const currentHeading = (() => {
    if (selection.type === 'trash') return '휴지통';
    if (selection.type === 'tag') return `#${selection.tagPath}`;
    if (selection.type === 'favorites') return '즐겨찾기';
    if (selection.type === 'untagged') return '미분류 (태그 없음)';
    if (selection.type === 'engagement') {
      if (selection.filter === 'frequent') return '자주 읽어본 문서 (조회 3회 이상)';
      if (selection.filter === 'shared') return '공유한 문서';
      return '자주 찾는 문서 (많이 본 · 공유한 순)';
    }
    if (selection.type === 'old') {
      if (selection.bucket === 'all') return '오래전 문서 (1개월 이전 전체)';
      const meta = OLD_DOC_BUCKETS.find((b) => b.key === selection.bucket);
      return meta ? `오래전 문서 · ${meta.label} (${meta.description})` : '오래전 문서';
    }
    return '전체 스크랩';
  })();

  const hasActiveFilter =
    selection.type !== 'all' ||
    extraTags.length > 0 ||
    sortOrder !== 'newest' ||
    selectedSource !== 'all' ||
    datePreset !== 'all' ||
    Boolean(searchQuery);

  const toggleExtraTag = (tagPath: string) => {
    if (selection.type === 'tag' && selection.tagPath === tagPath) return;
    setExtraTags((prev) =>
      prev.includes(tagPath) ? prev.filter((t) => t !== tagPath) : [...prev, tagPath],
    );
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        isDemo={isDemo}
        userEmail={session?.email ?? ''}
        totalCount={scraps.length}
        favoriteCount={favoriteCount}
        untaggedCount={untaggedCount}
        engagementCounts={engagementCounts}
        oldDocStats={oldDocStats}
        trashCount={trashLoaded || isDemo ? trashedScraps.length : null}
        tagTree={tagTree}
        selection={selection}
        extraTags={extraTags}
        selectedSource={selectedSource}
        onSelect={(next) => {
          setSelection(next);
          if (next.type === 'tag') {
            setExtraTags((prev) => prev.filter((t) => t !== next.tagPath));
          } else if (next.type === 'trash' || next.type === 'untagged') {
            setExtraTags([]);
          }
        }}
        onToggleExtraTag={toggleExtraTag}
        onSelectSource={setSelectedSource}
        onOpenTagManager={() => setTagManagerOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onResetDemo={() => {
          const fresh = resetDemoScraps();
          setScraps(fresh);
          setTrashedScraps([]);
          notify('데모 샘플 데이터를 초기화했습니다.');
        }}
        onLogout={async () => {
          localStorage.removeItem('riverscrap_demo_mode');
          clearSession();
          await clearAllCache();
          setIsDemo(false);
          setSession(null);
          setScraps([]);
          setTrashedScraps([]);
          setTrashLoaded(false);
        }}
      />

      {/* 메인 영역 */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* 상단 검색 & 필터 헤더 */}
        <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 py-3 pt-safe space-y-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-xl text-slate-300 hover:bg-slate-800"
              aria-label="메뉴 열기"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="제목, 본문, 메모, 태그, 출처 검색..."
                className="w-full pl-10 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setInitialPasteDraft(null);
                setNewScrapOpen(true);
              }}
              className="px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
              title="새 스크랩 / 클립보드 붙여넣기 (Ctrl+V)"
            >
              <ClipboardPlus className="w-4 h-4" />
              <span className="hidden sm:inline">새 스크랩</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDateBar((v) => !v)}
              className={`p-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                showDateBar || datePreset !== 'all'
                  ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title="날짜 필터"
            >
              <Calendar className="w-4 h-4" />
              <span className="hidden sm:inline">날짜</span>
            </button>

            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => handleChangeViewMode('list')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-white'
                }`}
                title="리스트 뷰"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('grid')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-white'
                }`}
                title="카드 뷰"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-amber-400"
              title={resolvedTheme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              aria-label="화면 테마 전환"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!isDemo && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void runSync(true)}
                className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-sky-400"
                title="Google Drive 동기화"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            )}
          </div>

          {/* 날짜 필터 바 */}
          {showDateBar && (
            <div className="flex items-center gap-2 flex-wrap text-xs pt-1">
              {(
                [
                  ['all', '전체 기간'],
                  ['today', '오늘'],
                  ['7d', '최근 7일'],
                  ['30d', '최근 30일'],
                  ['custom', '직접 선택'],
                ] as const
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDatePreset(preset)}
                  className={`px-3 py-1.5 rounded-full transition-colors ${
                    datePreset === preset
                      ? 'bg-sky-500 text-white font-medium'
                      : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}

              {datePreset === 'custom' && (
                <div className="flex items-center gap-1.5 ml-1">
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs"
                  />
                  <span className="text-slate-500">~</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs"
                  />
                </div>
              )}
            </div>
          )}
        </header>

        {/* 데모 배너 */}
        {isDemo && (
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-4 sm:px-6 py-2 text-xs text-emerald-200 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              로컬 데모 모드입니다. 자주 찾는 문서, 오래전 문서, 폴더형 태그, PNG/PDF 내보내기를 자유롭게 테스트해 보세요!
            </span>
          </div>
        )}

        {/* 본문 */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto pb-safe">
          {selection.type === 'trash' ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Trash2 className="w-5 h-5 text-rose-400" />
                    휴지통
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {trashedScraps.length}개의 삭제된 스크랩 · Google Drive 정책상 30일 후 자동 영구 삭제됩니다.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-amber-400"
              title={resolvedTheme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
              aria-label="화면 테마 전환"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!isDemo && (
                    <button
                      type="button"
                      disabled={trashLoading}
                      onClick={() => void loadTrash()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 hover:text-white"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${trashLoading ? 'animate-spin' : ''}`} />
                      새로고침
                    </button>
                  )}

                  {trashedScraps.length > 0 &&
                    (!confirmEmptyTrash ? (
                      <button
                        type="button"
                        disabled={trashLoading}
                        onClick={() => setConfirmEmptyTrash(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-medium text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        휴지통 비우기
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-rose-300">모두 영구 삭제할까요?</span>
                        <button
                          type="button"
                          onClick={() => void handleEmptyTrash()}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                        >
                          확인
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmEmptyTrash(false)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs"
                        >
                          취소
                        </button>
                      </div>
                    ))}
                </div>
              </div>

              {trashLoading && trashedScraps.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 py-16 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                  <span>휴지통 목록을 불러오는 중...</span>
                </div>
              ) : trashedScraps.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 py-16 px-4 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-300">휴지통이 비어 있습니다.</p>
                  <p className="text-xs text-slate-500">
                    삭제한 스크랩과 이미지는 이곳에 보관되며 언제든 원래 위치로 복원할 수 있습니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {trashedScraps.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-900/90 border border-slate-800"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            {item.sourceType}
                          </span>
                          <span>{item.createdAt.slice(0, 10)}</span>
                          {item.images.length > 0 && <span>· 이미지 {item.images.length}장</span>}
                        </div>
                        <h3 className="text-sm font-semibold text-white truncate">
                          {item.title || '(제목 없음)'}
                        </h3>
                        {item.content && (
                          <p className="text-xs text-slate-400 line-clamp-1">{item.content}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={trashLoading}
                          onClick={() => void handleRestoreScrap(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/35 text-xs font-medium text-sky-300"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          복원
                        </button>

                        {confirmPermDeleteId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handlePermanentlyDeleteScrap(item)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                            >
                              완전 삭제
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPermDeleteId(null)}
                              className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={trashLoading}
                            onClick={() => setConfirmPermDeleteId(item.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/25 text-xs text-slate-300 hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            영구 삭제
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
                <div>
                  <h2 className="text-lg font-bold text-white">{currentHeading}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{filteredScraps.length}개의 스크랩</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                    aria-label="정렬 기준"
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                  >
                    <option value="newest">최신순</option>
                    <option value="oldest">오래된순</option>
                    <option value="views">조회 많은 순</option>
                    <option value="shares">공유 많은 순</option>
                  </select>

                  {filteredScraps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectionMode) exitSelectionMode();
                        else setSelectionMode(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                        selectionMode
                          ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      {selectionMode ? '선택 완료' : '선택 정리'}
                    </button>
                  )}

                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelection({ type: 'all' });
                        setExtraTags([]);
                        setSortOrder('newest');
                        setSelectedSource('all');
                        setDatePreset('all');
                        setSearchQuery('');
                      }}
                      className="text-xs text-sky-400 hover:underline"
                    >
                      필터 초기화
                    </button>
                  )}
                </div>
              </div>

              {/* 다중 태그 교집합(AND) 필터 바 */}
              {allTags.length > 0 && selection.type !== 'untagged' && (
                <div className="mb-4 flex items-center gap-1.5 flex-wrap text-xs">
                  {selection.type === 'tag' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-500/35 text-sky-300 font-medium">
                      #{selection.tagPath}
                    </span>
                  )}
                  {extraTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-500/35 text-indigo-200 font-medium"
                    >
                      <span className="text-[10px] text-indigo-400">AND</span> #{tag}
                      <button
                        type="button"
                        onClick={() => toggleExtraTag(tag)}
                        className="hover:text-white"
                        aria-label={`${tag} 필터 제거`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  {allTags.filter(
                    (t) =>
                      !extraTags.includes(t) &&
                      !(selection.type === 'tag' && selection.tagPath === t),
                  ).length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) toggleExtraTag(e.target.value);
                      }}
                      aria-label="교집합 태그 추가"
                      className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs text-slate-400 focus:outline-none focus:border-sky-500"
                    >
                      <option value="">+ 태그 교집합 (AND)</option>
                      {allTags
                        .filter(
                          (t) =>
                            !extraTags.includes(t) &&
                            !(selection.type === 'tag' && selection.tagPath === t),
                        )
                        .map((tag) => (
                          <option key={tag} value={tag}>
                            #{tag}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              )}

              {/* 다중 선택 일괄 정리 액션 바 */}
              {selectionMode && (
                <div className="mb-5 p-3.5 rounded-2xl bg-slate-900 border border-sky-500/35 shadow-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-sky-300">
                        {selectedIds.size}건 선택됨
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const visibleIds = filteredScraps.map((s) => s.id);
                          const allSelected =
                            visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
                          setSelectedIds(allSelected ? new Set() : new Set(visibleIds));
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                      >
                        {filteredScraps.length > 0 &&
                        filteredScraps.every((s) => selectedIds.has(s.id))
                          ? '전체 해제'
                          : `현재 목록 전체 선택 (${filteredScraps.length})`}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={exitSelectionMode}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      닫기 (ESC)
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleBulkAddTag(bulkTagInput);
                      }}
                      className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-xs"
                    >
                      <div className="relative flex-1">
                        <Tag className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={bulkTagInput}
                          onChange={(e) => setBulkTagInput(e.target.value)}
                          placeholder="일괄 태그 추가 (예: 개발/AI)"
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={bulkBusy || selectedIds.size === 0 || !bulkTagInput.trim()}
                        className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                      >
                        태그 추가
                      </button>
                    </form>

                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => void handleBulkFavorite()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 border border-amber-500/30 text-xs text-amber-300"
                    >
                      <Star className="w-3.5 h-3.5" />
                      즐겨찾기
                    </button>

                    {!confirmBulkTrash ? (
                      <button
                        type="button"
                        disabled={bulkBusy || selectedIds.size === 0}
                        onClick={() => setConfirmBulkTrash(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-50 border border-rose-500/30 text-xs text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        휴지통 이동
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void handleBulkTrash()}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                        >
                          {selectedIds.size}건 삭제 확인
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBulkTrash(false)}
                          className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                        >
                          취소
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

          {filteredScraps.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 py-16 px-4 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">조건에 맞는 스크랩이 없습니다.</p>
              <p className="text-xs text-slate-500">
                검색어나 날짜·분류 필터를 조정하거나 크롬/웨일 확장에서 새 글을 스크랩해 보세요.
              </p>
            </div>
          ) : selection.type === 'engagement' || sortOrder === 'views' || sortOrder === 'shares' ? (
            // 자주 찾는 문서 / 조회·공유순 정렬은 랭킹 리스트로 바로 표시
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4'
                  : 'space-y-2.5'
              }
            >
              {filteredScraps.map((scrap) => (
                <ScrapCard
                  key={scrap.id}
                  scrap={scrap}
                  isDemo={isDemo}
                  viewMode={viewMode}
                  selectionMode={selectionMode}
                  selected={selectedIds.has(scrap.id)}
                  onToggleSelect={toggleSelectScrap}
                  onOpen={handleOpenScrap}
                  onToggleFavorite={(s) => void handleSaveScrap({ ...s, favorite: !s.favorite })}
                  onClickTag={(tag) => setSelection({ type: 'tag', tagPath: tag })}
                  onOpenExport={(s) => setExportScrapId(s.id)}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-8">
              {groupedByDate.map(([ymd, items]) => (
                <section key={ymd} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <h3 className="text-xs font-semibold text-slate-400 tracking-wide">
                      {formatKoreanDateHeading(ymd)}
                    </h3>
                    <div className="h-px flex-1 bg-slate-800/80" />
                    <span className="text-[11px] text-slate-600">{items.length}건</span>
                  </div>

                  <div
                    className={
                      viewMode === 'grid'
                        ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4'
                        : 'space-y-2.5'
                    }
                  >
                    {items.map((scrap) => (
                      <ScrapCard
                        key={scrap.id}
                        scrap={scrap}
                        isDemo={isDemo}
                        viewMode={viewMode}
                        selectionMode={selectionMode}
                        selected={selectedIds.has(scrap.id)}
                        onToggleSelect={toggleSelectScrap}
                        onOpen={handleOpenScrap}
                        onToggleFavorite={(s) =>
                          void handleSaveScrap({ ...s, favorite: !s.favorite })
                        }
                        onClickTag={(tag) => setSelection({ type: 'tag', tagPath: tag })}
                        onOpenExport={(s) => setExportScrapId(s.id)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* 상세 보기 & 편집 모달 */}
      {activeScrap && (
        <ScrapDetailModal
          scrap={activeScrap}
          allTags={allTags}
          isDemo={isDemo}
          fontSize={fontSize}
          onCycleFontSize={cycleFontSize}
          suspendEscape={Boolean(exportScrap || settingsOpen)}
          onClose={() => setActiveScrapId(null)}
          onSave={handleSaveScrap}
          onDelete={handleDeleteScrap}
          onOpenExport={(s) => setExportScrapId(s.id)}
        />
      )}

      {/* 외부 내보내기(텍스트·PNG·PDF·Google Chat) 모달 */}
      {exportScrap && (
        <ExportModal
          scrap={exportScrap}
          isDemo={isDemo}
          onClose={() => setExportScrapId(null)}
          onNotify={notify}
          onExported={handleExportedScrap}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* 태그 폴더 일괄 관리 모달 */}
      {tagManagerOpen && (
        <TagManagerModal
          allTags={allTags}
          onClose={() => setTagManagerOpen(false)}
          onRenameTag={(oldTag, newTag) =>
            handleBulkTagUpdate(
              (tags) => renameTagInList(tags, oldTag, newTag),
              `#${oldTag} → #${newTag} 이름 변경 완료`,
            )
          }
          onMergeTags={(sourceTag, targetTag) =>
            handleBulkTagUpdate(
              (tags) => mergeTagsInList(tags, sourceTag, targetTag),
              `#${sourceTag} → #${targetTag} 병합 완료`,
            )
          }
          onDeleteTag={(targetTag, includeChildren) =>
            handleBulkTagUpdate(
              (tags) => deleteTagInList(tags, targetTag, includeChildren),
              `#${targetTag} 태그 삭제 완료`,
            )
          }
        />
      )}

      {/* 새 스크랩 / 클립보드 붙여넣기 모달 */}
      {newScrapOpen && (
        <NewScrapModal
          initialDraft={initialPasteDraft}
          allTags={allTags}
          onClose={() => {
            setNewScrapOpen(false);
            setInitialPasteDraft(null);
          }}
          onCreate={handleCreateScrap}
          onNotify={notify}
        />
      )}

      {/* 설정 모달 (저장소 정보 · 단축키 안내 · PC 확장 프로그램 다운로드) */}
      {settingsOpen && (
        <SettingsModal
          isDemo={isDemo}
          userEmail={session?.email ?? ''}
          theme={theme}
          fontSize={fontSize}
          onChangeTheme={setTheme}
          onChangeFontSize={setFontSize}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 토스트 알림 */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-slate-800 border border-slate-700 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
