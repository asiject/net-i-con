import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const vaultPath = fileURLToPath(
  new URL('../fixtures/sample-vault/', import.meta.url),
)

interface FixtureHeader {
  id: string
  kind: string
  updated: string
  weight: number
  links: { type: string; to: string }[]
}

const cards = readdirSync(vaultPath, { recursive: true, encoding: 'utf8' })
  .filter(
    (path) => path.endsWith('.md') && !path.split(/[\\/]/).includes('prompts'),
  )
  .map((path) => {
    const raw = readFileSync(join(vaultPath, path), 'utf8')
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw)
    if (!match) {
      throw new Error(`Missing YAML fixture header: ${path}`)
    }
    return { header: parse(match[1]) as FixtureHeader, body: match[2] }
  })

describe('shared sample vault', () => {
  it('contains all card kinds and unique IDs', () => {
    expect(new Set(cards.map(({ header }) => header.kind))).toEqual(
      new Set(['self', 'person', 'place', 'time', 'event', 'idea']),
    )
    expect(new Set(cards.map(({ header }) => header.id)).size).toBe(
      cards.length,
    )
    expect(cards.filter(({ header }) => header.kind === 'self')).toHaveLength(1)
  })

  it('contains exactly the documented broken link', () => {
    const ids = new Set(cards.map(({ header }) => header.id))
    const broken = cards.flatMap(({ header }) =>
      header.links
        .filter(({ to }) => !ids.has(to))
        .map(({ to }) => [header.id, to]),
    )
    expect(broken).toEqual([['restaurant-list', 'missing-idea']])
  })

  it('stores each card weight using its own update date', () => {
    for (const { header, body } of cards) {
      expect(header.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      const length = Array.from(body.replace(/[ \t\r\n]/g, '')).length
      expect(header.weight).toBe(
        header.kind === 'self' ? 0 : 365_000_000 + length,
      )
    }
  })

  it('keeps the briefing cases for checked, unchecked and legacy follow-ups', () => {
    const lunch = cards.find(({ header }) => header.id === 'lunch-2026')
    expect(lunch?.body).toContain('- [ ] 파스타 식당 후보를 찾는다.')
    expect(lunch?.body).toContain('- [x] 이직 축하 메시지를 보냈다.')
    expect(lunch?.body).toContain('- [X] 오늘 점심 비용을 정산했다.')
    expect(lunch?.body).toContain('다음 만남에서 이직 준비 이야기를 듣는다.')
    expect(lunch?.body).toContain('- 매운 메뉴가 없는 식당인지 확인한다.')
  })
})
