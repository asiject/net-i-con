export type CardId = string

/** A validated local calendar date in YYYY-MM-DD form. */
export type CalendarDate = `${number}-${number}-${number}`

export type CardKind = 'self' | 'person' | 'place' | 'time' | 'event' | 'idea'
export type OtherCardKind = Exclude<CardKind, 'self'>
export type SelfLinkType = `self_${OtherCardKind}`
export type OtherLinkType =
  | `idea_${OtherCardKind}`
  | 'time_event'
  | 'event_person'
  | 'event_place'
  | 'related'

export interface SelfLink {
  readonly type: SelfLinkType | 'related'
  readonly to: CardId
  readonly note: string
}

export interface OtherLink {
  readonly type: OtherLinkType
  readonly to: CardId
}

export type CardLink = SelfLink | OtherLink
export type CardEdge = CardLink & { readonly from: CardId }

interface CardBase<Kind extends CardKind, Link extends CardLink = OtherLink> {
  readonly kind: Kind
  readonly id: CardId
  readonly title: string
  readonly path: string
  /** Null if the stored date is absent or invalid. */
  readonly updated: CalendarDate | null
  readonly weight: number
  readonly tags: readonly string[]
  readonly links: readonly Link[]
  readonly body: string
}

export type SelfCard = CardBase<'self', SelfLink>
export type PersonCard = CardBase<'person'> & {
  readonly aliases: readonly string[]
  readonly relationship: string
}
export type TimeCard = CardBase<'time'> & {
  readonly start: CalendarDate
  readonly end: CalendarDate
}

export type Card =
  | SelfCard
  | PersonCard
  | TimeCard
  | CardBase<'place'>
  | CardBase<'event'>
  | CardBase<'idea'>
