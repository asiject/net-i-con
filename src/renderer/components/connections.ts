import type {
  Card,
  CardKind,
  OtherLinkType,
  SelfLinkType,
} from '../../domain/cards'
import { linkType } from '../../domain/links'
import type { Connection } from '../vault/contracts'

const otherLinkTypes = new Set<string>([
  'idea_person',
  'idea_place',
  'idea_time',
  'idea_event',
  'idea_idea',
  'time_event',
  'event_person',
  'event_place',
  'related',
])

function asOtherLink(type: string): OtherLinkType | null {
  return otherLinkTypes.has(type) ? (type as OtherLinkType) : null
}

export function selfLinkType(kind: CardKind): SelfLinkType | null {
  if (kind === 'self') return null
  const type = linkType('self', kind)
  if (
    type === 'self_person' ||
    type === 'self_place' ||
    type === 'self_time' ||
    type === 'self_event' ||
    type === 'self_idea'
  ) {
    return type
  }
  return null
}

export function connectionBetween(
  from: Pick<Card, 'id' | 'kind'>,
  to: Pick<Card, 'id' | 'kind'>,
): Connection | null {
  if (from.id === to.id || from.kind === 'self' || to.kind === 'self') {
    return null
  }
  const forward = asOtherLink(linkType(from.kind, to.kind))
  const backward = asOtherLink(linkType(to.kind, from.kind))
  if (forward && forward !== 'related') {
    return { from: from.id, type: forward, to: to.id }
  }
  if (backward && backward !== 'related') {
    return { from: to.id, type: backward, to: from.id }
  }
  if (forward) return { from: from.id, type: forward, to: to.id }
  return null
}
