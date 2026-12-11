import { describe, expect, it } from 'vitest'
import { createMarkdownPageBreakInsertion } from './pageBreak'

describe('createMarkdownPageBreakInsertion', () => {
  it('inserts a standalone page break after the current line without replacing content', () => {
    const source = '## Topic\n\nParagraph one.\nParagraph two.'
    const insertion = createMarkdownPageBreakInsertion(source, source.indexOf('Paragraph one.') + 5)

    expect(source.slice(0, insertion.from) + insertion.insert + source.slice(insertion.from))
      .toBe('## Topic\n\nParagraph one.\n\n<!-- slide -->\n\nParagraph two.')
    expect(insertion.cursor).toBe(insertion.from + '\n\n<!-- slide -->'.length)
  })

  it('includes the selected content layout and preserves CRLF line endings', () => {
    const source = '## Topic\r\nParagraph one.'
    const insertion = createMarkdownPageBreakInsertion(source, source.length, 'content-2')

    expect(source.slice(0, insertion.from) + insertion.insert + source.slice(insertion.from))
      .toBe('## Topic\r\nParagraph one.\r\n\r\n<!-- slide: layout=content-2 -->\r\n\r\n')
  })

  it('rejects invalid layout IDs and positions', () => {
    expect(() => createMarkdownPageBreakInsertion('text', 5, 'content 2')).toThrow('布局 ID 无效')
    expect(() => createMarkdownPageBreakInsertion('text', 6)).toThrow('位置超出')
  })
})
