import { afterEach, describe, expect, it, vi } from 'vitest'
import { VaultWriteConflict } from '../src/shared/vault'
import {
  createBrowserVaultService,
  createBrowserVaultSource,
} from '../src/renderer/vault/browser'

type Picker = NonNullable<Parameters<typeof createBrowserVaultSource>[0]>
type Directory = Awaited<ReturnType<Picker>>

function mockDirectory(
  name: string,
  entries: readonly (Directory | FileSystemFileHandle)[] = [],
) {
  const handle = {
    name,
    kind: 'directory',
    async *values() {
      yield* entries
    },
    getDirectoryHandle: vi.fn(),
    getFileHandle: vi.fn(),
  }
  return { ...handle, directory: handle as unknown as Directory }
}

function mockFile(name: string, content = '') {
  const stream = {
    write: vi.fn(),
    close: vi.fn(),
    abort: vi.fn().mockResolvedValue(undefined),
  }
  const handle = {
    name,
    kind: 'file',
    getFile: vi.fn().mockResolvedValue(new File([content], name)),
    createWritable: vi.fn().mockResolvedValue(stream),
  }
  return { file: handle as unknown as FileSystemFileHandle, stream }
}

afterEach(() => vi.unstubAllGlobals())

describe('Chromium vault adapter', () => {
  it('rejects stale content and aborts if the disk changes while the stream is open', async () => {
    const folder = mockDirectory('sample')
    const { file, stream } = mockFile('card.md', '현재 기록')
    folder.getFileHandle.mockResolvedValue(file)
    const source = createBrowserVaultSource(async () => folder.directory)
    await source.pickFolder()
    await expect(
      source.writeFile('card.md', '새 기록', '과거 기록'),
    ).rejects.toBeInstanceOf(VaultWriteConflict)
    expect(stream.write).not.toHaveBeenCalled()
    vi.mocked(file.getFile)
      .mockResolvedValueOnce(new File(['현재 기록'], 'card.md'))
      .mockResolvedValueOnce(new File(['외부 수정'], 'card.md'))
    await expect(
      source.writeFile('card.md', '새 기록', '현재 기록'),
    ).rejects.toBeInstanceOf(VaultWriteConflict)
    expect(stream.abort).toHaveBeenCalledTimes(1)
    expect(stream.close).not.toHaveBeenCalled()
  })
  it('picks a writable folder directly from openVault and retains it after cancellation', async () => {
    const folder = mockDirectory('sample')
    const picker = vi
      .fn()
      .mockResolvedValueOnce(folder.directory)
      .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
    vi.stubGlobal('window', { showDirectoryPicker: picker })

    const service = createBrowserVaultService()
    const pending = service.openVault()
    expect(picker).toHaveBeenCalledWith({
      id: 'net-i-con-vault',
      mode: 'readwrite',
    })
    const snapshot = await pending
    expect(snapshot?.label).toBe('sample')
    expect(await service.openVault()).toBeNull()
    expect(await service.readVault(snapshot!.folderId)).toEqual(snapshot)
  })

  it('reads nested Markdown paths as UTF-8 with BOM and line endings intact', async () => {
    const text = '\uFEFF---\r\nkind: event\r\n---\r\n한글\r\n'
    const event = mockFile('한글.md', text)
    const unrelated = mockFile('image.png')
    const year = mockDirectory('2026', [event.file, unrelated.file])
    const events = mockDirectory('events', [year.directory])
    const folder = mockDirectory('sample', [events.directory])
    const source = createBrowserVaultSource(async () => folder.directory)
    await source.pickFolder()
    await expect(source.readFiles()).resolves.toEqual([
      { path: 'events/2026/한글.md', content: text },
    ])
    expect(unrelated.file.getFile).not.toHaveBeenCalled()
  })

  it('rejects paths outside the vault before calling into the browser filesystem', async () => {
    const folder = mockDirectory('sample')
    const source = createBrowserVaultSource(async () => folder.directory)
    await source.pickFolder()
    for (const path of [
      '../outside.md',
      'C:\\outside.md',
      '/outside.md',
      'events/../../outside.md',
    ]) {
      await expect(
        source.writeFile(path, 'should not write'),
      ).rejects.toMatchObject({ name: 'SecurityError' })
    }
    expect(folder.getDirectoryHandle).not.toHaveBeenCalled()
    expect(folder.getFileHandle).not.toHaveBeenCalled()
  })

  it('reads only direct prompt files when the prompt directory is requested', async () => {
    const briefing = mockFile('briefing.md', '프롬프트')
    const nested = mockDirectory('nested', [mockFile('ignored.md').file])
    const prompts = mockDirectory('prompts', [briefing.file, nested.directory])
    const folder = mockDirectory('sample', [prompts.directory])
    folder.getDirectoryHandle
      .mockResolvedValueOnce(prompts.directory)
      .mockRejectedValueOnce(
        new DOMException('Prompt folder absent', 'NotFoundError'),
      )
    const source = createBrowserVaultSource(async () => folder.directory)
    await source.pickFolder()
    expect(await source.readFiles()).toEqual([])
    expect(briefing.file.getFile).not.toHaveBeenCalled()
    expect(await source.readPromptFiles?.()).toEqual([
      { path: 'prompts/briefing.md', content: '프롬프트' },
    ])
    expect(await source.readPromptFiles?.()).toEqual([])
  })

  it('commits via close and aborts a failed stream without replacing the original error', async () => {
    const folder = mockDirectory('sample')
    const events = mockDirectory('events')
    const year = mockDirectory('2026')
    const { file, stream } = mockFile('new.md')
    folder.getDirectoryHandle.mockResolvedValue(events.directory)
    events.getDirectoryHandle.mockResolvedValue(year.directory)
    year.getFileHandle.mockResolvedValue(file)
    const source = createBrowserVaultSource(async () => folder.directory)
    await source.pickFolder()
    await source.writeFile('events/2026/new.md', '한글')
    expect(folder.getDirectoryHandle).toHaveBeenCalledWith('events', {
      create: true,
    })
    expect(events.getDirectoryHandle).toHaveBeenCalledWith('2026', {
      create: true,
    })
    expect(year.getFileHandle).toHaveBeenCalledWith('new.md', { create: true })
    expect(stream.write).toHaveBeenCalledWith('한글')
    expect(stream.close).toHaveBeenCalledTimes(1)

    const error = new DOMException('Disk error', 'NotReadableError')
    stream.write.mockRejectedValueOnce(error)
    stream.abort.mockRejectedValueOnce(
      new TypeError('Stream was already aborted'),
    )
    await expect(source.writeFile('events/2026/new.md', 'failed')).rejects.toBe(
      error,
    )
    expect(stream.abort).toHaveBeenCalledTimes(1)
    expect(stream.close).toHaveBeenCalledTimes(1)
  })
})
