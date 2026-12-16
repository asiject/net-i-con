import {
  inspectVault,
  isPotentialCardFile,
  isObject,
} from '../../domain/card-files'
import { localDate } from '../../domain/dates'
import { InvalidSave, prepareSave } from '../../domain/vault-writes'
import { getCalendarMonth } from '../../domain/vault-calendar'
import { readPromptList } from '../../domain/vault-prompts'
import {
  getBriefing,
  getCardDetail,
  getOverview,
  queryPeople,
} from '../../domain/vault-queries'
import type {
  VaultCardScan,
  VaultFile,
  VaultFolder,
  VaultSource,
} from '../../shared/vault'
import { VaultWriteConflict } from '../../shared/vault'
import type {
  SaveCommand,
  SaveResult,
  VaultService,
  VaultSnapshot,
} from './contracts'

function cardContents(files: readonly VaultFile[]): Map<string, string> {
  return new Map(
    files
      .filter(({ path }) => isPotentialCardFile(path))
      .map(({ path, content }) => [path.replaceAll('\\', '/'), content]),
  )
}

async function revision(
  contents: ReadonlyMap<string, string>,
): Promise<string> {
  const ordered = [...contents.keys()]
    .sort()
    .map((path) => [path, contents.get(path)])
  const buffer = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(ordered)),
  )
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

async function snapshotFor(
  folder: VaultFolder,
  { files, unreadablePaths }: VaultCardScan,
): Promise<VaultSnapshot> {
  const { cards, diagnostics } = inspectVault(files)
  return {
    ...folder,
    cards,
    diagnostics: [
      ...diagnostics,
      ...unreadablePaths.map((path) => ({
        path,
        code: 'invalid-card' as const,
        readFailure: true as const,
      })),
    ],
    ...(unreadablePaths.length ? { readOnly: true, unreadablePaths } : {}),
    revision: await revision(cardContents(files)),
  }
}

function sameContents(
  expected: ReadonlyMap<string, string>,
  actual: ReadonlyMap<string, string>,
): boolean {
  return (
    expected.size === actual.size &&
    [...expected].every(([path, content]) => actual.get(path) === content)
  )
}

function failureReason(error: unknown): 'validation' | 'permission' | 'io' {
  if (error instanceof InvalidSave) return 'validation'
  if (
    isObject(error) &&
    (error.name === 'NotAllowedError' ||
      error.name === 'SecurityError' ||
      error.code === 'EACCES' ||
      error.code === 'EPERM')
  ) {
    return 'permission'
  }
  return 'io'
}

export function createVaultService(source: VaultSource, today = localDate) {
  let folder: VaultFolder | null = null
  let tail: Promise<unknown> | undefined

  async function scanCards(): Promise<VaultCardScan> {
    return (
      source.scanCardFiles?.() ?? {
        files: await source.readFiles(),
        unreadablePaths: [],
      }
    )
  }

  function activeFolder(folderId: string): VaultFolder {
    if (!folder || folder.folderId !== folderId)
      throw new Error('The requested vault is not open.')
    return folder
  }

  function inOrder<T>(operation: () => Promise<T>): Promise<T> {
    const run = async () => operation()
    const result = tail ? tail.then(run) : run()
    const finished = result.finally(() => {
      if (tail === next) tail = undefined
    })
    const next = finished.catch(() => undefined)
    tail = next
    return finished
  }

  async function load(
    selection: Promise<VaultFolder | null>,
  ): Promise<VaultSnapshot | null> {
    const chosen = await selection
    if (!chosen) return null
    folder = chosen
    return snapshotFor(chosen, await scanCards())
  }

  async function save(
    snapshot: VaultSnapshot,
    command: SaveCommand,
  ): Promise<SaveResult> {
    const current = folder
    const conflict = {
      status: 'conflict',
      folderId: snapshot.folderId,
    } as const
    if (
      !current ||
      snapshot.folderId !== current.folderId ||
      (command.kind === 'saveSelf' && command.revision !== snapshot.revision)
    )
      return conflict

    const appliedPaths: string[] = []
    let attempted: VaultFile | undefined
    try {
      if (snapshot.readOnly)
        return { status: 'failed', reason: 'permission', appliedPaths }
      let scan = await scanCards()
      if (scan.unreadablePaths.length)
        return { status: 'failed', reason: 'permission', appliedPaths }
      const expected = cardContents(scan.files)
      if (snapshot.revision !== (await revision(expected))) return conflict
      const plan = prepareSave(scan.files, command, today())
      if (plan.status === 'needsChoice') return plan

      for (const write of plan.writes) {
        const latest = await scanCards()
        if (latest.unreadablePaths.length)
          return { status: 'failed', reason: 'permission', appliedPaths }
        if (!sameContents(expected, cardContents(latest.files))) {
          return appliedPaths.length
            ? { status: 'failed', reason: 'io', appliedPaths }
            : conflict
        }
        attempted = write
        await source.writeFile(
          write.path,
          write.content,
          expected.get(write.path) ?? null,
        )
        appliedPaths.push(write.path)
        expected.set(write.path, write.content)
        attempted = undefined
      }
      if (appliedPaths.length) {
        scan = await scanCards()
        if (scan.unreadablePaths.length)
          return { status: 'failed', reason: 'permission', appliedPaths }
        if (!sameContents(expected, cardContents(scan.files))) {
          return { status: 'failed', reason: 'io', appliedPaths }
        }
      }
      return {
        status: plan.status,
        cardId: plan.cardId,
        snapshot: await snapshotFor(current, scan),
      }
    } catch (error) {
      if (error instanceof VaultWriteConflict) {
        return appliedPaths.length
          ? { status: 'failed', reason: 'io', appliedPaths }
          : conflict
      }
      // An adapter can report an error after a file has already been persisted.
      if (attempted) {
        const actual = await scanCards()
          .then(({ files }) => cardContents(files))
          .catch(() => undefined)
        if (actual?.get(attempted.path) === attempted.content)
          appliedPaths.push(attempted.path)
      }
      return { status: 'failed', reason: failureReason(error), appliedPaths }
    }
  }

  return {
    openVault: () => {
      // A browser picker must start while the click still has user activation.
      if (tail) {
        return Promise.reject(
          new DOMException(
            'A vault operation is in progress.',
            'InvalidStateError',
          ),
        )
      }
      return inOrder(() => load(source.pickFolder()))
    },
    restoreVault: () =>
      inOrder(() => load(source.restoreFolder?.() ?? Promise.resolve(null))),
    readVault: (folderId) =>
      inOrder(async () => {
        const chosen = activeFolder(folderId)
        return snapshotFor(chosen, await scanCards())
      }),
    readPrompts: (folderId) =>
      inOrder(async () => {
        activeFolder(folderId)
        return readPromptList((await source.readPromptFiles?.()) ?? [])
      }),
    getOverview,
    getCardDetail,
    queryPeople,
    getBriefing,
    getCalendarMonth,
    save: (snapshot, command) => inOrder(() => save(snapshot, command)),
    subscribeToChanges: source.subscribeToChanges?.bind(source),
  } satisfies VaultService
}
