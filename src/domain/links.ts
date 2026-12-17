import type { Card, CardKind } from './cards'

export function linkType(from: CardKind, to: CardKind): string {
  if (to !== 'self' && (from === 'self' || from === 'idea'))
    return `${from}_${to}`
  if (from === 'time' && to === 'event') return 'time_event'
  if (from === 'event' && (to === 'person' || to === 'place'))
    return `event_${to}`
  return 'related'
}

export function validLink(
  from: Pick<Card, 'id' | 'kind'>,
  to: Pick<Card, 'id' | 'kind'>,
  type: string,
  note?: unknown,
): boolean {
  return (
    from.id !== to.id &&
    type === linkType(from.kind, to.kind) &&
    (from.kind !== 'self' ||
      (typeof note === 'string' && !!note.trim() && !/[\r\n]/.test(note)))
  )
}
