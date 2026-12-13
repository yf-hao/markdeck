import { describe, expect, it } from 'vitest'
import { wrapInComponentDirective } from './componentMarkup'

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
})
