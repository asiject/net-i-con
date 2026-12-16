import type { VaultSource } from '../../shared/vault'
import { VaultWriteConflict } from '../../shared/vault'
import type { DesktopVaultBridge, VaultReply } from '../../shared/vault-ipc'
import { createVaultService } from './service'

async function unwrap<T>(result: Promise<VaultReply<T>>): Promise<T> {
  const reply = await result
  if (reply.ok) return reply.value
  if (reply.reason === 'conflict')
    throw new VaultWriteConflict('The vault file changed before saving.')
  if (reply.reason === 'permission')
    throw new DOMException('Vault operation was denied.', 'NotAllowedError')
  throw new Error('Unable to access the selected vault.')
}

export function createElectronVaultSource(
  bridge = (window as Window & { electronVault?: DesktopVaultBridge })
    .electronVault,
): VaultSource {
  if (!bridge)
    throw new DOMException(
      'The Electron vault bridge is unavailable.',
      'NotSupportedError',
    )

  return {
    pickFolder: () => unwrap(bridge.pickFolder()),
    restoreFolder: () => unwrap(bridge.restoreFolder()),
    readFiles: () => unwrap(bridge.readFiles()),
    scanCardFiles: bridge.scanCardFiles
      ? () => unwrap(bridge.scanCardFiles!())
      : undefined,
    readPromptFiles: () => unwrap(bridge.readPromptFiles()),
    writeFile: (path, content, expectedContent) =>
      unwrap(bridge.writeFile(path, content, expectedContent)),
    subscribeToChanges: (listener) => bridge.subscribeToChanges(listener),
  }
}

export function createElectronVaultService() {
  return createVaultService(createElectronVaultSource())
}
