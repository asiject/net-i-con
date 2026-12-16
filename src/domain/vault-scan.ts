import type { VaultCardScan, VaultFile } from '../shared/vault'
import { cardFolders, normalizeVaultPath } from './vault-paths'

interface CardEntry {
  readonly name: string
  readonly kind: 'file' | 'directory' | 'other'
}

interface CardAccess {
  list(path: string): Promise<readonly CardEntry[] | null>
  read(path: string): Promise<string | null>
}

export async function scanVaultCards(
  access: CardAccess,
): Promise<VaultCardScan> {
  const files: VaultFile[] = []
  const unreadablePaths: string[] = []

  async function readCard(path: string, required: boolean) {
    try {
      const content = await access.read(path)
      if (content !== null) files.push({ path, content })
      else if (required) unreadablePaths.push(path)
    } catch {
      unreadablePaths.push(path)
    }
  }

  async function readFolder(path: string, required = false) {
    let entries: readonly CardEntry[] | null
    try {
      entries = await access.list(path)
    } catch {
      unreadablePaths.push(`${path}/`)
      return
    }
    if (!entries) {
      if (required) unreadablePaths.push(`${path}/`)
      return
    }
    for (const entry of entries) {
      const child = `${path}/${entry.name}`
      if (normalizeVaultPath(child) !== child) continue
      if (
        path === 'events' &&
        /^\d{4}$/.test(entry.name) &&
        entry.kind !== 'file'
      ) {
        await readFolder(child, true)
      } else if (
        path !== 'events' &&
        entry.kind !== 'directory' &&
        /\.md$/i.test(entry.name)
      ) {
        await readCard(child, true)
      }
    }
  }

  await readCard('self/me.md', false)
  for (const folder of cardFolders) {
    if (folder !== 'self') await readFolder(folder)
  }
  return { files, unreadablePaths: unreadablePaths.sort() }
}
