import type { CardDiagnostic } from '../../domain/card-files'
import { diagnosticText } from './format'

export const DiagnosticsList = ({
  diagnostics,
  readOnly = false,
  unreadablePaths = [],
}: {
  diagnostics: readonly CardDiagnostic[]
  readOnly?: boolean
  unreadablePaths?: readonly string[]
}) => {
  const seenReadFailures = new Set<string>()
  const visibleDiagnostics = diagnostics.filter((item) => {
    if (!item.readFailure) return true
    if (seenReadFailures.has(item.path)) return false
    seenReadFailures.add(item.path)
    return true
  })
  const extraPaths = unreadablePaths.filter(
    (path) => !seenReadFailures.has(path),
  )

  return (
    <section
      aria-label="오류 목록"
      className="rounded-lg border border-stone-200 bg-white p-4"
    >
      <h2 className="text-base font-semibold">오류 목록</h2>
      <div
        id="vault-readonly"
        role="status"
        aria-atomic="true"
        className={
          readOnly
            ? 'mt-3 rounded-md bg-stone-100 px-3 py-2 text-sm leading-6'
            : 'sr-only'
        }
      >
        {readOnly ? (
          <>
            <p>
              읽기 전용입니다. 아래 경로를 읽을 수 없어 카드 만들기, 고치기,
              연결, 나 카드 확인 저장을 잠시 막았습니다. 접근을 복구한 뒤 다시
              읽으면 저장할 수 있습니다.
            </p>
            {extraPaths.length > 0 ? (
              <ul className="mt-2 list-disc pl-5">
                {extraPaths.map((path) => (
                  <li key={path} className="break-all">
                    {path}: 이 경로를 읽을 수 없습니다.
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
      {visibleDiagnostics.length === 0 ? (
        <p className="mt-2 text-sm text-stone-600">표시할 오류가 없습니다.</p>
      ) : (
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
          {visibleDiagnostics.map((item) => (
            <li
              key={`${item.path}:${item.code}:${item.readFailure ?? ''}:${item.targetId ?? ''}`}
            >
              {diagnosticText(item)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
