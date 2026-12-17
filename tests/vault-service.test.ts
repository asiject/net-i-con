import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { calculateWeight } from '../src/domain/vault-queries'
import { normalizeVaultPath } from '../src/domain/vault-paths'
import { createVaultService } from '../src/renderer/vault/service'
import type { SaveCommand } from '../src/renderer/vault/contracts'
import type { VaultSource } from '../src/shared/vault'
import { VaultWriteConflict } from '../src/shared/vault'

const directory = fileURLToPath(
  new URL('../fixtures/sample-vault/', import.meta.url),
)
const today = '2026-12-15' as const
const folder = { folderId: 'sample', label: 'sample-vault' }
const lunchPath = 'events/2026/lunch.md'
const selfPath = 'self/me.md'

async function sampleVault() {
  const paths = await readdir(directory, { recursive: true })
  const entries = await Promise.all(
    paths
      .filter((path) => path.endsWith('.md'))
      .map(
        async (path) =>
          [
            path.replaceAll('\\', '/'),
            await readFile(join(directory, path), 'utf8'),
          ] as const,
      ),
  )
  const files = new Map(entries)
  const writes: string[] = []
  const source: VaultSource = {
    pickFolder: async () => folder,
    readFiles: async () =>
      Array.from(files, ([path, content]) => ({ path, content })).filter(
        ({ path }) => !path.startsWith('prompts/'),
      ),
    readPromptFiles: async () =>
      Array.from(files, ([path, content]) => ({ path, content })).filter(
        ({ path }) => path.startsWith('prompts/'),
      ),
    writeFile: async (path, content) => {
      writes.push(path)
      files.set(path, content)
    },
  }
  const service = createVaultService(source, () => today)
  const snapshot = await service.openVault()
  if (!snapshot) throw new Error('Expected the sample vault')
  return { service, snapshot, writes, files, source }
}

describe('optional vault data', () => {
  it('lists prompt metadata and copies the exact body through a separate read path', async () => {
    const { files, service, snapshot, source, writes } = await sampleVault()
    const promptReader = vi.fn(source.readPromptFiles!)
    source.readPromptFiles = promptReader
    const value =
      '\uFEFF---\r\nid: custom\r\ntitle: 사용자 문구\r\n---\r\n\r\n내 문장\r\n  들여쓰기\r\n'
    files.set('prompts/custom.md', value)
    files.set('prompts/malformed.md', '프롬프트 원문만 있는 파일')
    files.set('prompts/nested/ignored.md', value)

    const refreshed = await service.readVault(folder.folderId)
    expect(refreshed).toEqual(snapshot)
    expect(service.getBriefing(refreshed, 'min-su').events[0].eventId).toBe(
      'lunch-2026',
    )
    const saved = await service.save(refreshed, {
      kind: 'updateCard',
      cardId: 'lunch-2026',
      changes: { kind: 'event', sections: { summary: '프롬프트와 별도 저장' } },
    })
    expect(saved.status).toBe('saved')
    expect(promptReader).not.toHaveBeenCalled()

    expect(await service.readPrompts(folder.folderId)).toEqual([
      expect.objectContaining({ id: 'briefing', path: 'prompts/briefing.md' }),
      {
        id: 'custom',
        path: 'prompts/custom.md',
        title: '사용자 문구',
        body: '\r\n내 문장\r\n  들여쓰기\r\n',
      },
    ])
    expect(writes).toEqual([lunchPath])
    await expect(service.readPrompts('other')).rejects.toThrow('not open')
    for (const path of [...files.keys()].filter((path) =>
      path.startsWith('prompts/'),
    ))
      files.delete(path)
    expect(await service.readPrompts(folder.folderId)).toEqual([])
  })

  it('lists only the time cards covering each day, including long ranges and leap day', async () => {
    const { service, snapshot, files, writes } = await sampleVault()
    const november = service.getCalendarMonth(snapshot, '2026-11')
    expect(november).toHaveLength(30)
    expect(
      november
        .filter(({ timeCards }) => timeCards.length)
        .map(({ date }) => date),
    ).toEqual(['2026-11-03', '2026-11-04', '2026-11-05'])
    expect(november[3].timeCards.map(({ id }) => id)).toEqual([
      'time-2026-11-range',
    ])
    expect(
      service
        .getCalendarMonth(snapshot, '2026-12')[14]
        .timeCards.map(({ id }) => id),
    ).toEqual(['time-2026-12-15'])

    files.set(
      'times/2028-range.md',
      '---\nid: leap-range\nkind: time\ntitle: 윤년 기간\nstart: 2028-02-28\nend: 2028-03-02\nupdated: 2026-12-15\nweight: 0\n---\n',
    )
    const expanded = await service.readVault(folder.folderId)
    expect(service.getCalendarMonth(expanded, '2028-02').at(-1)).toMatchObject({
      date: '2028-02-29',
      timeCards: [{ id: 'leap-range' }],
    })
    expect(
      service
        .getCalendarMonth(expanded, '2028-03')
        .slice(0, 3)
        .map(({ timeCards }) => timeCards.length),
    ).toEqual([1, 1, 0])
    expect(service.getCalendarMonth(snapshot, '2026-13')).toEqual([])
    expect(writes).toEqual([])
  })
})

