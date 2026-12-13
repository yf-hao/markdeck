import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Move } from 'lucide-react'
import {
  shapeComponentCoordinateMin,
  shapeComponentRenderMax,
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
  getShapePreviewDragDelta,
  moveShape,
  moveLineEndpoint,
  resizeRectangle,
  type LineEndpoint,
  type RectangleResizeHandle,
} from './shapeComponentGeometry'

type DragMode =
  | { type: 'move' }
  | { type: 'preview-move' }
  | { type: 'resize'; handle: RectangleResizeHandle }
  | { type: 'line-endpoint'; endpoint: LineEndpoint }

interface PointerDrag {
  pointerId: number
  shape: ShapeElement | null
  mode: DragMode
  lastClientX: number
  lastClientY: number
  bounds: DOMRect
}

interface ShapeComponentInteractionLayerProps {
  component: ShapeComponent
  selectedShapeId: string | null
  previewText: string
  onSelectShape: (id: string | null) => void
  onMovePreview: (deltaX: number, deltaY: number) => void
  onUpdateShape: (shape: ShapeElement) => void
}

export function ShapeComponentInteractionLayer({
  component,
  selectedShapeId,
  previewText,
  onSelectShape,
  onMovePreview,
  onUpdateShape,
}: ShapeComponentInteractionLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const drag = useRef<PointerDrag | null>(null)
  const selectedShape = component.shapes.find(({ id }) => id === selectedShapeId)
  const textShape = selectedShape?.type === 'rectangle'
    ? selectedShape
    : component.shapes.find((shape) => shape.type === 'rectangle')

  const startDrag = (
    shape: ShapeElement,
    mode: DragMode,
    event: ReactPointerEvent<Element>,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    const layer = layerRef.current
    const canvas = layer?.closest<HTMLElement>('.shape-component-preview-offset')
    const bounds = canvas?.getBoundingClientRect() ?? layer?.getBoundingClientRect()
    if (!layer || !bounds || bounds.width === 0 || bounds.height === 0) return

    onSelectShape(shape.id)
    drag.current = {
      pointerId: event.pointerId,
      shape,
      mode,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      bounds,
    }
    layer.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const activeDrag = drag.current
    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return

    const { x: deltaX, y: deltaY } = getShapePreviewDragDelta(
      event.clientX - activeDrag.lastClientX,
      event.clientY - activeDrag.lastClientY,
      activeDrag.bounds.width,
      activeDrag.bounds.height,
    )

    if (
      activeDrag.mode.type === 'preview-move'
      || (activeDrag.mode.type === 'move' && !event.altKey)
    ) {
      onMovePreview(deltaX, deltaY)
    } else {
      if (!activeDrag.shape) return
      let updatedShape: ShapeElement
      if (activeDrag.mode.type === 'move') {
        updatedShape = moveShape(activeDrag.shape, deltaX, deltaY)
      } else if (activeDrag.shape.type === 'rectangle' && activeDrag.mode.type === 'resize') {
        updatedShape = resizeRectangle(activeDrag.shape, activeDrag.mode.handle, deltaX, deltaY)
      } else if (activeDrag.shape.type === 'line' && activeDrag.mode.type === 'line-endpoint') {
        updatedShape = moveLineEndpoint(activeDrag.shape, activeDrag.mode.endpoint, deltaX, deltaY)
      } else {
        return
      }
      activeDrag.shape = updatedShape
      onUpdateShape(updatedShape)
    }
    activeDrag.lastClientX = event.clientX
    activeDrag.lastClientY = event.clientY
  }

  const startPreviewDrag = (
    event: ReactPointerEvent<Element>,
    clearSelection = false,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    if (clearSelection) onSelectShape(null)
    const layer = layerRef.current
    const canvas = layer?.closest<HTMLElement>('.shape-component-preview-offset')
    const bounds = canvas?.getBoundingClientRect() ?? layer?.getBoundingClientRect()
    if (!layer || !bounds || bounds.width === 0 || bounds.height === 0) return
    drag.current = {
      pointerId: event.pointerId,
      shape: null,
      mode: { type: 'preview-move' },
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      bounds,
    }
    layer.setPointerCapture(event.pointerId)
  }

  const handleBlankPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      event.target instanceof Element
      && event.target.closest('.shape-component-canvas-hit-target, .shape-component-operation-box')
    ) return
    startPreviewDrag(event, true)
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
    pointerEvents: 'auto',
    touchAction: 'none',
  }
  const extent = shapeComponentRenderMax - shapeComponentCoordinateMin
  const interactionSvgStyle: CSSProperties = {
    position: 'absolute',
    left: `${shapeComponentCoordinateMin}%`,
    top: `${shapeComponentCoordinateMin}%`,
    width: `${extent}%`,
    height: `${extent}%`,
  }

  return (
    <div
      ref={layerRef}
      className="shape-component-interaction-layer"
      style={interactionLayerStyle}
      role="group"
      aria-label="形状预览编辑画布"
      onPointerDown={handleBlankPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <svg
        className="shape-component-interaction-hits"
        viewBox={`${shapeComponentCoordinateMin} ${shapeComponentCoordinateMin} ${extent} ${extent}`}
        preserveAspectRatio="none"
        style={interactionSvgStyle}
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
      {textShape && (
        <span
          className="shape-component-canvas-preview-text"
          style={{
            left: `${textShape.x}%`,
            top: `${textShape.y}%`,
            width: `${textShape.width}%`,
            height: `${textShape.height}%`,
          }}
        >
          {previewText}
        </span>
      )}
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
      <button
        type="button"
        className="shape-component-preview-offset-handle"
        aria-label="拖动调整预览偏移"
        title="拖动调整预览偏移"
        onPointerDown={(event) => startPreviewDrag(event)}
      >
        <Move size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
