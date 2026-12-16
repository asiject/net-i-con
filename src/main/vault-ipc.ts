import { randomUUID } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative } from 'node:path'
import {
  dialog,
  ipcMain,
  type BrowserWindow,
  type IpcMainInvokeEvent,
} from 'electron'
import type { VaultFolder } from '../shared/vault'
import { VaultWriteConflict } from '../shared/vault'
import { vaultChannels, type VaultReply } from '../shared/vault-ipc'
import {
  hasErrorCode,
  VaultAccessError,
  VaultDirectory,
  writeAtomically,
} from './vault-files'

const changeDelayMs = 100

interface SelectedVault {
  readonly directory: VaultDirectory
  readonly folder: VaultFolder
  readonly watcher: FSWatcher
}

export function connectVaultIpc(
  window: BrowserWindow,
  rendererUrl: string,
  settingsPath: string,
): void {
  const contents = window.webContents
  let selected: SelectedVault | undefined
  let changeTimer: ReturnType<typeof setTimeout> | undefined
  let tail: Promise<unknown> = Promise.resolve()

  function queueChange(watcher: FSWatcher) {
    if (selected?.watcher !== watcher || contents.isDestroyed()) return
    clearTimeout(changeTimer)
    changeTimer = setTimeout(() => {
      if (selected?.watcher === watcher && !contents.isDestroyed())
        contents.send(vaultChannels.changed)
    }, changeDelayMs)
  }

  async function select(
    directory: VaultDirectory,
    remember: boolean,
  ): Promise<VaultFolder> {
    if (selected && !relative(selected.directory.path, directory.path)) {
      // Re-open the watcher as well, including if it previously stopped after an error.
      remember = false
    }
    const watcher = watch(
      directory.path,
      { recursive: true, persistent: false },
      (_event, name) => {
        if (!name || !/\.net-i-con-.*\.tmp$/i.test(name)) queueChange(watcher)
      },
    )
    watcher.on('error', () => {
      watcher.close()
      queueChange(watcher)
    })

    try {
      if (remember) {
        await mkdir(dirname(settingsPath), { recursive: true })
        await writeAtomically(settingsPath, JSON.stringify(directory.path))
      }
      if (contents.isDestroyed())
        throw new VaultAccessError('The vault window closed.')
    } catch (error) {
      watcher.close()
      throw error
    }

    clearTimeout(changeTimer)
    selected?.watcher.close()
    const folder = { folderId: randomUUID(), label: directory.label }
    selected = { directory, folder, watcher }
    return folder
  }

  function openDirectory(): VaultDirectory {
    if (!selected) throw new VaultAccessError('Select a vault folder first.')
    return selected.directory
  }

  function register<T>(
    channel: string,
    operation: (...values: unknown[]) => Promise<T>,
  ) {
    ipcMain.handle(
      channel,
      (
        event: IpcMainInvokeEvent,
        ...values: unknown[]
      ): Promise<VaultReply<T>> => {
        const frame = event.senderFrame
        if (
          event.sender !== contents ||
          !frame ||
          frame.parent !== null ||
          frame.url !== rendererUrl
        ) {
          return Promise.resolve({ ok: false, reason: 'permission' })
        }
        const result = tail.then(async (): Promise<VaultReply<T>> => {
          try {
            return { ok: true, value: await operation(...values) }
          } catch (error) {
            if (error instanceof VaultWriteConflict)
              return { ok: false, reason: 'conflict' }
            return {
              ok: false,
              reason:
                error instanceof VaultAccessError ||
                hasErrorCode(error, 'EACCES', 'EPERM')
                  ? 'permission'
                  : 'io',
            }
          }
        })
        tail = result
        return result
      },
    )
  }

  register(vaultChannels.pick, async () => {
    const result = await dialog.showOpenDialog(window, {
      title: '볼트 폴더 선택',
      defaultPath: selected?.directory.path,
      properties: ['openDirectory', 'dontAddToRecent'],
    })
    const [path] = result.filePaths
    if (result.canceled || !path) return null
    return select(await VaultDirectory.open(path), true)
  })

  register(vaultChannels.restore, async () => {
    if (selected) return selected.folder
    try {
      const path: unknown = JSON.parse(await readFile(settingsPath, 'utf8'))
      if (typeof path !== 'string' || !isAbsolute(path)) return null
      const directory = await VaultDirectory.open(path)
      // A remembered path must still refer to the same canonical location.
      if (relative(path, directory.path)) return null
      return await select(directory, false)
    } catch (error) {
      if (
        error instanceof SyntaxError ||
        error instanceof VaultAccessError ||
        hasErrorCode(error, 'ENOENT', 'ENOTDIR', 'EACCES', 'EPERM')
      )
        return null
      throw error
    }
  })

  register(vaultChannels.read, () => openDirectory().readFiles())
  register(vaultChannels.scan, () => openDirectory().scanCardFiles())
  register(vaultChannels.readPrompts, () => openDirectory().readPromptFiles())
  register(vaultChannels.write, async (path, content, expectedContent) => {
    if (
      typeof path !== 'string' ||
      typeof content !== 'string' ||
      (expectedContent !== undefined &&
        expectedContent !== null &&
        typeof expectedContent !== 'string')
    )
      throw new VaultAccessError('Invalid write arguments.')
    await openDirectory().writeFile(path, content, expectedContent)
  })

  window.once('closed', () => {
    clearTimeout(changeTimer)
    selected?.watcher.close()
    selected = undefined
    for (const channel of [
      vaultChannels.pick,
      vaultChannels.restore,
      vaultChannels.read,
      vaultChannels.scan,
      vaultChannels.readPrompts,
      vaultChannels.write,
    ]) {
      ipcMain.removeHandler(channel)
    }
  })
}
