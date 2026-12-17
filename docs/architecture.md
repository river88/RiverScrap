# RiverScrap — 기술 스택 및 시스템 아키텍처 설계서

> **작성일**: 2026-12-17  
> **기반 문서**: [requirements.md](./requirements.md)

---

## 1. 기술 스택 선정

확장 프로그램과 웹 뷰어가 모두 **TypeScript + React + Tailwind CSS** 기반으로 동작하도록 통일하여, 데이터 모델·마크다운 파서·Google Drive 클라이언트를 **공용 패키지(`packages/shared`)**로 100% 재사용합니다.

| 영역 | 기술 스택 | 선정 이유 |
| :--- | :--- | :--- |
| **모노레포** | npm workspaces + TypeScript | Windows 환경에서 추가 도구 없이 바로 실행, Vercel 빌드 호환성 우수 |
| **브라우저 확장 (`apps/extension`)** | Manifest V3, Vite, React 18, Tailwind CSS | Chrome · Naver Whale 100% 공용 빌드, Shadow DOM 격리로 대상 웹페이지 CSS 간섭 방지 |
| **콘텐츠 추출** | `@mozilla/readability`, 자체 Facebook DOM 파서, Canvas WebP 인코더 | 뉴스/블로그 본문 정제 검증됨, 외부 서버 없이 브라우저 내에서 이미지 최적화 완료 |
| **웹 뷰어 & PWA (`apps/web`)** | Vite, React 19, Tailwind CSS, `vite-plugin-pwa`, `idb` (IndexedDB), `html-to-image`, `jspdf` | 빠르고 가벼운 반응형 UI, iPhone Safari 홈 화면 추가(PWA), 로컬 고속 캐시 및 클라이언트 이미지/PDF 내보내기 지원 |
| **인증 프록시 (`apps/web/api`)** | Vercel Serverless Functions (Node.js) | Google OAuth `client_secret` 안전 보관 + 본인 이메일 화이트리스트 검증 (무료 플랜) |
| **클라우드 저장소** | Google Drive API v3 (`drive.file` 권한) | 보유 용량 활용, 7일 토큰 만료 없음(프로덕션 전환), 드라이브에서 직접 `.md`/`.webp` 열람 가능 |

---

## 2. 프로젝트 폴더 구조

```text
e:\AGWork\Scrap\
├── package.json                      # npm workspaces 루트 스크립트
├── tsconfig.base.json                # 공용 TypeScript 설정
├── docs/
│   ├── requirements.md               # 기능 요구 사항 명세서
│   └── architecture.md               # 본 설계서
├── packages/
│   └── shared/                       # [공용 패키지] 확장 + 웹 뷰어 공통 모듈
│       └── src/
│           ├── types.ts              # ScrapItem, ScrapFrontmatter, TagTreeNode 등
│           ├── markdown.ts           # YAML Frontmatter + 본문 직렬화/파싱
│           ├── normalize.ts          # URL 정규화(트래킹 파라미터 제거) & SHA-256 해시
│           ├── drive-client.ts       # Google Drive API v3 래퍼 (폴더/업로드/조회/삭제/중복체크)
│           └── tags.ts               # 계층형 태그('/') 트리 빌더 및 일괄 변경/병합 로직
├── apps/
│   ├── extension/                    # [크롬 & 네이버 웨일 확장 프로그램]
│   │   ├── manifest.json             # Manifest V3 정의
│   │   ├── vite.config.ts            # background / content / popup 멀티 엔트리 빌드
│   │   └── src/
│   │       ├── background/           # Service Worker (Drive 업로드, 토큰 갱신, 단축키, 영역 캡처, 우클릭)
│   │       ├── content/              # 페이지 주입 스크립트 (Shadow DOM 팝오버, 피커, 드래그 버튼, 캡처 오버레이)
│   │       │   ├── extractors/       # facebook.ts, news.ts, element.ts
│   │       │   ├── image-optimizer.ts# 이미지 fetch → Canvas 리사이즈(최대 2000px) → WebP 변환
│   │       │   └── auth-handoff.ts   # Vercel 로그인 완료 탭 → 확장 프로그램 안전 토큰 전달
│   │       └── popup/                # 툴바 아이콘 팝업 (피커 실행, 기사 전체, 영역 캡처, 최근 목록, 로그인)
│   └── web/                          # [PC 웹 & iPhone PWA 뷰어 + Vercel API]
│       ├── vercel.json               # SPA 라우팅 및 API 설정
│       ├── api/                      # Vercel Serverless Functions
│       │   └── auth/
│       │       ├── exchange.ts       # OAuth Code + PKCE → 토큰 발급 + 본인 이메일 검증
│       │       └── refresh.ts        # Refresh Token → 새 Access Token 발급 + 이메일 재검증
│       └── src/
│           ├── auth/                 # 동일 창 Redirect OAuth 흐름 (iPhone PWA 호환)
│           ├── sync/                 # Google Drive → IndexedDB 증분 동기화 및 이미지 Blob 캐시
│           ├── export/               # 외부 내보내기 (텍스트 공유, PNG 카드 렌더링, PDF 생성, Web Share API)
│           ├── components/           # 폴더형 태그 사이드바, 타임라인/캘린더, 카드/리스트, 이미지 라이트박스
│           └── pages/                # 대시보드, 스크랩 상세/편집, 태그 관리, 로그인 콜백
```

