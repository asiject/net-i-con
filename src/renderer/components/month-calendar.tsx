import { useState } from 'react'
import type { CalendarDate } from '../../domain/cards'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { Button, Panel } from './ui'

const weekdays = ['일', '월', '화', '수', '목', '금', '토']

function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  const nextYear = date.getUTCFullYear()
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, '0')
  return `${nextYear}-${nextMonth}`
}

export const MonthCalendar = ({
  snapshot,
  today,
  onOpen,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  onOpen: (cardId: string) => void
}) => {
  const [month, setMonth] = useState(() => today.slice(0, 7))
  if (!vaultService.getCalendarMonth) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">달력</h2>
        <p className="mt-2 text-sm">
          달력에 쓸 시간 카드 데이터를 받지 못했습니다.
        </p>
      </Panel>
    )
  }

  const days = vaultService.getCalendarMonth(snapshot, month)
  const [year, monthNumber] = month.split('-')
  const leading =
    days.length > 0 ? new Date(`${days[0].date}T00:00:00Z`).getUTCDay() : 0

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {year}년 {Number(monthNumber)}월
        </h2>
        <div className="flex gap-2">
          <Button
            aria-label="이전 달"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            이전
          </Button>
          <Button
            aria-label="다음 달"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            다음
          </Button>
        </div>
      </div>
      <p className="mt-1 text-sm text-stone-600">
        각 날짜에는 그 날이 시작과 종료 사이에 있는 시간 카드만 표시합니다.
      </p>
      {days.length === 0 ? (
        <p className="mt-4 text-sm">이 달은 표시할 날짜가 없습니다.</p>
      ) : (
        <div className="mt-4">
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-stone-500">
            {weekdays.map((day) => (
              <div key={day}>{day}</div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: leading }, (_, index) => (
              <div key={`blank-${index}`} />
            ))}
            {days.map((day) => (
              <div
                key={day.date}
                className={`min-h-24 rounded-md border p-1 ${
                  day.date === today
                    ? 'border-stone-900 bg-stone-100'
                    : 'border-stone-200 bg-white'
                }`}
              >
                <p className="text-xs">{Number(day.date.slice(8))}</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {day.timeCards.map((card) => (
                    <li key={card.id}>
                      <button
                        type="button"
                        className="w-full truncate rounded bg-stone-800 px-1 py-0.5 text-left text-xs text-stone-50"
                        onClick={() => onOpen(card.id)}
                      >
                        {card.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  )
}
