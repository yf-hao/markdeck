import { Minus, Plus, Square, Trash2 } from 'lucide-react'
import {
  shapeComponentCoordinateMax,
  shapeComponentCoordinateMin,
  createDefaultShapeElement,
  type ShapeComponent,
  type ShapeElement,
} from '../domain/reusableComponent'
import { ThemeColorPicker } from './ThemeColorPicker'

interface ShapeComponentEditorProps {
  component: ShapeComponent
  selectedShapeId: string
  onSelectShape: (id: string) => void
  onChange: (component: ShapeComponent) => void
}

function PercentField({
  label,
  value,
  min = 0,
  max = 100,
  suffix = '%',
  onChange,
}: {
  label: string
  value: number
  min?: number
  max?: number
  suffix?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="component-style-row shape-percent-field">
      <span>{label}</span>
      <span>
        <input
          type="number"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
        <small>{suffix}</small>
      </span>
    </label>
  )
}

function addShapeId(index: number): string {
  return `shape-${index + 1}-${crypto.randomUUID()}`
}

export function ShapeComponentEditor({
  component,
  selectedShapeId,
  onSelectShape,
  onChange,
}: ShapeComponentEditorProps) {
  const selectedShape = component.shapes.find((shape) => shape.id === selectedShapeId)
    ?? component.shapes[0]

  const updateLayout = (
    key: keyof ShapeComponent['layout'],
    value: number,
  ) => {
    onChange({
      ...component,
      layout: { ...component.layout, [key]: value },
    })
  }

  const updateShape = (updatedShape: ShapeElement) => {
    onChange({
      ...component,
      shapes: component.shapes.map((shape) => (
        shape.id === updatedShape.id ? updatedShape : shape
      )),
    })
  }

  const addShape = (type: ShapeElement['type']) => {
    if (component.shapes.length >= 24) return
    const id = addShapeId(component.shapes.length)
    const shape = createDefaultShapeElement(type, id)
    onChange({ ...component, shapes: [...component.shapes, shape] })
    onSelectShape(id)
  }

  const removeShape = (id: string) => {
    if (component.shapes.length <= 1) return
    const nextShapes = component.shapes.filter((shape) => shape.id !== id)
    onChange({ ...component, shapes: nextShapes })
    if (selectedShapeId === id) onSelectShape(nextShapes[0]?.id ?? '')
  }

  return (
    <div className="shape-component-editor">
      <section className="shape-component-shapes" aria-label="形状图层">
        <div className="shape-component-shape-actions">
          <button
            type="button"
            disabled={component.shapes.length >= 24}
            onClick={() => addShape('rectangle')}
          >
            <Plus size={14} /><Square size={14} />矩形
          </button>
          <button
            type="button"
            disabled={component.shapes.length >= 24}
            onClick={() => addShape('line')}
          >
            <Plus size={14} /><Minus size={14} />线段
          </button>
        </div>
        <ol>
          {component.shapes.map((shape, index) => (
            <li key={shape.id}>
              <button
                type="button"
                className={shape.id === selectedShape?.id ? 'selected' : ''}
                aria-pressed={shape.id === selectedShape?.id}
                onClick={() => onSelectShape(shape.id)}
              >
                {shape.type === 'rectangle' ? <Square size={14} /> : <Minus size={14} />}
                {shape.type === 'rectangle' ? '矩形' : '线段'} {index + 1}
              </button>
              <button
                type="button"
                aria-label={`删除${shape.type === 'rectangle' ? '矩形' : '线段'} ${index + 1}`}
                title="删除形状"
                disabled={component.shapes.length <= 1}
                onClick={() => removeShape(shape.id)}
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="shape-component-properties" aria-label="选中形状属性">
        {selectedShape ? (
          <>
            <strong>{selectedShape.type === 'rectangle' ? '矩形属性' : '线段属性'}</strong>
            {selectedShape.type === 'rectangle' ? (
              <>
                <PercentField
                  label="左侧"
                  value={selectedShape.x}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(x) => updateShape({
                    ...selectedShape,
                    x: Math.max(
                      shapeComponentCoordinateMin,
                      Math.min(shapeComponentCoordinateMax, x),
                    ),
                  })}
                />
                <PercentField
                  label="顶部"
                  value={selectedShape.y}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(y) => updateShape({
                    ...selectedShape,
                    y: Math.max(
                      shapeComponentCoordinateMin,
                      Math.min(shapeComponentCoordinateMax, y),
                    ),
                  })}
                />
                <small className="shape-component-coordinate-hint">
                  位置以正文区左上角为原点；100% 时矩形左上角到达右下边界，超出正文区的部分仍显示，超出页面的部分会被裁切。
                </small>
                <PercentField
                  label="宽度"
                  value={selectedShape.width}
                  min={1}
                  max={shapeComponentCoordinateMax}
                  onChange={(width) => updateShape({
                    ...selectedShape,
                    width: Math.max(1, Math.min(shapeComponentCoordinateMax, width)),
                  })}
                />
                <PercentField
                  label="高度"
                  value={selectedShape.height}
                  min={1}
                  max={shapeComponentCoordinateMax}
                  onChange={(height) => updateShape({
                    ...selectedShape,
                    height: Math.max(1, Math.min(shapeComponentCoordinateMax, height)),
                  })}
                />
                <ThemeColorPicker
                  label="填充颜色"
                  color={selectedShape.fillColor}
                  opacity={selectedShape.fillOpacity}
                  onChange={(fillColor, fillOpacity) => updateShape({ ...selectedShape, fillColor, fillOpacity })}
                />
                <ThemeColorPicker
                  label="描边颜色"
                  color={selectedShape.strokeColor}
                  opacity={selectedShape.strokeOpacity}
                  onChange={(strokeColor, strokeOpacity) => updateShape({ ...selectedShape, strokeColor, strokeOpacity })}
                />
                <PercentField label="描边宽度" value={selectedShape.strokeWidth} max={10} suffix="单位" onChange={(strokeWidth) => updateShape({ ...selectedShape, strokeWidth })} />
                <PercentField label="圆角" value={selectedShape.radius} max={50} suffix="单位" onChange={(radius) => updateShape({ ...selectedShape, radius })} />
              </>
            ) : (
              <>
                <PercentField
                  label="起点 X"
                  value={selectedShape.x1}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(x1) => updateShape({
                    ...selectedShape,
                    x1: Math.max(shapeComponentCoordinateMin, Math.min(shapeComponentCoordinateMax, x1)),
                  })}
                />
                <PercentField
                  label="起点 Y"
                  value={selectedShape.y1}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(y1) => updateShape({
                    ...selectedShape,
                    y1: Math.max(shapeComponentCoordinateMin, Math.min(shapeComponentCoordinateMax, y1)),
                  })}
                />
                <PercentField
                  label="终点 X"
                  value={selectedShape.x2}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(x2) => updateShape({
                    ...selectedShape,
                    x2: Math.max(shapeComponentCoordinateMin, Math.min(shapeComponentCoordinateMax, x2)),
                  })}
                />
                <PercentField
                  label="终点 Y"
                  value={selectedShape.y2}
                  min={shapeComponentCoordinateMin}
                  max={shapeComponentCoordinateMax}
                  onChange={(y2) => updateShape({
                    ...selectedShape,
                    y2: Math.max(shapeComponentCoordinateMin, Math.min(shapeComponentCoordinateMax, y2)),
                  })}
                />
                <ThemeColorPicker
                  label="线条颜色"
                  color={selectedShape.strokeColor}
                  opacity={selectedShape.opacity}
                  onChange={(strokeColor, opacity) => updateShape({ ...selectedShape, strokeColor, opacity })}
                />
                <PercentField label="线宽" value={selectedShape.strokeWidth} max={10} suffix="单位" onChange={(strokeWidth) => updateShape({ ...selectedShape, strokeWidth })} />
              </>
            )}
          </>
        ) : (
          <p>添加一个形状以编辑属性。</p>
        )}
      </section>

      <section className="shape-component-layout" aria-label="应用到内容时的布局">
        <strong>内容布局</strong>
        <PercentField label="水平偏移" value={component.layout.offsetX} min={-100} max={100} onChange={(offsetX) => updateLayout('offsetX', offsetX)} />
        <PercentField label="垂直偏移" value={component.layout.offsetY} min={-100} max={100} onChange={(offsetY) => updateLayout('offsetY', offsetY)} />
        <PercentField label="整体宽度" value={component.layout.widthPercent} min={10} max={200} onChange={(widthPercent) => updateLayout('widthPercent', widthPercent)} />
        <PercentField label="最小高度" value={component.layout.minHeightPercent} onChange={(minHeightPercent) => updateLayout('minHeightPercent', minHeightPercent)} />
        <label className="component-style-row shape-percent-field">
          <span>文字内边距</span>
          <span>
            <input
              type="number"
              min={0}
              max={4}
              step={0.1}
              value={component.layout.paddingEm}
              onChange={(event) => updateLayout('paddingEm', Number(event.currentTarget.value))}
            />
            <small>em</small>
          </span>
        </label>
      </section>
    </div>
  )
}
