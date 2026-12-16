import { contextBridge, ipcRenderer } from 'electron'
import { vaultChannels, type DesktopVaultBridge } from '../shared/vault-ipc'

const vault: DesktopVaultBridge = {
  pickFolder: () => ipcRenderer.invoke(vaultChannels.pick),
  restoreFolder: () => ipcRenderer.invoke(vaultChannels.restore),
  readFiles: () => ipcRenderer.invoke(vaultChannels.read),
  scanCardFiles: () => ipcRenderer.invoke(vaultChannels.scan),
  readPromptFiles: () => ipcRenderer.invoke(vaultChannels.readPrompts),
  writeFile: (path, content, expectedContent) =>
    ipcRenderer.invoke(vaultChannels.write, path, content, expectedContent),
  subscribeToChanges(listener) {
    const notify = () => listener()
    ipcRenderer.on(vaultChannels.changed, notify)
    return () => {
      ipcRenderer.removeListener(vaultChannels.changed, notify)
    }
  },
}

contextBridge.exposeInMainWorld('electronVault', vault)
