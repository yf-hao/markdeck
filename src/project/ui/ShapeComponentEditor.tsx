import { Minus, Square, Trash2 } from 'lucide-react'
import {
  shapeComponentCoordinateMax,
  shapeComponentCoordinateMin,
  createDefaultShapeElement,
  type ShapeComponent,
  type ShapeElement,
} from '../domain/reusableComponent'
import { AddElementMenu } from './AddElementMenu'
import { ThemeColorPicker } from './ThemeColorPicker'
import type { ShapePreviewOffset } from './shapeComponentGeometry'

interface ShapeComponentEditorProps {
  component: ShapeComponent
  defaultTextColor: string
  selectedShapeId: string | null
  previewOffset: ShapePreviewOffset
  onSelectShape: (id: string | null) => void
  onPreviewOffsetChange: (offset: ShapePreviewOffset) => void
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
  defaultTextColor,
  selectedShapeId,
  previewOffset,
  onSelectShape,
  onPreviewOffsetChange,
  onChange,
}: ShapeComponentEditorProps) {
  const selectedShape = selectedShapeId === null
    ? undefined
    : component.shapes.find((shape) => shape.id === selectedShapeId) ?? component.shapes[0]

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
        <AddElementMenu ariaLabel="添加形状" icon={<Square size={14} />}>
          {(closeMenu) => (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={component.shapes.length >= 24}
                onClick={() => {
                  addShape('rectangle')
                  closeMenu()
                }}
              >
                <Square size={14} />矩形
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={component.shapes.length >= 24}
                onClick={() => {
                  addShape('line')
                  closeMenu()
                }}
              >
                <Minus size={14} />线段
              </button>
            </>
          )}
        </AddElementMenu>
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
          <p>选择一个形状以编辑属性，或点击画布空白取消选择。</p>
        )}
      </section>

      <section className="shape-component-layout" aria-label="画布预览位置">
        <strong>画布预览位置</strong>
        <PercentField
          label="水平偏移"
          value={previewOffset.x}
          min={-100}
          max={100}
          onChange={(x) => onPreviewOffsetChange({ ...previewOffset, x })}
        />
        <PercentField
          label="垂直偏移"
          value={previewOffset.y}
          min={-100}
          max={100}
          onChange={(y) => onPreviewOffsetChange({ ...previewOffset, y })}
        />
        <small className="shape-component-layout-hint">拖动形状或右上角把手调整整体预览；按住 Option/Alt 拖动形状移动当前形状。预览偏移不会保存到组件或影响正文。</small>
      </section>

      <section className="shape-component-layout" aria-label="组件文字样式">
        <strong>组件文字</strong>
        <ThemeColorPicker
          label="组件文字颜色"
          color={component.textColor ?? defaultTextColor}
          opacity={100}
          disableAlpha
          onChange={(textColor) => onChange({ ...component, textColor })}
        />
      </section>

      <section className="shape-component-layout" aria-label="应用到内容时的布局">
        <strong>内容布局</strong>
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
