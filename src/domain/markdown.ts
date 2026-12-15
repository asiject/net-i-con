import { fromMarkdown } from 'mdast-util-from-markdown'

type Node = ReturnType<typeof fromMarkdown>['children'][number]
type List = Extract<Node, { type: 'list' }>
type Heading = Extract<Node, { type: 'heading' }>

interface FollowUp {
  text: string
  completed: boolean
  canonical: boolean
}

function sections(body: string) {
  const headings = fromMarkdown(body).children.filter(
    (node): node is Heading => node.type === 'heading' && node.depth <= 2,
  )
  return headings.flatMap((heading, index) => {
    const position = heading.position
    if (
      heading.depth !== 2 ||
      position?.end.offset === undefined ||
      heading.children.length !== 1
    )
      return []
    const label = heading.children[0]
    if (label.type !== 'text') return []
    return [
      {
        name: label.value,
        start: position.end.offset,
        end: headings[index + 1]?.position?.start.offset ?? body.length,
      },
    ]
  })
}

export function sectionText(body: string, name: string): string | null {
  const section = sections(body).find((entry) => entry.name === name)
  return section ? body.slice(section.start, section.end).trim() || null : null
}

export function safeSectionText(value: string): boolean {
  const nodes = fromMarkdown(`${value}\n\n## end`).children
  const last = nodes.at(-1)
  return (
    last?.type === 'heading' &&
    last.depth === 2 &&
    last.position?.start.offset === value.length + 2 &&
    !nodes
      .slice(0, -1)
      .some((node) => node.type === 'heading' && node.depth <= 2)
  )
}

export function originalSection(value: string): string {
  if (safeSectionText(value)) return value
  const longestRun = (value.match(/`+/g) ?? []).reduce(
    (longest, run) => Math.max(longest, run.length),
    2,
  )
  const fence = '`'.repeat(longestRun + 1)
  return `${fence}\n${value}\n${fence}`
}

export function editSections(
  body: string,
  changes: ReadonlyMap<string, string>,
): string {
  const edits = new Map(changes)
  const newline = body.includes('\r\n') ? '\r\n' : '\n'
  const existing = sections(body).flatMap(({ name, start, end }) => {
    const value = edits.get(name)
    if (value === undefined) return []
    edits.delete(name)
    return [{ start, end, value }]
  })
  for (const { start, end, value } of existing.reverse()) {
    const before = newline.repeat(value ? 2 : 1)
    const after =
      end < body.length ? newline.repeat(value ? 2 : 1) : value ? newline : ''
    body = body.slice(0, start) + before + value + after + body.slice(end)
  }
  for (const [name, value] of edits) {
    const separator =
      body.endsWith(newline.repeat(2)) || !body
        ? ''
        : body.endsWith(newline)
          ? newline
          : newline.repeat(2)
    body += `${separator}## ${name}${newline}${value ? newline + value + newline : ''}`
  }
  return body
}

function sourceText(
  markdown: string,
  node: { position?: Node['position'] },
): string {
  return markdown
    .slice(node.position?.start.offset, node.position?.end.offset)
    .trim()
}

function listFollowUps(markdown: string, list: List): FollowUp[] {
  return list.children.flatMap((item) => {
    const [first] = item.children
    const firstText =
      first?.type === 'paragraph' ? sourceText(markdown, first) : ''
    const status = /^\[([ xX])]([ \t]+|$)/.exec(firstText)
    const canonical =
      !!status &&
      status[1] !== 'X' &&
      markdown.slice(
        item.position?.start.offset,
        first?.position?.start.offset,
      ) === '- '
    const lines = item.children
      .filter((node) => node.type === 'paragraph')
      .map((node, index) => {
        const text = sourceText(markdown, node)
        return index === 0 && status
          ? text.slice(status[0].length).trim()
          : text
      })
    const text = lines.filter(Boolean).join('\n\n')
    const nested = item.children
      .filter((node) => node.type === 'list')
      .flatMap((node) => listFollowUps(markdown, node))
    return text
      ? [
          { text, completed: !!status && status[1] !== ' ', canonical },
          ...nested,
        ]
      : nested
  })
}

function readFollowUps(markdown: string): FollowUp[] {
  return fromMarkdown(markdown).children.flatMap((node) => {
    if (node.type === 'list') return listFollowUps(markdown, node)
    if (node.type !== 'paragraph') return []
    const text = sourceText(markdown, node)
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim()
    return text ? [{ text, completed: false, canonical: false }] : []
  })
}

export function followUps(body: string): FollowUp[] {
  return readFollowUps(sectionText(body, '후속') ?? '')
}

export function validFollowUpEdit(body: string, markdown: string): boolean {
  const legacy = followUps(body).filter((item) => !item.canonical)
  return readFollowUps(markdown).every((item) => {
    if (item.canonical) return true
    const index = legacy.findIndex(
      (old) => old.text === item.text && old.completed === item.completed,
    )
    if (index === -1) return false
    legacy.splice(index, 1)
    return true
  })
}
