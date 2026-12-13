import { describe, expect, it } from 'vitest'
import {
  shapeComponentCoordinateMax,
  shapeComponentCoordinateMin,
  type ShapeLine,
  type ShapeRectangle,
} from '../domain/reusableComponent'
import {
  getShapePreviewDragDelta,
  moveShape,
  moveLineEndpoint,
  moveShapePreviewOffset,
  resizeRectangle,
} from './shapeComponentGeometry'

const rectangle: ShapeRectangle = {
  id: 'rect',
  type: 'rectangle',
  x: 10,
  y: 20,
  width: 30,
  height: 25,
  fillColor: '#2563c9',
  fillOpacity: 16,
  strokeColor: '#2563c9',
  strokeOpacity: 100,
  strokeWidth: 0,
  radius: 2,
  opacity: 100,
}

const line: ShapeLine = {
  id: 'line',
  type: 'line',
  x1: 10,
  y1: 20,
  x2: 90,
  y2: 80,
  strokeColor: '#2563c9',
  strokeWidth: 2,
  opacity: 100,
}

describe('shape component geometry', () => {
  it('converts pointer movement to percentages of the full preview canvas', () => {
    expect(getShapePreviewDragDelta(120, 50, 1200, 500)).toEqual({
      x: 10,
      y: 10,
    })
  })

  it('moves preview offsets incrementally and clamps them to the canvas range', () => {
    const offset = moveShapePreviewOffset({ x: 10, y: -20 }, 5, 8)

    expect(offset).toEqual({ x: 15, y: -12 })
    expect(moveShapePreviewOffset({ x: 99, y: -99 }, 10, -10)).toEqual({
      x: 100,
      y: -100,
    })
  })

  it('resizes rectangles from the chosen corner and preserves a minimum size', () => {
    expect(resizeRectangle(rectangle, 'nw', 40, 40)).toMatchObject({
      x: 39,
      y: 44,
      width: 1,
      height: 1,
    })
    expect(resizeRectangle(rectangle, 'se', 100, 100)).toMatchObject({
      x: 10,
      y: 20,
      width: 100,
      height: 100,
    })
    expect(resizeRectangle(rectangle, 'e', 100, 0)).toMatchObject({
      x: 10,
      width: 100,
      height: 25,
    })
  })

  it('moves individual line endpoints within the component bounds', () => {
    expect(moveLineEndpoint(line, 'start', -150, 500)).toMatchObject({
      x1: shapeComponentCoordinateMin,
      y1: shapeComponentCoordinateMax,
      x2: 90,
      y2: 80,
    })
  })

  it('moves rectangles and whole lines across the component canvas', () => {
    expect(moveShape(rectangle, 25, -10)).toMatchObject({
      x: 35,
      y: 10,
      width: 30,
      height: 25,
    })
    expect(moveShape(rectangle, -50, 200)).toMatchObject({
      x: shapeComponentCoordinateMin,
      y: shapeComponentCoordinateMax,
    })
    expect(moveShape(line, 20, -30)).toMatchObject({
      x1: 20,
      y1: 0,
      x2: 100,
      y2: 60,
    })
    expect(moveShape(line, 100, 100)).toMatchObject({
      x1: 20,
      y1: 40,
      x2: 90,
      y2: 100,
    })
  })
})
