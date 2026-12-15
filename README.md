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
- 현재 실행 범위는 웹과 Electron의 공통 초기 화면입니다. 카드 기능과 파일 어댑터는 공동 계획의 후속 단계에서 구현합니다.

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run build:desktop`으로 뼈대를 검증합니다. Electron 설치본 검증은 Windows 통합 단계에서 진행합니다.
