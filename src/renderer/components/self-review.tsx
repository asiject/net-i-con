import { useState } from 'react'
import type { SelfCard, SelfLink } from '../../domain/cards'
import { safeSectionText, sectionText } from '../../domain/markdown'
import { useSaveCommand } from '../hooks/use-save-command'
import type { VaultSnapshot } from '../vault/contracts'
import { selfLinkType } from './connections'
import { kindLabel, splitList } from './format'
import { SaveNotice } from './save-notice'
import { Button, Field, Panel, inputClass, textAreaClass } from './ui'

type DraftLink = {
  type: SelfLink['type']
  to: string
  note: string
}

type SelfDraft = {
  title: string
  tags: string
  values: string
  priorities: string
  patterns: string
  decisions: string
  links: DraftLink[]
}

function createDraft(card: SelfCard | undefined): SelfDraft {
  return {
    title: card?.title ?? '나',
    tags: card?.tags.join(', ') ?? '',
    values: sectionText(card?.body ?? '', '가치') ?? '',
    priorities: sectionText(card?.body ?? '', '지금 중요한 것') ?? '',
    patterns: sectionText(card?.body ?? '', '반복 패턴') ?? '',
    decisions: sectionText(card?.body ?? '', '결정 습관') ?? '',
    links: (card?.links ?? []).map((link) => ({
      type: link.type,
      to: link.to,
      note: link.note,
    })),
  }
}

const sectionFields = [
  ['values', '가치'],
  ['priorities', '지금 중요한 것'],
  ['patterns', '반복 패턴'],
  ['decisions', '결정 습관'],
] as const

