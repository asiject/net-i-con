import { parseDocument, stringify } from 'yaml'
import type { VaultFile } from '../shared/vault'
import type { Card, CardKind } from './cards'
import { calendarDate } from './dates'
import { validLink } from './links'
import { canStoreCard, isCardFolder, normalizeVaultPath } from './vault-paths'

export interface CardDiagnostic {
  readonly path: string
  readonly readFailure?: true
  readonly code:
    'invalid-card' | 'wrong-kind-folder' | 'duplicate-id' | 'broken-link'
  readonly cardId?: string
  readonly targetId?: string
}

type Metadata = Record<string, unknown>

export interface CardFile {
  readonly card: Card
  readonly data: Metadata
  readonly content: string
}

const kinds = new Set<CardKind>([
  'self',
  'person',
  'place',
  'time',
  'event',
  'idea',
])
const frontmatter = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m

export function isObject(value: unknown): value is Metadata {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function stringList(value: unknown): value is readonly string[] {
  return (
    Array.isArray(value) && value.every((entry) => typeof entry === 'string')
  )
}

export function rawLinks(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

export function isPotentialCardFile(path: string): boolean {
  const normalized = path.replaceAll('\\', '/')
  return (
    /\.md$/i.test(normalized) &&
    !/^(?:templates\/|prompts\/|agents\.md$)/i.test(normalized)
  )
}

export function parseFrontmatter(content: string) {
  const match = frontmatter.exec(content)
  if (!match || match.index !== 0) return null

  try {
    const document = parseDocument(match[1], { strict: true })
    if (document.errors.length) return null
    const data: unknown = document.toJS({ maxAliasCount: 50 })
    return isObject(data)
      ? { data, body: content.slice(match[0].length) }
      : null
  } catch {
    return null
  }
}

function parseCard(
  path: string,
  kind: CardKind,
  data: Metadata,
  body: string,
): Card | null {
  if (
    typeof data.id !== 'string' ||
    !data.id.trim() ||
    typeof data.title !== 'string' ||
    !data.title.trim()
  )
    return null
  if (
    typeof data.weight !== 'number' ||
    !Number.isSafeInteger(data.weight) ||
    data.weight < 0
  )
    return null
  if (data.tags !== undefined && !stringList(data.tags)) return null
  if (data.links !== undefined && !Array.isArray(data.links)) return null

  const base = {
    id: data.id,
    title: data.title,
    path,
    updated: calendarDate(data.updated),
    weight: data.weight,
    tags: data.tags ?? [],
    links: [],
    body,
  }

  if (kind === 'self') return data.weight === 0 ? { ...base, kind } : null
  if (kind === 'person') {
    if (!stringList(data.aliases) || typeof data.relationship !== 'string')
      return null
    return {
      ...base,
      kind,
      aliases: data.aliases,
      relationship: data.relationship,
    }
  }
  if (kind === 'time') {
    const start = calendarDate(data.start)
    const end = calendarDate(data.end)
    return start && end && start <= end ? { ...base, kind, start, end } : null
  }
  return { ...base, kind }
}

function withValidLinks(
  file: CardFile,
  byId: ReadonlyMap<string, CardFile>,
  diagnostics: CardDiagnostic[],
): Card {
  const { card, data } = file
  const seen = new Set<string>()
  const links = rawLinks(data.links).flatMap((link) => {
    const to =
      isObject(link) && typeof link.to === 'string' ? link.to : undefined
    const target = to === undefined ? undefined : byId.get(to)?.card
    if (
      !target ||
      !isObject(link) ||
      typeof link.type !== 'string' ||
      !validLink(card, target, link.type, link.note)
    ) {
      diagnostics.push({
        path: card.path,
        code: 'broken-link',
        cardId: card.id,
        ...(to === undefined ? {} : { targetId: to }),
      })
      return []
    }
    const key = JSON.stringify([link.type, to])
    if (seen.has(key)) return []
    seen.add(key)
    return [
      {
        type: link.type,
        to: target.id,
        ...(card.kind === 'self' ? { note: link.note } : {}),
      },
    ]
  })
  // validLink has checked the direction, type and required self-link note.
  return { ...card, links } as Card
}

export function inspectVault(files: readonly VaultFile[]) {
  const byId = new Map<string, CardFile>()
  const occupiedIds = new Set<string>()
  const duplicateIds = new Set<string>()
  const diagnostics: CardDiagnostic[] = []
  const candidates: CardFile[] = []

  for (const { path: rawPath, content } of files) {
    if (!isPotentialCardFile(rawPath)) continue
    const path = normalizeVaultPath(rawPath)
    if (!path) {
      diagnostics.push({ path: rawPath, code: 'invalid-card' })
      continue
    }
    const header = parseFrontmatter(content)
    const kind = header?.data.kind as CardKind | undefined
    const hasKind = kind !== undefined && kinds.has(kind)
    if (!isCardFolder(path) && !hasKind) continue
    const id = header?.data.id
    if (typeof id === 'string' && id.trim()) occupiedIds.add(id)

    if (
      !header ||
      !hasKind ||
      !kind ||
      typeof header.data.id !== 'string' ||
      !header.data.id.trim()
    ) {
      diagnostics.push({ path, code: 'invalid-card' })
      continue
    }
    if (!canStoreCard(path, kind)) {
      diagnostics.push({
        path,
        code: 'wrong-kind-folder',
        cardId: header.data.id,
      })
      continue
    }
    const card = parseCard(path, kind, header.data, header.body)
    if (!card) {
      diagnostics.push({ path, code: 'invalid-card', cardId: header.data.id })
      continue
    }
    const file = { card, data: header.data, content }
    if (byId.has(card.id)) duplicateIds.add(card.id)
    byId.set(card.id, file)
    candidates.push(file)
  }

  for (const id of duplicateIds) byId.delete(id)
  for (const file of candidates) {
    const { id, path } = file.card
    if (duplicateIds.has(id))
      diagnostics.push({ path, code: 'duplicate-id', cardId: id })
    else
      byId.set(id, { ...file, card: withValidLinks(file, byId, diagnostics) })
  }

  return {
    byId,
    occupiedIds,
    cards: [...byId.values()].map(({ card }) => card),
    diagnostics,
  }
}

export function serializeCard(
  data: Metadata,
  body: string,
  original = '',
): string {
  const newline = original.includes('\r\n') ? '\r\n' : '\n'
  const yaml = stringify(data, { lineWidth: 0 })
    .trimEnd()
    .replaceAll('\n', newline)
  return `${original.startsWith('\uFEFF') ? '\uFEFF' : ''}---${newline}${yaml}${newline}---${newline}${body}`
}
