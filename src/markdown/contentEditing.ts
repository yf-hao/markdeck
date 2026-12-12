import type { ContentBlock } from '../core/model'
import { isContentAnchorId } from './contentBlocks'

export interface PlainTextContentEdit {
  prefix: string
  value: string
}

const markdownSyntaxCharacters = new Set('`*_~[]{}<>!&$#|\\\r\n')

function isPlainText(value: string): boolean {
  return ![...value].some((character) => markdownSyntaxCharacters.has(character))
    && !value.startsWith(':::')
}

export function getPlainTextContentEdit(
  source: string,
  block: ContentBlock,
): PlainTextContentEdit | null {
  if (block.kind === 'paragraph') {
    const value = source.slice(block.sourceRange.start, block.sourceRange.end)
    return isPlainText(value) ? { prefix: '', value } : null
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
  return isPlainText(value) ? { prefix, value } : null
}

export function createPlainTextContentReplacement(prefix: string, value: string): string {
  if (!isPlainText(value)) {
    throw new Error('预览内编辑仅支持纯文本；Markdown 格式请在源码编辑器中修改。')
  }
  return `${prefix}${value}`
}
