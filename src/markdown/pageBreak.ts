export interface MarkdownPageBreakInsertion {
  from: number
  insert: string
  cursor: number
}

export function createMarkdownPageBreakInsertion(
  source: string,
  position: number,
  layoutId?: string,
): MarkdownPageBreakInsertion {
  if (!Number.isInteger(position) || position < 0 || position > source.length) {
    throw new RangeError('分页符位置超出 Markdown 文档范围。')
  }
  if (layoutId && !/^[A-Za-z0-9_-]+$/.test(layoutId)) {
    throw new Error('分页符布局 ID 无效。')
  }

  const lineBreak = source.includes('\r\n') ? '\r\n' : '\n'
  const nextLineBreak = source.indexOf('\n', position)
  const from = nextLineBreak === -1
    ? source.length
    : nextLineBreak > 0 && source[nextLineBreak - 1] === '\r'
      ? nextLineBreak - 1
      : nextLineBreak
  const before = source.slice(0, from)
  const after = source.slice(from)
  const prefix = before.length === 0 || /(?:\r?\n){2}$/.test(before)
    ? ''
    : /(?:\r?\n)$/.test(before)
      ? lineBreak
      : `${lineBreak}${lineBreak}`
  const suffix = after.length === 0
    ? `${lineBreak}${lineBreak}`
    : /^(?:\r?\n){2}/.test(after)
      ? ''
    : /^(?:\r?\n)/.test(after)
      ? lineBreak
      : `${lineBreak}${lineBreak}`
  const marker = layoutId ? `<!-- slide: layout=${layoutId} -->` : '<!-- slide -->'
  const insert = `${prefix}${marker}${suffix}`

  return {
    from,
    insert,
    cursor: from + prefix.length + marker.length,
  }
}
