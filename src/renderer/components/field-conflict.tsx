import type { FieldChoice, StoredChoice, TextField } from './edit-diff'
import { choiceFor, fieldDisposition } from './edit-diff'

const display = (value: string) => (value.trim() ? value : '없음')

export const LatestFieldList = ({
  fields,
}: {
  fields: readonly TextField[]
}) => {
  const external = fields.filter(
    (field) => fieldDisposition(field) === 'external',
  )
  if (external.length === 0) return null
  return (
    <section
      aria-label="다시 읽은 값"
      className="rounded-md border border-stone-300 bg-stone-50 p-3"
    >
      <h3 className="text-sm font-medium">다시 읽은 값</h3>
      <p className="mt-1 text-sm leading-6 text-stone-600">
        이 칸은 저장하지 않습니다. 파일에 있는 최신 내용을 남깁니다.
      </p>
      <dl className="mt-2 flex flex-col gap-2 text-sm">
        {external.map((field) => (
          <div key={field.id}>
            <dt className="font-medium">{field.label}</dt>
            <dd className="whitespace-pre-wrap">{display(field.latest)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export const FieldConflictList = ({
  fields,
  choices,
  onChoose,
}: {
  fields: readonly TextField[]
  choices: Readonly<Record<string, StoredChoice | undefined>>
  onChoose: (id: string, choice: FieldChoice) => void
}) => {
  const conflicts = fields.filter(
    (field) => fieldDisposition(field) === 'conflict',
  )
  if (conflicts.length === 0) return null
  return (
    <div className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-3">
      <p className="text-sm text-red-950">
        같은 칸을 양쪽에서 고쳤습니다. 저장할 값을 고른 뒤 다시 저장해 주세요.
        입력은 그대로 둡니다. 입력한 값이나 다시 읽은 값이 바뀌면 이전 선택은
        해제됩니다.
      </p>
      {conflicts.map((field) => (
        <fieldset key={field.id} className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{field.label}</legend>
          <p className="whitespace-pre-wrap text-sm">
            입력한 값: {display(field.draft)}
          </p>
          <p className="whitespace-pre-wrap text-sm">
            다시 읽은 값: {display(field.latest)}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`keep-${field.id}`}
              checked={choiceFor(field, choices[field.id]) === 'draft'}
              onChange={() => onChoose(field.id, 'draft')}
            />
            입력한 값 저장
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`keep-${field.id}`}
              checked={choiceFor(field, choices[field.id]) === 'latest'}
              onChange={() => onChoose(field.id, 'latest')}
            />
            다시 읽은 값 유지
          </label>
        </fieldset>
      ))}
    </div>
  )
}
