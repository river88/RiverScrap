import type { ScrapItem } from '@riverscrap/shared';

const DEMO_STORAGE_KEY = 'riverscrap_demo_scraps_v2';

function createSampleSvgBlob(title: string, subtitle: string, startHex: string, endHex: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${startHex}"/>
        <stop offset="100%" stop-color="${endHex}"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="720" rx="32" fill="url(#g)"/>
    <rect x="64" y="64" width="1072" height="592" rx="24" fill="rgba(15,23,42,0.34)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <text x="112" y="290" fill="#ffffff" font-family="sans-serif" font-size="56" font-weight="700">${title}</text>
    <text x="112" y="370" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="32">${subtitle}</text>
    <text x="112" y="590" fill="rgba(255,255,255,0.65)" font-family="sans-serif" font-size="24">RiverScrap Local Demo Sample Image</text>
  </svg>`;
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

const DEMO_IMAGE_BLOBS: Record<string, () => Blob> = {
  'demo-img-1': () =>
    createSampleSvgBlob('2026 AI 에이전트 아키텍처', '페이스북 게시물 첨부 이미지 #1', '#0284c7', '#4f46e5'),
  'demo-img-2': () =>
    createSampleSvgBlob('로컬 우선(Local-First) 동기화 구조', '페이스북 게시물 첨부 이미지 #2', '#0f766e', '#0369a1'),
  'demo-img-3': () =>
    createSampleSvgBlob('글로벌 반도체 분기 실적 차트', '경제 뉴스 기사 대표 이미지', '#1d4ed8', '#7c3aed'),
  'demo-img-4': () =>
    createSampleSvgBlob('성수동 로스터리 카페 위치·메뉴 캡처', '화면 영역 캡처 샘플', '#b45309', '#be123c'),
};

export const INITIAL_DEMO_SCRAPS: ScrapItem[] = [
  {
    id: '20261217_101500_a1b2',
    driveFileId: 'demo-md-1',
    title: '개인용 지식 관리 도구, 왜 클라우드 폴더 기반이 오래 살아남을까?',
    createdAt: '2026-12-17T10:15:00+09:00',
    updatedAt: '2026-12-17T10:15:00+09:00',
    sourceUrl: 'https://www.facebook.com/techwriter/posts/pfbid02demo1',
    normalizedUrl: 'https://www.facebook.com/techwriter/posts/pfbid02demo1',
    sourceType: 'facebook',
    author: '김테크',
    tags: ['개발/AI', '개발/아키텍처', '생산성'],
    favorite: true,
    viewCount: 6,
    shareCount: 2,
    urlHash: 'demo-url-1',
    contentHash: 'demo-content-1',
    images: [
      { filename: '20261217_101500_1.webp', driveFileId: 'demo-img-1', width: 1200, height: 720 },
      { filename: '20261217_101500_2.webp', driveFileId: 'demo-img-2', width: 1200, height: 720 },
    ],
    content:
      '수많은 스크랩 앱을 써봤지만 결국 5년 넘게 남아있는 데이터는 내 구글 드라이브나 로컬 폴더에 마크다운과 이미지 파일로 직접 저장된 것들뿐이었습니다.\n\n서비스가 종료되거나 유료화되어도 내 파일은 그대로 열어서 볼 수 있어야 진짜 내 아카이브가 됩니다. 태그로 분류하되 물리적 폴더는 연월별로 단순하게 가져가는 방식이 가장 유지보수가 쉬웠습니다.',
    memo: 'RiverScrap 설계 방향과 정확히 일치하는 글. 나중에 팀 공유할 때 이미지/PDF 내보내기 테스트해보기!',
  },
  {
    id: '20261216_184022_c3d4',
    driveFileId: 'demo-md-2',
    title: '온디바이스 AI 확산으로 저전력 메모리 수요 급증 전망',
    createdAt: '2026-12-16T18:40:22+09:00',
    updatedAt: '2026-12-16T18:40:22+09:00',
    sourceUrl: 'https://news.example.com/economy/20261216001',
    normalizedUrl: 'https://news.example.com/economy/20261216001',
    sourceType: 'news',
    author: '이경제 기자',
    tags: ['투자/반도체', '개발/AI'],
    favorite: false,
    viewCount: 2,
    shareCount: 1,
    urlHash: 'demo-url-2',
    contentHash: 'demo-content-2',
    images: [
      { filename: '20261216_184022_1.webp', driveFileId: 'demo-img-3', width: 1200, height: 720 },
    ],
    content:
      '스마트폰과 노트북에서 자체적으로 AI 모델을 구동하는 온디바이스 AI 기능이 기본 탑재되면서, 차세대 저전력 고대역폭 메모리 시장이 내년 두 자릿수 성장세를 기록할 것이라는 분석이 나왔습니다.\n\n업계 관계자는 "클라우드 추론 비용을 줄이기 위한 하이브리드 아키텍처가 표준이 되고 있다"고 전했습니다.',
    memo: '4분기 실적 발표 때 관련 수치 다시 체크할 것',
  },
  {
    id: '20261215_091205_e5f6',
    driveFileId: 'demo-md-3',
    title: 'iPhone Safari PWA에서 깔끔하게 동작하는 CSS 체크리스트',
    createdAt: '2026-12-15T09:12:05+09:00',
    updatedAt: '2026-12-15T09:12:05+09:00',
    sourceUrl: 'https://webdev.example.com/ios-pwa-tips',
    normalizedUrl: 'https://webdev.example.com/ios-pwa-tips',
    sourceType: 'web',
    tags: ['개발/웹'],
    favorite: true,
    viewCount: 4,
    shareCount: 0,
    urlHash: 'demo-url-3',
    contentHash: 'demo-content-3',
    images: [],
    content:
      '1. viewport-fit=cover 와 env(safe-area-inset-bottom) 으로 노치/홈 인디케이터 여백 확보하기\n2. 100vh 대신 100dvh 사용해 주소창 변화에 따른 스크롤 튐 방지\n3. 입력창(input) 폰트 크기를 16px 이상으로 지정해 iOS Safari 자동 줌인 방지\n4. 이미지 공유 시 Web Share API(navigator.share)의 files 지원 여부를 확인해 다운로드 폴백 제공',
    memo: '',
  },
  {
    id: '20261212_210510_7788',
    driveFileId: 'demo-md-4',
    title: '성수동 주말 브런치 & 핸드드립 카페 리스트 캡처',
    createdAt: '2026-12-12T21:05:10+09:00',
    updatedAt: '2026-12-12T21:05:10+09:00',
    sourceUrl: 'https://blog.example.com/seongsu-coffee',
    normalizedUrl: 'https://blog.example.com/seongsu-coffee',
    sourceType: 'capture',
    tags: ['생활/맛집'],
    favorite: false,
    viewCount: 1,
    shareCount: 3,
    urlHash: 'demo-url-4',
    contentHash: 'demo-content-4',
    images: [
      { filename: '20261212_210510_1.webp', driveFileId: 'demo-img-4', width: 1200, height: 720 },
    ],
    content: '주차 가능 여부와 주말 웨이팅 시간 정리 표 영역 캡처',
    memo: '토요일 오전 10시 반 전에 가야 자리 있음',
  },
  {
    id: '20261210_142230_9900',
    driveFileId: 'demo-md-5',
    title: '급하게 저장해 둔 미분류 웹 메모',
    createdAt: '2026-12-10T14:22:30+09:00',
    updatedAt: '2026-12-10T14:22:30+09:00',
    sourceUrl: 'https://example.com/quick-note',
    normalizedUrl: 'https://example.com/quick-note',
    sourceType: 'web',
    tags: [],
    favorite: false,
    urlHash: 'demo-url-5',
    contentHash: 'demo-content-5',
    images: [],
    content:
      '태그를 안 달고 Enter로 빠르게 저장한 항목은 좌측 [미분류] 폴더에 자동으로 모입니다. 나중에 모바일에서 보면서 원하는 태그를 추가하면 바로 정리됩니다.',
    memo: '',
  },
  // 오래전 문서 테스트용 샘플 (1달 전 / 6개월 전 / 1년 전 / 그 이전)
  {
    id: '20261015_112000_old1',
    driveFileId: 'demo-md-6',
    title: '가을 제주 동쪽 드라이브 코스 및 오름 추천 정리 (2달 전)',
    createdAt: '2026-10-15T11:20:00+09:00',
    updatedAt: '2026-10-15T11:20:00+09:00',
    sourceUrl: 'https://blog.example.com/jeju-autumn',
    normalizedUrl: 'https://blog.example.com/jeju-autumn',
    sourceType: 'web',
    tags: ['생활/여행'],
    favorite: false,
    viewCount: 3,
    shareCount: 1,
    urlHash: 'demo-url-6',
    contentHash: 'demo-content-6',
    images: [],
    content: '다랑쉬오름 일출 코스, 세화해변 근처 점심 식당, 비자림 산책 동선 정리.',
    memo: '내년 가을 휴가 때 다시 참고',
  },
  {
    id: '20260410_093000_old2',
    driveFileId: 'demo-md-7',
    title: '연말정산 및 절세 계좌(ISA·연금저축) 한도 비교표 (8개월 전)',
    createdAt: '2026-04-10T09:30:00+09:00',
    updatedAt: '2026-04-10T09:30:00+09:00',
    sourceUrl: 'https://news.example.com/tax-isa-guide',
    normalizedUrl: 'https://news.example.com/tax-isa-guide',
    sourceType: 'news',
    tags: ['투자/절세'],
    favorite: true,
    viewCount: 5,
    shareCount: 0,
    urlHash: 'demo-url-7',
    contentHash: 'demo-content-7',
    images: [],
    content: '연금저축 600만원 + IRP 합산 900만원 세액공제 한도 및 ISA 만기 전환 추가 공제 정리.',
    memo: '12월 납입 한도 채우기 전에 꼭 다시 확인',
  },
  {
    id: '20250920_160500_old3',
    driveFileId: 'demo-md-8',
    title: '좋은 코드 리뷰 문화 만들기 — 페이스북 개발자 스레드 요약 (1년 전)',
    createdAt: '2025-09-20T16:05:00+09:00',
    updatedAt: '2025-09-20T16:05:00+09:00',
    sourceUrl: 'https://www.facebook.com/devgroup/posts/pfbid02old3',
    normalizedUrl: 'https://www.facebook.com/devgroup/posts/pfbid02old3',
    sourceType: 'facebook',
    author: '박리드',
    tags: ['개발/아키텍처'],
    favorite: false,
    urlHash: 'demo-url-8',
    contentHash: 'demo-content-8',
    images: [],
    content: 'PR 크기를 300줄 이내로 유지하고, Nit(사소한 제안)과 Blocker(필수 수정)를 명확히 구분해 주는 것만으로도 리뷰 속도가 2배 빨라집니다.',
    memo: '',
  },
  {
    id: '20240512_141000_old4',
    driveFileId: 'demo-md-9',
    title: '장기 투자자가 시장 급락장에서 지켜야 할 5가지 원칙 (2년 이전)',
    createdAt: '2024-05-12T14:10:00+09:00',
    updatedAt: '2024-05-12T14:10:00+09:00',
    sourceUrl: 'https://news.example.com/long-term-investing',
    normalizedUrl: 'https://news.example.com/long-term-investing',
    sourceType: 'news',
    tags: ['투자/원칙'],
    favorite: false,
    urlHash: 'demo-url-9',
    contentHash: 'demo-content-9',
    images: [],
    content: '현금 비중 유지, 분할 매수 기준 사전 기록, 레버리지 금지, 기업 펀더멘털 재점검 체크리스트.',
    memo: '흔들릴 때마다 꺼내 보기',
  },
];

export function loadDemoScraps(): ScrapItem[] {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return INITIAL_DEMO_SCRAPS;
    return JSON.parse(raw) as ScrapItem[];
  } catch {
    return INITIAL_DEMO_SCRAPS;
  }
}

export function saveDemoScraps(scraps: ScrapItem[]): void {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(scraps));
}

const DEMO_TRASH_STORAGE_KEY = 'riverscrap_demo_trash_v1';

export function resetDemoScraps(): ScrapItem[] {
  localStorage.removeItem(DEMO_STORAGE_KEY);
  localStorage.removeItem(DEMO_TRASH_STORAGE_KEY);
  return INITIAL_DEMO_SCRAPS;
}

export function loadDemoTrashedScraps(): ScrapItem[] {
  try {
    const raw = localStorage.getItem(DEMO_TRASH_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as ScrapItem[];
  } catch {
    return [];
  }
}

export function saveDemoTrashedScraps(scraps: ScrapItem[]): void {
  localStorage.setItem(DEMO_TRASH_STORAGE_KEY, JSON.stringify(scraps));
}

const dynamicDemoBlobs = new Map<string, Blob>();

export function registerDemoImageBlob(driveFileId: string, blob: Blob): void {
  dynamicDemoBlobs.set(driveFileId, blob);
}

export function loadDemoImageBlob(driveFileId: string): Blob | null {
  const dynamic = dynamicDemoBlobs.get(driveFileId);
  if (dynamic) return dynamic;
  const factory = DEMO_IMAGE_BLOBS[driveFileId];
  return factory ? factory() : null;
}
