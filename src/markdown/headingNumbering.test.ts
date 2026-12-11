import { describe, expect, it } from 'vitest'
import { HeadingNumbering } from './headingNumbering'

describe('HeadingNumbering', () => {
  it('numbers headings hierarchically and resets child counters at parent levels', () => {
    const numbering = new HeadingNumbering()

    expect([
      numbering.next(1),
      numbering.next(2),
      numbering.next(3),
      numbering.next(2),
      numbering.next(1),
      numbering.next(2),
    ]).toEqual(['1', '1.1', '1.1.1', '1.2', '2', '2.1'])
  })

  it('fills skipped heading levels and rejects invalid depths', () => {
    const numbering = new HeadingNumbering()

    expect(numbering.next(3)).toBe('1.1.1')
    expect(() => numbering.next(7)).toThrow(RangeError)
  })
})
