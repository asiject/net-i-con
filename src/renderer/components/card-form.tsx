import { useState, type FormEvent } from 'react'
import type { OtherCardKind } from '../../domain/cards'
import { sectionText } from '../../domain/markdown'
import type { CardIdentity } from '../hooks/use-save-command'
import { useSaveCommand } from '../hooks/use-save-command'
import type { VaultSnapshot } from '../vault/contracts'
import {
  buildCardCommand,
  buildEditCommand,
  type CardDraft,
} from './card-command'
import { connectionBetween } from './connections'
import { cardTextFields, type StoredChoice } from './edit-diff'
import { FieldConflictList, LatestFieldList } from './field-conflict'
import { kindLabel, kindOrder, linkLabel, readOnlySaveMessage } from './format'
import { SaveNotice } from './save-notice'
import { Button, Field, Panel, inputClass, textAreaClass } from './ui'

function emptyDraft(kind: OtherCardKind): CardDraft {
  return {
    kind,
    title: '',
    tags: '',
    aliases: '',
    relationship: '',
    oneLine: '',
    traits: '',
    history: '',
    memo: '',
    start: '',
    end: '',
    summary: '',
    followUps: '',
    development: '',
    refinement: '',
    original: '',
    date: '',
    linkedIds: [],
  }
}

type EditableCard = Exclude<VaultSnapshot['cards'][number], { kind: 'self' }>

function fromCard(card: EditableCard): CardDraft {
  return {
    ...emptyDraft(card.kind),
    title: card.title,
    tags: card.tags.join(', '),
    aliases: card.kind === 'person' ? card.aliases.join(', ') : '',
    relationship: card.kind === 'person' ? card.relationship : '',
    start: card.kind === 'time' ? card.start : '',
    end: card.kind === 'time' ? card.end : '',
    oneLine: sectionText(card.body, '한 줄') ?? '',
    traits: sectionText(card.body, '특징') ?? '',
    history: sectionText(card.body, '이력') ?? '',
    memo: sectionText(card.body, '메모') ?? '',
    summary: sectionText(card.body, '요약') ?? '',
    followUps: sectionText(card.body, '후속') ?? '',
    development: sectionText(card.body, '구체화') ?? '',
    refinement: sectionText(card.body, '고도화') ?? '',
    original: sectionText(card.body, '원문') ?? '',
  }
}

function isKind(value: string): value is OtherCardKind {
  return kindOrder.some((kind) => kind === value)
}

