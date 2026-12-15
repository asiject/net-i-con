import type { CardDiagnostic } from '../../domain/card-files'
import { diagnosticText } from './format'

export const DiagnosticsList = ({
  diagnostics,
}: {
  diagnostics: readonly CardDiagnostic[]
}) => (
  <section
    aria-label="오류 목록"
    className="rounded-lg border border-stone-200 bg-white p-4"
  >
    <h2 className="text-base font-semibold">오류 목록</h2>
    {diagnostics.length === 0 ? (
      <p className="mt-2 text-sm text-stone-600">표시할 오류가 없습니다.</p>
    ) : (
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-sm">
        {diagnostics.map((item) => (
          <li key={`${item.path}:${item.code}:${item.targetId ?? ''}`}>
            {diagnosticText(item)}
          </li>
        ))}
      </ul>
    )}
  </section>
)
