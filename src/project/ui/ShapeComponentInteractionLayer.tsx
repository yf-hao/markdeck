import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import {
  type ShapeComponent,
  type ShapeElement,
} from '../domain/reusableComponent'
import {
  lineOperationBoxHandles,
  rectangleOperationBoxHandles,
  SelectionOperationBox,
  type OperationBoxHandleDirection,
} from '../../renderer/SelectionOperationBox'
import {
  moveLine,
  moveLineEndpoint,
  moveRectangle,
  resizeRectangle,
  type LineEndpoint,
  type RectangleResizeHandle,
} from './shapeComponentGeometry'

type DragMode =
  | { type: 'move' }
  | { type: 'resize'; handle: RectangleResizeHandle }
  | { type: 'line-endpoint'; endpoint: LineEndpoint }

interface PointerDrag {
  pointerId: number
  shape: ShapeElement
  mode: DragMode
  lastClientX: number
  lastClientY: number
}

interface ShapeComponentInteractionLayerProps {
  component: ShapeComponent
  selectedShapeId: string
  onSelectShape: (id: string) => void
  onUpdateShape: (shape: ShapeElement) => void
}

export function ShapeComponentInteractionLayer({
  component,
  selectedShapeId,
  onSelectShape,
  onUpdateShape,
}: ShapeComponentInteractionLayerProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<PointerDrag | null>(null)
  const selectedShape = component.shapes.find(({ id }) => id === selectedShapeId)

  const startDrag = (
    shape: ShapeElement,
    mode: DragMode,
    event: ReactPointerEvent<Element>,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return

    onSelectShape(shape.id)
    drag.current = {
      pointerId: event.pointerId,
      shape,
      mode,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const activeDrag = drag.current
    const svg = svgRef.current
    if (!activeDrag || activeDrag.pointerId !== event.pointerId || !svg) return

    const rect = svg.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const deltaX = ((event.clientX - activeDrag.lastClientX) / rect.width) * 100
    const deltaY = ((event.clientY - activeDrag.lastClientY) / rect.height) * 100

    let updatedShape: ShapeElement
    if (activeDrag.shape.type === 'rectangle') {
      updatedShape = activeDrag.mode.type === 'resize'
        ? resizeRectangle(activeDrag.shape, activeDrag.mode.handle, deltaX, deltaY)
        : moveRectangle(activeDrag.shape, deltaX, deltaY)
    } else if (activeDrag.mode.type === 'line-endpoint') {
      updatedShape = moveLineEndpoint(activeDrag.shape, activeDrag.mode.endpoint, deltaX, deltaY)
    } else {
      updatedShape = moveLine(activeDrag.shape, deltaX, deltaY)
    }
    activeDrag.shape = updatedShape
    activeDrag.lastClientX = event.clientX
    activeDrag.lastClientY = event.clientY
    onUpdateShape(updatedShape)
  }

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null
  }

  const handleRectangleOperation = (
    direction: OperationBoxHandleDirection,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (selectedShape?.type !== 'rectangle') return
    if (direction === 'start' || direction === 'end') return
    startDrag(selectedShape, { type: 'resize', handle: direction }, event)
  }

  const handleLineOperation = (
    direction: OperationBoxHandleDirection,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (selectedShape?.type !== 'line') return
    if (direction !== 'start' && direction !== 'end') return
    startDrag(selectedShape, { type: 'line-endpoint', endpoint: direction }, event)
  }

  const interactionLayerStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    zIndex: 2,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  }

  return (
    <div
      className="shape-component-interaction-layer"
      style={interactionLayerStyle}
      role="group"
      aria-label="形状预览编辑画布"
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <svg
        ref={svgRef}
        className="shape-component-interaction-hits"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {component.shapes.map((shape) => shape.type === 'rectangle' ? (
          <rect
            key={shape.id}
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            fill="transparent"
            pointerEvents="all"
            className="shape-component-canvas-hit-target"
            onPointerDown={(event) => startDrag(shape, { type: 'move' }, event)}
          />
        ) : (
          <line
            key={shape.id}
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
            stroke="transparent"
            strokeWidth="8"
            pointerEvents="stroke"
            className="shape-component-canvas-hit-target"
            onPointerDown={(event) => startDrag(shape, { type: 'move' }, event)}
          />
        ))}
      </svg>
      {selectedShape?.type === 'rectangle' && (
        <SelectionOperationBox
          className="shape-component-operation-box"
          style={{
            left: `${selectedShape.x}%`,
            top: `${selectedShape.y}%`,
            width: `${selectedShape.width}%`,
            height: `${selectedShape.height}%`,
            pointerEvents: 'auto',
          }}
          handles={rectangleOperationBoxHandles}
          getHandleAriaLabel={(label) => `调整矩形大小：${label}`}
          onMovePointerDown={(event) => startDrag(selectedShape, { type: 'move' }, event)}
          onHandlePointerDown={handleRectangleOperation}
        />
      )}
      {selectedShape?.type === 'line' && (
        <SelectionOperationBox
          className="shape-component-operation-box is-line"
          style={{ inset: 0 }}
          frame={false}
          handles={lineOperationBoxHandles.map((handle) => ({
            ...handle,
            left: `${handle.direction === 'start' ? selectedShape.x1 : selectedShape.x2}%`,
            top: `${handle.direction === 'start' ? selectedShape.y1 : selectedShape.y2}%`,
          }))}
          getHandleAriaLabel={(label) => `调整线段${label}`}
          onHandlePointerDown={handleLineOperation}
        />
      )}
    </div>
  )
}
