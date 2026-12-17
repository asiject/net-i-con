import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { VaultAccessError, VaultDirectory } from '../src/main/vault-files'
import { createElectronVaultSource } from '../src/renderer/vault/electron'
import type { DesktopVaultBridge } from '../src/shared/vault-ipc'
import { VaultWriteConflict } from '../src/shared/vault'

async function inTemporaryDirectory(
  test: (directory: string) => Promise<void>,
) {
  const root = await realpath(tmpdir())
  const directory = await mkdtemp(join(root, 'net-i-con-test-'))
  const cleanUp = async () => {
    const target = await realpath(directory)
    if (
      dirname(target) !== root ||
      !basename(target).startsWith('net-i-con-test-')
    ) {
      throw new Error('Unexpected test cleanup path.')
    }
    await rm(target, { recursive: true, force: true })
  }
  try {
    await test(directory)
  } finally {
    await cleanUp()
  }
}

describe('Electron vault filesystem', () => {
  it('keeps on-disk edits and newly created files when the write precondition is stale', async () => {
    await inTemporaryDirectory(async (root) => {
      const path = 'places/place.md'
      const vault = await VaultDirectory.open(root)
      await vault.writeFile(path, '외부 최신 문장', null)
      await expect(
        vault.writeFile(path, '오래된 초안', '예전 문장'),
      ).rejects.toBeInstanceOf(VaultWriteConflict)
      await expect(
        vault.writeFile(path, '이미 생성된 파일', null),
      ).rejects.toBeInstanceOf(VaultWriteConflict)
      expect(await readFile(join(root, path), 'utf8')).toBe('외부 최신 문장')
      await vault.writeFile(path, '확인된 변경', '외부 최신 문장')
      expect(await readFile(join(root, path), 'utf8')).toBe('확인된 변경')
    })
  })
  it('keeps native card scans separate from optional prompt reads', async () => {
    await inTemporaryDirectory(async (root) => {
      const vault = await VaultDirectory.open(root)
      await vault.writeFile('places/place.md', '카드')
      expect(await vault.readPromptFiles()).toEqual([])
      await vault.writeFile('prompts/briefing.md', '프롬프트')
      await vault.writeFile('prompts/nested/ignored.md', '하위 폴더')
      expect(await vault.readFiles()).toEqual([
        { path: 'places/place.md', content: '카드' },
      ])
      expect(await vault.readPromptFiles()).toEqual([
        { path: 'prompts/briefing.md', content: '프롬프트' },
      ])
    })
  })

  it('ignores system junctions but reports unreadable paths inside the card tree', async () => {
    await inTemporaryDirectory(async (root) => {
      const selected = join(root, 'selected')
      const outside = join(root, 'outside')
      await mkdir(selected)
      await mkdir(outside)
      await writeFile(join(outside, 'private.md'), 'outside')
      const linkType = process.platform === 'win32' ? 'junction' : 'dir'
      await symlink(
        outside,
        join(selected, 'System Volume Information'),
        linkType,
      )
      const vault = await VaultDirectory.open(selected)
      await vault.writeFile('places/place.md', '카드', null)
      const files = [{ path: 'places/place.md', content: '카드' }]
      expect(await vault.scanCardFiles()).toEqual({
        files,
        unreadablePaths: [],
      })
      await symlink(outside, join(selected, 'times'), linkType)
      expect(await vault.scanCardFiles()).toEqual({
        files,
        unreadablePaths: ['times/'],
      })
      expect(await readFile(join(outside, 'private.md'), 'utf8')).toBe(
        'outside',
      )
    })
  })

  it('creates Markdown files inside the selected vault and preserves UTF-8 and line endings', async () => {
    await inTemporaryDirectory(async (root) => {
      const vault = await VaultDirectory.open(root)
      const path = 'events/2026/한글.md'
      const text = '\uFEFF---\r\nkind: event\r\n---\r\n새 요약\r\n'
      await vault.writeFile(path, '이전 문장')
      await vault.writeFile(path, text)
      await writeFile(join(root, 'ignored.png'), 'not Markdown')
      expect(await readFile(join(root, path), 'utf8')).toBe(text)
      expect(await vault.readFiles()).toEqual([{ path, content: text }])
      expect(await readdir(join(root, 'events/2026'))).toEqual(['한글.md'])
    })
  })

  it('rejects traversal and leaves files outside the selected vault intact', async () => {
    await inTemporaryDirectory(async (root) => {
      const sibling = join(root, 'outside.md')
      await writeFile(sibling, 'unchanged')
      const selected = join(root, 'selected')
      await mkdir(selected)
      const vault = await VaultDirectory.open(selected)
      for (const path of [
        '../outside.md',
        'people/../../outside.md',
        sibling,
        'events/invalid.md:stream',
      ]) {
        await expect(vault.writeFile(path, 'overwrite')).rejects.toBeInstanceOf(
          VaultAccessError,
        )
      }
      expect(await readFile(sibling, 'utf8')).toBe('unchanged')
      expect(await readdir(selected)).toEqual([])
    })
  })

  it('skips directory links during reads and rejects writes through them', async () => {
    await inTemporaryDirectory(async (root) => {
      const selected = join(root, 'selected')
      const outside = join(root, 'outside')
      await mkdir(selected)
      await mkdir(outside)
      await writeFile(join(outside, 'outside.md'), 'outside')
      await symlink(
        outside,
        join(selected, 'linked'),
        process.platform === 'win32' ? 'junction' : 'dir',
      )
      const vault = await VaultDirectory.open(selected)
      expect(await vault.readFiles()).toEqual([])
      await expect(
        vault.writeFile('linked/new.md', 'forbidden'),
      ).rejects.toBeInstanceOf(VaultAccessError)
      expect(existsSync(join(outside, 'new.md'))).toBe(false)
    })
  })
})

describe('Electron renderer adapter', () => {
  it('forwards methods and preserves permission errors and subscription cleanup', async () => {
    const folder = { folderId: 'selected', label: 'sample' }
    const unsubscribe = vi.fn()
    const bridge: DesktopVaultBridge = {
      pickFolder: vi.fn().mockResolvedValue({ ok: true, value: folder }),
      restoreFolder: vi.fn().mockResolvedValue({ ok: true, value: folder }),
      readFiles: vi.fn().mockResolvedValue({
        ok: true,
        value: [{ path: 'self/me.md', content: 'content' }],
      }),
      readPromptFiles: vi.fn().mockResolvedValue({
        ok: true,
        value: [{ path: 'prompts/briefing.md', content: 'prompt' }],
      }),
      writeFile: vi.fn().mockResolvedValue({ ok: false, reason: 'permission' }),
      subscribeToChanges: vi.fn().mockReturnValue(unsubscribe),
    }
    const source = createElectronVaultSource(bridge)
    expect(await source.pickFolder()).toEqual(folder)
    expect(await source.restoreFolder?.()).toEqual(folder)
    expect(await source.readFiles()).toEqual([
      { path: 'self/me.md', content: 'content' },
    ])
    expect(await source.readPromptFiles?.()).toEqual([
      { path: 'prompts/briefing.md', content: 'prompt' },
    ])
    await expect(
      source.writeFile('../other.md', 'blocked'),
    ).rejects.toMatchObject({ name: 'NotAllowedError' })
    const listener = vi.fn()
    source.subscribeToChanges?.(listener)()
    expect(bridge.subscribeToChanges).toHaveBeenCalledWith(listener)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
