import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import {
  shapeComponentCoordinateMin,
  shapeComponentRenderMax,
  type ReusableComponent,
  type ShapeElement,
} from '../project/domain/reusableComponent'
import type { ShapeGraphicInstance } from '../project/domain/shapeGraphic'
import {
  rectangleOperationBoxHandles,
  SelectionOperationBox,
  type OperationBoxHandleDirection,
} from './SelectionOperationBox'

type ResizeDirection = Exclude<OperationBoxHandleDirection, 'start' | 'end'>

interface PointerDrag {
  pointerId: number
  startX: number
  startY: number
  bounds: DOMRect
  original: ShapeGraphicInstance
  mode: 'move' | ResizeDirection
}

interface ShapeGraphicInstanceLayerProps {
  slideId: string
  instances: readonly ShapeGraphicInstance[]
  components: readonly ReusableComponent[]
  selectedInstanceId?: string | null
  textColor: string
  fontFamily: string
  interactive?: boolean
  onSelect?: (instanceId: string | null) => void
  onUpdate?: (instance: ShapeGraphicInstance) => void
}

function getShapeSvg(shape: ShapeElement) {
  if (shape.type === 'rectangle') {
    return (
      <rect
        key={shape.id}
        x={shape.x}
        y={shape.y}
        width={shape.width}
        height={shape.height}
        rx={shape.radius}
        fill={shape.fillColor}
        fillOpacity={shape.fillOpacity / 100}
        stroke={shape.strokeColor}
        strokeOpacity={shape.strokeOpacity / 100}
        strokeWidth={shape.strokeWidth}
        opacity={shape.opacity / 100}
      />
    )
  }
  return (
    <line
      key={shape.id}
      x1={shape.x1}
      y1={shape.y1}
      x2={shape.x2}
      y2={shape.y2}
      stroke={shape.strokeColor}
      strokeWidth={shape.strokeWidth}
      strokeLinecap="round"
      opacity={shape.opacity / 100}
    />
  )
}

function getResizedInstance(
  original: ShapeGraphicInstance,
  direction: ResizeDirection,
  deltaX: number,
  deltaY: number,
): ShapeGraphicInstance {
  let { x, y, width, height } = original
  if (direction.includes('e')) width = Math.max(1, Math.min(100 - x, original.width + deltaX))
  if (direction.includes('s')) height = Math.max(1, Math.min(100 - y, original.height + deltaY))
  if (direction.includes('w')) {
    const right = original.x + original.width
    x = Math.max(0, Math.min(right - 1, original.x + deltaX))
    width = right - x
  }
  if (direction.includes('n')) {
    const bottom = original.y + original.height
    y = Math.max(0, Math.min(bottom - 1, original.y + deltaY))
    height = bottom - y
  }
  return { ...original, x, y, width, height }
}

