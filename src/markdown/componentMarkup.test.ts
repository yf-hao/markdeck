import { describe, expect, it } from 'vitest'
import {
  shouldApplyShapeComponentInline,
  wrapInComponentDirective,
  wrapInInlineShapeDirective,
} from './componentMarkup'

describe('component directive markup', () => {
  it('wraps content with a fence longer than any nested directive', () => {
    expect(wrapInComponentDirective(
      { type: 'shape', id: 'shape-group' },
      ':::component{type="list" id="list"}\n- Nested\n:::',
    )).toBe('::::component{type="shape" id="shape-group"}\n:::component{type="list" id="list"}\n- Nested\n:::\n::::')
  })

  it('accounts for indented nested directive fences', () => {
    expect(wrapInComponentDirective(
      { type: 'shape', id: 'shape-group' },
      '   :::::component{type="shape" id="nested"}\ntext\n   :::::',
    )).toMatch(/^::::::component[\s\S]*\n::::::$/)
  })

  it('wraps selected inline text in an inline shape directive', () => {
    expect(wrapInInlineShapeDirective(
      { type: 'shape', id: 'shape-group' },
      'emphasized text',
    )).toBe(':component[emphasized text]{type="shape" id="shape-group"}')
  })

  it('uses inline shape directives for single-line text but keeps block Markdown intact', () => {
    expect(shouldApplyShapeComponentInline({ type: 'shape' }, 'a whole selected paragraph', true)).toBe(true)
    expect(shouldApplyShapeComponentInline({ type: 'shape' }, '- a list item', true)).toBe(false)
    expect(shouldApplyShapeComponentInline({ type: 'shape' }, 'multiple\nlines', false)).toBe(false)
    expect(shouldApplyShapeComponentInline({ type: 'list' }, 'selected text', true)).toBe(false)
  })
})
