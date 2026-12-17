import type { CalendarDate, Card, TimeCard } from './cards'
import { calendarDate, dayNumber } from './dates'

export interface VaultCalendarDay {
  readonly date: CalendarDate
  readonly timeCards: readonly TimeCard[]
}

export function getCalendarMonth(
  snapshot: { readonly cards: readonly Card[] },
  month: string,
): readonly VaultCalendarDay[] {
  const first = calendarDate(`${month}-01`)
  if (!first) return []

  const monthEnd = `${month}-31`
  const ranges = snapshot.cards
    .filter(
      (card): card is TimeCard =>
        card.kind === 'time' && card.start <= monthEnd && first <= card.end,
    )
    .sort(
      (a, b) =>
        a.start.localeCompare(b.start) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )

  const days: VaultCalendarDay[] = []
  const firstDay = dayNumber(first)
  for (let offset = 0; offset < 31; offset += 1) {
    const date = new Date((firstDay + offset) * 86_400_000)
      .toISOString()
      .slice(0, 10) as CalendarDate
    if (date.slice(0, 7) !== month) break
    days.push({
      date,
      timeCards: ranges.filter(
        (card) => card.start <= date && date <= card.end,
      ),
    })
  }
  return days
}
