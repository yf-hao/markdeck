import { describe, expect, it } from 'vitest'
import type { ContentBlock } from '../core/model'
import {
  createContentBlockDuplicateInsertion,
  createPlainTextContentReplacement,
  duplicateContentBlockSource,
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
  it('creates a separated content-block insertion and gives copied anchors a new ID', () => {
    const source = 'First block\n\nSecond block'
    const insertion = createContentBlockDuplicateInsertion(source, 'First block'.length, 'Copied block')
    const updatedSource = source.slice(0, 'First block'.length)
      + insertion.insert
      + source.slice('First block'.length)

    expect(updatedSource).toBe('First block\n\nCopied block\n\nSecond block')
    expect(insertion.duplicateStart).toBe('First block\n\n'.length)

    const originalId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const duplicate = duplicateContentBlockSource(
      `- <!-- markdeck:element id="${originalId}" --> Existing item`,
    )
    const duplicateId = duplicate.match(/markdeck:element id="([^"]+)"/)?.[1]
    expect(duplicateId).toBeTruthy()
    expect(duplicateId).not.toBe(originalId)
  })

  it('allows plain paragraphs and rejects formatted Markdown', () => {
    const plainSource = 'An editable paragraph.'
    expect(getPlainTextContentEdit(plainSource, block('paragraph', plainSource)))
      .toEqual({ prefix: '', value: plainSource, suffix: '' })

    for (const formattedSource of [
      '**formatted** paragraph',
      '[linked](https://example.com)',
      '`inline code`',
    ]) {
      expect(getPlainTextContentEdit(formattedSource, block('paragraph', formattedSource)))
        .toBeNull()
    }
  })

  it('edits the text inside a single inline shape component without dropping its directive', () => {
    const source = 'Before :component[Original text]{type="shape" id="shape-group"} after'
    const edit = getPlainTextContentEdit(source, block('paragraph', source))

    expect(edit).toEqual({
      prefix: 'Before :component[',
      value: 'Original text',
      suffix: ']{type="shape" id="shape-group"} after',
    })
    expect(createPlainTextContentReplacement(
      edit?.prefix ?? '',
      'Updated text',
      edit?.suffix ?? '',
    )).toBe('Before :component[Updated text]{type="shape" id="shape-group"} after')
  })

  it('preserves list syntax and a persistent anchor while editing a simple item', () => {
    const id = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
    const source = `- <!-- markdeck:element id="${id}" --> Existing item`
    const edit = getPlainTextContentEdit(source, block('list-item', source))

    expect(edit).toEqual({
      prefix: `- <!-- markdeck:element id="${id}" --> `,
      value: 'Existing item',
      suffix: '',
    })
    expect(createPlainTextContentReplacement(edit?.prefix ?? '', 'Updated item', edit?.suffix ?? ''))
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
