import {
  shapeComponentCoordinateMax,
  shapeComponentCoordinateMin,
  type ShapeLine,
  type ShapeRectangle,
} from '../domain/reusableComponent'

export type RectangleResizeHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export type LineEndpoint = 'start' | 'end'

export interface ShapePreviewOffset {
  x: number
  y: number
}

export function getShapePreviewDragDelta(
  deltaX: number,
  deltaY: number,
  canvasWidth: number,
  canvasHeight: number,
): ShapePreviewOffset {
  return {
    x: (deltaX / canvasWidth) * 100,
    y: (deltaY / canvasHeight) * 100,
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}

export function moveShapePreviewOffset(
  offset: ShapePreviewOffset,
  deltaX: number,
  deltaY: number,
): ShapePreviewOffset {
  return {
    x: clamp(offset.x + deltaX, -100, 100),
    y: clamp(offset.y + deltaY, -100, 100),
  }
}

function constrainRectangle(rectangle: ShapeRectangle): ShapeRectangle {
  const maximumSize = shapeComponentCoordinateMax - shapeComponentCoordinateMin
  const width = clamp(rectangle.width, 1, maximumSize)
  const height = clamp(rectangle.height, 1, maximumSize)
  return {
    ...rectangle,
    x: clamp(rectangle.x, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
    y: clamp(rectangle.y, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
    width,
    height,
  }
}

export function resizeRectangle(
  rectangle: ShapeRectangle,
  handle: RectangleResizeHandle,
  deltaX: number,
  deltaY: number,
): ShapeRectangle {
  const boundedRectangle = constrainRectangle(rectangle)
  let { x, y, width, height } = boundedRectangle
  const right = x + width
  const bottom = y + height

  if (handle.includes('w')) {
    x = clamp(
      x + deltaX,
      Math.max(shapeComponentCoordinateMin, right - shapeComponentCoordinateMax),
      right - 1,
    )
    width = right - x
  }
  if (handle.includes('e')) {
    width = clamp(width + deltaX, 1, shapeComponentCoordinateMax - shapeComponentCoordinateMin)
  }

  if (handle.includes('n')) {
    y = clamp(
      y + deltaY,
      Math.max(shapeComponentCoordinateMin, bottom - shapeComponentCoordinateMax),
      bottom - 1,
    )
    height = bottom - y
  }
  if (handle.includes('s')) {
    height = clamp(height + deltaY, 1, shapeComponentCoordinateMax - shapeComponentCoordinateMin)
  }

  return { ...boundedRectangle, x, y, width, height }
}

export function moveLineEndpoint(
  line: ShapeLine,
  endpoint: LineEndpoint,
  deltaX: number,
  deltaY: number,
): ShapeLine {
  if (endpoint === 'start') {
    return {
      ...line,
      x1: clamp(line.x1 + deltaX, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
      y1: clamp(line.y1 + deltaY, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
    }
  }
  return {
    ...line,
    x2: clamp(line.x2 + deltaX, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
    y2: clamp(line.y2 + deltaY, shapeComponentCoordinateMin, shapeComponentCoordinateMax),
  }
}
