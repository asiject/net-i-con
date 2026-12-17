import type { VaultFile } from '../shared/vault'
import {
  inspectVault,
  isObject,
  rawLinks,
  serializeCard,
  stringList,
} from './card-files'
import type { CalendarDate, CardKind } from './cards'
import { calendarDate } from './dates'
import { validLink } from './links'
import {
  editSections,
  originalSection,
  safeSectionText,
  validFollowUpEdit,
} from './markdown'
import type { Connection, SaveCommand, SaveResult } from './vault-contracts'
import { newCardPath, normalizeVaultPath } from './vault-paths'
import { calculateWeight } from './vault-queries'

export class InvalidSave extends Error {}

type Create = Extract<SaveCommand, { kind: 'createCard' }>
type PendingCard = {
  readonly id: string
  readonly kind: CardKind
  readonly path: string
  readonly before?: string
  readonly originalData?: Record<string, unknown>
  readonly originalBody?: string
  data: Record<string, unknown>
  body: string
}

type SavePlan =
  | Extract<SaveResult, { status: 'needsChoice' }>
  | {
      status: 'saved' | 'reused'
      cardId: string
      writes: readonly VaultFile[]
    }

const labels: Record<CardKind, Record<string, string>> = {
  self: {
    values: '가치',
    priorities: '지금 중요한 것',
    patterns: '반복 패턴',
    decisions: '결정 습관',
    links: '연결',
  },
  person: { oneLine: '한 줄', traits: '특징', history: '이력' },
  place: { oneLine: '한 줄', memo: '메모' },
  time: { oneLine: '한 줄' },
  event: { original: '원문', summary: '요약', followUps: '후속' },
  idea: {
    oneLine: '한 줄',
    development: '구체화',
    refinement: '고도화',
    original: '원문',
  },
}

function nameKey(value: string): string {
  return value.trim().normalize('NFKC').toLowerCase()
}

function validName(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !/[\r\n]/.test(value)
}

function sameLink(link: unknown, type: string, to: string): boolean {
  return isObject(link) && link.type === type && link.to === to
}

function sectionChanges(
  kind: CardKind,
  sections: object,
  all = false,
  previousBody = '',
): Map<string, string> {
  const changes = new Map<string, string>()
  for (const [key, label] of Object.entries(labels[kind])) {
    const value = (sections as Record<string, unknown>)[key]
    if (value === undefined && !all) continue
    if (
      value !== undefined &&
      (typeof value !== 'string' || !safeSectionText(value))
    ) {
      throw new InvalidSave('Section content must remain within its heading.')
    }
    if (
      key === 'followUps' &&
      value !== undefined &&
      !validFollowUpEdit(previousBody, value)
    ) {
      throw new InvalidSave('New follow-ups need a Markdown task marker.')
    }
    changes.set(label, value ?? '')
  }
  return changes
}

function setFields(
  target: PendingCard,
  input: { title?: string; tags?: readonly string[] },
): void {
  if (input.title !== undefined) {
    if (!validName(input.title)) throw new InvalidSave('Invalid card title.')
    target.data.title = input.title.trim()
  }
  if (input.tags !== undefined) {
    if (!stringList(input.tags)) throw new InvalidSave('Invalid card tags.')
    target.data.tags = [...input.tags]
  }
}

function setPerson(
  target: PendingCard,
  input: { aliases?: readonly string[]; relationship?: string },
): void {
  if (input.aliases !== undefined) {
    if (!stringList(input.aliases))
      throw new InvalidSave('Invalid person aliases.')
    target.data.aliases = [...input.aliases]
  }
  if (input.relationship !== undefined) {
    if (typeof input.relationship !== 'string')
      throw new InvalidSave('Invalid relationship.')
    target.data.relationship = input.relationship
  }
}

function timeRange(start: unknown, end: unknown): [CalendarDate, CalendarDate] {
  const first = calendarDate(start)
  const last = calendarDate(end)
  if (!first || !last || first > last)
    throw new InvalidSave('Invalid time range.')
  return [first, last]
}

