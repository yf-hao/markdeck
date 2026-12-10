import type { LineDirection } from './theme'

export interface LinePoint {
  x: number
  y: number
}

export interface LineGeometry {
  x: number
  y: number
  width: number
  height: number
  lineDirection: LineDirection
  lineReversed?: boolean
}

export function getLineEndpoints(line: LineGeometry): { start: LinePoint; end: LinePoint } {
  let endpoints: { start: LinePoint; end: LinePoint }
  switch (line.lineDirection) {
    case 'horizontal':
      endpoints = {
        start: { x: line.x, y: line.y + line.height / 2 },
        end: { x: line.x + line.width, y: line.y + line.height / 2 },
      }
      break
    case 'vertical':
      endpoints = {
        start: { x: line.x + line.width / 2, y: line.y },
        end: { x: line.x + line.width / 2, y: line.y + line.height },
      }
      break
    case 'falling':
      endpoints = {
        start: { x: line.x, y: line.y },
        end: { x: line.x + line.width, y: line.y + line.height },
      }
      break
    case 'rising':
      endpoints = {
        start: { x: line.x, y: line.y + line.height },
        end: { x: line.x + line.width, y: line.y },
      }
      break
    default: {
      const direction: never = line.lineDirection
      throw new Error(`Unsupported line direction: ${direction}`)
    }
  }
  return line.lineReversed ? { start: endpoints.end, end: endpoints.start } : endpoints
}

export function getLineGeometryAfterEndpointDrag(
  fixedPoint: LinePoint,
  pointerPoint: LinePoint,
  canvasSize: { width: number; height: number },
  snapTo45Degrees: boolean,
  movingEndpoint: 'start' | 'end' = 'end',
): LineGeometry | null {
  const anchorX = (fixedPoint.x / 100) * canvasSize.width
  const anchorY = (fixedPoint.y / 100) * canvasSize.height
  const pointerX = (pointerPoint.x / 100) * canvasSize.width
  const pointerY = (pointerPoint.y / 100) * canvasSize.height
  let deltaX = pointerX - anchorX
  let deltaY = pointerY - anchorY
  const distance = Math.hypot(deltaX, deltaY)

  if (distance < 0.5) return null

  if (snapTo45Degrees) {
    const increment = Math.PI / 4
    const angle = Math.atan2(deltaY, deltaX)
    const snappedAngle = Math.round(angle / increment) * increment
    deltaX = Math.cos(snappedAngle) * distance
    deltaY = Math.sin(snappedAngle) * distance
    if (Math.abs(deltaX) < 1e-8) deltaX = 0
    if (Math.abs(deltaY) < 1e-8) deltaY = 0

    let scale = 1
    if (deltaX > 0) scale = Math.min(scale, (canvasSize.width - anchorX) / deltaX)
    if (deltaX < 0) scale = Math.min(scale, -anchorX / deltaX)
    if (deltaY > 0) scale = Math.min(scale, (canvasSize.height - anchorY) / deltaY)
    if (deltaY < 0) scale = Math.min(scale, -anchorY / deltaY)
    deltaX *= scale
    deltaY *= scale
  } else {
    const clampedX = Math.max(0, Math.min(canvasSize.width, pointerX))
    const clampedY = Math.max(0, Math.min(canvasSize.height, pointerY))
    deltaX = clampedX - anchorX
    deltaY = clampedY - anchorY
  }

  if (Math.abs(deltaX) < 1e-8) deltaX = 0
  if (Math.abs(deltaY) < 1e-8) deltaY = 0
  if (deltaX === 0 && deltaY === 0) return null

  const endX = anchorX + deltaX
  const endY = anchorY + deltaY
  const startXPercent = (anchorX / canvasSize.width) * 100
  const startYPercent = (anchorY / canvasSize.height) * 100
  const endXPercent = (endX / canvasSize.width) * 100
  const endYPercent = (endY / canvasSize.height) * 100
  const percentDeltaX = endXPercent - startXPercent
  const percentDeltaY = endYPercent - startYPercent

  const lineDirection: LineDirection = deltaX === 0
    ? 'vertical'
    : deltaY === 0
      ? 'horizontal'
      : deltaX * deltaY > 0
        ? 'falling'
        : 'rising'

  const geometry: LineGeometry = {
    x: Math.min(startXPercent, endXPercent),
    y: Math.min(startYPercent, endYPercent),
    width: Math.abs(percentDeltaX),
    height: Math.abs(percentDeltaY),
    lineDirection,
    lineReversed: false,
  }
  const canonicalEndpoints = getLineEndpoints(geometry)
  const movingPointIsCanonicalStart = Math.abs(canonicalEndpoints.start.x - endXPercent) < 1e-8
    && Math.abs(canonicalEndpoints.start.y - endYPercent) < 1e-8
  geometry.lineReversed = movingEndpoint === 'start'
    ? !movingPointIsCanonicalStart
    : movingPointIsCanonicalStart
  return geometry
}
