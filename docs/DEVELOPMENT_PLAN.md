# net-i-con 개발 계획

**확정**: 2026-12-15  
**상위**: [PRD.md](./PRD.md), [REQUIREMENTS.md](./REQUIREMENTS.md), [FUNCTIONAL_SPEC.md](./FUNCTIONAL_SPEC.md), [CARD_SCHEMA.md](./CARD_SCHEMA.md)

웹으로 개발한다. 같은 화면을 Electron으로 감싸 Windows에서 실행한다. 그 개발이 끝나면 React Native로 iOS와 Android에서 같은 볼트를 연다. macOS와 Linux 설치본은 만들지 않는다.

볼트의 중심은 나 카드다. 이전은 그 폴더를 복사하는 것이다. 카드와 `prompts/`가 함께 간다. 기본 동작은 버튼으로 저장하고, 프롬프트 목록이 없어도 그 버튼은 동작한다.

---

## 1. 스택

| 항목 | 값 |
|------|-----|
| UI | React + TypeScript |
| 스타일 | Tailwind |
| 빌드 | Vite (`electron-vite`) |
| 데스크톱 | Electron. 배포 목표는 Windows |
| 브라우저 | Chromium (Chrome, Edge). 폴더 선택은 File System Access API |
| 서버 | 없음 |
| 데이터베이스 | 없음. 원본은 볼트 폴더 |
| 인증 | 없음 |
| 패키지 매니저 | npm. 저장소에 락파일이 없다 |
| 도메인 테스트 | Vitest |
| 서버 상태 라이브러리 | TanStack Query. 캐시 대상은 원격 API가 아니라 폴더 읽기 결과 |
| 화면 상태 | 선택 카드, 조회 종류는 컴포넌트 state와 훅. 전역 저장소는 두지 않는다 |

화면 빌드는 Vite다. Electron 렌더러는 그 빌드의 정적 화면을 연다.

## 2. 두 실행

화면 코드는 하나다.

| 실행 | 폴더를 여는 곳 | 쓰는 시점 |
|------|----------------|-----------|
| 브라우저 | 렌더러의 `showDirectoryPicker` | 화면을 만들 때 |
| Electron | 메인 프로세스의 폴더 대화상자와 `fs` 읽기 | Windows에서 설치본으로 쓸 때 |

렌더러는 `VaultSource`만 안다. 브라우저 구현과 Electron 구현이 그 인터페이스를 채운다. 저장은 버튼이 만든 상대 경로만 받는다. 경로에 `..`이 있거나 볼트 밖이면 거절한다. 삭제 함수는 만들지 않는다.

```text
pickFolder()
readFiles() → { path, content }[]
writeFile(relativePath, content)
```

Electron은 고른 폴더 경로를 사용자 데이터에 기억해 다음 실행에서 다시 읽는다. 카드 본문을 그 경로 설정 외에 다른 저장소로 복사하지 않는다.

브라우저에는 폴더 핸들을 세션 동안 유지하고, 다시 고르는 버튼을 둔다. 브라우저 자동 감시는 이 계획의 완료에 넣지 않는다. Electron은 폴더 변경을 감지해 다시 읽는다. 도구가 파일을 저장하면 Windows 앱의 화면이 따라간다.

## 3. 디렉터리

```text
src/
├── domain/         # 파서, 가중치, 링크, 조회, 버튼 저장 규칙. 플랫폼 API 없음
├── main/           # Electron. 대화상자, 읽기, 쓰기, 감시
├── preload/        # contextBridge. 볼트 안 읽기와 쓰기
├── renderer/
│   ├── components/
│   ├── hooks/
│   └── views/
└── shared/         # 렌더러와 preload가 같이 쓰는 타입
```

`src/domain`은 웹 단계에서 만들고, iOS·Android 단계에서 같은 테스트를 통과한다. 화면은 플랫폼마다 둔다.

이름: 컴포넌트 PascalCase, 훅 `use*`, 이벤트 `handle*`, 불리언 `is` / `has` / `can`.  
스타일: Tailwind 유틸. 세미콜론 없음. 작은따옴표.  
접근성: 조작은 `button`, 입력은 label, 키보드로 카드와 조회를 바꿀 수 있다.

## 4. 화면 데이터

1. 폴더를 읽으면 `src/domain`이 [CARD_SCHEMA.md](./CARD_SCHEMA.md)대로 카드와 링크를 만든다.
2. TanStack Query 키가 `['vault', folderId]`다. 다시 읽기는 그 키를 갱신한다.
3. 배치와 기본 정렬은 파일의 `weight` 숫자가 아니라 조회 시점의 가중치 식이다.
4. 조회 네 가지와 저장 경로 검사는 `src/domain`의 순수 함수다. 문장을 서버로 보내지 않는다.
5. 깨진 카드는 기능명세 8절대로 오류 목록에만 담고, 나머지 카드는 보여 준다.

## 5. 단계

각 단계가 끝나야 다음 단계로 간다. 이 문서를 쓰는 턴에서는 코드를 만들지 않는다.

### 5.1 뼈대

- `electron-vite`, React, TypeScript, Tailwind, ESLint, Prettier, Vitest를 둔다.
- 빈 화면이 브라우저와 Electron 창에서 열린다.

