import type {
  CardIdentity,
  SaveNotice as Notice,
} from '../hooks/use-save-command'
import { failureText } from './format'
import { Button } from './ui'

export const SaveNotice = ({
  notice,
  writesDisabled = false,
  onChoose,
}: {
  notice: Notice | null
  writesDisabled?: boolean
  onChoose?: (identity: CardIdentity) => void
}) => {
  if (!notice) return null

  if (notice.status === 'needsChoice') {
    return (
      <div
        role="alert"
        className="flex flex-col gap-3 rounded-md border border-stone-300 bg-stone-100 p-3 text-sm"
      >
        <p>
          같은 대상으로 보이는 카드가 둘 이상입니다. 하나를 고르거나 새 카드로
          만들어 주세요. 입력은 그대로 둡니다.
        </p>
        <ul className="flex flex-col gap-2">
          {notice.candidates.map((candidate) => (
            <li key={candidate.id}>
              <Button
                disabled={writesDisabled}
                onClick={() =>
                  onChoose?.({ kind: 'existing', cardId: candidate.id })
                }
              >
                {candidate.title}
                {candidate.aliases.length > 0
                  ? ` (별칭: ${candidate.aliases.join(', ')})`
                  : ''}{' '}
                사용
                <span className="ml-2 text-stone-500">{candidate.id}</span>
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="primary"
          disabled={writesDisabled}
          onClick={() => onChoose?.({ kind: 'new' })}
        >
          새 카드로 만들기
        </Button>
      </div>
    )
  }

  if (notice.status === 'conflict') {
    return (
      <p
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-950"
      >
        {notice.reloadFailed
          ? '다른 변경과 겹쳤고, 다시 읽기에 실패했습니다. 입력은 그대로입니다.'
          : '다른 변경이 먼저 반영되어 파일을 다시 읽었습니다. 입력은 그대로입니다. 다시 읽은 값과 같은 칸의 선택을 확인한 뒤 다시 저장해 주세요.'}
      </p>
    )
  }

  const applied =
    notice.appliedPaths.length > 0 ? (
      <>
        <p>
          이미 반영된 파일입니다. 같은 초안으로 다시 저장하면 남은 변경만 이어
          갑니다.
        </p>
        <ul className="list-disc pl-5">
          {notice.appliedPaths.map((path) => (
            <li key={path} className="break-all">
              {path}
            </li>
          ))}
        </ul>
      </>
    ) : null

  if (notice.appliedOnly) {
    return (
      <div
        role="status"
        className="flex flex-col gap-2 rounded-md border border-stone-300 bg-stone-100 p-3 text-sm"
      >
        {applied}
      </div>
    )
  }

  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-950"
    >
      {notice.readOnly ? (
        <p>
          카드 경로를 읽지 못해 저장할 수 없습니다. 표시된 경로의 접근을 복구한
          뒤 다시 읽으면 저장할 수 있습니다. 입력은 그대로 둡니다.
        </p>
      ) : (
        <p>{failureText(notice.reason)}</p>
      )}
      {notice.reloadFailed ? <p>다시 읽기에 실패했습니다.</p> : null}
      {applied ??
        (notice.readOnly ? null : (
          <p>입력은 그대로입니다. 같은 초안으로 다시 저장할 수 있습니다.</p>
        ))}
    </div>
  )
}
