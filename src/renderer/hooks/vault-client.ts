import { createBrowserVaultService } from '../vault/browser'
import type { VaultService } from '../vault/contracts'
import { createElectronVaultService } from '../vault/electron'

export const isDesktopVault =
  typeof window !== 'undefined' && 'electronVault' in window

export const vaultService: VaultService = isDesktopVault
  ? createElectronVaultService()
  : createBrowserVaultService()

export function vaultQueryKey(folderId: string) {
  return ['vault', folderId] as const
}
