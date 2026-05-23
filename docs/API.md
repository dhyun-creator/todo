# Todo 앱 내부 API 문서

**버전:** 1.0  
**작성일:** 2026-05-23  
**대상:** Vanilla JS 클라이언트 모듈 (서버 없음)

---

## 목차

1. [개요](#1-개요)
2. [데이터 타입](#2-데이터-타입)
3. [localStorage 스키마](#3-localstorage-스키마)
4. [인증 API — `auth.js`](#4-인증-api--authjs)
5. [Todo API — `app.js`](#5-todo-api--appjs)
6. [UI API — `app.js`](#6-ui-api--appjs)
7. [초기화 흐름](#7-초기화-흐름)
8. [에러 처리 규칙](#8-에러-처리-규칙)

---

## 1. 개요

이 앱은 서버가 없는 정적 웹앱이다. 모든 상태는 브라우저 `localStorage`에 저장되며, API는 두 개의 JS 모듈로 분리되어 있다.

| 파일 | 역할 |
|------|------|
| `auth.js` | 사용자 등록·로그인·세션 관리 |
| `app.js` | Todo CRUD, 필터링, 렌더링, UI 이벤트 |

로드 순서: `auth.js` → `app.js` (의존 관계: app.js가 auth.js의 함수를 호출)

---

## 2. 데이터 타입

### `User`

```typescript
{
  email: string;         // 소문자 정규화된 이메일
  passwordHash: string;  // djb2-XOR 해시 (16진수 문자열)
  createdAt: number;     // Unix 타임스탬프 (ms)
}
```

### `Session`

```typescript
{
  email: string;       // 로그인한 사용자 이메일
  loggedInAt: number;  // 로그인 시각 (Unix ms)
}
```

### `Todo`

```typescript
{
  id: string;          // Date.now().toString() — 생성 시각 기반 고유 ID
  text: string;        // 할 일 내용 (최대 200자, trim 적용)
  completed: boolean;  // 완료 여부
  createdAt: number;   // 생성 시각 (Unix ms)
}
```

### `AuthResult`

```typescript
// 성공
{ success: true; email?: string }

// 실패
{ success: false; error: string }
```

---

## 3. localStorage 스키마

| 키 | 타입 | 내용 | 관리 모듈 |
|----|------|------|----------|
| `todo-users` | `User[]` (JSON) | 전체 가입 사용자 목록 | `auth.js` |
| `todo-session` | `Session` (JSON) | 현재 로그인 세션 | `auth.js` |
| `todo-app-data-{email}` | `Todo[]` (JSON) | 사용자별 Todo 목록 | `app.js` |

> `todo-app-data-{email}` 키는 이메일 주소로 사용자를 분리한다.  
> 예: `todo-app-data-alice@example.com`

---

## 4. 인증 API — `auth.js`

### `register(email, password)`

새 계정을 등록한다.

**파라미터**

| 이름 | 타입 | 설명 |
|------|------|------|
| `email` | `string` | 사용자 이메일 (trim·소문자 정규화 적용) |
| `password` | `string` | 패스워드 원문 |

**반환값:** `AuthResult`

| 케이스 | 반환 |
|--------|------|
| 성공 | `{ success: true }` |
| 중복 이메일 | `{ success: false, error: '이미 사용 중인 이메일입니다.' }` |

**동작**
1. 이메일을 소문자로 정규화
2. 기존 사용자 목록에서 중복 확인
3. `hashPassword(password)`로 해시 생성 후 `User` 객체 추가
4. `localStorage['todo-users']` 저장

---

### `login(email, password)`

이메일·패스워드로 인증하고 세션을 생성한다.

**파라미터**

| 이름 | 타입 | 설명 |
|------|------|------|
| `email` | `string` | 사용자 이메일 |
| `password` | `string` | 패스워드 원문 |

**반환값:** `AuthResult`

| 케이스 | 반환 |
|--------|------|
| 성공 | `{ success: true, email: string }` |
| 인증 실패 | `{ success: false, error: '이메일 또는 패스워드가 올바르지 않습니다.' }` |

**동작**
1. 이메일 소문자 정규화
2. `passwordHash` 비교로 사용자 조회
3. 일치하면 `Session` 객체를 `localStorage['todo-session']`에 저장

---

### `logout()`

현재 세션을 삭제한다.

**반환값:** `void`

```javascript
localStorage.removeItem('todo-session');
```

---

### `getCurrentUser()`

현재 로그인 세션을 반환한다.

**반환값:** `Session | null`

```javascript
// 로그인 상태
{ email: 'alice@example.com', loggedInAt: 1716451200000 }

// 미로그인
null
```

---

### `validateEmail(email)`

이메일 형식을 검사한다.

**반환값:** `boolean`

```javascript
validateEmail('user@example.com') // true
validateEmail('invalid')          // false
```

> `@`와 `.`이 모두 포함되면 유효로 판단 (MVP 수준 검사)

---

### `validatePassword(password)`

패스워드 길이를 검사한다.

**반환값:** `boolean`

```javascript
validatePassword('abc123') // true  (6자 이상)
validatePassword('abc')    // false (5자 이하)
```

---

### `hashPassword(password)` *(내부 함수)*

패스워드를 djb2-XOR 알고리즘으로 해싱한다.

**반환값:** `string` (16진수)

> **주의:** 클라이언트 사이드 단방향 해시이며 암호학적으로 안전하지 않다.  
> MVP 전용 구현으로, 실제 서비스에서는 서버 측 bcrypt/Argon2로 교체해야 한다.

---

## 5. Todo API — `app.js`

### 전역 상태

```javascript
let todos = [];              // 현재 사용자의 Todo 배열 (메모리)
let currentFilter = 'all';  // 'all' | 'active' | 'completed'
let currentUserEmail = null; // 현재 로그인 사용자 이메일
```

---

### `initTodos(email)`

로그인 후 특정 사용자의 Todo를 초기화한다.

**파라미터**

| 이름 | 타입 | 설명 |
|------|------|------|
| `email` | `string` | 로그인한 사용자 이메일 |

**동작**
1. `currentUserEmail`, `currentFilter` 초기화
2. 필터 탭 UI를 '전체'로 리셋
3. `loadTodos(email)` 호출
4. `render()` 호출
5. 입력 필드 포커스

---

### `loadTodos(email)`

localStorage에서 Todo 목록을 불러온다.

**동작:** `todos = JSON.parse(localStorage['todo-app-data-{email}']) || []`

JSON 파싱 실패 시 빈 배열로 폴백.

---

### `saveTodos()`

현재 `todos` 배열을 localStorage에 저장한다.

**동작:** `localStorage['todo-app-data-{currentUserEmail}'] = JSON.stringify(todos)`

---

### `createTodo(text)`

Todo 객체를 생성한다. (저장하지 않음)

**파라미터:** `text: string`

**반환값:** `Todo`

```javascript
{
  id: '1716451200000',
  text: '할 일 내용',
  completed: false,
  createdAt: 1716451200000
}
```

---

### `addTodo(text)`

새 Todo를 목록 최상단에 추가하고 화면을 갱신한다.

**파라미터:** `text: string`

**동작**
1. 빈 문자열이면 무시
2. `createTodo(text)` → `todos.unshift()`
3. `saveTodos()` → `render()`

---

### `toggleTodo(id)`

Todo의 완료 상태를 토글한다.

**파라미터:** `id: string`

**동작:** `todo.completed = !todo.completed` → `saveTodos()` → `render()`

---

### `deleteTodo(id)`

Todo를 삭제한다.

**파라미터:** `id: string`

**동작:** `todos.filter()` → `saveTodos()` → `render()`

---

### `updateTodo(id, newText)`

Todo 텍스트를 수정한다.

**파라미터**

| 이름 | 타입 | 설명 |
|------|------|------|
| `id` | `string` | 수정할 Todo ID |
| `newText` | `string` | 새 텍스트 (빈 문자열이면 무시) |

**동작:** `todo.text = trimmed` → `saveTodos()` → `render()`

---

### `clearCompleted()`

완료된 Todo를 모두 삭제한다.

**동작:** `todos.filter(t => !t.completed)` → `saveTodos()` → `render()`

---

### `getFilteredTodos()`

현재 `currentFilter` 기준으로 Todo 목록을 반환한다.

**반환값:** `Todo[]`

| `currentFilter` | 반환 |
|-----------------|------|
| `'all'` | 전체 Todo |
| `'active'` | `completed === false` |
| `'completed'` | `completed === true` |

---

### `render()`

Todo 목록 전체를 DOM에 다시 그린다.

**동작**
1. `#todoList` 초기화
2. `getFilteredTodos()`로 표시할 목록 결정
3. 항목이 없으면 빈 상태 메시지 표시
4. 각 Todo에 `renderTodoItem(todo)` 호출
5. `#itemCount` (미완료 개수) 업데이트
6. 완료 항목 없으면 '완료 항목 삭제' 버튼 숨김

---

### `renderTodoItem(todo)`

Todo 항목 `<li>` 엘리먼트를 생성한다. (내부 함수)

**반환값:** `HTMLLIElement`

생성되는 구조:
```
li.todo-item[.completed]
  div.todo-checkbox-wrap
    input.todo-checkbox[type=checkbox]
  span.todo-text
  div.todo-actions
    button.btn-edit
    button.btn-delete
```

---

### `startEdit(id, itemEl)`

인라인 편집 모드로 진입한다.

**파라미터**

| 이름 | 타입 | 설명 |
|------|------|------|
| `id` | `string` | 수정할 Todo ID |
| `itemEl` | `HTMLElement` | 해당 `<li>` 엘리먼트 |

**동작**
- `.todo-text`를 `<input.todo-edit-input>`으로 교체
- `Enter` → `commitEdit()`, `Escape` → `render()` (취소)
- `blur` 이벤트 → 150ms 후 편집 취소 (버튼 클릭 허용 위한 딜레이)

---

### `commitEdit(id, value)`

인라인 편집을 확정한다.

**파라미터**

| 이름 | 타입 |
|------|------|
| `id` | `string` |
| `value` | `string` |

**동작:** 빈 문자열이면 `render()`(취소), 아니면 `updateTodo(id, value)`

---

## 6. UI API — `app.js`

### `switchAuthTab(tab)`

로그인/회원가입 탭을 전환한다.

**파라미터:** `tab: 'login' | 'signup'`

**동작:** 탭 활성화 클래스 토글 + 해당 폼 표시/숨김 + 에러 메시지 초기화

---

### `showAuthScreen()`

인증 화면을 표시하고 Todo 화면을 숨긴다.

**동작:** `#auth-screen` 표시 → `#todo-screen` 숨김 → `#login-email` 포커스

---

### `showTodoScreen(email)`

Todo 화면을 표시하고 사용자 정보를 세팅한다.

**파라미터:** `email: string`

**동작**
1. `#auth-screen` 숨김 → `#todo-screen` 표시
2. `#userEmail` 이메일 텍스트 세팅
3. `#userAvatar` 이메일 첫 글자 대문자로 세팅
4. `initTodos(email)` 호출

---

### `handleLogin(event)`

로그인 폼 submit 핸들러.

**동작**
1. 유효성 검사 (이메일 형식, 패스워드)
2. `login()` 호출
3. 성공 → `showTodoScreen()` / 실패 → `#login-error` 메시지 표시

---

### `handleSignup(event)`

회원가입 폼 submit 핸들러.

**동작**
1. 유효성 검사 (이메일 형식, 패스워드 6자 이상, 패스워드 확인 일치)
2. `register()` → 성공 시 즉시 `login()` → `showTodoScreen()`
3. 실패 → `#signup-error` 메시지 표시

---

### `handleLogout()`

로그아웃 처리.

**동작**
1. `logout()` — 세션 삭제
2. `todos = []`, `currentUserEmail = null` — 메모리 초기화
3. `showAuthScreen()` → `switchAuthTab('login')`

---

## 7. 초기화 흐름

```
페이지 로드
    │
    ▼
auth.js 로드 (함수 정의)
    │
    ▼
app.js 로드 → IIFE init() 즉시 실행
    │
    ├─ getCurrentUser() → Session 존재
    │       │
    │       └─ showTodoScreen(email)
    │               └─ initTodos(email)
    │                       └─ loadTodos → render
    │
    └─ getCurrentUser() → null
            │
            └─ showAuthScreen()
                    └─ login-email 포커스
```

---

## 8. 에러 처리 규칙

| 상황 | 처리 방식 |
|------|----------|
| localStorage JSON 파싱 실패 | `try/catch` → 빈 배열/null로 폴백 |
| 빈 텍스트로 Todo 추가 | 무시 (함수 조기 반환) |
| 존재하지 않는 ID로 toggle/update | `find()` 결과 없으면 무시 |
| 인증 실패 | `AuthResult.error` 메시지를 인라인으로 표시 |
| 유효성 검사 실패 | 해당 `#*-error` 엘리먼트에 메시지 표시, 제출 중단 |

---

*이 문서는 앱 내부 인터페이스를 기술한다. 외부 API 없음.*
