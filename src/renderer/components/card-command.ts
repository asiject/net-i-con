import type { CalendarDate, OtherCardKind } from '../../domain/cards'
import { calendarDate } from '../../domain/dates'
import { safeSectionText } from '../../domain/markdown'
import type { CardIdentity } from '../hooks/use-save-command'
import type { SaveCommand, VaultSnapshot } from '../vault/contracts'
import { connectionBetween } from './connections'
import {
  cardTextFields,
  choiceNeededMessage,
  fieldsToSubmit,
  nothingToSaveMessage,
  unresolvedConflicts,
  type StoredChoice,
  type TextField,
} from './edit-diff'
import { splitList } from './format'

export type CardDraft = {
  kind: OtherCardKind
  title: string
  tags: string
  aliases: string
  relationship: string
  oneLine: string
  traits: string
  history: string
  memo: string
  start: string
  end: string
  summary: string
  followUps: string
  development: string
  refinement: string
  original: string
  date: string
  linkedIds: readonly string[]
}

type Built = { command: SaveCommand } | { error: string }

function sectionError(entries: readonly [string, string][]): string | null {
  for (const [label, value] of entries) {
    if (!safeSectionText(value)) {
      return `${label} 섹션 안에 ## 제목을 넣을 수 없습니다.`
    }
  }
  return null
}

function timeRange(
  startValue: string,
  endValue: string,
): { start: CalendarDate; end: CalendarDate } | { error: string } {
  const start = calendarDate(startValue)
  const end = calendarDate(endValue)
  if (!start || !end) return { error: '시작일과 종료일을 입력해 주세요.' }
  if (start > end)
    return { error: '종료일은 시작일과 같거나 그 뒤여야 합니다.' }
  return { start, end }
}

function includedSection(
  fields: readonly TextField[],
  id: string,
): string | undefined {
  return fields.find((field) => field.id === id)?.draft
}

