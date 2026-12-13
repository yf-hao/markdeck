import type { ContentBlockKind } from '../core/model'

export interface SourceRange {
  start: number
  end: number
}

export const contentAnchorCommentPattern =
  /<!--\s*markdeck:element\s+id="([^"]+)"\s*-->/

const standaloneContentAnchorPattern =
  /^\s*<!--\s*markdeck:element\s+id="([^"]+)"\s*-->\s*$/

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const anyContentAnchorPattern =
  /<!--\s*markdeck:element\s+id="([^"]+)"\s*-->/g

export function isContentAnchorId(value: string): boolean {
  return uuidPattern.test(value)
}

export function removeContentAnchor(source: string, id: string): string {
  if (!isContentAnchorId(id)) throw new Error('内容锚点 ID 必须是 UUID。')
  const anchor = `<!--\\s*markdeck:element\\s+id="${id}"\\s*-->`
  const quotePrefix = '(?:>[ \\t]*)*'
  const standaloneLine = new RegExp(`^[ \\t]*${quotePrefix}${anchor}[ \\t]*(?:\\r?\\n)?`, 'm')
  if (standaloneLine.test(source)) return source.replace(standaloneLine, '')

  const listItem = new RegExp(`^([ \\t]*${quotePrefix}(?:[-+*]|\\d+[.)])[ \\t]+)${anchor}[ \\t]+`, 'm')
  if (listItem.test(source)) return source.replace(listItem, '$1')

  throw new Error('找不到要移除的内容锚点。')
}

function assertValidSourceRange(source: string, range: SourceRange): void {
  if (
    !Number.isInteger(range.start)
    || !Number.isInteger(range.end)
    || range.start < 0
    || range.end < range.start
    || range.end > source.length
  ) {
    throw new Error('内容源码范围无效。')
  }
}

export function replaceContentSourceRange(
  source: string,
  range: SourceRange,
  expectedText: string,
  replacement: string,
): string {
  assertValidSourceRange(source, range)
  if (source.slice(range.start, range.end) !== expectedText) {
    throw new Error('内容源码已发生变化，请重新选择后再编辑。')
  }
  const preservedAnchor = expectedText.match(contentAnchorCommentPattern)?.[0]
  if (preservedAnchor && !replacement.includes(preservedAnchor)) {
    throw new Error('编辑内容时必须保留已有的持久锚点。')
  }
  return `${source.slice(0, range.start)}${replacement}${source.slice(range.end)}`
}

export function insertContentAnchor(
  source: string,
  range: SourceRange,
  expectedText: string,
  id: string,
  kind: ContentBlockKind,
): string {
  assertValidSourceRange(source, range)
  if (!isContentAnchorId(id)) throw new Error('内容锚点 ID 必须是 UUID。')
  if (!expectedText || source.slice(range.start, range.end) !== expectedText) {
    throw new Error('内容源码已发生变化，请重新选择后再添加动效。')
  }

  const anchorMatches = [...source.matchAll(anyContentAnchorPattern)]
  if (anchorMatches.some((match) => match[1] === id)) {
    if (kind === 'list-item') {
      const marker = source.slice(range.start, range.end).match(/^[ \t]*(?:[-+*]|\d+[.)])\s+/)
      const anchorAtTarget = marker
        ? source.slice(range.start + marker[0].length).match(contentAnchorCommentPattern)?.[1]
        : undefined
      if (anchorAtTarget === id) return source
    }
    throw new Error(`内容锚点 ID“${id}”已在文档中使用。`)
  }

  const lineStart = source.lastIndexOf('\n', range.start - 1) + 1
  const indentation = source.slice(lineStart, range.start)
  const anchor = `<!-- markdeck:element id="${id}" -->`

  if (kind === 'list-item') {
    const marker = source.slice(range.start, range.end).match(/^[ \t]*(?:[-+*]|\d+[.)])\s+/)
    if (!marker) throw new Error('无法安全地为该列表项插入内容锚点。')
    const insertion = range.start + marker[0].length
    const existing = source.slice(insertion, range.end).match(contentAnchorCommentPattern)?.[1]
    if (existing) throw new Error('该列表项已经有持久锚点。')
    return `${source.slice(0, insertion)}${anchor} ${source.slice(insertion)}`
  }

  const previousLine = source
    .slice(0, lineStart)
    .split(/\r?\n/)
    .reverse()
    .find((line) => line.trim())
    ?.trim() ?? ''
  if (standaloneContentAnchorPattern.test(previousLine)) {
    throw new Error('该内容块已经有持久锚点。')
  }

  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const insertion = `${indentation}${anchor}${newline}`
  return `${source.slice(0, lineStart)}${insertion}${source.slice(lineStart)}`
}
