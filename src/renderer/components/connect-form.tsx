import { useState, type FormEvent } from 'react'
import type { VaultSnapshot } from '../vault/contracts'
import { useSaveCommand } from '../hooks/use-save-command'
import { connectionBetween, selfLinkType } from './connections'
import { kindLabel, linkLabel, readOnlySaveMessage } from './format'
import { SaveNotice } from './save-notice'
import { Button, Field, Panel, inputClass } from './ui'

export const ConnectForm = ({
  snapshot,
  fromId,
  onSaved,
  onCancel,
  onReload,
}: {
  snapshot: VaultSnapshot
  fromId: string
  onSaved: (
    cardId: string,
    snapshot: VaultSnapshot,
    status: 'saved' | 'reused',
  ) => void
  onCancel: () => void
  onReload: () => Promise<VaultSnapshot | null>
}) => {
  const [from, setFrom] = useState(() =>
    snapshot.cards.some((card) => card.id === fromId) ? fromId : '',
  )
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const { notice, isSaving, run } = useSaveCommand(
    onReload,
    onSaved,
    snapshot.readOnly === true,
  )
  const cards = [...snapshot.cards].sort(
    (left, right) =>
      left.title.localeCompare(right.title, 'ko') ||
      left.id.localeCompare(right.id),
  )
  const fromCard = cards.find((card) => card.id === from)
  const toCard = cards.find((card) => card.id === to)
  const directed =
    fromCard && toCard && fromCard.kind !== 'self'
      ? connectionBetween(fromCard, toCard)
      : null

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    if (snapshot.readOnly) {
      setFormError(readOnlySaveMessage)
      return
    }
    if (!fromCard || !toCard) {
      setFormError('출발 카드와 도착 카드를 선택해 주세요.')
      return
    }
    if (fromCard.id === toCard.id) {
      setFormError('같은 카드는 연결하지 않습니다.')
      return
    }
    if (fromCard.kind === 'self') {
      const type = selfLinkType(toCard.kind)
      const trimmed = note.trim()
      if (!type || !trimmed || /[\r\n]/.test(note)) {
        setFormError('나 카드 연결에는 비어 있지 않은 한 줄 해석이 필요합니다.')
        return
      }
      run(snapshot, {
        kind: 'saveSelf',
        revision: snapshot.revision,
        changes: {
          upsertLinks: [{ type, to: toCard.id, note: trimmed }],
        },
      })
      return
    }
    if (!directed) {
      setFormError('이 카드 쌍은 연결할 수 없습니다.')
      return
    }
    run(snapshot, {
      kind: 'connectCards',
      from: directed.from,
      type: directed.type,
      to: directed.to,
    })
  }

  return (
    <Panel>
      <h2 className="text-lg font-semibold">카드 연결</h2>
      <form
        className="mt-4 flex max-w-2xl flex-col gap-4"
        onSubmit={handleSubmit}
      >
        <Field id="connect-from" label="출발 카드">
          <select
            id="connect-from"
            className={inputClass}
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          >
            <option value="">카드 선택</option>
            {cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.title} · {kindLabel[card.kind]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="connect-to" label="도착 카드">
          <select
            id="connect-to"
            className={inputClass}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          >
            <option value="">카드 선택</option>
            {cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.title} · {kindLabel[card.kind]}
              </option>
            ))}
          </select>
        </Field>
        {fromCard?.kind === 'self' ? (
          <Field
            id="connect-note"
            label="한 줄 해석"
            hint="확인을 누르기 전에는 나 카드 파일을 쓰지 않습니다."
          >
            <input
              id="connect-note"
              className={inputClass}
              type="text"
              value={note}
              autoComplete="off"
              aria-describedby="connect-note-hint"
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        ) : null}
        {directed ? (
          <p className="text-sm">
            기록할 연결: {linkLabel[directed.type]} ·{' '}
            {cards.find((card) => card.id === directed.from)?.title} →{' '}
            {cards.find((card) => card.id === directed.to)?.title}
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
            {isSaving
              ? '저장하는 중'
              : fromCard?.kind === 'self'
                ? '확인 후 저장'
                : '연결 저장'}
          </Button>
          <Button onClick={onCancel}>취소</Button>
        </div>
      </form>
    </Panel>
  )
}
