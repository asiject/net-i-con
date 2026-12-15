import { Button, Panel } from './ui'

export const FolderGate = ({
  isDesktop,
  isRestoring,
  isOpening,
  onOpen,
}: {
  isDesktop: boolean
  isRestoring: boolean
  isOpening: boolean
  onOpen: () => void
}) => (
  <Panel>
    <h2 className="text-lg font-semibold">볼트 폴더</h2>
    <p className="mt-2 max-w-xl text-sm leading-6 text-stone-700">
      {isRestoring
        ? '마지막에 연 폴더를 확인하고 있습니다.'
        : '폴더를 열면 나 카드가 첫 화면에 나옵니다. 읽기와 저장은 그 폴더 안에서만 합니다.'}
    </p>
    <p className="mt-2 max-w-xl text-sm leading-6 text-stone-600">
      {isDesktop
        ? 'Windows에서는 다음에 앱을 열 때도 마지막 폴더를 다시 엽니다. 폴더의 파일 변경은 화면에 반영됩니다.'
        : '이 브라우저 창에서는 선택한 폴더를 유지합니다. 바깥에서 파일을 고친 뒤에는 다시 읽기를 누르세요.'}
    </p>
    <Button
      className="mt-4"
      variant="primary"
      disabled={isOpening || isRestoring}
      onClick={onOpen}
    >
      {isOpening ? '폴더를 여는 중' : '폴더 열기'}
    </Button>
  </Panel>
)