---

## 3. 인증(OAuth) 아키텍처 — 크롬·웨일·아이폰 100% 공용 설계

크롬과 네이버 웨일 간의 `chrome.identity` 호환성 차이 및 iPhone PWA 팝업 차단 문제를 원천적으로 없애기 위해 **Vercel 웹 콜백 단일 경로**로 통합합니다.

### 3.1 인증 흐름
```mermaid
sequenceDiagram
    participant Client as 크롬/웨일 확장 또는 iPhone PWA
    participant Google as Google OAuth
    participant Vercel as Vercel API (/api/auth/*)
    participant Drive as Google Drive API

    Client->>Google: 1. 로그인 요청 (PKCE code_challenge, scope: openid email drive.file)
    Google-->>Client: 2. /auth/callback?code=... 로 리다이렉트 (동일 창)
    Client->>Vercel: 3. POST /api/auth/exchange (code, code_verifier)
    Vercel->>Google: 4. client_secret 첨부해 토큰 교환
    Google-->>Vercel: 5. access_token, refresh_token, id_token
    Vercel->>Vercel: 6. id_token 이메일 == ALLOWED_EMAIL 검증
    Vercel-->>Client: 7. 검증 통과 시 토큰 반환 (확장은 Content Script로 안전 전달 후 탭 자동 닫힘)
    Client->>Drive: 8. access_token으로 직접 파일 업로드/조회
    Note over Client,Vercel: access_token(1시간) 만료 시 POST /api/auth/refresh로 자동 갱신 (7일 만료 없음)
```

### 3.2 이 구조의 장점
1. **크롬·웨일·모바일 모두 Redirect URI 1개**(`https://<도메인>.vercel.app/auth/callback`)만 등록하면 끝.
2. **확장 ID 의존성 제거**: 여러 PC에서 로컬 압축해제 로드를 하더라도 확장 ID가 달라도 문제없이 로그인 동작.
3. **iPhone PWA 완벽 호환**: 팝업 창 없이 동일 창 리다이렉트로 로그인 후 홈 화면 앱으로 매끄럽게 복귀.
4. **철저한 개인 보안**: `GOOGLE_CLIENT_SECRET`과 `ALLOWED_EMAIL`은 Vercel 서버 환경 변수에만 존재하며, 타인이 Google 로그인을 시도해도 6단계에서 즉시 `403 Forbidden`으로 차단.

---

## 4. 데이터 포맷 및 Google Drive 저장 설계