export const CardForm = ({
  snapshot,
  mode,
  onSaved,
  onCancel,
  onReload,
}: {
  snapshot: VaultSnapshot
  mode: { type: 'create' } | { type: 'edit'; cardId: string }
  onSaved: (
    cardId: string,
    snapshot: VaultSnapshot,
    status: 'saved' | 'reused',
  ) => void
  onCancel: () => void
  onReload: () => Promise<VaultSnapshot | null>
}) => {
  const [source] = useState(() => {
    if (mode.type === 'create') return null
    const card = snapshot.cards.find((item) => item.id === mode.cardId)
    if (!card || card.kind === 'self') return null
    return card
  })
  const [baseline] = useState<CardDraft>(() =>
    source ? fromCard(source) : emptyDraft('person'),
  )
  const [draftId] = useState(() => `draft-${crypto.randomUUID()}`)
  const [draft, setDraft] = useState<CardDraft>(() =>
    source ? fromCard(source) : emptyDraft('person'),
  )
  const [choices, setChoices] = useState<
    Record<string, StoredChoice | undefined>
  >({})
  const [identity, setIdentity] = useState<CardIdentity | undefined>(undefined)
  const [pendingLink, setPendingLink] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const { notice, isSaving, run } = useSaveCommand(
    onReload,
    onSaved,
    snapshot.readOnly === true,
  )

  const liveCard =
    mode.type === 'edit'
      ? snapshot.cards.find((item) => item.id === mode.cardId)
      : undefined
  const latest =
    liveCard && liveCard.kind !== 'self' ? fromCard(liveCard) : null
  const compared =
    mode.type === 'edit' && latest
      ? cardTextFields(baseline, draft, latest)
      : []

  const submit = (nextIdentity: CardIdentity | undefined) => {
    if (snapshot.readOnly) {
      setFormError(readOnlySaveMessage)
      return
    }
    if (mode.type === 'edit') {
      if (!source) return
      if (!latest || liveCard?.kind === 'self') {
        setFormError(
          '다시 읽은 볼트에서 이 카드를 찾지 못했습니다. 입력은 그대로입니다.',
        )
        return
      }
      const built = buildEditCommand(
        baseline,
        draft,
        source.id,
        latest,
        choices,
      )
      if ('error' in built) {
        setFormError(built.error)
        return
      }
      setFormError(null)
      run(snapshot, built.command)
      return
    }
    const built = buildCardCommand(snapshot, draft, nextIdentity, {
      type: 'create',
      draftId,
    })
    if ('error' in built) {
      setFormError(built.error)
      return
    }
    setFormError(null)
    setIdentity(nextIdentity)
    run(snapshot, built.command)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit(identity)
  }

  if (mode.type === 'edit' && !source) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">카드 수정</h2>
        <p className="mt-2 text-sm">수정할 카드가 없습니다.</p>
      </Panel>
    )
  }

  const linkable = snapshot.cards.filter(
    (card) => card.kind !== 'self' && !draft.linkedIds.includes(card.id),
  )

  return (
    <Panel>
      <h2 className="text-lg font-semibold">
        {mode.type === 'create' ? '카드 만들기' : '카드 수정'}
      </h2>
      <p className="mt-1 text-sm leading-6 text-stone-600">
        이 화면을 열었을 때의 내용과 다른 칸만 저장합니다. 다시 읽은 다른 칸은
        파일에 남습니다.
      </p>
      <form
        className="mt-4 flex max-w-2xl flex-col gap-4"
        onSubmit={handleSubmit}
      >
        {mode.type === 'create' ? (
          <Field id="card-kind" label="종류">
            <select
              id="card-kind"
              className={inputClass}
              value={draft.kind}
              onChange={(event) => {
                const kind = event.target.value
                if (!isKind(kind)) return
                setDraft((current) => ({ ...current, kind }))
              }}
            >
              {kindOrder.map((kind) => (
                <option key={kind} value={kind}>
                  {kindLabel[kind]}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="text-sm">종류: {kindLabel[draft.kind]}</p>
        )}
        <Field id="card-title" label="제목">
          <input
            id="card-title"
            className={inputClass}
            type="text"
            value={draft.title}
            autoComplete="off"
            required
            onChange={(event) =>
              setDraft((current) => ({ ...current, title: event.target.value }))
            }
          />
        </Field>
        <Field id="card-tags" label="태그" hint="쉼표로 구분합니다.">
          <input
            id="card-tags"
            className={inputClass}
            type="text"
            value={draft.tags}
            autoComplete="off"
            aria-describedby="card-tags-hint"
            onChange={(event) =>
              setDraft((current) => ({ ...current, tags: event.target.value }))
            }
          />
        </Field>
        {draft.kind === 'person' ? (
          <>
            <Field id="card-aliases" label="별칭" hint="쉼표로 구분합니다.">
              <input
                id="card-aliases"
                className={inputClass}
                type="text"
                value={draft.aliases}
                autoComplete="off"
                aria-describedby="card-aliases-hint"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    aliases: event.target.value,
                  }))
                }
              />
            </Field>
            <Field id="card-relationship" label="관계">
              <input
                id="card-relationship"
                className={inputClass}
                type="text"
                value={draft.relationship}
                autoComplete="off"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    relationship: event.target.value,
                  }))
                }
              />
            </Field>
            <SectionField
              id="card-one-line"
              label="한 줄"
              value={draft.oneLine}
              onChange={(oneLine) =>
                setDraft((current) => ({ ...current, oneLine }))
              }
            />
            <SectionField
              id="card-traits"
              label="특징"
              value={draft.traits}
              onChange={(traits) =>
                setDraft((current) => ({ ...current, traits }))
              }
            />
            <SectionField
              id="card-history"
              label="이력"
              value={draft.history}
              onChange={(history) =>
                setDraft((current) => ({ ...current, history }))
              }
            />
          </>
        ) : null}
        {draft.kind === 'place' ? (
          <>
            <SectionField
              id="card-one-line"
              label="한 줄"
              value={draft.oneLine}
              onChange={(oneLine) =>
                setDraft((current) => ({ ...current, oneLine }))
              }
            />
            <SectionField
              id="card-memo"
              label="메모"
              value={draft.memo}
              onChange={(memo) => setDraft((current) => ({ ...current, memo }))}
            />
          </>
        ) : null}
        {draft.kind === 'time' ? (
          <>
            <Field id="card-start" label="시작일">
              <input
                id="card-start"
                className={inputClass}
                type="date"
                required
                value={draft.start}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    start: event.target.value,
                  }))
                }
              />
            </Field>
            <Field id="card-end" label="종료일">
              <input
                id="card-end"
                className={inputClass}
                type="date"
                required
                value={draft.end}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    end: event.target.value,
                  }))
                }
              />
            </Field>
            <SectionField
              id="card-one-line"
              label="한 줄"
              value={draft.oneLine}
              onChange={(oneLine) =>
                setDraft((current) => ({ ...current, oneLine }))
              }
            />
          </>
        ) : null}
        {draft.kind === 'event' || draft.kind === 'idea' ? (
          mode.type === 'create' ? (
            <SectionField
              id="card-original"
              label="원문"
              value={draft.original}
              onChange={(original) =>
                setDraft((current) => ({ ...current, original }))
              }
            />
          ) : (
            <section>
              <h3 className="text-sm font-medium">원문</h3>
              <p className="mt-1 text-sm text-stone-600">
                원문은 이 화면에서 바꾸지 않고 파일에 남겨 둡니다.
              </p>
              <pre className="mt-2 whitespace-pre-wrap rounded-md bg-stone-50 p-3 text-sm">
                {draft.original || '없음'}
              </pre>
            </section>
          )
        ) : null}
        {draft.kind === 'event' ? (
          <>
            {mode.type === 'create' ? (
              <Field
                id="card-date"
                label="날짜"
                hint="시간 카드를 연결하면 날짜는 비워도 됩니다."
              >
                <input
                  id="card-date"
                  className={inputClass}
                  type="date"
                  value={draft.date}
                  aria-describedby="card-date-hint"
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      date: event.target.value,
                    }))
                  }
                />
              </Field>
            ) : null}
            <SectionField
              id="card-summary"
              label="요약"
              value={draft.summary}
              onChange={(summary) =>
                setDraft((current) => ({ ...current, summary }))
              }
            />
            <SectionField
              id="card-follow-ups"
              label="후속"
              value={draft.followUps}
              hint="새 항목은 - [ ] 또는 - [x]로 시작합니다. 이미 있는 문단과 목록은 그대로 둡니다."
              onChange={(followUps) =>
                setDraft((current) => ({ ...current, followUps }))
              }
            />
          </>
        ) : null}
        {draft.kind === 'idea' ? (
          <>
            <SectionField
              id="card-one-line"
              label="한 줄"
              value={draft.oneLine}
              onChange={(oneLine) =>
                setDraft((current) => ({ ...current, oneLine }))
              }
            />
            <SectionField
              id="card-development"
              label="구체화"
              value={draft.development}
              onChange={(development) =>
                setDraft((current) => ({ ...current, development }))
              }
            />
            <SectionField
              id="card-refinement"
              label="고도화"
              value={draft.refinement}
              onChange={(refinement) =>
                setDraft((current) => ({ ...current, refinement }))
              }
            />
          </>
        ) : null}
        {mode.type === 'create' ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">함께 연결</legend>
            <p className="text-sm text-stone-600">
              방향은 카드 종류에 맞는 링크로 기록합니다.
            </p>
            <ul className="flex flex-col gap-2">
              {draft.linkedIds.map((id) => {
                const card = snapshot.cards.find((item) => item.id === id)
                const connection = card
                  ? connectionBetween({ id: draftId, kind: draft.kind }, card)
                  : null
                return (
                  <li
                    key={id}
                    className="flex flex-wrap items-center gap-2 text-sm"
                  >
                    <span>
                      {card?.title ?? id}
                      {connection ? ` · ${linkLabel[connection.type]}` : ''}
                    </span>
                    <Button
                      onClick={() =>
                        setDraft((current) => ({
                          ...current,
                          linkedIds: current.linkedIds.filter(
                            (item) => item !== id,
                          ),
                        }))
                      }
                    >
                      빼기
                    </Button>
                  </li>
                )
              })}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Field id="card-link" label="카드">
                  <select
                    id="card-link"
                    className={inputClass}
                    value={pendingLink}
                    onChange={(event) => setPendingLink(event.target.value)}
                  >
                    <option value="">카드 선택</option>
                    {linkable.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.title} · {kindLabel[card.kind]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button
                onClick={() => {
                  if (!pendingLink) return
                  setDraft((current) => ({
                    ...current,
                    linkedIds: [...current.linkedIds, pendingLink],
                  }))
                  setPendingLink('')
                }}
              >
                추가
              </Button>
            </div>
          </fieldset>
        ) : null}
        {mode.type === 'edit' ? (
          <>
            <LatestFieldList fields={compared} />
            <FieldConflictList
              fields={compared}
              choices={choices}
              onChoose={(id, choice) => {
                const field = compared.find((item) => item.id === id)
                if (!field) return
                setChoices((current) => ({
                  ...current,
                  [id]: {
                    choice,
                    draft: field.draft,
                    latest: field.latest,
                  },
                }))
                setFormError(null)
              }}
            />
          </>
        ) : null}
        {identity ? (
          <p className="text-sm">
            {identity.kind === 'new'
              ? '새 카드로 저장합니다.'
              : `기존 카드 ${identity.cardId}를 사용합니다.`}
            <Button className="ml-2" onClick={() => setIdentity(undefined)}>
              선택 해제
            </Button>
          </p>
        ) : null}
        {formError ? (
          <p role="alert" className="text-sm text-red-800">
            {formError}
          </p>
        ) : (
          <SaveNotice
            notice={notice}
            writesDisabled={snapshot.readOnly === true}
            onChoose={(next) => {
              submit(next)
            }}
          />
        )}
        {snapshot.readOnly ? (
          <p className="text-sm text-stone-700">{readOnlySaveMessage}</p>
        ) : null}
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            disabled={isSaving || snapshot.readOnly === true}
            aria-describedby={snapshot.readOnly ? 'vault-readonly' : undefined}
          >
            {isSaving ? '저장하는 중' : '저장'}
          </Button>
          <Button onClick={onCancel}>취소</Button>
        </div>
      </form>
    </Panel>
  )
}

const SectionField = ({
  id,
  label,
  value,
  hint,
  onChange,
}: {
  id: string
  label: string
  value: string
  hint?: string
  onChange: (value: string) => void
}) => (
  <Field id={id} label={label} hint={hint}>
    <textarea
      id={id}
      className={textAreaClass}
      value={value}
      aria-describedby={hint ? `${id}-hint` : undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  </Field>
)