it('reports a conflict if an external edit lands after the final service read', async () => {
  const { service, source, snapshot, files, writes } = await sampleVault()
  const before = files.get(lunchPath)
  source.writeFile = async (path, _text, expected) => {
    expect(path).toBe(lunchPath)
    expect(expected).toBe(before)
    files.set(path, `${before}\n외부 수정`)
    throw new VaultWriteConflict('Changed after reading')
  }
  const result = await service.save(snapshot, {
    kind: 'updateCard',
    cardId: 'lunch-2026',
    changes: { kind: 'event', sections: { summary: '이전 초안' } },
  })
  expect(result).toEqual({ status: 'conflict', folderId: snapshot.folderId })
  expect(files.get(lunchPath)).toBe(`${before}\n외부 수정`)
  expect(writes).toEqual([])
})

const createDatedEvent: SaveCommand = {
  kind: 'createCard',
  draftId: 'new-visit',
  card: {
    kind: 'event',
    title: '새 만남',
    original: '두 줄\n원문을 남긴다.',
    sections: { summary: '확인한 만남' },
  },
  connections: [
    { from: 'time-2026-12-15', type: 'time_event', to: 'new-visit' },
    { from: 'time-2025-07-09', type: 'time_event', to: 'new-visit' },
    { from: 'new-visit', type: 'event_person', to: 'min-su' },
  ],
}

