# net-i-con

network-i-connect. 로컬 마크다운 카드로 일상의 기록을 연결하는 개인 도구입니다.

## 개발 시작

Node.js 22.13 이상인 22.x 또는 Node.js 24 이상에서 실행합니다.

```sh
npm ci
npm run dev
npm run dev:desktop
```

웹과 Electron은 별도 터미널에서 실행합니다. 웹 주소는 실행 로그에서 확인합니다. Electron 실행 파일이 아직 설치되지 않았으면 처음 실행할 때 내려받습니다.

## Cursor 인계

- [공동 구현 계획](docs/IMPLEMENTATION_PLAN.md)의 2단계에서 화면 작업을 시작합니다. 화면 진입점은 `src/renderer/main.tsx`입니다.
- [화면 계약](src/renderer/vault/contracts.ts)의 `VaultService`, [카드 타입](src/domain/cards.ts), [파일 접근 계약](src/shared/vault.ts)을 공통으로 사용합니다.
- [샘플 볼트](fixtures/README.md)는 `fixtures/sample-vault/`에 있으며 기준 조회일과 기대 결과를 포함합니다.
- Chromium 화면에서는 [브라우저 볼트 서비스](src/renderer/vault/browser.ts)의 `createBrowserVaultService()`를 한 번 만들고 폴더 열기 버튼에서 `openVault()`를 바로 호출합니다. 저장의 반환값에는 다시 읽은 스냅샷이 들어 있습니다. 공통 규칙은 [볼트 서비스](src/renderer/vault/service.ts)의 `createVaultService(source)`에서 재사용합니다.
- Windows 화면에서는 [Electron 볼트 서비스](src/renderer/vault/electron.ts)의 `createElectronVaultService()`를 한 번 만듭니다. 시작할 때 `restoreVault()`로 마지막 폴더를 열고, `subscribeToChanges()`에서 현재 폴더의 스냅샷을 다시 읽습니다. 화면이 닫히면 반환된 구독 해제 함수를 호출합니다.
- 프롬프트 목록은 `readPrompts(folderId)`로 읽고 선택 항목의 `body`를 복사합니다. 월 달력에는 `getCalendarMonth(snapshot, '2026-11')`의 날짜별 시간 카드를 사용합니다.
- `sections.followUps`는 마크다운입니다. 새 항목은 `- [ ]` 또는 `- [x]`로 보내고, 기존 문단과 체크박스 없는 항목은 그대로 보낼 수 있습니다.

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run build:desktop`으로 코드를 검증합니다. Windows에서 `npm run build:win`을 실행하면 `release/`에 x64 NSIS 설치 파일과 `win-unpacked/` 실행본이 생성됩니다.
