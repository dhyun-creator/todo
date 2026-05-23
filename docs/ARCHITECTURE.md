# Todo 앱 아키텍처 문서

**버전:** 1.0  
**작성일:** 2026-05-23  
**앱 버전:** PRD v1.1 (Todo CRUD + 인증)

---

## 목차

1. [전체 구조 개요](#1-전체-구조-개요)
2. [파일 구성](#2-파일-구성)
3. [모듈 의존 관계](#3-모듈-의존-관계)
4. [화면 구조 (SPA 패턴)](#4-화면-구조-spa-패턴)
5. [상태 관리](#5-상태-관리)
6. [데이터 흐름](#6-데이터-흐름)
7. [localStorage 설계](#7-localstorage-설계)
8. [인증 아키텍처](#8-인증-아키텍처)
9. [렌더링 전략](#9-렌더링-전략)
10. [CSS 설계](#10-css-설계)
11. [보안 고려사항 및 한계](#11-보안-고려사항-및-한계)
12. [확장 시 고려사항](#12-확장-시-고려사항)

---

## 1. 전체 구조 개요

```
┌──────────────────────────────────────────────┐
│                  브라우저                     │
│                                              │
│  ┌──────────┐   ┌──────────┐  ┌──────────┐  │
│  │index.html│   │ auth.js  │  │  app.js  │  │
│  │  (구조)  │   │ (인증)   │  │ (Todo+UI)│  │
│  └────┬─────┘   └────┬─────┘  └────┬─────┘  │
│       │              │              │         │
│       └──────────────┴──────────────┘         │
│                      │                        │
│              ┌───────▼────────┐               │
│              │  localStorage  │               │
│              │  (영속 저장소) │               │
│              └────────────────┘               │
└──────────────────────────────────────────────┘
```

**핵심 원칙**
- 서버 없음 — 완전한 클라이언트 사이드 앱
- 빌드 도구 없음 — HTML·CSS·JS 파일 직접 브라우저 로드
- 외부 의존성 없음 — Vanilla JS, 라이브러리 0개
- 영속성은 `localStorage`만 사용

---

## 2. 파일 구성

```
project/
├── index.html        # 전체 HTML 마크업 (두 화면을 하나의 파일에 포함)
├── style.css         # 전체 스타일 (CSS 커스텀 프로퍼티 기반 디자인 시스템)
├── auth.js           # 인증 모듈 (등록·로그인·세션·유효성 검사)
├── app.js            # Todo 모듈 + UI 이벤트 핸들러 + 렌더링
└── docs/
    ├── PRD.md        # 제품 요구사항 문서
    ├── API.md        # 내부 함수 API 레퍼런스
    └── ARCHITECTURE.md  # 이 문서
```

### 역할 분리 원칙

| 파일 | 담당 |
|------|------|
| `index.html` | DOM 구조 선언, 이벤트 훅 연결 (onsubmit, onclick) |
| `style.css` | 모든 시각적 표현. JS가 class만 추가/제거, 스타일 직접 변경 안 함 |
| `auth.js` | 인증 도메인만 담당. DOM 접근 없음 |
| `app.js` | Todo 도메인 + DOM 렌더링 + UI 전환. auth.js 함수를 호출 |

---

## 3. 모듈 의존 관계

```
index.html
  │
  ├── <script src="auth.js">   ← 먼저 로드
  │     └── 전역 함수 노출:
  │           register(), login(), logout()
  │           getCurrentUser()
  │           validateEmail(), validatePassword()
  │
  └── <script src="app.js">   ← 나중에 로드 (auth.js 의존)
        └── auth.js 함수 직접 호출
              init() → getCurrentUser()
              handleLogin() → login()
              handleSignup() → register(), login()
              handleLogout() → logout()
```

두 JS 파일은 ES 모듈(`import/export`)을 사용하지 않고 전역 스코프를 공유한다. `auth.js`가 반드시 먼저 로드되어야 `app.js`의 실행 시점에 인증 함수가 존재한다.

---

## 4. 화면 구조 (SPA 패턴)

HTML은 두 개의 최상위 화면 컨테이너를 포함한다. 화면 전환은 `.hidden` 클래스 토글로만 처리하며 페이지 이동은 없다.

```
body
 ├── #auth-screen.auth-screen          ← 인증 화면
 │    └── .auth-card
 │         ├── .auth-logo              (로고 + 앱 이름)
 │         ├── .auth-tabs              (로그인 / 회원가입 탭)
 │         ├── #login-form.auth-form   (로그인 폼)
 │         └── #signup-form.auth-form  (회원가입 폼, 기본 hidden)
 │
 └── #todo-screen                      ← Todo 메인 화면
      ├── .app-header                  (오렌지 헤더 + 사용자 정보 + 로그아웃)
      └── main.main-content
           ├── #todoForm.input-form    (할 일 입력)
           ├── .filter-tabs            (전체 / 미완료 / 완료)
           ├── .stats-bar              (남은 개수 + 완료 항목 삭제)
           └── #todoList.todo-list     (동적 렌더링 영역)
```

### 화면 전환 로직

```
초기 로드
    │
    ├── getCurrentUser() !== null  →  showTodoScreen(email)
    └── getCurrentUser() === null  →  showAuthScreen()

로그인 성공  →  showTodoScreen(email)
로그아웃     →  showAuthScreen()
```

`showAuthScreen()` / `showTodoScreen()` 두 함수가 각각 상대 화면을 `.hidden`으로 숨기고 자신을 보이게 한다.

---

## 5. 상태 관리

앱 전역 상태는 `app.js`의 모듈 수준 변수 3개로 관리한다.

```javascript
let todos = [];              // 현재 사용자의 Todo 배열 (메모리 캐시)
let currentFilter = 'all';  // UI 필터 상태
let currentUserEmail = null; // 로그인 사용자 식별자
```

**상태 변화 패턴 (단방향)**

```
사용자 액션
    │
    ▼
상태 변경 함수 (addTodo / toggleTodo / deleteTodo / ...)
    │
    ├── todos 배열 변경
    ├── saveTodos() → localStorage 동기화
    └── render() → DOM 전체 재생성
```

`todos` 배열이 단일 진실 공급원(Single Source of Truth)이다. DOM은 항상 `render()` 호출로 `todos`에서 파생되며, DOM을 직접 변형하는 코드는 없다 (인라인 편집 시 일시적 예외).

---

## 6. 데이터 흐름

### Todo 추가 흐름

```
[입력 필드 Enter / 추가 버튼]
        │
        ▼
todoForm submit 이벤트
        │
        ▼
addTodo(text)
  ├── 빈 문자열 → 종료
  ├── createTodo(text) → Todo 객체 생성
  ├── todos.unshift(todo) → 메모리 갱신
  ├── saveTodos() → localStorage 저장
  └── render() → DOM 갱신
```

### 로그인 흐름

```
[로그인 폼 submit]
        │
        ▼
handleLogin(event)
  ├── validateEmail() / validatePassword() 실패 → 에러 메시지 표시, 종료
  └── login(email, password)
        ├── 실패 → errorEl.textContent 갱신, 종료
        └── 성공 → showTodoScreen(email)
                        ├── DOM 화면 전환
                        ├── 사용자 정보 표시
                        └── initTodos(email)
                                └── loadTodos() → render()
```

### 필터 변경 흐름

```
[탭 클릭]
    │
    ▼
click 이벤트 핸들러
    ├── currentFilter = tab.dataset.filter
    └── render()
            └── getFilteredTodos() → todos 배열 필터링 → DOM 재생성
```

---

## 7. localStorage 설계

### 키 구조

```
localStorage
 ├── "todo-users"              → User[] (전체 가입자)
 ├── "todo-session"            → Session | 없음 (로그인 상태)
 └── "todo-app-data-{email}"   → Todo[] (사용자별 데이터)
```

### 사용자 데이터 격리

이메일을 localStorage 키에 직접 포함시켜 사용자별 데이터를 분리한다.

```
todo-app-data-alice@example.com  → Alice의 Todo 목록
todo-app-data-bob@example.com   → Bob의 Todo 목록
```

같은 브라우저에서 여러 계정을 사용하더라도 데이터가 섞이지 않는다.

### 세션 관리

```
로그인 → localStorage['todo-session'] = { email, loggedInAt }
로그아웃 → localStorage.removeItem('todo-session')
새로고침 → init()이 'todo-session' 확인 → 자동 로그인 유지
```

세션 만료 처리는 없다 (MVP). 로그아웃하기 전까지 세션이 유지된다.

---

## 8. 인증 아키텍처

### 패스워드 저장

```
평문 패스워드
      │
      ▼
hashPassword()   ← djb2-XOR 변형 알고리즘
      │
      ▼
16진수 해시 문자열
      │
      ▼
localStorage['todo-users'] → User.passwordHash
```

**해시 알고리즘 (djb2-XOR):**

```javascript
function hashPassword(password) {
  let hash = 5381;
  for (let i = 0; i < password.length; i++) {
    hash = ((hash << 5) + hash) ^ password.charCodeAt(i);
    hash = hash >>> 0;  // 32비트 unsigned 정수 유지
  }
  return hash.toString(16);
}
```

### 접근 제어

별도 라우팅 레이어가 없다. 앱 시작 시 단 한 번 세션을 확인하고 화면을 분기한다.

```javascript
(function init() {
  const user = getCurrentUser();
  if (user) showTodoScreen(user.email);
  else showAuthScreen();
})();
```

`#todo-screen`은 초기에 `.hidden` 클래스를 가지고 있어, JS 없이는 Todo 화면을 볼 수 없다. 단, 브라우저 개발자 도구로 클래스를 제거하면 우회 가능하다 (MVP 한계, 아래 11절 참조).

---

## 9. 렌더링 전략

### 전체 재렌더링 (Full Re-render)

모든 상태 변경 후 `render()`를 호출해 `#todoList` 전체를 다시 그린다.

```javascript
function render() {
  listEl.innerHTML = '';  // 기존 DOM 초기화
  getFilteredTodos().forEach(todo => listEl.appendChild(renderTodoItem(todo)));
  // 통계, 버튼 상태도 갱신
}
```

**선택 이유:** 상태와 DOM의 일관성을 단순하게 보장. Todo 수십 개 수준의 MVP에서 성능 문제 없음.

**단점:** 항목이 수백 개 이상이면 렌더링 비용 증가. 이 경우 가상 DOM 또는 diff 렌더링 도입 검토 필요.

### 인라인 편집 예외

편집 모드(`startEdit`)에서는 `<span.todo-text>`를 `<input>`으로 교체하는 직접 DOM 조작을 사용한다. 편집 확정·취소 시 `render()`로 정상화된다.

### 애니메이션

새 항목 추가 시 CSS `@keyframes slideIn`이 자동 적용된다 (`.todo-item`에 `animation: slideIn 0.2s ease` 부여).

---

## 10. CSS 설계

### 디자인 토큰 (CSS 커스텀 프로퍼티)

모든 색상·반경·그림자는 `:root`의 커스텀 프로퍼티로 중앙 관리한다.

```css
:root {
  --primary: #FF6B35;       /* 메인 오렌지 */
  --primary-hover: #E5531A;
  --primary-light: #FFF0EA; /* 연한 오렌지 배경 */
  --primary-soft: #FFE0D0;
  --bg: #FFF8F5;            /* 크림 배경 */
  --surface: #FFFFFF;       /* 카드 배경 */
  --danger: #E53535;
  --text: #1A1A1A;
  --text-sub: #555;
  --text-muted: #AAA;
  --border: #F0E8E4;
  --radius: 16px;           /* 카드 반경 */
  --radius-sm: 10px;        /* 입력 필드 반경 */
  --shadow: 0 4px 20px rgba(255, 107, 53, 0.08);
  --shadow-card: 0 2px 12px rgba(0, 0, 0, 0.06);
}
```

### 헤더-카드 오버랩 패턴

```
┌────────────────────────────────┐  ← .app-header (오렌지, padding-bottom: 56px)
│  Todo              [사용자]   │
│                               │
│         ┌───────────────────┐ │  ← .main-content (margin-top: -32px)
└─────────┤  [할 일 입력...]  ├─┘
          │                   │
          └───────────────────┘
```

`app-header`의 아랫부분과 `main-content`가 겹쳐져 콘텐츠가 헤더 위로 올라오는 효과를 낸다.

### 컴포넌트 계층

```
Layout
 ├── .auth-screen / .auth-card    ← 인증 화면 컨테이너
 ├── .app-header                  ← 고정 헤더
 └── .main-content                ← 스크롤 영역

UI 컴포넌트
 ├── .btn (base) + .btn-primary / .btn-add / .btn-clear / .btn-logout
 ├── .auth-tab / .tab             ← 탭 버튼
 ├── .auth-input                  ← 인증 폼 입력
 ├── .todo-input                  ← Todo 입력
 └── .todo-item + .todo-checkbox / .todo-text / .todo-actions
```

### 반응형

`@media (max-width: 480px)` 단일 브레이크포인트로 모바일 대응.
- 패딩 축소
- 이메일 텍스트 숨김 (아바타만 표시)
- 액션 버튼 항상 표시 (hover 불필요)

---

## 11. 보안 고려사항 및 한계

| 항목 | 현황 | MVP 수용 여부 |
|------|------|--------------|
| 패스워드 해시 | djb2-XOR (암호학적으로 취약) | ✅ MVP 한정 |
| 패스워드 저장 위치 | 브라우저 localStorage (같은 기기 다른 사용자 접근 가능) | ✅ MVP 한정 |
| XSS | `textContent` 사용으로 HTML 인젝션 차단 | ✅ 안전 |
| CSRF | 서버 없음, 해당 없음 | — |
| 세션 탈취 | localStorage 접근 가능한 JS가 세션 읽기 가능 | ✅ MVP 한정 |
| 접근 제어 우회 | 개발자 도구로 `.hidden` 클래스 제거 시 화면 노출 | ✅ MVP 한정 |
| HTTPS | 정적 파일 배포 시 호스팅 레이어에서 처리 | — |

> **실제 서비스 전환 시 필수 변경 사항**
> 1. 서버 API 도입 + 서버 사이드 인증 (JWT 또는 세션 쿠키)
> 2. 패스워드 해싱을 서버에서 bcrypt/Argon2로 처리
> 3. Todo 데이터를 서버 DB로 이전
> 4. 클라이언트에 패스워드 해시·사용자 목록 노출 제거

---

## 12. 확장 시 고려사항

### 단기 (정적 앱 유지)

| 기능 | 접근법 |
|------|--------|
| 마감일 / 우선순위 | `Todo` 타입에 필드 추가, `renderTodoItem` 확장 |
| 드래그 앤 드롭 | `todos` 배열 순서 변경 + `saveTodos()` + `render()` |
| 다크 모드 | `:root` 커스텀 프로퍼티를 `[data-theme=dark]`로 재정의 |
| 검색 | `getFilteredTodos()`에 텍스트 필터 조건 추가 |

### 장기 (서버 전환)

```
현재                          목표
───────────────────────       ──────────────────────────
localStorage (users)     →    서버 DB (사용자 테이블)
localStorage (session)   →    HTTP-only 쿠키 또는 JWT
localStorage (todos)     →    서버 DB (todo 테이블)
auth.js (클라이언트)     →    서버 인증 API (/auth/login, /auth/register)
app.js (직접 저장)       →    REST API 호출 (fetch)
```

서버 전환 시 `auth.js`와 `app.js`의 저장 계층만 교체하면 UI 레이어(`index.html`, `style.css`, 렌더링 함수)는 재사용 가능하도록 설계되어 있다.
