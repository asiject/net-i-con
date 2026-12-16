import type { VaultCardScan, VaultFile, VaultFolder } from './vault'

export const vaultChannels = {
  pick: 'vault:pick-folder',
  restore: 'vault:restore-folder',
  read: 'vault:read-files',
  scan: 'vault:scan-card-files',
  readPrompts: 'vault:read-prompts',
  write: 'vault:write-file',
  changed: 'vault:changed',
} as const

export type VaultReply<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: 'permission' | 'io' | 'conflict' }

export interface DesktopVaultBridge {
  pickFolder(): Promise<VaultReply<VaultFolder | null>>
  restoreFolder(): Promise<VaultReply<VaultFolder | null>>
  readFiles(): Promise<VaultReply<readonly VaultFile[]>>
  scanCardFiles?(): Promise<VaultReply<VaultCardScan>>
  readPromptFiles(): Promise<VaultReply<readonly VaultFile[]>>
  writeFile(
    relativePath: string,
    content: string,
    expectedContent?: string | null,
  ): Promise<VaultReply<void>>
  subscribeToChanges(listener: () => void): () => void
}