export function ShapeGraphicInstanceLayer({
  slideId,
  instances,
  components,
  selectedInstanceId = null,
  textColor,
  fontFamily,
  interactive = false,
  onSelect,
  onUpdate,
}: ShapeGraphicInstanceLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const drag = useRef<PointerDrag | null>(null)
  const componentMap = new Map(components.map((component) => [component.id, component]))

  const startDrag = (
    instance: ShapeGraphicInstance,
    mode: PointerDrag['mode'],
    event: ReactPointerEvent<HTMLElement>,
  ) => {
    if (!interactive || !onUpdate) return
    event.preventDefault()
    event.stopPropagation()
    const slide = layerRef.current?.closest<HTMLElement>('.presentation-slide')
    if (!slide) return
    const bounds = slide.getBoundingClientRect()
    if (bounds.width === 0 || bounds.height === 0) return
    onSelect?.(instance.id)
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      bounds,
      original: instance,
      mode,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const deltaX = ((event.clientX - current.startX) / current.bounds.width) * 100
    const deltaY = ((event.clientY - current.startY) / current.bounds.height) * 100
    const updated = current.mode === 'move'
      ? {
        ...current.original,
        x: Math.max(0, Math.min(100 - current.original.width, current.original.x + deltaX)),
        y: Math.max(0, Math.min(100 - current.original.height, current.original.y + deltaY)),
      }
      : getResizedInstance(current.original, current.mode, deltaX, deltaY)
    onUpdate?.(updated)
  }

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null
  }

  const layerStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 100,
  }

  return (
    <div
      ref={layerRef}
      className="shape-graphic-instance-layer"
      style={layerStyle}
      data-slide-id={slideId}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      aria-label="页面形状组合"
    >
      {instances.map((instance) => {
        const component = componentMap.get(instance.componentId)
        if (component?.type !== 'shape') return null
        const selected = interactive && selectedInstanceId === instance.id
        const instanceStyle: CSSProperties = {
          left: `${instance.x}%`,
          top: `${instance.y}%`,
          width: `${instance.width}%`,
          height: `${instance.height}%`,
          zIndex: 100 + instance.zIndex,
          pointerEvents: interactive ? 'auto' : 'none',
        }
        return (
          <div
            key={instance.id}
            className={`shape-graphic-instance${selected ? ' is-selected' : ''}`}
            style={instanceStyle}
            role={interactive ? 'group' : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={`形状组件：${component.name}`}
            onPointerDown={(event) => {
              const target = event.target
              if (target instanceof Element && target.closest('.layout-operation-box')) return
              startDrag(instance, 'move', event)
            }}
            onClick={(event) => {
              if (!interactive) return
              event.stopPropagation()
              onSelect?.(instance.id)
            }}
            onKeyDown={(event) => {
              if (!interactive || !onUpdate) return
              const distance = event.shiftKey ? 5 : 1
              const updates: Record<string, number> = {
                ArrowLeft: -distance,
                ArrowRight: distance,
                ArrowUp: -distance,
                ArrowDown: distance,
              }
              const delta = updates[event.key]
              if (delta === undefined) {
                if (event.key === 'Enter' || event.key === ' ') onSelect?.(instance.id)
                return
              }
              event.preventDefault()
              onSelect?.(instance.id)
              onUpdate({
                ...instance,
                x: Math.max(0, Math.min(100 - instance.width, instance.x + (
                  event.key === 'ArrowLeft' ? -distance
                    : event.key === 'ArrowRight' ? distance
                      : 0
                ))),
                y: Math.max(0, Math.min(100 - instance.height, instance.y + (
                  event.key === 'ArrowUp' ? -distance
                    : event.key === 'ArrowDown' ? distance
                      : 0
                ))),
              })
            }}
          >
            <svg
              className="shape-graphic-instance-art"
              viewBox={`${shapeComponentCoordinateMin} ${shapeComponentCoordinateMin} ${shapeComponentRenderMax - shapeComponentCoordinateMin} ${shapeComponentRenderMax - shapeComponentCoordinateMin}`}
              preserveAspectRatio="none"
              style={{
                left: `${shapeComponentCoordinateMin}%`,
                top: `${shapeComponentCoordinateMin}%`,
                width: `${shapeComponentRenderMax - shapeComponentCoordinateMin}%`,
                height: `${shapeComponentRenderMax - shapeComponentCoordinateMin}%`,
              }}
              aria-hidden="true"
            >
              {component.shapes.map(getShapeSvg)}
            </svg>
            {instance.textBindings.map((binding) => {
              const shape = component.shapes.find((candidate) => (
                candidate.id === binding.shapeId && candidate.type === 'rectangle'
              ))
              if (shape?.type !== 'rectangle') return null
              return (
                <span
                  key={binding.shapeId}
                  className="shape-graphic-instance-text"
                  style={{
                    left: `${shape.x}%`,
                    top: `${shape.y}%`,
                    width: `${shape.width}%`,
                    height: `${shape.height}%`,
                    color: textColor,
                    fontFamily,
                  }}
                >
                  {binding.text}
                </span>
              )
            })}
            {selected && (
              <SelectionOperationBox
                className="shape-graphic-instance-operation-box"
                style={{ inset: 0, pointerEvents: 'auto' }}
                handles={rectangleOperationBoxHandles}
                getHandleAriaLabel={(label) => `调整形状组合大小：${label}`}
                onMovePointerDown={(event) => startDrag(instance, 'move', event)}
                onHandlePointerDown={(direction, event) => {
                  if (direction === 'start' || direction === 'end') return
                  startDrag(instance, direction, event)
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
