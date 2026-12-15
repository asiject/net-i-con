import type { CalendarDate, Card, CardEdge, CardId, PersonCard } from './cards'
import { calendarDate, dayNumber } from './dates'
import { followUps, sectionText } from './markdown'
import type {
  Briefing,
  CardDetail,
  PeopleQuery,
  VaultOverview,
  VaultSnapshot,
} from './vault-contracts'

const weightAgeLimit = 3650
const bodyLengthLimit = 99999

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

function bodyLength(body: string): number {
  return Array.from(body.replace(/[ \t\r\n]/g, '')).length
}

function weight(
  updated: CalendarDate | null,
  length: number,
  today: CalendarDate,
): number {
  const age =
    updated && updated <= today
      ? dayNumber(today) - dayNumber(updated)
      : weightAgeLimit
  return (
    (weightAgeLimit - Math.min(age, weightAgeLimit)) * 100000 +
    Math.min(length, bodyLengthLimit)
  )
}

export function calculateWeight(
  updated: CalendarDate | null,
  body: string,
  today: CalendarDate,
): number {
  return weight(updated, bodyLength(body), today)
}

function edges(cards: readonly Card[]): CardEdge[] {
  return cards.flatMap((card) =>
    card.links.map((link) => ({ ...link, from: card.id })),
  )
}

export function getOverview(
  snapshot: VaultSnapshot,
  today: CalendarDate,
): VaultOverview {
  const self = snapshot.cards.find((card) => card.kind === 'self')
  const cardIdsByKind: Record<Card['kind'], CardId[]> = {
    self: self ? [self.id] : [],
    person: [],
    place: [],
    time: [],
    event: [],
    idea: [],
  }
  const ranked = snapshot.cards
    .filter((card) => card.kind !== 'self')
    .map((card) => {
      const length = bodyLength(card.body)
      return { card, length, weight: weight(card.updated, length, today) }
    })
  ranked.sort(
    (a, b) =>
      b.weight - a.weight ||
      compareText(b.card.updated ?? '', a.card.updated ?? '') ||
      b.length - a.length ||
      compareText(a.card.id, b.card.id),
  )

  for (const { card } of ranked) cardIdsByKind[card.kind].push(card.id)
  return {
    selfId: self?.id ?? null,
    cardIdsByKind,
    placement: self
      ? ranked.map(({ card, weight }) => ({ cardId: card.id, weight }))
      : [],
    edges: edges(snapshot.cards),
  }
}

export function getCardDetail(
  snapshot: VaultSnapshot,
  cardId: CardId,
): CardDetail | null {
  const card = snapshot.cards.find(({ id }) => id === cardId)
  if (!card) return null
  return {
    card,
    incoming: edges(snapshot.cards).filter(({ to }) => to === cardId),
    outgoing: edges([card]),
  }
}

export function queryPeople(
  snapshot: VaultSnapshot,
  query: PeopleQuery,
  today: CalendarDate,
): readonly PersonCard[] {
  const people = new Map(
    snapshot.cards
      .filter((card) => card.kind === 'person')
      .map((card) => [card.id, card]),
  )
  const events = new Map(
    snapshot.cards
      .filter((card) => card.kind === 'event')
      .map((card) => [
        card.id,
        card.links
          .filter((link) => link.type === 'event_person')
          .map((link) => link.to),
      ]),
  )
  const ordered = (ids: Iterable<CardId>) =>
    [...ids].flatMap((id) => {
      const person = people.get(id)
      return person ? [person] : []
    })
  if (query.kind === 'atEvent')
    return ordered(new Set(events.get(query.eventId)))
  if (query.kind === 'onDate' && !calendarDate(query.date)) return []

  const previousYear = Number(today.slice(0, 4)) - 1
  const mostRecent = new Map<CardId, CalendarDate>()
  for (const card of snapshot.cards) {
    if (card.kind !== 'time') continue
    if (
      query.kind === 'lastYear' &&
      Number(card.start.slice(0, 4)) !== previousYear
    )
      continue
    if (
      query.kind === 'onDate' &&
      (query.date < card.start || query.date > card.end)
    )
      continue
    for (const link of card.links) {
      if (link.type !== 'time_event') continue
      for (const personId of events.get(link.to) ?? []) {
        if ((mostRecent.get(personId) ?? '') < card.start)
          mostRecent.set(personId, card.start)
      }
    }
  }
  const sorted = [...mostRecent.entries()].sort(
    ([a, startA], [b, startB]) =>
      (query.kind === 'onDate' ? 0 : compareText(startB, startA)) ||
      compareText(a, b),
  )
  return ordered(sorted.map(([id]) => id))
}

export function getBriefing(
  snapshot: VaultSnapshot,
  personId: CardId,
): Briefing {
  const self = snapshot.cards.find((card) => card.kind === 'self')
  const selfNote =
    self?.links.find(
      (link) => link.type === 'self_person' && link.to === personId,
    )?.note ?? null
  const recentEvents = snapshot.cards
    .filter(
      (card) =>
        card.kind === 'event' &&
        card.links.some(
          (link) => link.type === 'event_person' && link.to === personId,
        ),
    )
    .sort(
      (a, b) =>
        compareText(b.updated ?? '', a.updated ?? '') ||
        compareText(a.id, b.id),
    )
    .slice(0, 3)

  let hasCompleted = false
  const events = recentEvents.map((card) => {
    const items = followUps(card.body)
    hasCompleted ||= items.some(({ completed }) => completed)
    return {
      eventId: card.id,
      title: card.title,
      summary: sectionText(card.body, '요약'),
      openFollowUps: items
        .filter(({ completed }) => !completed)
        .map(({ text }) => text),
    }
  })
  const followUpStatus = events.some((event) => event.openFollowUps.length > 0)
    ? 'open'
    : hasCompleted
      ? 'allCompleted'
      : 'missing'
  return { selfNote, events, followUpStatus }
}