describe('reading the sample vault', () => {
  it('parses all six card kinds and isolates broken links and invalid files', async () => {
    const { service, files, snapshot } = await sampleVault()
    expect(snapshot.cards).toHaveLength(11)
    expect(snapshot.diagnostics).toEqual([
      {
        path: 'ideas/restaurant-list.md',
        code: 'broken-link',
        cardId: 'restaurant-list',
        targetId: 'missing-idea',
      },
    ])
    expect(service.getOverview(snapshot, today).selfId).toBe('self')
    expect(
      service
        .getCardDetail(snapshot, 'restaurant-list')
        ?.outgoing.map(({ to }) => to),
    ).toEqual(['lunch-2026'])
    expect(
      service
        .getCardDetail(snapshot, 'min-su')
        ?.incoming.map(({ from }) => from),
    ).toContain('lunch-2026')

    files.set('people/invalid.md', 'Not frontmatter')
    files.set('places/wrong.md', files.get('people/min-su.md')!)
    files.set('people/duplicate.md', files.get('people/ji-eun.md')!)
    const refreshed = await service.readVault(folder.folderId)
    expect(refreshed.diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'invalid-card',
        'wrong-kind-folder',
        'duplicate-id',
      ]),
    )
    expect(service.getCardDetail(refreshed, 'ji-eun')).toBeNull()
    expect(service.getCardDetail(refreshed, 'min-su')?.card.title).toBe('민수')
  })

  it('returns ordered, deduplicated results for all four queries without writing', async () => {
    const { service, snapshot, files, writes } = await sampleVault()
    const ids = (query: Parameters<typeof service.queryPeople>[1]) =>
      service.queryPeople(snapshot, query, today).map(({ id }) => id)
    const original = files.get(lunchPath)
    expect(ids({ kind: 'lastYear' })).toEqual(['ji-eun', 'min-su'])
    expect(ids({ kind: 'recent' })).toEqual(['min-su', 'ji-eun'])
    expect(ids({ kind: 'onDate', date: '2026-11-04' })).toEqual(['min-su'])
    expect(ids({ kind: 'onDate', date: '2026-11-05' })).toEqual(['min-su'])
    expect(ids({ kind: 'onDate', date: '2026-02-30' })).toEqual([])
    expect(ids({ kind: 'atEvent', eventId: 'summer-2025' })).toEqual([
      'min-su',
      'ji-eun',
    ])
    expect(files.get(lunchPath)).toBe(original)
    expect(writes).toEqual([])
  })

  it('uses view-date weights and omits placement when the self card is missing', async () => {
    const { service, snapshot, files, writes } = await sampleVault()
    const first = service.getOverview(snapshot, today).placement[0]
    const tomorrow = service.getOverview(snapshot, '2026-12-16').placement[0]
    expect(tomorrow).toEqual({
      cardId: first.cardId,
      weight: first.weight - 100000,
    })
    expect(calculateWeight(today, '짧음', today)).toBeGreaterThan(
      calculateWeight('2026-12-14', '김'.repeat(120000), today),
    )
    expect(calculateWeight('2026-12-16', '가 나\r\n', today)).toBe(2)
    expect(calculateWeight(null, '가', today)).toBe(1)

    files.delete(selfPath)
    const noSelf = service.getOverview(
      await service.readVault(folder.folderId),
      today,
    )
    expect(noSelf.selfId).toBeNull()
    expect(noSelf.placement).toEqual([])
    expect(noSelf.cardIdsByKind.person).toHaveLength(2)
    expect(writes).toEqual([])
  })

  it('builds a read-only briefing with legacy follow-ups and distinguishes empty states', async () => {
    const { service, files, snapshot, writes } = await sampleVault()
    const briefing = service.getBriefing(snapshot, 'min-su')
    expect(briefing.selfNote).toContain('이직 준비')
    expect(briefing.events.map(({ eventId }) => eventId)).toEqual([
      'lunch-2026',
      'november-2026',
      'summer-2025',
    ])
    expect(briefing.events[0].openFollowUps).toEqual([
      '파스타 식당 후보를 찾는다.',
      '다음 만남에서 이직 준비 이야기를 듣는다.',
      '매운 메뉴가 없는 식당인지 확인한다.',
    ])
    expect(briefing.followUpStatus).toBe('open')
    expect(service.getBriefing(snapshot, 'ji-eun')).toMatchObject({
      selfNote: null,
      followUpStatus: 'allCompleted',
    })
    expect(service.getBriefing(snapshot, 'unknown')).toMatchObject({
      events: [],
      followUpStatus: 'missing',
    })
    expect(service.getCardDetail(snapshot, 'lunch-2026')?.card.body).toContain(
      '- [X] 오늘 점심 비용을 정산했다.',
    )

    files.set(
      lunchPath,
      files
        .get(lunchPath)!
        .replace(
          /## 후속[\s\S]*$/,
          '## 후속\n\n<!-- 테마 설명 -->\n\n새 문단 중간의 [x] 표시는 기록이다.\n\n- [ ]\n',
        ),
    )
    const legacy = service.getBriefing(
      await service.readVault(folder.folderId),
      'min-su',
    )
    expect(legacy.events[0].openFollowUps).toEqual([
      '새 문단 중간의 [x] 표시는 기록이다.',
    ])
    expect(writes).toEqual([])
  })
})

