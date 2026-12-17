import { useState } from 'react'
import type { CalendarDate, PersonCard } from '../../domain/cards'
import { calendarDate } from '../../domain/dates'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { Button, Field, Panel, inputClass } from './ui'

type QueryKind = 'lastYear' | 'recent' | 'onDate' | 'atEvent'

const options: readonly { kind: QueryKind; label: string }[] = [
  { kind: 'lastYear', label: '작년에 만난 사람' },
  { kind: 'recent', label: '최근에 만난 사람' },
  { kind: 'onDate', label: '특정 날짜에 만난 사람' },
  { kind: 'atEvent', label: '특정 사건에 관련 있는 사람' },
]

export const QueryView = ({
  snapshot,
  today,
  onOpen,
  onBriefing,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  onOpen: (cardId: string) => void
  onBriefing: (personId: string) => void
}) => {
  const events = vaultService.getOverview(snapshot, today).cardIdsByKind.event
  const [kind, setKind] = useState<QueryKind>('recent')
  const [dateValue, setDateValue] = useState<string>(today)
  const [eventId, setEventId] = useState(events[0] ?? '')

  let people: readonly PersonCard[] | null = null
  let hint: string | null = null
  if (kind === 'lastYear' || kind === 'recent') {
    people = vaultService.queryPeople(snapshot, { kind }, today)
  } else if (kind === 'onDate') {
    const date = calendarDate(dateValue)
    if (!date) hint = '날짜를 고르면 그 날짜에 만난 사람을 보여 줍니다.'
    else
      people = vaultService.queryPeople(
        snapshot,
        { kind: 'onDate', date },
        today,
      )
  } else if (!eventId) {
    hint = '사건을 고르면 관련 있는 사람을 보여 줍니다.'
  } else {
    people = vaultService.queryPeople(
      snapshot,
      { kind: 'atEvent', eventId },
      today,
    )
  }

  return (
    <Panel>
      <h2 className="text-lg font-semibold">조회</h2>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">조회 종류</legend>
        <div className="mt-2 flex flex-col gap-2">
          {options.map((option) => (
            <label
              key={option.kind}
              className="flex items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name="people-query"
                value={option.kind}
                checked={kind === option.kind}
                onChange={() => setKind(option.kind)}
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === 'onDate' ? (
        <div className="mt-3 max-w-xs">
          <Field id="query-date" label="날짜">
            <input
              id="query-date"
              className={inputClass}
              type="date"
              value={dateValue}
              onChange={(event) => setDateValue(event.target.value)}
            />
          </Field>
        </div>
      ) : null}
      {kind === 'atEvent' ? (
        <div className="mt-3 max-w-md">
          <Field id="query-event" label="사건">
            <select
              id="query-event"
              className={inputClass}
              value={eventId}
              onChange={(event) => setEventId(event.target.value)}
            >
              <option value="">사건을 선택</option>
              {events.map((id) => {
                const card = snapshot.cards.find((item) => item.id === id)
                return (
                  <option key={id} value={id}>
                    {card?.title ?? id}
                  </option>
                )
              })}
            </select>
          </Field>
        </div>
      ) : null}
      {hint ? <p className="mt-4 text-sm text-stone-600">{hint}</p> : null}
      {people ? (
        people.length === 0 ? (
          <p className="mt-4 text-sm">해당하는 사람이 없습니다.</p>
        ) : (
          <ol className="mt-4 flex list-decimal flex-col gap-2 pl-5">
            {people.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center gap-2">
                <Button onClick={() => onOpen(person.id)}>
                  {person.title}
                </Button>
                <Button onClick={() => onBriefing(person.id)}>
                  브리핑 보기
                </Button>
              </li>
            ))}
          </ol>
        )
      ) : null}
    </Panel>
  )
}
