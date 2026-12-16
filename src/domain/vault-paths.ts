import type { CardKind } from './cards'

const folders: Record<CardKind, string> = {
  self: 'self',
  person: 'people',
  place: 'places',
  time: 'times',
  event: 'events',
  idea: 'ideas',
}

export const cardFolders = Object.values(folders)

const reservedName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i

export function normalizeVaultPath(path: string): string | null {
  const normalized = path.replaceAll('\\', '/')
  const safe = normalized.split('/').every((part) => {
    return (
      part.length > 0 &&
      part.length <= 255 &&
      !/[<>:"|?*]/u.test(part) &&
      !Array.from(part).some((character) => character.charCodeAt(0) < 32) &&
      !/[. ]$/u.test(part) &&
      !reservedName.test(part)
    )
  })
  return safe ? normalized : null
}

export function isCardFolder(path: string): boolean {
  return cardFolders.some((folder) => path.startsWith(`${folder}/`))
}

export function canStoreCard(path: string, kind: CardKind): boolean {
  if (normalizeVaultPath(path) !== path || !/\.md$/i.test(path)) return false
  if (kind === 'self') return path === 'self/me.md'

  const [folder, year, ...rest] = path.split('/')
  if (folder !== folders[kind]) return false
  return kind === 'event'
    ? /^\d{4}$/.test(year) && rest.length === 1
    : rest.length === 0
}

export function newCardPath(
  kind: CardKind,
  id: string,
  eventYear?: string,
): string | null {
  if (kind === 'self') return 'self/me.md'
  if (!id.trim() || id.length > 128) return null

  try {
    const filename = `${encodeURIComponent(id)}.md`
    const path =
      kind === 'event'
        ? `events/${eventYear}/${filename}`
        : `${folders[kind]}/${filename}`
    return canStoreCard(path, kind) ? path : null
  } catch {
    return null
  }
}
