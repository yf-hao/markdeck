import { describe, expect, it } from 'vitest'
import {
  updateContentBlockSelection,
  updateMotionTargetSelection,
} from './contentBlockSelection'

describe('content-block selection', () => {
  it('adds and toggles blocks for additive selection, and replaces on a normal click', () => {
    const first = updateContentBlockSelection(new Set(), 'first', false)
    expect(first).toEqual(new Set(['first']))

    const added = updateContentBlockSelection(first, 'second', true)
    expect(added).toEqual(new Set(['first', 'second']))

    const removed = updateContentBlockSelection(added, 'first', true)
    expect(removed).toEqual(new Set(['second']))

    expect(updateContentBlockSelection(added, 'third', false)).toEqual(new Set(['third']))
  })

  it('replaces motion targets on a normal click and adds only with Shift', () => {
    const first = updateMotionTargetSelection(
      { slideId: null, ids: new Set() },
      'slide-1',
      'first',
      false,
    )
    const second = updateMotionTargetSelection(first, 'slide-1', 'second', false)

    expect(second.ids).toEqual(new Set(['second']))
    expect(updateMotionTargetSelection(second, 'slide-1', 'first', true).ids)
      .toEqual(new Set(['second', 'first']))
  })

  it('does not carry motion targets between slides', () => {
    const selection = updateMotionTargetSelection(
      { slideId: 'slide-1', ids: new Set(['first']) },
      'slide-2',
      'second',
      true,
    )

    expect(selection).toEqual({ slideId: 'slide-2', ids: new Set(['second']) })
  })
})
