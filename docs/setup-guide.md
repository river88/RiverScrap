# RiverScrap — 개발 환경 및 외부 서비스 사전 준비 가이드

> **대상 환경**: Windows (Node.js / Git) + GitHub + Vercel (무료) + Google Cloud Console (무료) + Chrome / Naver Whale / iPhone Safari  
> **목적**: 코드 구현 전후로 필요한 외부 계정 연동(GitHub, Vercel, Google OAuth)과 로컬/브라우저 설치 과정을 처음부터 끝까지 빠짐없이 따라 할 수 있도록 정리한 문서입니다.

---

## 0. 준비물 체크리스트

먼저 아래 도구와 계정이 준비되어 있는지 확인합니다.

- [x] **Node.js (v20 이상)** 및 **npm** — 현재 PC 확인 완료 (`Node v22.17.0`, `npm 10.9.2`)
- [ ] **Git** — GitHub 연동용 (미설치 시 [git-scm.com](https://git-scm.com/)에서 설치)
- [ ] **Google 계정** — 실제 스크랩을 저장할 Google Drive 보유 계정 (Google Cloud Console도 동일 계정 사용 권장)
- [ ] **GitHub 계정** — 소스 코드 관리 및 Vercel 자동 배포 연동용
- [ ] **Vercel 계정** — 무료 Hobby 플랜 (GitHub 계정으로 간편 가입)

> **추천 작업 순서**:  
> `Step 1 (GitHub)` → `Step 2 (Vercel 도메인 확보)` → `Step 3 (Google Cloud OAuth)` → `Step 4 (Vercel 환경 변수)` → `Step 5 (로컬 설정)`  
> Vercel 프로젝트를 먼저 만들어 도메인 주소(`https://xxx.vercel.app`)를 받아두면, Google Cloud 설정을 한 번에 끝낼 수 있어 편리합니다.

---

## Step 1. GitHub 저장소 생성 및 로컬 연결

1. [GitHub](https://github.com)에 로그인한 뒤 우측 상단 **`+` → `New repository`**를 클릭합니다.
2. 아래 내용으로 저장소를 생성합니다.
   - **Repository name**: `RiverScrap` (원하는 이름)
   - **Visibility**: **`Private`** 선택 권장 *(개인 프로젝트이므로 비공개로 두어도 Vercel 무료 플랜과 정상 연동됩니다)*
   - `Add a README file` / `.gitignore` 등은 체크하지 않고 빈 저장소로 생성합니다.
3. 생성 후 표시되는 저장소 주소(예: `https://github.com/<아이디>/RiverScrap.git`)를 복사해 둡니다.
4. 나중에 Step 1 코드 스캐폴딩이 끝나면 PowerShell에서 아래 명령으로 첫 푸시를 진행합니다.
   ```powershell
   cd e:\AGWork\Scrap
   git init
   git branch -M main
   git remote add origin https://github.com/<아이디>/RiverScrap.git
   git add .
   git commit -m "chore: initial RiverScrap setup"
   git push -u origin main
   ```
> **보안 주의**: `.env`, `.env.local` 같은 비밀 키 파일은 `.gitignore`에 등록되어 GitHub에 절대 올라가지 않도록 구성할 예정입니다.

---

## Step 2. Vercel 프로젝트 연결 및 도메인 확보

*(참고: GitHub에 첫 코드가 푸시된 직후 진행하시면 됩니다.)*

1. [Vercel](https://vercel.com)에 접속해 **`Continue with GitHub`**로 로그인합니다.
2. 대시보드에서 **`Add New...` → `Project`**를 클릭합니다.
3. `Import Git Repository` 목록에서 방금 만든 **`RiverScrap`** 저장소 옆의 **`Import`**를 클릭합니다.
   - Private 저장소가 안 보이면 `Adjust GitHub App Permissions`를 눌러 `RiverScrap` 저장소 접근을 허용합니다.
4. **Configure Project** 화면에서 모노레포 설정을 아래와 같이 맞춥니다.
   - **Project Name**: `river-scrap` (이 이름이 기본 도메인이 됩니다 → `https://river-scrap.vercel.app`)
   - **Framework Preset**: `Vite`
   - **Root Directory**: **`apps/web`** (`Edit` 버튼 클릭 후 `apps/web` 선택)
   - **Build and Output Settings** (기본값 확인):
     - Build Command: `npm run build`
     - Output Directory: `dist`
     - Install Command: `npm install`
   - *(Vercel은 기본적으로 Root Directory 바깥의 `packages/shared` 워크스페이스 파일도 빌드에 자동 포함합니다.)*
5. 일단 **`Deploy`**를 눌러 배포를 진행하고, 생성된 **Production URL**을 메모해 둡니다.
   - 예시: `https://river-scrap.vercel.app`  
   *(환경 변수를 넣기 전이라 첫 배포 후 로그인 기능은 Step 4 완료 뒤 정상 작동합니다.)*

---

## Step 3. Google Cloud Console 설정 (핵심)

Google Drive에 파일을 저장하고, **7일 로그인 만료 제한을 해제**하기 위한 설정입니다.  
*(Google Cloud 화면은 최근 `Google Auth Platform` UI로 개편되어, 신·구 메뉴명을 함께 적어두었습니다.)*

### 3-1. 새 프로젝트 생성
1. [Google Cloud Console](https://console.cloud.google.com/)에 본인 Google 계정으로 로그인합니다.
2. 상단 좌측의 **프로젝트 선택 드롭다운** → 우측 상단 **`새 프로젝트(New Project)`** 클릭.
3. 프로젝트 이름에 **`RiverScrap`** 입력 후 **`만들기(Create)`** 클릭.
4. 생성이 끝나면 상단 프로젝트 선택기에서 **`RiverScrap`** 프로젝트가 선택되어 있는지 확인합니다.

### 3-2. Google Drive API 활성화
1. 좌측 메뉴(☰) → **`API 및 서비스` → `라이브러리(Library)`** 이동.
2. 검색창에 **`Google Drive API`** 입력 후 클릭.
3. 파란색 **`사용(Enable)`** 버튼 클릭.

### 3-3. OAuth 동의 화면(Google Auth Platform) 구성
1. 좌측 메뉴(☰) → **`API 및 서비스` → `OAuth 동의 화면`** (또는 **`Google Auth Platform` → `개요/시작하기`**) 이동.
2. 초기 마법사가 뜨면 아래대로 입력합니다.
   - **앱 정보 (브랜딩 / Branding)**:
     - 앱 이름: `RiverScrap`
     - 사용자 지원 이메일: 본인 Gmail 선택
     - 개발자 연락처 이메일: 본인 Gmail 입력
   - **대상 (Audience)**:
     - **`외부(External)`** 선택 후 생성 완료
3. **데이터 액세스 (범위 / Scopes) 추가**:
   - 좌측 메뉴 **`데이터 액세스(Data Access)`** (구 UI: OAuth 동의 화면 편집 → 범위 단계) → **`범위 추가 또는 삭제`** 클릭.
   - 아래 3개 범위를 체크(또는 하단 수동 추가 입력란에 붙여넣고 테이블에 추가)한 뒤 **업데이트 → 저장**:
     - `openid`
     - `https://www.googleapis.com/auth/userinfo.email`
     - **`https://www.googleapis.com/auth/drive.file`**
   > ⚠️ **중요**: 전체 드라이브 권한(`.../auth/drive`)을 선택하면 구글 정식 보안 심사가 필요합니다. 반드시 앱이 생성한 폴더/파일만 접근하는 **`drive.file`**만 선택하세요.

### 3-4. ★ 7일 로그인 만료 없애기 (프로덕션 전환)
1. 좌측 메뉴 **`대상(Audience)`** (구 UI: `OAuth 동의 화면`)으로 이동합니다.
2. **게시 상태(Publishing status)** 항목이 `테스트 중(Testing)`으로 되어 있습니다.
3. **`앱 게시(Publish App)`** 버튼을 클릭하고 확인 팝업에서 **`확인`**을 눌러 **`프로덕션(In Production)`** 상태로 전환합니다.
   - `drive.file`은 **비민감(Non-sensitive) 권한**이므로 복잡한 앱 심사 없이 프로덕션으로 전환되며, 이때부터 발급되는 Refresh Token은 **7일 만료 제한이 사라집니다.**
   - *참고*: 본인 계정으로 최초 로그인할 때 "Google에서 확인하지 않은 앱" 안내 화면이 1회 뜰 수 있습니다. 좌측 하단 **`고급(Advanced)` → `RiverScrap(으)로 이동`**을 누르면 정상 통과되며, 이후에는 자동 갱신되므로 다시 뜨지 않습니다.

### 3-5. OAuth 클라이언트 ID 및 비밀번호 발급
1. 좌측 메뉴 **`클라이언트(Clients)`** (구 UI: `API 및 서비스` → `사용자 인증 정보`)로 이동합니다.
2. 상단 **`+ 클라이언트 만들기`** (구 UI: `+ 사용자 인증 정보 만들기` → `OAuth 클라이언트 ID`) 클릭.
3. 아래 항목을 정확히 입력합니다.
   - **애플리케이션 유형**: **`웹 애플리케이션(Web application)`**
   - **이름**: `RiverScrap Web & Extension`
   - **승인된 자바스크립트 원본 (Authorized JavaScript origins)** — 2개 추가:
     1. `http://localhost:5173`
     2. `https://<본인-vercel-도메인>.vercel.app` *(예: `https://river-scrap.vercel.app`, 끝에 `/` 없음)*
   - **승인된 리디렉션 URI (Authorized redirect URIs)** — 2개 추가:
     1. `http://localhost:5173/auth/callback`
     2. `https://<본인-vercel-도메인>.vercel.app/auth/callback`
4. **`만들기(Create)`**를 클릭합니다.
5. 생성 완료 팝업에 나오는 아래 2개 값을 안전한 메모장에 복사해 둡니다.
   - **클라이언트 ID**: `xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com`
   - **클라이언트 보안 비밀번호 (Client Secret)**: `GOCSPX-xxxxxxxxxxxxxxxxxxxxxxxx`

---

## Step 4. Vercel 환경 변수 등록

1. [Vercel 대시보드](https://vercel.com) → **`river-scrap`** 프로젝트 선택.
2. 상단 **`Settings`** 탭 → 좌측 **`Environment Variables`** 메뉴 이동.
3. 아래 **4개의 환경 변수**를 추가합니다 (`Production`, `Preview`, `Development` 3개 환경 모두 체크 권장).

| Key (변수명) | Value (입력할 값) | 설명 |
| :--- | :--- | :--- |
| `GOOGLE_CLIENT_ID` | Step 3-5에서 복사한 **클라이언트 ID** | 서버 API용 Google Client ID |
| `GOOGLE_CLIENT_SECRET` | Step 3-5에서 복사한 **클라이언트 보안 비밀번호** | 서버 API 전용 비밀 키 (외부 비공개) |
| `ALLOWED_EMAIL` | 본인 Gmail 주소 (예: `myname@gmail.com`) | **개인 전용 잠금** — 이 이메일만 로그인 허용 |
| `VITE_GOOGLE_CLIENT_ID` | Step 3-5에서 복사한 **클라이언트 ID** | 프론트엔드 로그인 요청용 공개 ID |

4. 환경 변수 저장 후, 상단 **`Deployments`** 탭 → 최신 배포 우측 `...` 메뉴 → **`Redeploy`**를 실행해야 새 환경 변수가 적용됩니다.

---

## Step 5. 로컬 개발 환경 변수 설정 (개발 테스트 시)

로컬 PC에서 직접 개발 서버를 띄워 테스트할 때 사용할 환경 변수 파일입니다. *(Step 1~3 코드 작성 시 `.env.example` 템플릿을 함께 만들어 드립니다.)*

### 5-1. 웹 뷰어 & API (`apps/web/.env.local`)
```env
GOOGLE_CLIENT_ID=여기에_클라이언트_ID_입력
GOOGLE_CLIENT_SECRET=여기에_클라이언트_보안_비밀번호_입력
ALLOWED_EMAIL=본인_구글_이메일@gmail.com
VITE_GOOGLE_CLIENT_ID=여기에_클라이언트_ID_입력
```

### 5-2. 브라우저 확장 프로그램 (`apps/extension/.env.local`)
```env
# 배포된 Vercel 주소 (로컬 테스트 시 http://localhost:5173 사용 가능)
VITE_APP_URL=https://river-scrap.vercel.app
```

---

## Step 6. Chrome & 네이버 웨일 확장 프로그램 설치 (개인용 개발자 모드)

확장 프로그램 코드가 빌드되면(`apps/extension/dist` 폴더 생성), 각 PC의 브라우저에 아래처럼 로드합니다.

### 6-1. Chrome 설치
1. 주소창에 `chrome://extensions` 입력 후 이동.
2. 우측 상단 **`개발자 모드`** 스위치 켜기.
3. 좌측 상단 **`압축해제된 확장 프로그램을 로드합니다`** 클릭.
4. `e:\AGWork\Scrap\apps\extension\dist` 폴더 선택 → 툴바 우측 퍼즐 아이콘에서 **RiverScrap** 핀(고정) 클릭.

### 6-2. 네이버 웨일(Naver Whale) 설치
1. 주소창에 `whale://extensions` 입력 후 이동.
2. 우측 상단 **`개발자 모드`** 스위치 켜기.
3. 좌측 상단 **`압축해제된 확장 앱 로드`** 클릭.
4. 동일한 `e:\AGWork\Scrap\apps\extension\dist` 폴더 선택 → 툴바에 고정.

### 6-3. 집/회사 등 다른 PC에서 설치·업데이트하기
* **방법 A (Git 사용 PC)**: `git pull` → `npm install` → `npm run build` 후 브라우저 확장 화면에서 **새로고침(↻)** 아이콘 클릭.
* **방법 B (개발 도구 없는 PC)**: 빌드된 `dist` 폴더만 압축해서 옮긴 뒤 원하는 위치에 풀고 위 6-1 / 6-2대로 로드하면 Node.js 없이도 바로 동작합니다.

---

## Step 7. iPhone 바탕화면(PWA) 추가 방법

1. iPhone에서 반드시 **Safari 앱**을 열고 `https://<본인-vercel-도메인>.vercel.app`에 접속합니다. *(iOS 홈 화면 앱 추가는 Safari 기준이 가장 안정적입니다.)*
2. 하단 중앙의 **공유 버튼**(네모에서 위로 화살표 나오는 아이콘)을 탭합니다.
3. 메뉴를 아래로 내려 **`홈 화면에 추가`**를 탭합니다.
4. 이름을 **`RiverScrap`**으로 확인하고 우측 상단 **`추가`**를 누릅니다.
5. 바탕화면에 생긴 **RiverScrap 아이콘**을 실행해 Google 로그인을 1회 완료하면 끝입니다.

---

## 8. 자주 발생하는 오류 트러블슈팅

| 증상 / 오류 메시지 | 원인 및 해결 방법 |
| :--- | :--- |
| **`Error 400: redirect_uri_mismatch`** | Google Cloud OAuth 클라이언트에 등록한 리디렉션 URI와 실제 접속 주소가 1글자라도 다를 때 발생합니다. `http`/`https`, 도메인 철자, 끝에 슬래시(`/`)가 붙지 않았는지 확인하세요. |
| **`403 Forbidden (Unauthorized email)`** | Vercel `ALLOWED_EMAIL` 값과 로그인한 Google 계정이 다를 때 발생합니다. 오타나 공백이 없는지 확인 후 Vercel에서 Redeploy 하세요. |
| **여전히 7일 뒤에 로그인이 풀림** | Google Cloud를 `프로덕션`으로 전환하기 **전에** 발급받은 Refresh Token이 남아 있는 경우입니다. 로그아웃 후 다시 1회 로그인하면 새 영구 토큰으로 교체됩니다. |
| **확장 프로그램 로그인 탭이 안 닫힘** | `apps/extension/.env.local`의 `VITE_APP_URL`이 실제 배포된 Vercel 도메인과 정확히 일치하는지 확인 후 확장 프로그램을 다시 빌드·새로고침하세요. |
