import { normalizeVaultPath } from '../../domain/vault-paths'
import type { VaultFile, VaultSource } from '../../shared/vault'
import { VaultWriteConflict } from '../../shared/vault'
import { createVaultService } from './service'

type BrowserEntry = BrowserDirectory | FileSystemFileHandle

interface BrowserDirectory extends FileSystemDirectoryHandle {
  values(): AsyncIterableIterator<BrowserEntry>
}

type PickDirectory = (options: {
  id: string
  mode: 'readwrite'
}) => Promise<BrowserDirectory>

function pickBrowserDirectory(options: Parameters<PickDirectory>[0]) {
  const browser: Window & { showDirectoryPicker?: PickDirectory } = window
  if (!browser.showDirectoryPicker) {
    throw new DOMException(
      'Directory selection is unavailable in this browser.',
      'NotSupportedError',
    )
  }
  return browser.showDirectoryPicker(options)
}

const utf8 = new TextDecoder('utf-8', { ignoreBOM: true })

async function readMarkdown(
  directory: BrowserDirectory,
  prefix = '',
  recursive = true,
): Promise<VaultFile[]> {
  const files: VaultFile[] = []
  for await (const entry of directory.values()) {
    const path = prefix + entry.name
    if (normalizeVaultPath(path) !== path) continue
    if (entry.kind === 'directory') {
      if (recursive && path.toLowerCase() !== 'prompts') {
        for (const file of await readMarkdown(entry, `${path}/`))
          files.push(file)
      }
    } else if (/\.md$/i.test(entry.name)) {
      const file = await entry.getFile()
      files.push({ path, content: utf8.decode(await file.arrayBuffer()) })
    }
  }
  return files
}

export function createBrowserVaultSource(
  pickDirectory: PickDirectory = pickBrowserDirectory,
): VaultSource {
  let selected: BrowserDirectory | undefined

  function root(): BrowserDirectory {
    if (!selected)
      throw new DOMException(
        'Select a vault folder first.',
        'InvalidStateError',
      )
    return selected
  }

  return {
    async pickFolder() {
      try {
        const handle = await pickDirectory({
          id: 'net-i-con-vault',
          mode: 'readwrite',
        })
        selected = handle
        return { folderId: crypto.randomUUID(), label: handle.name }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError')
          return null
        throw error
      }
    },
    async readFiles() {
      return readMarkdown(root())
    },
    async readPromptFiles() {
      const directory = await root()
        .getDirectoryHandle('prompts')
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'NotFoundError')
            return null
          throw error
        })
      return directory
        ? readMarkdown(directory as BrowserDirectory, 'prompts/', false)
        : []
    },
    async writeFile(relativePath, content, expectedContent) {
      const path = normalizeVaultPath(relativePath)
      if (!path || !/\.md$/i.test(path)) {
        throw new DOMException(
          'Expected a relative Markdown path inside the vault.',
          'SecurityError',
        )
      }

      const parts = path.split('/')
      const filename = parts.pop()!
      let directory: FileSystemDirectoryHandle = root()
      for (const name of parts) {
        directory = await directory.getDirectoryHandle(name, { create: true })
      }

      const readExisting = () =>
        directory.getFileHandle(filename).catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'NotFoundError')
            return null
          throw error
        })
      const readText = async (handle: FileSystemFileHandle) =>
        utf8.decode(await (await handle.getFile()).arrayBuffer())
      const existing =
        expectedContent === undefined ? null : await readExisting()
      if (
        expectedContent !== undefined &&
        (existing ? await readText(existing) : null) !== expectedContent
      ) {
        throw new VaultWriteConflict('The vault file changed before saving.')
      }

      const file =
        existing ?? (await directory.getFileHandle(filename, { create: true }))
      const stream = await file.createWritable()
      try {
        await stream.write(content)
        if (
          expectedContent !== undefined &&
          (await readText(file)) !== (expectedContent ?? '')
        ) {
          throw new VaultWriteConflict('The vault file changed during saving.')
        }
        await stream.close()
      } catch (error) {
        await stream.abort().catch(() => undefined)
        throw error
      }
    },
  }
}

export function createBrowserVaultService() {
  return createVaultService(createBrowserVaultSource())
}