export const SelfReview = ({
  snapshot,
  onSaved,
  onCancel,
  onReload,
}: {
  snapshot: VaultSnapshot
  onSaved: (
    cardId: string,
    snapshot: VaultSnapshot,
    status: 'saved' | 'reused',
  ) => void
  onCancel: () => void
  onReload: () => Promise<VaultSnapshot | null>
}) => {
  const self = snapshot.cards.find(
    (card): card is SelfCard => card.kind === 'self',
  )
  const [hadSelf] = useState(() => Boolean(self))
  const [base] = useState(() => createDraft(self))
  const [draft, setDraft] = useState(() => createDraft(self))
  const [targetId, setTargetId] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const { notice, isSaving, run } = useSaveCommand(onReload, onSaved)

  const handleAdd = () => {
    const card = snapshot.cards.find((item) => item.id === targetId)
    if (!card) {
      setFormError('연결할 카드를 선택해 주세요.')
      return
    }
    const type = selfLinkType(card.kind)
    const trimmed = note.trim()
    if (!type || !trimmed || /[\r\n]/.test(note)) {
      setFormError('연결 해석은 비어 있지 않은 한 줄이어야 합니다.')
      return
    }
    if (draft.links.some((link) => link.type === type && link.to === card.id)) {
      setFormError('이미 있는 연결입니다.')
      return
    }
    setDraft((current) => ({
      ...current,
      links: [...current.links, { type, to: card.id, note: trimmed }],
    }))
    setNote('')
    setFormError(null)
  }

  const handleConfirm = () => {
    for (const [key, label] of sectionFields) {
      if (!safeSectionText(draft[key])) {
        setFormError(`${label} 섹션 안에 ## 제목을 넣을 수 없습니다.`)
        return
      }
    }
    const title = draft.title.trim()
    if (!title || /[\r\n]/.test(draft.title)) {
      setFormError('제목을 한 줄로 입력해 주세요.')
      return
    }
    const seen = new Set<string>()
    for (const link of draft.links) {
      const key = `${link.type}\0${link.to}`
      if (seen.has(key)) {
        setFormError('같은 연결이 두 번 들어 있습니다.')
        return
      }
      seen.add(key)
      if (!link.note.trim() || /[\r\n]/.test(link.note)) {
        setFormError('연결 해석은 비어 있지 않은 한 줄이어야 합니다.')
        return
      }
    }

    const changes: {
      title?: string
      tags?: string[]
      sections?: {
        values?: string
        priorities?: string
        patterns?: string
        decisions?: string
      }
      upsertLinks?: DraftLink[]
      removeLinks?: Array<Pick<DraftLink, 'type' | 'to'>>
    } = {}
    if (!hadSelf || title !== base.title.trim()) changes.title = title
    if (!hadSelf || draft.tags !== base.tags)
      changes.tags = splitList(draft.tags)
    const sections: NonNullable<(typeof changes)['sections']> = {}
    for (const [key] of sectionFields) {
      if (!hadSelf || draft[key] !== base[key]) sections[key] = draft[key]
    }
    if (Object.keys(sections).length > 0) changes.sections = sections

    const original = new Map(
      base.links.map((link) => [`${link.type}\0${link.to}`, link.note]),
    )
    const current = new Set(
      draft.links.map((link) => `${link.type}\0${link.to}`),
    )
    const removeLinks = base.links
      .filter((link) => !current.has(`${link.type}\0${link.to}`))
      .map(({ type, to }) => ({ type, to }))
    const upsertLinks = draft.links
      .filter(
        (link) => original.get(`${link.type}\0${link.to}`) !== link.note.trim(),
      )
      .map((link) => ({ type: link.type, to: link.to, note: link.note.trim() }))
    if (upsertLinks.length > 0) changes.upsertLinks = upsertLinks
    if (removeLinks.length > 0) changes.removeLinks = removeLinks

    if (
      hadSelf &&
      changes.title === undefined &&
      changes.tags === undefined &&
      changes.sections === undefined &&
      changes.upsertLinks === undefined &&
      changes.removeLinks === undefined
    ) {
      setFormError('바꾼 내용이 없습니다. 나 카드 파일은 그대로입니다.')
      return
    }

    setFormError(null)
    run(snapshot, {
      kind: 'saveSelf',
      revision: snapshot.revision,
      changes,
    })
  }

  const targets = snapshot.cards.filter((card) => card.kind !== 'self')

  return (
    <Panel>
      <h2 className="text-lg font-semibold">나 카드 확인</h2>
      <p className="mt-1 text-sm leading-6 text-stone-600">
        아래 내용을 확인한 뒤에만 나 카드 파일을 씁니다. 취소하면 파일은
        그대로입니다.
      </p>
      <div className="mt-4 flex max-w-2xl flex-col gap-4">
        <Field id="self-title" label="제목">
          <input
            id="self-title"
            className={inputClass}
            type="text"
            value={draft.title}
            autoComplete="off"
            onChange={(event) =>
              setDraft((current) => ({ ...current, title: event.target.value }))
            }
          />
        </Field>
        <Field id="self-tags" label="태그" hint="쉼표로 구분합니다.">
          <input
            id="self-tags"
            className={inputClass}
            type="text"
            value={draft.tags}
            autoComplete="off"
            aria-describedby="self-tags-hint"
            onChange={(event) =>
              setDraft((current) => ({ ...current, tags: event.target.value }))
            }
          />
        </Field>
        {sectionFields.map(([key, label]) => (
          <Field key={key} id={`self-${key}`} label={label}>
            <textarea
              id={`self-${key}`}
              className={textAreaClass}
              value={draft[key]}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
            />
          </Field>
        ))}
        <section>
          <h3 className="text-sm font-medium">연결 해석</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {draft.links.map((link, index) => {
              const target = snapshot.cards.find((card) => card.id === link.to)
              return (
                <li
                  key={`${link.type}:${link.to}`}
                  className="flex flex-col gap-1"
                >
                  <span className="text-sm">
                    {target?.title ?? `${link.to} · 없는 카드`}
                  </span>
                  <input
                    className={inputClass}
                    type="text"
                    aria-label={`${target?.title ?? link.to} 해석`}
                    value={link.note}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        links: current.links.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, note: event.target.value }
                            : item,
                        ),
                      }))
                    }
                  />
                  <Button
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        links: current.links.filter(
                          (_, itemIndex) => itemIndex !== index,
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
          <div className="mt-3 flex flex-col gap-2">
            <Field id="self-link-target" label="연결할 카드">
              <select
                id="self-link-target"
                className={inputClass}
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
              >
                <option value="">카드 선택</option>
                {targets.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.title} · {kindLabel[card.kind]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="self-link-note" label="새 해석">
              <input
                id="self-link-note"
                className={inputClass}
                type="text"
                value={note}
                autoComplete="off"
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <Button onClick={handleAdd}>해석 추가</Button>
          </div>
        </section>
        <section
          className="rounded-md bg-stone-50 p-3"
          aria-label="저장될 내용"
        >
          <h3 className="text-sm font-medium">확인할 내용</h3>
          <dl className="mt-2 flex flex-col gap-2 text-sm">
            {sectionFields.map(([key, label]) => (
              <div key={key}>
                <dt className="font-medium">{label}</dt>
                <dd className="whitespace-pre-wrap">{draft[key] || '없음'}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {draft.links.length === 0 ? <li>연결 해석 없음</li> : null}
            {draft.links.map((link) => (
              <li key={`${link.type}:${link.to}`}>{link.note}</li>
            ))}
          </ul>
        </section>
        {formError ? (
          <p role="alert" className="text-sm text-red-800">
            {formError}
          </p>
        ) : (
          <SaveNotice notice={notice} />
        )}
        <div className="flex gap-2">
          <Button variant="primary" disabled={isSaving} onClick={handleConfirm}>
            {isSaving ? '저장하는 중' : '확인 후 저장'}
          </Button>
          <Button onClick={onCancel}>취소</Button>
        </div>
      </div>
    </Panel>
  )
}
