import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Move } from 'lucide-react'
import {
  getShapeComponentTextShapeId,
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
  | { type: 'move'; movesShape: boolean }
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

interface MeasuredTextShapeSize {
  shapeId: string
  previewText: string
  paddingEm: number
  width: number
  height: number
}

interface ShapeComponentInteractionLayerProps {
  component: ShapeComponent
  selectedShapeId: string | null
  previewText: string
  onSelectShape: (id: string | null) => void
  onMovePreview: (deltaX: number, deltaY: number) => void
  onUpdateShape: (shape: ShapeElement) => void
}

function getRectangleFillColor(
  shape: Extract<ShapeElement, { type: 'rectangle' }>,
): string {
  const red = Number.parseInt(shape.fillColor.slice(1, 3), 16)
  const green = Number.parseInt(shape.fillColor.slice(3, 5), 16)
  const blue = Number.parseInt(shape.fillColor.slice(5, 7), 16)
  const opacity = (shape.fillOpacity * shape.opacity) / 10_000
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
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
  const textPreviewRef = useRef<HTMLSpanElement>(null)
  const drag = useRef<PointerDrag | null>(null)
  const [measuredTextShapeSize, setMeasuredTextShapeSize] = useState<MeasuredTextShapeSize | null>(null)
  const selectedShape = component.shapes.find(({ id }) => id === selectedShapeId)
  const textShapeId = getShapeComponentTextShapeId(component)
  const textShape = component.shapes.find(
    (shape): shape is Extract<ShapeElement, { type: 'rectangle' }> => (
      shape.id === textShapeId && shape.type === 'rectangle'
    ),
  )
  const getRenderedShapeSize = (shape: Extract<ShapeElement, { type: 'rectangle' }>) => (
    measuredTextShapeSize?.shapeId === shape.id
    && textShape?.id === shape.id
    && measuredTextShapeSize.previewText === previewText
    && measuredTextShapeSize.paddingEm === component.layout.paddingEm
      ? measuredTextShapeSize
      : { width: shape.width, height: shape.height }
  )
  const selectedTextShapeSize = selectedShape?.type === 'rectangle'
    ? getRenderedShapeSize(selectedShape)
    : null
  const selectedShapeIsTextHost = selectedShape?.type === 'rectangle'
    && selectedShape.id === textShape?.id

  useEffect(() => {
    if (!textShape) return

    const textPreview = textPreviewRef.current
    const layer = layerRef.current
    if (!textPreview || !layer) return

    const measure = () => {
      const textBounds = textPreview.getBoundingClientRect()
      const layerBounds = layer.getBoundingClientRect()
      if (layerBounds.width === 0 || layerBounds.height === 0) return

      const nextSize = {
        shapeId: textShape.id,
        previewText,
        paddingEm: component.layout.paddingEm,
        width: (textBounds.width / layerBounds.width) * 100,
        height: (textBounds.height / layerBounds.height) * 100,
      }
      setMeasuredTextShapeSize((current) => (
        current?.shapeId === nextSize.shapeId
        && current.previewText === nextSize.previewText
        && current.paddingEm === nextSize.paddingEm
        && Math.abs(current.width - nextSize.width) < 0.01
        && Math.abs(current.height - nextSize.height) < 0.01
          ? current
          : nextSize
      ))
    }

    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(textPreview)
    observer.observe(layer)
    return () => observer.disconnect()
  }, [textShape, previewText, component.layout.paddingEm])

  const startDrag = (
    shape: ShapeElement,
    mode: DragMode,
    event: ReactPointerEvent<Element>,
  ) => {
    event.preventDefault()
    event.stopPropagation()
    const layer = layerRef.current
    const bounds = layer?.getBoundingClientRect()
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
      || (activeDrag.mode.type === 'move' && !activeDrag.mode.movesShape)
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
    const bounds = layer?.getBoundingClientRect()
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
            width={getRenderedShapeSize(shape).width}
            height={getRenderedShapeSize(shape).height}
            fill="transparent"
            pointerEvents="all"
            className="shape-component-canvas-hit-target"
            onPointerDown={(event) => startDrag(shape, {
              type: 'move',
              movesShape: event.altKey,
            }, event)}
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
            onPointerDown={(event) => startDrag(shape, {
              type: 'move',
              movesShape: event.altKey,
            }, event)}
          />
        ))}
      </svg>
      {textShape && (
        <span
          ref={textPreviewRef}
          className="shape-component-canvas-preview-text"
          style={{
            left: `${textShape.x}%`,
            top: `${textShape.y}%`,
            width: 'max-content',
            height: 'auto',
            maxWidth: 'none',
            padding: `${component.layout.paddingEm}em`,
            backgroundColor: getRectangleFillColor(textShape),
            borderRadius: `${textShape.radius}%`,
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
            width: `${selectedTextShapeSize?.width ?? selectedShape.width}%`,
            height: `${selectedTextShapeSize?.height ?? selectedShape.height}%`,
            pointerEvents: 'auto',
          }}
          handles={selectedShapeIsTextHost ? [] : rectangleOperationBoxHandles}
          getHandleAriaLabel={(label) => `调整矩形大小：${label}`}
          onMovePointerDown={(event) => startDrag(selectedShape, {
            type: 'move',
            movesShape: event.altKey,
          }, event)}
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