완료: `npm run dev`, `npm run dev:desktop`이 각각 화면을 연다.

### 5.2 도메인

- frontmatter 파서, 카드 모델, 링크 방향, 가중치 식, 조회 네 가지, 버튼 저장 경로 검사.
- 테스트 입력은 기능명세 3절의 민수 문장으로 만든 최소 카드 집합이다.

완료: `npm test`가 `src/domain`에서 아래를 통과한다.

- 오늘 수정한 짧은 카드의 조회 시점 가중치가 어제 수정한 긴 카드보다 크다.
- 같은 `start`·`end` 시간 카드는 하나다.
- 작년에 만난 사람, 최근에 만난 사람, 특정 날짜, 특정 사건이 스키마 6절 경로대로 사람을 고른다.
- 사건 원문은 입력 문장과 같다.

### 5.3 브라우저 화면과 버튼

기능명세의 폴더, 나, 목록, 상세, 조회, 버튼 저장, 브리핑 보기. 브리핑은 선택한 사람과 연결된 카드의 기록을 앱에서 직접 표시한다.

완료: Chromium에서 볼트를 열면 나 카드가 먼저 보인다. 나 카드 파일이 없으면 그 사실을 말한다. `prompts/`를 지워도 카드 만들기, 고치기, 연결, 나 카드 확인 저장, 조회 네 가지, 브리핑 보기가 된다. 저장은 볼트 안에서만 된다. FR-APP-01, 02, 04, 05, 08, FR-QUERY-01부터 06.

### 5.4 배치

나 카드가 중심이다. 조회 시점 가중치가 클수록 가깝다. 선은 기록된 링크만이다. 좌표는 저장하지 않는다.

완료: FR-WEIGHT-04, FR-WEIGHT-05, FR-APP-03의 배치.

### 5.5 Windows Electron

- 메인 프로세스가 폴더를 고르고 읽고, 버튼 저장을 볼트 안에 쓴다.
- preload는 그 읽기와 쓰기만 노출한다. `contextIsolation`을 켜고 렌더러의 Node 통합은 끈다.
- 저장해 둔 폴더를 다음 실행에 연다.
- 파일 변경을 감지해 다시 읽는다.
- Windows 설치 빌드.

완료: Windows에서 Electron 창이 브라우저와 같은 나·목록·상세·조회·배치·버튼 저장·브리핑 보기를 제공한다. 도구가 볼트 파일을 저장하면 창이 다시 읽는다. 네트워크로 카드 본문을 보내지 않는다.

### 5.6 프롬프트 목록

[vault/prompts/](./vault/prompts/)를 볼트에 두고 목록으로 보여 준다. 고른 본문을 복사한다. 이 목록은 5.3의 버튼을 호출하지 않는다.

완료: FR-APP-06. 목록 파일을 없애도 5.3 완료 조건이 유지된다.

### 5.7 달력

시간 카드의 `start`~`end`에 날짜가 들어가는 칸만 표시한다.

완료: FR-APP-07. 5.1부터 5.5의 완료를 막지 않는다.

## 6. 명령

| 게이트 | 명령 |
|--------|------|
| 개발 서버 | `npm run dev` |
| Electron 개발 | `npm run dev:desktop` |
| 타입 | `npm run typecheck` (`tsc --noEmit`) |
| 린트 | `npm run lint` |
| 테스트 | `npm test` (Vitest, `src/domain`) |
| 웹 빌드 | `npm run build` |
| Windows 빌드 | `npm run build:win` |

구현이 시작되면 완료 보고 전에 타입, 린트, 테스트, 해당 단계의 빌드를 통과한다.

## 7. 이 계획 밖에 있는 것

- macOS, Linux 설치 빌드
- 서버, 계정, 카드 본문의 클라우드 복사
- 볼트 밖 경로에 쓰기, 카드 삭제
- 배치 확대, 이동, 좌표 저장
- 앱 안의 LLM 호출
- 프롬프트 목록이 있어야만 되는 기본 버튼

## 8. 웹과 Windows 완료

5.1부터 5.5까지 끝나면 첫 완료다. 5.6과 5.7은 그 완료를 막지 않는다. iOS·Android는 이 완료 뒤에 시작한다.

- Chromium과 Windows Electron이 같은 볼트를 연다.
- 나 카드, 종류별 목록, 카드 상세, 조회 네 가지, 가중치 배치, 버튼 저장, 브리핑 보기가 기능명세와 같다.
- `prompts/`가 없어도 그 버튼은 동작한다.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run build:win`이 통과한다.

## 9. iOS와 Android

8절이 끝난 뒤에 React Native로 만든다. 화면은 새로 두고, 규칙은 `src/domain` 테스트와 [CARD_SCHEMA.md](./CARD_SCHEMA.md)를 그대로 쓴다.

완료:

- iOS와 Android가 같은 볼트 폴더를 연다.
- 나 카드를 중심으로 폴더를 복사하면 카드, 링크, `prompts/`가 그 기기에서 보인다.
- 8절과 같은 버튼이 프롬프트 없이 동작한다.
- macOS와 Linux 빌드는 만들지 않는다.
