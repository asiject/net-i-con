import type {
  CalendarDate,
  Card,
  CardEdge,
  CardId,
  CardKind,
  OtherCardKind,
  OtherLinkType,
  PersonCard,
  SelfLink,
} from './cards'
import type { VaultFolder } from '../shared/vault'
import type { CardDiagnostic } from './card-files'
import type { VaultCalendarDay } from './vault-calendar'
import type { VaultPrompt } from './vault-prompts'

export type { CardDiagnostic } from './card-files'
export type { VaultCalendarDay } from './vault-calendar'
export type { VaultPrompt } from './vault-prompts'

export interface VaultSnapshot extends VaultFolder {
  readonly revision: string
  readonly cards: readonly Card[]
  readonly diagnostics: readonly CardDiagnostic[]
  readonly unreadablePaths?: readonly string[]
  readonly readOnly?: boolean
}

export interface VaultOverview {
  readonly selfId: CardId | null
  readonly cardIdsByKind: Readonly<Record<CardKind, readonly CardId[]>>
  readonly placement: readonly {
    readonly cardId: CardId
    readonly weight: number
  }[]
  readonly edges: readonly CardEdge[]
}

export interface CardDetail {
  readonly card: Card
  readonly incoming: readonly CardEdge[]
  readonly outgoing: readonly CardEdge[]
}

export type PeopleQuery =
  | { readonly kind: 'lastYear' }
  | { readonly kind: 'recent' }
  | { readonly kind: 'onDate'; readonly date: CalendarDate }
  | { readonly kind: 'atEvent'; readonly eventId: CardId }

export interface Briefing {
  readonly selfNote: string | null
  readonly events: readonly {
    readonly eventId: CardId
    readonly title: string
    readonly summary: string | null
    readonly openFollowUps: readonly string[]
  }[]
  readonly followUpStatus: 'open' | 'allCompleted' | 'missing'
}

interface CardFields {
  readonly title: string
  readonly tags?: readonly string[]
}

type EditableCard = CardFields &
  (
    | {
        readonly kind: 'person'
        readonly aliases: readonly string[]
        readonly relationship: string
        readonly sections: PersonSections
      }
    | {
        readonly kind: 'place'
        readonly sections: { readonly oneLine?: string; readonly memo?: string }
      }
    | {
        readonly kind: 'time'
        readonly start: CalendarDate
        readonly end: CalendarDate
        readonly sections: { readonly oneLine?: string }
      }
    | {
        readonly kind: 'event'
        readonly sections: {
          readonly summary?: string
          readonly followUps?: string
        }
      }
    | {
        readonly kind: 'idea'
        readonly sections: {
          readonly oneLine?: string
          readonly development?: string
          readonly refinement?: string
        }
      }
  )

interface PersonSections {
  readonly oneLine?: string
  readonly traits?: string
  readonly history?: string
}

type CreateFields =
  | Extract<EditableCard, { kind: 'person' | 'place' | 'time' }>
  | (Extract<EditableCard, { kind: 'event' }> & {
      readonly original: string
      readonly date?: CalendarDate
    })
  | (Extract<EditableCard, { kind: 'idea' }> & { readonly original: string })

export interface Connection {
  readonly from: CardId
  readonly type: OtherLinkType
  readonly to: CardId
}

export type SaveCommand =
  | {
      readonly kind: 'createCard'
      readonly draftId: CardId
      readonly card: CreateFields
      readonly identity?:
        | { readonly kind: 'new' }
        | { readonly kind: 'existing'; readonly cardId: CardId }
      /** Connections referencing the new card use its draft ID. */
      readonly connections?: readonly Connection[]
    }
  | {
      readonly kind: 'updateCard'
      readonly cardId: CardId
      readonly changes: Partial<CardFields> & CardChanges
    }
  | ({ readonly kind: 'connectCards' } & Connection)
  | {
      readonly kind: 'saveSelf'
      readonly revision: string
      readonly changes: Partial<CardFields> & {
        readonly sections?: {
          readonly values?: string
          readonly priorities?: string
          readonly patterns?: string
          readonly decisions?: string
        }
        readonly upsertLinks?: readonly SelfLink[]
        readonly removeLinks?: readonly Pick<SelfLink, 'type' | 'to'>[]
      }
    }

type CardChanges = {
  [Kind in OtherCardKind]: { readonly kind: Kind } & Partial<
    Omit<Extract<EditableCard, { kind: Kind }>, keyof CardFields | 'kind'>
  >
}[OtherCardKind]

export type SaveResult =
  | {
      readonly status: 'saved' | 'reused'
      readonly cardId: CardId
      readonly snapshot: VaultSnapshot
    }
  | {
      readonly status: 'needsChoice'
      readonly candidates: readonly Pick<
        PersonCard,
        'id' | 'title' | 'aliases'
      >[]
    }
  | { readonly status: 'conflict'; readonly folderId: string }
  | {
      readonly status: 'failed'
      readonly reason: 'validation' | 'permission' | 'io'
      readonly appliedPaths: readonly string[]
    }

export interface VaultService {
  openVault(): Promise<VaultSnapshot | null>
  restoreVault(): Promise<VaultSnapshot | null>
  readVault(folderId: string): Promise<VaultSnapshot>
  readPrompts?(folderId: string): Promise<readonly VaultPrompt[]>
  getOverview(snapshot: VaultSnapshot, today: CalendarDate): VaultOverview
  getCardDetail(snapshot: VaultSnapshot, cardId: CardId): CardDetail | null
  queryPeople(
    snapshot: VaultSnapshot,
    query: PeopleQuery,
    today: CalendarDate,
  ): readonly PersonCard[]
  getBriefing(snapshot: VaultSnapshot, personId: CardId): Briefing
  getCalendarMonth?(
    snapshot: VaultSnapshot,
    month: string,
  ): readonly VaultCalendarDay[]
  save(snapshot: VaultSnapshot, command: SaveCommand): Promise<SaveResult>
  subscribeToChanges?(listener: () => void): () => void
}
