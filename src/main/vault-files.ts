import { randomUUID } from 'node:crypto'
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  unlink,
} from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { normalizeVaultPath } from '../domain/vault-paths'
import type { VaultFile } from '../shared/vault'
import { VaultWriteConflict } from '../shared/vault'

export class VaultAccessError extends Error {}

export function hasErrorCode(error: unknown, ...codes: string[]): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    codes.includes(error.code)
  )
}

type FileIdentity = {
  readonly dev: bigint
  readonly ino: bigint
  readonly birthtimeNs: bigint
}

function sameFile(left: FileIdentity, right: FileIdentity): boolean {
  // Windows can omit the device number on a path stat while reporting it on the open handle.
  const sameDevice =
    left.dev === right.dev || left.dev === 0n || right.dev === 0n
  return (
    sameDevice &&
    left.ino === right.ino &&
    left.birthtimeNs === right.birthtimeNs
  )
}

async function checkEntry(
  root: string,
  path: string,
  kind: 'file' | 'directory',
) {
  const entry = await lstat(path, { bigint: true })
  if (
    entry.isSymbolicLink() ||
    (kind === 'file' ? !entry.isFile() : !entry.isDirectory())
  ) {
    throw new VaultAccessError('Unexpected vault entry type.')
  }
  const actual = await realpath(path)
  const offset = relative(root, actual)
  if (
    offset === '..' ||
    offset.startsWith(`..${sep}`) ||
    isAbsolute(offset) ||
    relative(path, actual)
  ) {
    throw new VaultAccessError('Entry resolves outside its expected location.')
  }
  return entry
}

async function readCheckedFile(root: string, path: string): Promise<string> {
  const identity = await checkEntry(root, path, 'file')
  const file = await open(path, 'r')
  try {
    const current = await checkEntry(root, path, 'file')
    if (
      !sameFile(identity, current) ||
      !sameFile(current, await file.stat({ bigint: true }))
    ) {
      throw new VaultAccessError('Vault file changed while it was opened.')
    }
    return await file.readFile('utf8')
  } finally {
    await file.close()
  }
}

export async function writeAtomically(
  path: string,
  content: string,
  beforeReplace?: () => Promise<void>,
  beforeCleanup?: () => Promise<void>,
): Promise<void> {
  const temporary = join(dirname(path), `.net-i-con-${randomUUID()}.tmp`)
  const file = await open(temporary, 'wx')
  try {
    try {
      await file.writeFile(content, 'utf8')
    } finally {
      await file.close()
    }
    await beforeReplace?.()
    await rename(temporary, path)
  } catch (error) {
    await (async () => {
      await beforeCleanup?.()
      await unlink(temporary)
    })().catch(() => undefined)
    throw error
  }
}

export class VaultDirectory {
  private constructor(
    readonly path: string,
    private readonly identity: FileIdentity,
  ) {}

  static async open(path: string): Promise<VaultDirectory> {
    const actual = await realpath(path)
    return new VaultDirectory(
      actual,
      await checkEntry(actual, actual, 'directory'),
    )
  }

  get label(): string {
    return basename(this.path) || this.path
  }

  private async checkRoot(): Promise<void> {
    const entry = await checkEntry(this.path, this.path, 'directory')
    if (!sameFile(this.identity, entry))
      throw new VaultAccessError('The selected vault has been replaced.')
  }

  private async readMarkdown(
    directory: string,
    prefix: string,
    recursive: boolean,
  ): Promise<readonly VaultFile[]> {
    const files: VaultFile[] = []
    const readDirectory = async (directory: string, prefix: string) => {
      await checkEntry(this.path, directory, 'directory')
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = prefix + entry.name
        if (normalizeVaultPath(path) !== path) continue
        const absolute = join(directory, entry.name)
        try {
          if (entry.isDirectory()) {
            if (recursive && path.toLowerCase() !== 'prompts') {
              await readDirectory(absolute, `${path}/`)
            }
          } else if (entry.isFile() && /\.md$/i.test(path)) {
            files.push({
              path,
              content: await readCheckedFile(this.path, absolute),
            })
          }
        } catch (error) {
          if (!hasErrorCode(error, 'ENOENT')) throw error
        }
      }
    }
    await readDirectory(directory, prefix)
    return files
  }

  async readFiles(): Promise<readonly VaultFile[]> {
    await this.checkRoot()
    const files = await this.readMarkdown(this.path, '', true)
    await this.checkRoot()
    return files
  }

  async readPromptFiles(): Promise<readonly VaultFile[]> {
    await this.checkRoot()
    const files = await this.readMarkdown(
      join(this.path, 'prompts'),
      'prompts/',
      false,
    ).catch((error: unknown) => {
      if (hasErrorCode(error, 'ENOENT')) return []
      throw error
    })
    await this.checkRoot()
    return files
  }

  async writeFile(
    relativePath: string,
    content: string,
    expectedContent?: string | null,
  ): Promise<void> {
    const normalized = normalizeVaultPath(relativePath)
    if (!normalized || !/\.md$/i.test(normalized)) {
      throw new VaultAccessError(
        'Expected a relative Markdown file path inside the vault.',
      )
    }

    const parts = normalized.split('/')
    const filename = parts.pop()!
    let directory = this.path
    await this.checkRoot()
    for (const part of parts) {
      directory = join(directory, part)
      try {
        await checkEntry(this.path, directory, 'directory')
      } catch (error) {
        if (!hasErrorCode(error, 'ENOENT')) throw error
        try {
          await mkdir(directory)
        } catch (creationError) {
          if (!hasErrorCode(creationError, 'EEXIST')) throw creationError
        }
        await checkEntry(this.path, directory, 'directory')
      }
    }

    const parent = await checkEntry(this.path, directory, 'directory')
    const target = join(directory, filename)
    const checkTarget = () =>
      checkEntry(this.path, target, 'file').catch((error: unknown) => {
        if (!hasErrorCode(error, 'ENOENT')) throw error
      })
    const sameParent = async () => {
      await this.checkRoot()
      if (
        !sameFile(parent, await checkEntry(this.path, directory, 'directory'))
      ) {
        throw new VaultAccessError('Vault directory changed during save.')
      }
    }
    const original = await checkTarget()
    const checkContent = async (exists: boolean) => {
      if (expectedContent === undefined) return
      const actual = exists ? await readCheckedFile(this.path, target) : null
      if (actual !== expectedContent)
        throw new VaultWriteConflict('Vault file changed before save.')
    }
    await sameParent()
    await checkContent(!!original)
    await writeAtomically(
      target,
      content,
      async () => {
        await sameParent()
        const current = await checkTarget()
        if (
          original && current
            ? !sameFile(original, current) ||
              original.mtimeNs !== current.mtimeNs ||
              original.size !== current.size
            : original !== current
        ) {
          throw new VaultWriteConflict('Vault file changed during save.')
        }
        await checkContent(!!current)
      },
      sameParent,
    )
  }
}
