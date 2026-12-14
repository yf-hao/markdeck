import type { ContentBlock } from '../core/model'
import { isContentAnchorId } from './contentBlocks'

export interface PlainTextContentEdit {
  prefix: string
  value: string
  suffix: string
}

const markdownSyntaxCharacters = new Set('`*_~[]{}<>!&$#|\\\r\n')
const inlineShapeComponentPattern = /:component\[([^\]]*)\]\{type="shape" id="[^"\r\n]+"\}/g

function isPlainText(value: string): boolean {
  return ![...value].some((character) => markdownSyntaxCharacters.has(character))
    && !value.startsWith(':::')
}

export function getPlainTextContentEdit(
  source: string,
  block: ContentBlock,
): PlainTextContentEdit | null {
  if (block.kind === 'paragraph') {
    const sourceText = source.slice(block.sourceRange.start, block.sourceRange.end)
    const matches = [...sourceText.matchAll(inlineShapeComponentPattern)]
    if (matches.length === 1) {
      const match = matches[0]
      const value = match[1] ?? ''
      const componentStart = match.index ?? 0
      const contentStart = componentStart + ':component['.length
      const contentEnd = contentStart + value.length
      if (isPlainText(value)) {
        return {
          prefix: sourceText.slice(0, contentStart),
          value,
          suffix: sourceText.slice(contentEnd),
        }
      }
    }
    return isPlainText(sourceText)
      ? { prefix: '', value: sourceText, suffix: '' }
      : null
  }
  if (block.kind !== 'list-item') return null

  const sourceText = source.slice(block.sourceRange.start, block.sourceRange.end)
  const listItem = sourceText.match(/^([ \t]*(?:[-+*]|\d+[.)])[ \t]+)(.*)$/)
  if (!listItem) return null
  let prefix = listItem[1] ?? ''
  let value = listItem[2] ?? ''
  const anchor = value.match(/^(<!--\s*markdeck:element\s+id="([^"]+)"\s*-->[ \t]+)(.*)$/)
  if (anchor) {
    if (!isContentAnchorId(anchor[2] ?? '')) return null
    prefix += anchor[1] ?? ''
    value = anchor[3] ?? ''
  }
  return isPlainText(value) ? { prefix, value, suffix: '' } : null
}

export function createPlainTextContentReplacement(
  prefix: string,
  value: string,
  suffix = '',
): string {
  if (!isPlainText(value)) {
    throw new Error('预览内编辑仅支持纯文本；Markdown 格式请在源码编辑器中修改。')
  }
  return `${prefix}${value}${suffix}`
}

export function duplicateContentBlockSource(source: string): string {
  return source.replace(
    /(<!--\s*markdeck:element\s+id=")[^"]+("\s*-->)/g,
    (_match, prefix: string, suffix: string) => `${prefix}${crypto.randomUUID()}${suffix}`,
  )
}

export function createContentBlockDuplicateInsertion(
  source: string,
  offset: number,
  duplicate: string,
): { insert: string; duplicateStart: number } {
  if (!Number.isInteger(offset) || offset < 0 || offset > source.length) {
    throw new Error('复制位置已失效，请重新选择内容块。')
  }
  const before = source.slice(0, offset)
  const after = source.slice(offset)
  const prefix = before.endsWith('\n') ? '\n' : '\n\n'
  const suffix = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  return {
    insert: `${prefix}${duplicate}${suffix}`,
    duplicateStart: offset + prefix.length,
  }
}
