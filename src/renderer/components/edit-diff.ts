import type { CardDraft } from './card-command'

export type FieldChoice = 'draft' | 'latest'

export type StoredChoice = {
  choice: FieldChoice
  draft: string
  latest: string
}

export type TextField = {
  id: string
  label: string
  baseline: string
  draft: string
  latest: string
}

type DraftKey = Exclude<
  keyof CardDraft,
  'kind' | 'original' | 'date' | 'linkedIds'
>

const fieldsByKind: Record<CardDraft['kind'], readonly DraftKey[]> = {
  person: [
    'title',
    'tags',
    'aliases',
    'relationship',
    'oneLine',
    'traits',
    'history',
  ],
  place: ['title', 'tags', 'oneLine', 'memo'],
  time: ['title', 'tags', 'start', 'end', 'oneLine'],
  event: ['title', 'tags', 'summary', 'followUps'],
  idea: ['title', 'tags', 'oneLine', 'development', 'refinement'],
}

const fieldLabel: Record<DraftKey, string> = {
  title: '제목',
  tags: '태그',
  aliases: '별칭',
  relationship: '관계',
  oneLine: '한 줄',
  traits: '특징',
  history: '이력',
  memo: '메모',
  start: '시작일',
  end: '종료일',
  summary: '요약',
  followUps: '후속',
  development: '구체화',
  refinement: '고도화',
}

export function fieldDisposition(
  field: TextField,
): 'unchanged' | 'submit' | 'external' | 'conflict' | 'already' {
  const userChanged = field.draft !== field.baseline
  const externalChanged = field.latest !== field.baseline
  if (userChanged && externalChanged && field.draft !== field.latest) {
    return 'conflict'
  }
  if (userChanged && field.draft !== field.latest) return 'submit'
  if (!userChanged && externalChanged) return 'external'
  if (userChanged) return 'already'
  return 'unchanged'
}

export function cardTextFields(
  baseline: CardDraft,
  draft: CardDraft,
  latest: CardDraft,
): TextField[] {
  return fieldsByKind[draft.kind].map((id) => ({
    id,
    label: fieldLabel[id],
    baseline: baseline[id],
    draft: draft[id],
    latest: latest[id],
  }))
}

export function choiceFor(
  field: TextField,
  stored: StoredChoice | undefined,
): FieldChoice | undefined {
  if (!stored) return undefined
  if (stored.draft !== field.draft || stored.latest !== field.latest) {
    return undefined
  }
  return stored.choice
}

export function unresolvedConflicts(
  fields: readonly TextField[],
  choices: Readonly<Record<string, StoredChoice | undefined>>,
): TextField[] {
  return fields.filter(
    (field) =>
      fieldDisposition(field) === 'conflict' &&
      choiceFor(field, choices[field.id]) === undefined,
  )
}

export function fieldsToSubmit(
  fields: readonly TextField[],
  choices: Readonly<Record<string, StoredChoice | undefined>>,
): TextField[] {
  return fields.filter((field) => {
    const disposition = fieldDisposition(field)
    if (disposition === 'submit') return true
    return (
      disposition === 'conflict' &&
      choiceFor(field, choices[field.id]) === 'draft'
    )
  })
}

export const choiceNeededMessage =
  '같은 칸이 파일에서도 바뀌었습니다. 저장할 값을 고른 뒤 다시 저장해 주세요. 입력은 그대로 둡니다.'

export const nothingToSaveMessage =
  '바꾼 내용이 없습니다. 다시 읽은 다른 칸은 파일에 남깁니다.'
