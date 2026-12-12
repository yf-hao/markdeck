import { describe, expect, it } from 'vitest'
import type { ContentBlock } from '../core/model'
import {
  createPlainTextContentReplacement,
  getPlainTextContentEdit,
} from './contentEditing'
import { replaceContentSourceRange } from './contentBlocks'

function block(kind: ContentBlock['kind'], source: string): ContentBlock {
  return {
    id: 'target',
    kind,
    html: '',
    sourceRange: { start: 0, end: source.length },
  }
}

describe('plain text content editing', () => {
  it('allows plain paragraphs and rejects formatted Markdown', () => {
    const plainSource = 'An editable paragraph.'
    expect(getPlainTextContentEdit(plainSource, block('paragraph', plainSource)))
      .toEqual({ prefix: '', value: plainSource })

    for (const formattedSource of [
      '**formatted** paragraph',
      '[linked](https://example.com)',
      '`inline code`',
    ]) {
      expect(getPlainTextContentEdit(formattedSource, block('paragraph', formattedSource)))
        .toBeNull()
    }
  })

  it('preserves list syntax and a persistent anchor while editing a simple item', () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const source = `- <!-- markdeck:element id="${id}" --> Existing item`
    const edit = getPlainTextContentEdit(source, block('list-item', source))

    expect(edit).toEqual({
      prefix: `- <!-- markdeck:element id="${id}" --> `,
      value: 'Existing item',
    })
    expect(createPlainTextContentReplacement(edit?.prefix ?? '', 'Updated item'))
      .toBe(`- <!-- markdeck:element id="${id}" --> Updated item`)
  })

  it('writes only the selected source range and rejects stale edits', () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const source = `Before\n- <!-- markdeck:element id="${id}" --> Existing item\nAfter`
    const start = source.indexOf('- <!--')
    const expected = source.slice(start, source.indexOf('\n', start))
    const range = { start, end: start + expected.length }
    const edit = getPlainTextContentEdit(source, {
      ...block('list-item', expected),
      sourceRange: range,
    })
    if (!edit) throw new Error('Expected the list item to be editable.')
    const replacement = createPlainTextContentReplacement(edit.prefix, 'Changed item')

    expect(replaceContentSourceRange(source, range, expected, replacement))
      .toBe(`Before\n${replacement}\nAfter`)
    expect(() => replaceContentSourceRange(
      source.replace('Existing item', 'Changed elsewhere'),
      range,
      expected,
      replacement,
    )).toThrow('源码已发生变化')
  })

  it('routes complex list items to source editing and rejects Markdown syntax in edits', () => {
    const nestedList = '- Parent\n  - Child'
    expect(getPlainTextContentEdit(nestedList, block('list-item', nestedList))).toBeNull()
    expect(() => createPlainTextContentReplacement('', '**formatted**'))
      .toThrow('仅支持纯文本')
  })
})