describe('saving in a copy of the sample vault', () => {
  it('saves an event in the earliest linked year and writes only the intended cards', async () => {
    const { service, files, snapshot, writes } = await sampleVault()
    const self = files.get(selfPath)
    const result = await service.save(snapshot, createDatedEvent)
    expect(result).toMatchObject({ status: 'saved', cardId: 'new-visit' })
    expect(writes).toEqual([
      'events/2025/new-visit.md',
      'times/2026-12-15.md',
      'times/2025-07-09.md',
    ])
    expect(files.get('events/2025/new-visit.md')).toContain(
      '## 원문\n\n두 줄\n원문을 남긴다.',
    )
    expect(files.get(selfPath)).toBe(self)

    const saved = await service.readVault(folder.folderId)
    const weight = saved.cards.find(({ id }) => id === 'new-visit')
    expect(weight?.updated).toBe(today)
    expect(weight?.weight).toBe(calculateWeight(today, weight!.body, today))
    expect(
      service
        .getCardDetail(saved, 'new-visit')
        ?.incoming.map(({ from }) => from)
        .sort(),
    ).toEqual(['time-2025-07-09', 'time-2026-12-15'])
  })

  it('rejects a reversed connection and skips an existing direction and target', async () => {
    const { service, snapshot, writes } = await sampleVault()
    expect(
      await service.save(snapshot, {
        kind: 'connectCards',
        from: 'lunch-2026',
        type: 'time_event',
        to: 'time-2026-12-15',
      }),
    ).toMatchObject({ status: 'failed', reason: 'validation' })
    expect(
      await service.save(snapshot, {
        kind: 'connectCards',
        from: 'lunch-2026',
        type: 'event_person',
        to: 'min-su',
      }),
    ).toMatchObject({ status: 'saved' })
    expect(writes).toEqual([])
  })

  it('reuses a date range and asks for a choice when two aliases match', async () => {
    const { service, snapshot, writes, files } = await sampleVault()
    expect(
      await service.save(snapshot, {
        kind: 'createCard',
        draftId: 'duplicate-time',
        card: {
          kind: 'time',
          title: '다른 제목',
          start: today,
          end: today,
          sections: {},
        },
      }),
    ).toMatchObject({ status: 'reused', cardId: 'time-2026-12-15' })
    const person: SaveCommand = {
      kind: 'createCard',
      draftId: 'draft-person',
      card: {
        kind: 'person',
        title: '민수 형',
        aliases: [],
        relationship: '',
        sections: {},
      },
    }
    expect(await service.save(snapshot, person)).toMatchObject({
      status: 'reused',
      cardId: 'min-su',
    })
    files.set(
      'people/ji-eun.md',
      files
        .get('people/ji-eun.md')!
        .replace('aliases: []', 'aliases: [민수 형]'),
    )
    const ambiguous = await service.save(
      await service.readVault(folder.folderId),
      person,
    )
    expect(ambiguous).toMatchObject({
      status: 'needsChoice',
      candidates: expect.arrayContaining([
        expect.objectContaining({ id: 'ji-eun' }),
        expect.objectContaining({ id: 'min-su' }),
      ]),
    })
    expect(writes).toEqual([])
  })

  it('preserves the original and unrelated Markdown on a targeted update', async () => {
    const { service, files, writes } = await sampleVault()
    const initial = '\uFEFF' + files.get(lunchPath)!.replace(/\r?\n/g, '\r\n')
    files.set(lunchPath, initial)
    const snapshot = await service.readVault(folder.folderId)
    const edited = await service.save(snapshot, {
      kind: 'updateCard',
      cardId: 'lunch-2026',
      changes: { kind: 'event', sections: { summary: '새 요약' } },
    })
    expect(edited.status).toBe('saved')
    const updated = files.get(lunchPath)!
    expect(updated.startsWith('\uFEFF---\r\n')).toBe(true)
    expect(updated.split('## 원문')[1].split('## 요약')[0]).toBe(
      initial.split('## 원문')[1].split('## 요약')[0],
    )
    expect(updated.split('## 후속')[1]).toBe(initial.split('## 후속')[1])
    expect(updated).toContain('새 요약')
    expect(writes).toEqual([lunchPath])
  })

  it('writes self changes only for a confirmed snapshot and makes link notes visible', async () => {
    const { service, snapshot, writes, files } = await sampleVault()
    const changes = {
      sections: { priorities: '이번 달의 기록을 돌아본다.' },
      upsertLinks: [
        {
          type: 'self_person' as const,
          to: 'ji-eun',
          note: '모임 사진 이야기를 다시 듣는다.',
        },
      ],
    }
    expect(
      await service.save(snapshot, {
        kind: 'saveSelf',
        revision: 'stale',
        changes,
      }),
    ).toMatchObject({ status: 'conflict' })
    expect(writes).toEqual([])
    const saved = await service.save(snapshot, {
      kind: 'saveSelf',
      revision: snapshot.revision,
      changes,
    })
    expect(saved.status).toBe('saved')
    if (saved.status !== 'saved') return
    expect(service.getBriefing(saved.snapshot, 'ji-eun').selfNote).toBe(
      '모임 사진 이야기를 다시 듣는다.',
    )
    expect(files.get(selfPath)).toContain('weight: 0')
    expect(files.get(selfPath)).toContain('이번 달의 기록을 돌아본다.')
    expect(writes).toEqual([selfPath])
  })

  it('rejects stale writes and does not duplicate cards after retrying a partial write', async () => {
    const { service, snapshot, files, writes, source } = await sampleVault()
    const writeFile = source.writeFile
    source.writeFile = async (path, content) => {
      if (path.startsWith('times/'))
        throw Object.assign(new Error('Read-only file'), { code: 'EACCES' })
      await writeFile(path, content)
    }
    const failed = await service.save(snapshot, createDatedEvent)
    expect(failed).toEqual({
      status: 'failed',
      reason: 'permission',
      appliedPaths: ['events/2025/new-visit.md'],
    })
    expect(await service.save(snapshot, createDatedEvent)).toMatchObject({
      status: 'conflict',
    })
    source.writeFile = writeFile
    const refreshed = await service.readVault(folder.folderId)
    files.delete('prompts/briefing.md')
    const result = await service.save(refreshed, createDatedEvent)
    expect(result).toMatchObject({ status: 'reused', cardId: 'new-visit' })
    expect(writes).toEqual([
      'events/2025/new-visit.md',
      'times/2026-12-15.md',
      'times/2025-07-09.md',
    ])
    expect(
      files.get('times/2025-07-09.md')?.match(/to: new-visit/g),
    ).toHaveLength(1)
  })

  it('preserves section-like original text without mistaking it for follow-up data', async () => {
    const { service, snapshot, files } = await sampleVault()
    const original = '기록의 첫 문장\n\n## 후속\n\n- [x] 인용한 문장'
    const result = await service.save(snapshot, {
      kind: 'createCard',
      draftId: 'markdown-original',
      card: {
        kind: 'event',
        title: '메모 인용',
        date: today,
        original,
        sections: { followUps: '- [ ] 새 후속' },
      },
      connections: [
        { from: 'markdown-original', type: 'event_person', to: 'min-su' },
      ],
    })
    expect(result.status).toBe('saved')
    if (result.status !== 'saved') return
    expect(files.get('events/2026/markdown-original.md')).toContain(original)
    const briefing = service.getBriefing(result.snapshot, 'min-su')
    expect(
      briefing.events.find(({ eventId }) => eventId === 'markdown-original')
        ?.openFollowUps,
    ).toEqual(['새 후속'])
  })

  it('allows legacy follow-ups to stay and requires a checkbox on new entries', async () => {
    const { service, snapshot, files, writes } = await sampleVault()
    const old = files.get(lunchPath)!.split('## 후속')[1].trim()
    const update = (entry: string) =>
      service.save(snapshot, {
        kind: 'updateCard',
        cardId: 'lunch-2026',
        changes: {
          kind: 'event',
          sections: { followUps: `${old}\n\n${entry}` },
        },
      })
    expect(await update('새 후속 확인')).toMatchObject({
      status: 'failed',
      reason: 'validation',
    })
    expect(writes).toEqual([])
    const result = await update('- [ ] 새 후속 확인')
    expect(result.status).toBe('saved')
    if (result.status !== 'saved') return
    expect(files.get(lunchPath)).toContain(old)
    expect(
      service.getBriefing(result.snapshot, 'min-su').events[0].openFollowUps,
    ).toContain('새 후속 확인')
  })

  it('serializes simultaneous saves so a stale edit cannot overwrite a newer one', async () => {
    const { service, snapshot, files, writes } = await sampleVault()
    const update = (summary: string) =>
      service.save(snapshot, {
        kind: 'updateCard',
        cardId: 'lunch-2026',
        changes: { kind: 'event', sections: { summary } },
      })
    const [first, second] = await Promise.all([
      update('먼저 저장한 요약'),
      update('이전 스냅샷의 요약'),
    ])
    expect(first.status).toBe('saved')
    expect(second.status).toBe('conflict')
    expect(files.get(lunchPath)).toContain('먼저 저장한 요약')
    expect(writes).toEqual([lunchPath])
  })

  it('checks paths and protects a concurrently changed card', async () => {
    expect(
      [
        '../a.md',
        'C:\\a.md',
        '/a.md',
        '\\\\host\\a.md',
        'people/../a.md',
        'people/con.md',
        'people/a.md:stream',
      ].map(normalizeVaultPath),
    ).toEqual(Array(7).fill(null))
    expect(normalizeVaultPath('people\\민수.md')).toBe('people/민수.md')
    const { service, files, snapshot, writes } = await sampleVault()
    files.set(lunchPath, files.get(lunchPath)! + '\n외부 도구의 기록')
    const result = await service.save(snapshot, {
      kind: 'updateCard',
      cardId: 'lunch-2026',
      changes: { kind: 'event', sections: { summary: '이전 화면에서 수정' } },
    })
    expect(result).toEqual({ status: 'conflict', folderId: folder.folderId })
    expect(files.get(lunchPath)).toContain('외부 도구의 기록')
    expect(writes).toEqual([])
  })
})