### 4.1 파일명 및 폴더 규칙
* 루트 폴더: `RiverScrap/`
* 월별 하위 폴더: `RiverScrap/YYYY-MM/` (예: `RiverScrap/2026-12/`)
* 이미지 하위 폴더: `RiverScrap/YYYY-MM/images/`
* 스크랩 파일명: `YYYYMMDD_HHMMSS_<출처>_<짧은제목>.md`
  - 예: `20261217_103021_facebook_AI트렌드정리.md`
  - 이미지 파일명: `20261217_103021_1.webp`, `20261217_103021_2.webp`

### 4.2 마크다운(`.md`) 문서 포맷
Google Drive에서 직접 열어도 읽기 편하고, 뷰어에서 파싱하기 쉽도록 YAML Frontmatter 표준을 사용합니다.

```markdown
---
id: "20261217_103021_a8f3"
title: "AI 에이전트 트렌드 정리"
createdAt: "2026-12-17T10:30:21+09:00"
updatedAt: "2026-12-17T10:30:21+09:00"
sourceUrl: "https://www.facebook.com/example/posts/pfbid02..."
normalizedUrl: "https://www.facebook.com/example/posts/pfbid02..."
sourceType: "facebook"
author: "홍길동"
tags:
  - "개발/AI"
  - "투자"
favorite: false
urlHash: "9f86d081884c..."
contentHash: "e3b0c44298fc..."
images:
  - filename: "20261217_103021_1.webp"
    driveFileId: "1AbCdEfGhIjKlMnOpQrStUv"
    width: 1440
    height: 1080
---

여기에 스크랩된 게시물 본문 텍스트가 그대로 저장됩니다.

## 메모
주말에 다시 읽어볼 내용

## 이미지
![image 1](./images/20261217_103021_1.webp)
```

### 4.3 Google Drive `appProperties` 활용 (빠른 중복 체크 & 증분 동기화)
각 `.md` 파일에 아래 핵심 메타데이터를 `appProperties`로 저장합니다.

| Key | 용도 |
| :--- | :--- |
| `rsType` | `"scrap"` (우리 앱이 생성한 스크랩 마크다운 파일 식별) |
| `rsId` | 스크랩 고유 ID |
| `urlHash` | 정규화 URL의 SHA-256 앞 32자 (멀티 기기 즉시 중복 체크 쿼리용) |
| `contentHash` | 본문+이미지 지문의 SHA-256 앞 32자 (동일 내용 즉시 체크 쿼리용) |

* **중복 체크 쿼리 예시 (0.2~0.3초)**:
  `trashed = false and appProperties has { key='rsType' and value='scrap' } and (appProperties has { key='urlHash' and value='...' } or appProperties has { key='contentHash' and value='...' })`
* **웹 뷰어 증분 동기화**:
  - 로컬 IndexedDB에 `lastSyncTime` 저장
  - 접속/새로고침 시 `modifiedTime > lastSyncTime`인 파일만 내려받아 반영
  - 삭제된 파일 감지: 전체 활성 `driveFileId` 목록만 경량 조회(`fields=files(id,modifiedTime)`)하여 로컬 캐시에만 남은 삭제 항목 자동 정리

---

## 5. 이미지 최적화, iPhone 표시 및 외부 내보내기 설계

1. **수집 시점 최적화 (확장 프로그램)**
   - 페이스북 등 로그인 세션이 필요한 이미지는 Content Script / Service Worker에서 현재 브라우저 쿠키 컨텍스트로 `fetch` (CORS 차단 시 `chrome.runtime` 백그라운드 `fetch`로 우회 — 확장 프로그램 `host_permissions`로 모든 이미지 원본 바이트 안전 확보).
   - `OffscreenCanvas` / `HTMLCanvasElement`로 긴 변 최대 **2000px** 리사이징 → `image/webp` (품질 `0.85`, 화면 캡처는 `0.92`) 변환.
