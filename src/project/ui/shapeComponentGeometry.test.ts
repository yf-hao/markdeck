import { describe, expect, it } from 'vitest'
import {
  shapeComponentCoordinateMax,
  shapeComponentCoordinateMin,
  type ShapeLine,
  type ShapeRectangle,
} from '../domain/reusableComponent'
import {
  moveLine,
  moveLineEndpoint,
  moveRectangle,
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
  it('moves rectangles inside the expanded component coordinate bounds', () => {
    expect(moveRectangle(rectangle, 90, 90)).toMatchObject({
      x: 100,
      y: 110,
      width: 30,
      height: 25,
    })
    expect(moveRectangle(rectangle, 120, 0).x).toBe(130)
    expect(moveRectangle(rectangle, -120, 0).x).toBe(shapeComponentCoordinateMin)
    expect(moveRectangle({ ...rectangle, x: 80 }, 0, 0)).toMatchObject({
      x: 80,
      width: 30,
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
      width: 130,
      height: 125,
    })
    expect(resizeRectangle(rectangle, 'e', 100, 0)).toMatchObject({
      x: 10,
      width: 130,
      height: 25,
    })
  })

  it('moves lines and individual endpoints within the expanded bounds', () => {
    expect(moveLine(line, 50, 50)).toMatchObject({
      x1: 60,
      y1: 70,
      x2: 140,
      y2: 130,
    })
    expect(moveLineEndpoint(line, 'start', -150, 200)).toMatchObject({
      x1: shapeComponentCoordinateMin,
      y1: shapeComponentCoordinateMax,
      x2: 90,
      y2: 80,
    })
  })
})