export function buildEditCommand(
  baseline: CardDraft,
  draft: CardDraft,
  cardId: string,
  latest: CardDraft,
  choices: Readonly<Record<string, StoredChoice | undefined>>,
): Built {
  if (baseline.kind !== draft.kind || latest.kind !== draft.kind) {
    return { error: '카드 종류가 달라 이 초안을 저장할 수 없습니다.' }
  }
  const compared = cardTextFields(baseline, draft, latest)
  if (unresolvedConflicts(compared, choices).length > 0) {
    return { error: choiceNeededMessage }
  }
  const selected = fieldsToSubmit(compared, choices)
  if (selected.length === 0) return { error: nothingToSaveMessage }

  const titleField = includedSection(selected, 'title')
  const title = titleField?.trim()
  if (titleField !== undefined && (!title || /[\r\n]/.test(titleField))) {
    return { error: '제목을 한 줄로 입력해 주세요.' }
  }
  const sectionValues = selected.flatMap((field) =>
    field.id === 'title' ||
    field.id === 'tags' ||
    field.id === 'aliases' ||
    field.id === 'relationship' ||
    field.id === 'start' ||
    field.id === 'end'
      ? []
      : [[field.label, field.draft] as [string, string]],
  )
  const sectionProblem = sectionError(sectionValues)
  if (sectionProblem) return { error: sectionProblem }

  const tags = selected.some((field) => field.id === 'tags')
    ? splitList(draft.tags)
    : undefined
  const shared = {
    ...(title !== undefined ? { title } : {}),
    ...(tags !== undefined ? { tags } : {}),
  }
  const kind = draft.kind

  if (kind === 'time') {
    const startIncluded = selected.some((field) => field.id === 'start')
    const endIncluded = selected.some((field) => field.id === 'end')
    const oneLine = includedSection(selected, 'oneLine')
    const range =
      startIncluded || endIncluded
        ? timeRange(
            startIncluded ? draft.start : latest.start,
            endIncluded ? draft.end : latest.end,
          )
        : null
    if (range && 'error' in range) return range
    return {
      command: {
        kind: 'updateCard',
        cardId,
        changes: {
          kind: 'time',
          ...shared,
          ...(range && startIncluded ? { start: range.start } : {}),
          ...(range && endIncluded ? { end: range.end } : {}),
          ...(oneLine !== undefined ? { sections: { oneLine } } : {}),
        },
      },
    }
  }

  if (kind === 'person') {
    const sections = {
      ...(includedSection(selected, 'oneLine') !== undefined
        ? { oneLine: includedSection(selected, 'oneLine') }
        : {}),
      ...(includedSection(selected, 'traits') !== undefined
        ? { traits: includedSection(selected, 'traits') }
        : {}),
      ...(includedSection(selected, 'history') !== undefined
        ? { history: includedSection(selected, 'history') }
        : {}),
    }
    return {
      command: {
        kind: 'updateCard',
        cardId,
        changes: {
          kind: 'person',
          ...shared,
          ...(selected.some((field) => field.id === 'aliases')
            ? { aliases: splitList(draft.aliases) }
            : {}),
          ...(selected.some((field) => field.id === 'relationship')
            ? { relationship: draft.relationship }
            : {}),
          ...(Object.keys(sections).length > 0 ? { sections } : {}),
        },
      },
    }
  }

  if (kind === 'place') {
    const sections = {
      ...(includedSection(selected, 'oneLine') !== undefined
        ? { oneLine: includedSection(selected, 'oneLine') }
        : {}),
      ...(includedSection(selected, 'memo') !== undefined
        ? { memo: includedSection(selected, 'memo') }
        : {}),
    }
    return {
      command: {
        kind: 'updateCard',
        cardId,
        changes: {
          kind: 'place',
          ...shared,
          ...(Object.keys(sections).length > 0 ? { sections } : {}),
        },
      },
    }
  }

  if (kind === 'event') {
    const sections = {
      ...(includedSection(selected, 'summary') !== undefined
        ? { summary: includedSection(selected, 'summary') }
        : {}),
      ...(includedSection(selected, 'followUps') !== undefined
        ? { followUps: includedSection(selected, 'followUps') }
        : {}),
    }
    return {
      command: {
        kind: 'updateCard',
        cardId,
        changes: {
          kind: 'event',
          ...shared,
          ...(Object.keys(sections).length > 0 ? { sections } : {}),
        },
      },
    }
  }

  const sections = {
    ...(includedSection(selected, 'oneLine') !== undefined
      ? { oneLine: includedSection(selected, 'oneLine') }
      : {}),
    ...(includedSection(selected, 'development') !== undefined
      ? { development: includedSection(selected, 'development') }
      : {}),
    ...(includedSection(selected, 'refinement') !== undefined
      ? { refinement: includedSection(selected, 'refinement') }
      : {}),
  }
  return {
    command: {
      kind: 'updateCard',
      cardId,
      changes: {
        kind: 'idea',
        ...shared,
        ...(Object.keys(sections).length > 0 ? { sections } : {}),
      },
    },
  }
}

