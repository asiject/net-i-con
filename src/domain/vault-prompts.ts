import type { VaultFile } from '../shared/vault'
import { parseFrontmatter } from './card-files'
import { normalizeVaultPath } from './vault-paths'

export interface VaultPrompt {
  readonly id: string
  readonly title: string
  readonly path: string
  readonly body: string
}

export function readPromptList(
  files: readonly VaultFile[],
): readonly VaultPrompt[] {
  const prompts: VaultPrompt[] = []
  for (const { path, content } of files) {
    const normalized = normalizeVaultPath(path)
    if (!normalized || !/^prompts\/[^/]+\.md$/i.test(normalized)) continue
    const parsed = parseFrontmatter(content)
    if (!parsed) continue
    const { id, title } = parsed.data
    if (
      typeof id !== 'string' ||
      !id.trim() ||
      typeof title !== 'string' ||
      !title.trim()
    )
      continue
    prompts.push({ id, title, path: normalized, body: parsed.body })
  }
  return prompts.sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )
}
