import { describe, expect, it } from 'vitest'
import {
  insertContentAnchor,
  removeContentAnchor,
  replaceContentSourceRange,
} from './contentBlocks'

describe('content block source patches', () => {
  it('inserts a durable anchor without changing the selected source block', () => {
    const source = '## Topic\n\n- First item\n- Second item\n'
    const start = source.indexOf('- Second item')
    const block = source.slice(start, start + '- Second item'.length)
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'

    const updated = insertContentAnchor(
      source,
      { start, end: start + block.length },
      block,
      id,
      'list-item',
    )

    expect(updated).toContain(
      `- <!-- markdeck:element id="${id}" --> Second item`,
    )
    expect(updated).toContain('- First item')
  })

  it('inserts a paragraph anchor on its own line and preserves CRLF', () => {
    const source = '## Topic\r\n\r\nParagraph target.\r\n'
    const start = source.indexOf('Paragraph target.')
    const text = 'Paragraph target.'
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const updated = insertContentAnchor(
      source,
      { start, end: start + text.length },
      text,
      id,
      'paragraph',
    )

    expect(updated).toContain(
      `<!-- markdeck:element id="${id}" -->\r\nParagraph target.`,
    )
    expect(updated.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('rejects a stale source range instead of patching another block', () => {
    expect(() => replaceContentSourceRange(
      'first\nsecond',
      { start: 0, end: 5 },
      'changed',
      'replacement',
    )).toThrow('源码已发生变化')
  })

  it('does not allow a source patch to remove a list item anchor', () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const source = `- <!-- markdeck:element id="${id}" --> Existing`
    expect(() => replaceContentSourceRange(
      source,
      { start: 0, end: source.length },
      source,
      '- Updated',
    )).toThrow('必须保留已有的持久锚点')
  })

  it('removes standalone and list-item anchors without altering surrounding Markdown', () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const paragraph = `Before\n\n<!-- markdeck:element id="${id}" -->\n:::component{type="shape" id="shape"}\nText\n:::`
    const listItem = `- <!-- markdeck:element id="${id}" --> Item`
    const quotedParagraph = `> <!-- markdeck:element id="${id}" -->\n> :::component{type="shape" id="shape"}\n> Text\n> :::`

    expect(removeContentAnchor(paragraph, id))
      .toBe('Before\n\n:::component{type="shape" id="shape"}\nText\n:::')
    expect(removeContentAnchor(listItem, id)).toBe('- Item')
    expect(removeContentAnchor(quotedParagraph, id))
      .toBe('> :::component{type="shape" id="shape"}\n> Text\n> :::')
    expect(() => removeContentAnchor('No anchor', id)).toThrow('找不到')
  })

  it('rejects invalid anchors and invalid ranges', () => {
    expect(() => insertContentAnchor(
      'paragraph',
      { start: 0, end: 9 },
      'paragraph',
      'not-a-uuid',
      'paragraph',
    )).toThrow('UUID')
    expect(() => replaceContentSourceRange(
      'paragraph',
      { start: -1, end: 4 },
      '',
      'replacement',
    )).toThrow('范围无效')
  })
})