export function prepareSave(
  files: readonly VaultFile[],
  command: SaveCommand,
  today: CalendarDate,
): SavePlan {
  const { byId, occupiedIds } = inspectVault(files)
  const pending = new Map<string, PendingCard>()
  const occupied = new Set(
    files.map(({ path }) => normalizeVaultPath(path)?.toLowerCase()),
  )

  function existing(id: string): PendingCard {
    const staged = pending.get(id)
    if (staged) return staged
    const file = byId.get(id)
    if (!file) throw new InvalidSave('Card does not exist or is invalid.')
    return {
      id,
      kind: file.card.kind,
      path: file.card.path,
      data: { ...file.data },
      body: file.card.body,
      before: file.content,
      originalData: file.data,
      originalBody: file.card.body,
    }
  }

  function findTime(start: CalendarDate, end: CalendarDate, exclude?: string) {
    return [...byId.values()].find(
      ({ card }) =>
        card.kind === 'time' &&
        card.id !== exclude &&
        card.start === start &&
        card.end === end,
    )
  }

  function newCard(
    kind: CardKind,
    id: string,
    title: string,
    path: string | null,
  ): PendingCard {
    if (!path || occupied.has(path.toLowerCase()) || occupiedIds.has(id)) {
      throw new InvalidSave(
        'Card ID or file path is already in use or invalid.',
      )
    }
    if (!validName(title)) throw new InvalidSave('Invalid card title.')
    const card = {
      id,
      kind,
      path,
      data: { id, kind, title: title.trim(), tags: [], links: [] },
      body: `\n# ${title.trim()}\n`,
    }
    pending.set(id, card)
    return card
  }

  function addConnection({ from: fromId, type, to: toId }: Connection) {
    const from = existing(fromId)
    const to = existing(toId)
    if (from.kind === 'self' || !validLink(from, to, type))
      throw new InvalidSave('Incorrect link direction or type.')
    const links = rawLinks(from.data.links)
    if (links.some((link) => sameLink(link, type, toId))) return
    from.data.links = [...links, { type, to: toId }]
    pending.set(from.id, from)
  }

  function eventYear(input: Create): string | undefined {
    if (input.card.kind !== 'event') return undefined
    const start = input.connections
      ?.filter(
        (link) => link.type === 'time_event' && link.to === input.draftId,
      )
      .map((link) => byId.get(link.from)?.card)
      .flatMap((card) => (card?.kind === 'time' ? [card.start] : []))
      .sort()[0]
    const date = calendarDate(input.card.date)
    return (start ?? date)?.slice(0, 4)
  }

  function reuseOrCreate(
    input: Create,
  ):
    | { cardId: string; reused: boolean }
    | Extract<SaveResult, { status: 'needsChoice' }> {
    const { card, draftId, identity } = input
    if (!validName(card.title)) throw new InvalidSave('Invalid card title.')
    if (
      card.kind === 'person' &&
      (!stringList(card.aliases) || typeof card.relationship !== 'string')
    ) {
      throw new InvalidSave('Invalid person fields.')
    }
    if (card.kind === 'time') {
      const [start, end] = timeRange(card.start, card.end)
      const match = findTime(start, end)
      if (match) return { cardId: match.card.id, reused: true }
    }
    if (identity?.kind === 'existing') {
      const target = existing(identity.cardId)
      if (target.kind !== card.kind || card.kind === 'time')
        throw new InvalidSave(
          'Selected card has an incompatible kind or time range.',
        )
      return { cardId: target.id, reused: true }
    }

    const path = newCardPath(card.kind, draftId, eventYear(input))
    const draft = byId.get(draftId)?.card
    if (
      draft &&
      draft.path === path &&
      draft.kind === card.kind &&
      draft.title === card.title.trim()
    ) {
      return { cardId: draft.id, reused: true }
    }
    if (identity === undefined && card.kind !== 'time') {
      const names = new Set(
        [card.title, ...(card.kind === 'person' ? card.aliases : [])]
          .map(nameKey)
          .filter(Boolean),
      )
      const candidates = [...byId.values()].flatMap(({ card: candidate }) => {
        if (candidate.kind !== card.kind) return []
        const aliases = candidate.kind === 'person' ? candidate.aliases : []
        return [candidate.title, ...aliases].some((name) =>
          names.has(nameKey(name)),
        )
          ? [{ id: candidate.id, title: candidate.title, aliases }]
          : []
      })
      if (candidates.length === 1)
        return { cardId: candidates[0].id, reused: true }
      if (candidates.length > 1) return { status: 'needsChoice', candidates }
    }

    if (card.kind === 'event' && !path)
      throw new InvalidSave(
        'An event needs a valid date or a linked time card and a valid ID.',
      )
    const created = newCard(card.kind, draftId, card.title, path)
    setFields(created, card)
    if (card.kind === 'person') setPerson(created, card)
    if (card.kind === 'time')
      Object.assign(created.data, { start: card.start, end: card.end })
    const changes = sectionChanges(card.kind, card.sections, true)
    if (card.kind === 'event' || card.kind === 'idea') {
      if (typeof card.original !== 'string')
        throw new InvalidSave('Invalid card original.')
      changes.set('원문', originalSection(card.original))
    }
    created.body = editSections(created.body, changes)
    return { cardId: created.id, reused: false }
  }

  let status: 'saved' | 'reused' = 'saved'
  let cardId: string

  switch (command.kind) {
    case 'createCard': {
      const result = reuseOrCreate(command)
      if ('status' in result) return result
      cardId = result.cardId
      status = result.reused ? 'reused' : 'saved'
      for (const { from, type, to } of command.connections ?? []) {
        if (from !== command.draftId && to !== command.draftId)
          throw new InvalidSave('Expected a connection to the submitted card.')
        addConnection({
          from: from === command.draftId ? cardId : from,
          type,
          to: to === command.draftId ? cardId : to,
        })
      }
      break
    }
    case 'updateCard': {
      const target = existing(command.cardId)
      const { changes } = command
      if (target.kind !== changes.kind)
        throw new InvalidSave('Cannot change card kind.')
      setFields(target, changes)
      if (changes.kind === 'person') setPerson(target, changes)
      if (
        changes.kind === 'time' &&
        (changes.start !== undefined || changes.end !== undefined)
      ) {
        const [start, end] = timeRange(
          changes.start ?? target.data.start,
          changes.end ?? target.data.end,
        )
        if (findTime(start, end, target.id))
          throw new InvalidSave('This time range already has a card.')
        Object.assign(target.data, { start, end })
      }
      target.body = editSections(
        target.body,
        sectionChanges(target.kind, changes.sections ?? {}, false, target.body),
      )
      pending.set(target.id, target)
      cardId = target.id
      break
    }
    case 'connectCards':
      addConnection(command)
      cardId = command.from
      break
    case 'saveSelf': {
      const self = [...byId.values()].find(({ card }) => card.kind === 'self')
      const target = self
        ? existing(self.card.id)
        : newCard('self', 'self', command.changes.title ?? '나', 'self/me.md')
      setFields(target, command.changes)
      const changes = sectionChanges(
        'self',
        command.changes.sections ?? {},
        !self,
      )
      const { upsertLinks = [], removeLinks = [] } = command.changes
      if (upsertLinks.length || removeLinks.length) {
        const links = rawLinks(target.data.links).filter(
          (link) =>
            !removeLinks.some(({ type, to }) => sameLink(link, type, to)),
        )
        for (const { type, to, note } of upsertLinks) {
          if (!validLink(target, existing(to), type, note))
            throw new InvalidSave('Invalid self link.')
          const at = links.findIndex((link) => sameLink(link, type, to))
          if (at === -1) links.push({ type, to, note })
          else links[at] = { type, to, note }
        }
        target.data.links = links
        changes.set(
          '연결',
          links
            .flatMap((link) =>
              isObject(link) &&
              typeof link.note === 'string' &&
              validName(link.note)
                ? [`- ${link.note}`]
                : [],
            )
            .join('\n'),
        )
      }
      target.body = editSections(target.body, changes)
      pending.set(target.id, target)
      cardId = target.id
      break
    }
  }

  const writes: VaultFile[] = []
  for (const {
    kind,
    path,
    data,
    body,
    before,
    originalData,
    originalBody,
  } of pending.values()) {
    if (
      body === originalBody &&
      JSON.stringify(data) === JSON.stringify(originalData)
    )
      continue
    writes.push({
      path,
      content: serializeCard(
        {
          ...data,
          updated: today,
          weight: kind === 'self' ? 0 : calculateWeight(today, body, today),
        },
        body,
        before,
      ),
    })
  }
  return { status, cardId, writes }
}