export function buildCardCommand(
  snapshot: VaultSnapshot,
  draft: CardDraft,
  identity: CardIdentity | undefined,
  target: { type: 'create'; draftId: string },
): Built {
  const title = draft.title.trim()
  if (!title || /[\r\n]/.test(draft.title)) {
    return { error: '제목을 한 줄로 입력해 주세요.' }
  }
  const tags = splitList(draft.tags)
  const kind = draft.kind

  if (kind === 'person') {
    const error = sectionError([
      ['한 줄', draft.oneLine],
      ['특징', draft.traits],
      ['이력', draft.history],
    ])
    if (error) return { error }
  } else if (kind === 'place') {
    const error = sectionError([
      ['한 줄', draft.oneLine],
      ['메모', draft.memo],
    ])
    if (error) return { error }
  } else if (kind === 'time') {
    const error = sectionError([['한 줄', draft.oneLine]])
    if (error) return { error }
  } else if (kind === 'event') {
    const error = sectionError([
      ['요약', draft.summary],
      ['후속', draft.followUps],
    ])
    if (error) return { error }
  } else {
    const error = sectionError([
      ['한 줄', draft.oneLine],
      ['구체화', draft.development],
      ['고도화', draft.refinement],
    ])
    if (error) return { error }
  }

  const range = kind === 'time' ? timeRange(draft.start, draft.end) : null
  if (range && 'error' in range) return range

  if ((kind === 'event' || kind === 'idea') && !draft.original.trim()) {
    return { error: '원문을 입력해 주세요.' }
  }

  let eventDate: CalendarDate | undefined
  if (kind === 'event' && draft.date.trim()) {
    const parsed = calendarDate(draft.date)
    if (!parsed) return { error: '사건 날짜가 올바르지 않습니다.' }
    eventDate = parsed
  }

  const connections = []
  for (const id of draft.linkedIds) {
    const other = snapshot.cards.find((card) => card.id === id)
    if (!other) return { error: '연결할 카드를 찾지 못했습니다.' }
    const connection = connectionBetween({ id: target.draftId, kind }, other)
    if (!connection) {
      return { error: '나 카드 연결은 나 카드 확인 화면에서 저장합니다.' }
    }
    connections.push(connection)
  }

  const linkedTime = connections.some(
    (link) => link.type === 'time_event' && link.to === target.draftId,
  )
  if (kind === 'event' && !eventDate && !linkedTime) {
    return { error: '사건에는 날짜를 적거나 시간 카드를 연결해 주세요.' }
  }

  const chosen = kind === 'time' ? undefined : identity
  if (kind === 'person') {
    return {
      command: {
        kind: 'createCard',
        draftId: target.draftId,
        card: {
          kind: 'person',
          title,
          tags,
          aliases: splitList(draft.aliases),
          relationship: draft.relationship,
          sections: {
            oneLine: draft.oneLine,
            traits: draft.traits,
            history: draft.history,
          },
        },
        ...(chosen ? { identity: chosen } : {}),
        connections,
      },
    }
  }
  if (kind === 'place') {
    return {
      command: {
        kind: 'createCard',
        draftId: target.draftId,
        card: {
          kind: 'place',
          title,
          tags,
          sections: { oneLine: draft.oneLine, memo: draft.memo },
        },
        ...(chosen ? { identity: chosen } : {}),
        connections,
      },
    }
  }
  if (kind === 'time' && range && !('error' in range)) {
    return {
      command: {
        kind: 'createCard',
        draftId: target.draftId,
        card: {
          kind: 'time',
          title,
          tags,
          start: range.start,
          end: range.end,
          sections: { oneLine: draft.oneLine },
        },
        connections,
      },
    }
  }
  if (kind === 'event' && eventDate) {
    return {
      command: {
        kind: 'createCard',
        draftId: target.draftId,
        card: {
          kind: 'event',
          title,
          tags,
          original: draft.original,
          date: eventDate,
          sections: { summary: draft.summary, followUps: draft.followUps },
        },
        ...(chosen ? { identity: chosen } : {}),
        connections,
      },
    }
  }
  if (kind === 'event') {
    return {
      command: {
        kind: 'createCard',
        draftId: target.draftId,
        card: {
          kind: 'event',
          title,
          tags,
          original: draft.original,
          sections: { summary: draft.summary, followUps: draft.followUps },
        },
        ...(chosen ? { identity: chosen } : {}),
        connections,
      },
    }
  }
  return {
    command: {
      kind: 'createCard',
      draftId: target.draftId,
      card: {
        kind: 'idea',
        title,
        tags,
        original: draft.original,
        sections: {
          oneLine: draft.oneLine,
          development: draft.development,
          refinement: draft.refinement,
        },
      },
      ...(chosen ? { identity: chosen } : {}),
      connections,
    },
  }
}