2. **열람 시점 표시 (PC 웹 & iPhone PWA)**
   - Drive API (`GET /drive/v3/files/{fileId}?alt=media`)로 OAuth 토큰을 실어 Blob 수신.
   - 수신한 이미지 Blob을 브라우저 **IndexedDB 이미지 캐시**(용량 상한 관리 예: 최근 열람 200MB LRU)에 저장하고 `URL.createObjectURL`로 렌더링 → iPhone Safari/PWA에서 엑박 없이 즉각 표시.
3. **외부 내보내기 및 공유 (PC & iPhone PWA)**
   - **텍스트 전용 스크랩**: 제목 + 본문 + 출처 URL을 정리해 원클릭 복사(PC) 또는 `navigator.share({ text })`(모바일 공유 시트)로 전송.
   - **전체 이미지(PNG) 변환**: 공유 전용 카드 레이아웃(이미 로컬 Blob URL로 불러온 이미지를 사용해 CORS 문제 없음)을 `html-to-image`로 고해상도 PNG 1장으로 렌더링 → PC는 다운로드/클립보드 이미지 복사, iPhone은 `navigator.share({ files: [pngFile] })`로 카톡 전송·사진 저장 바로 연결.
   - **PDF 변환**: 글이 길거나 이미지가 여러 장일 때 `jspdf`로 A4 비율 페이지 분할한 `.pdf` 파일 생성 → 다운로드 또는 iOS 공유 시트로 바로 전달.
   - **공유 옵션**: 외부 공유 전 **내 개인 메모 포함/제외**, **출처 링크 포함/제외** 토글 제공.

---

## 6. 구현 전 필요한 외부 계정 설정 체크리스트

> **상세 단계별 안내**: GitHub 저장소 생성, Vercel 모노레포 연결, Google Cloud OAuth(`drive.file` + 프로덕션 전환), 환경 변수, 크롬/웨일 로드, iPhone PWA 추가 절차는 전용 가이드 문서인 [setup-guide.md](./setup-guide.md)에 상세히 정리되어 있습니다.

1. **GitHub + Vercel (무료 Hobby 플랜)**
   - Private GitHub 저장소 생성 후 Vercel 프로젝트 연동 (`Root Directory: apps/web`)
   - 환경 변수 4개 등록: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAIL`, `VITE_GOOGLE_CLIENT_ID`
2. **Google Cloud Console (무료)**
   - 새 프로젝트 생성 (`RiverScrap`) → **Google Drive API** 사용 설정
   - **OAuth 동의 화면**: 외부(External) → 범위(`openid`, `email`, `drive.file`) 추가 → **프로덕션(앱 게시)** 전환 *(7일 만료 해제)*
   - **OAuth 클라이언트 ID (웹 애플리케이션)** 생성 → Redirect URI 등록 (`http://localhost:5173/auth/callback` + 배포된 Vercel URL `/auth/callback`)

---

## 7. 구현 순서 (개발 로드맵)

1. **Step 1 — 모노레포 & `packages/shared` 스캐폴딩**: 공용 타입, 마크다운 파서, URL 정규화/해시, Google Drive API 클라이언트, 태그 트리 유틸리티 구축 및 단위 테스트
2. **Step 2 — `apps/web` 인증 API & 뷰어 MVP**: Vercel OAuth API (`/api/auth/exchange`, `/api/auth/refresh`), PWA 설정, IndexedDB 동기화, 날짜별·폴더형 태그별 조회 및 검색/편집 UI 구현
3. **Step 3 — `apps/extension` 수집기 구현**: Chrome·Whale 공용 Manifest V3 확장, 원클릭 피커, 페이스북/뉴스 추출기, 드래그 퀵 스크랩, 화면 영역 캡처, WebP 최적화, 1초 미리보기 팝오버 & 중복 체크 구현
4. **Step 4 — 실환경 연동 & 검증**: Google Cloud / Vercel 배포 연동 → Chrome, Naver Whale, iPhone Safari PWA 실제 스크랩/동기화/열람 테스트
