import { describe, expect, it } from 'vitest'
import { getLineEndpoints, getLineGeometryAfterEndpointDrag } from './lineGeometry'

describe('line geometry', () => {
  it('uses the existing horizontal line endpoints as the fixed anchor and dragged endpoint', () => {
    expect(getLineEndpoints({
      x: 10,
      y: 50,
      width: 80,
      height: 0,
      lineDirection: 'horizontal',
    })).toEqual({
      start: { x: 10, y: 50 },
      end: { x: 90, y: 50 },
    })
  })

  it('keeps the dragged endpoint identity when it crosses the fixed endpoint', () => {
    const geometry = getLineGeometryAfterEndpointDrag(
      { x: 50, y: 50 },
      { x: 80, y: 30 },
      { width: 1000, height: 1000 },
      false,
      'start',
    )

    expect(geometry?.lineReversed).toBe(true)
    if (!geometry) throw new Error('Expected line geometry after endpoint drag.')
    expect(getLineEndpoints(geometry).start).toEqual({ x: 80, y: 30 })
  })

  it('allows an endpoint to move freely without angle snapping', () => {
    expect(getLineGeometryAfterEndpointDrag(
      { x: 10, y: 20 },
      { x: 50, y: 35 },
      { width: 1000, height: 500 },
      false,
    )).toEqual({
      x: 10,
      y: 20,
      width: 40,
      height: 15,
      lineDirection: 'falling',
      lineReversed: false,
    })
  })

  it('snaps to the nearest 45-degree angle in canvas pixels', () => {
    const geometry = getLineGeometryAfterEndpointDrag(
      { x: 10, y: 10 },
      { x: 50, y: 30 },
      { width: 1000, height: 1000 },
      true,
    )

    expect(geometry?.lineDirection).toBe('falling')
    expect(geometry?.width).toBeCloseTo(geometry?.height ?? 0)
  })

  it('snaps near-vertical drags to 90 degrees', () => {
    const geometry = getLineGeometryAfterEndpointDrag(
      { x: 20, y: 20 },
      { x: 30, y: 80 },
      { width: 1000, height: 1000 },
      true,
    )

    expect(geometry?.lineDirection).toBe('vertical')
    expect(geometry?.width).toBe(0)
  })
})
