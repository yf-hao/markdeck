import { useState } from 'react'
import type { Presentation } from '../../core/model'
import { SlideView } from '../../renderer/SlideView'
import { defaultTheme, type PresentationTheme } from '../domain/theme'
import type { ReusableComponent, ShapeComponent } from '../domain/reusableComponent'
import { ShapeComponentInteractionLayer } from './ShapeComponentInteractionLayer'
import { moveShapePreviewOffset } from './shapeComponentGeometry'

function getSampleHtml(component: ReusableComponent): string {
  if (component.type === 'list') {
    return '<ul><li><p>第一条示例内容</p></li><li><p>第二条示例内容</p></li><li><p>第三条示例内容</p></li></ul>'
  }
  if (component.type === 'shape') return ''

  return '<table><thead><tr><th>标题</th><th>说明</th><th>备注</th></tr></thead><tbody><tr><td>第一行</td><td>自动套用样式</td><td>Markdown 数据</td></tr><tr><td>第二行</td><td>自动套用样式</td><td>Markdown 数据</td></tr><tr><td>第三行</td><td>自动套用样式</td><td>Markdown 数据</td></tr></tbody></table>'
}

function getPreviewTheme(theme: PresentationTheme, component: ReusableComponent): PresentationTheme {
  const layoutId = theme.layoutDefaults.content
  const layout = theme.layouts[layoutId] ?? defaultTheme.layouts.content
  const hasBodyElement = layout.elements.some(
    (element) => element.type === 'shape' && element.binding === 'slide.body',
  )
  const fallbackBodyElement = defaultTheme.layouts.content.elements.find(
    (element) => element.type === 'shape' && element.binding === 'slide.body',
  )
  if (!fallbackBodyElement || fallbackBodyElement.type !== 'shape') {
    throw new Error('默认主题缺少正文区域。')
  }

  const elements = hasBodyElement
    ? layout.elements.map((element) => (
      element.type === 'shape' && element.binding === 'slide.body'
        ? { ...element, componentIds: [component.id] }
        : element
    ))
    : [
      ...layout.elements,
      {
        ...fallbackBodyElement,
        componentIds: [component.id],
      },
    ]

  return {
    ...theme,
    layouts: {
      ...theme.layouts,
      [layout.id]: { ...layout, elements },
    },
  }
}

function createPreviewPresentation(
  component: ReusableComponent,
  theme: PresentationTheme,
): Presentation {
  const layout = theme.layouts[theme.layoutDefaults.content] ?? defaultTheme.layouts.content
  const title = component.type === 'list'
    ? '列表样式预览'
    : component.type === 'table' ? '表格样式预览' : '形状组合预览'
  return {
    metadata: {
      title,
      theme: theme.name,
      numberedHeadings: false,
    },
    slides: [{
      id: 'component-preview',
      type: 'content',
      title,
      layout: layout.id,
      html: getSampleHtml(component),
    }],
    outline: [],
  }
}

export function ComponentEditorCanvas({
  component,
  theme,
  selectedShapeId,
  onSelectShape,
  onShapeChange,
}: {
  component: ReusableComponent | null
  theme: PresentationTheme
  selectedShapeId?: string
  onSelectShape?: (id: string) => void
  onShapeChange?: (component: ShapeComponent) => void
}) {
  const [previewDragOffset, setPreviewDragOffset] = useState<{
    componentId: string
    x: number
    y: number
  } | null>(null)

  if (!component) {
    return (
      <section className="component-editor-canvas is-empty" aria-label="组件预览画布">
        <div>
          <strong>创建一个可复用组件</strong>
          <span>创建列表、表格或可组合形状，并在内容中重复使用。</span>
        </div>
      </section>
    )
  }

  const dragOffset = previewDragOffset?.componentId === component.id
    ? previewDragOffset
    : { x: 0, y: 0 }
  const shapeComponent = component.type === 'shape' ? component : null
  const previewOffset = shapeComponent
    ? moveShapePreviewOffset(
        { x: shapeComponent.layout.offsetX, y: shapeComponent.layout.offsetY },
        dragOffset.x,
        dragOffset.y,
      )
    : { x: 0, y: 0 }
  const previewComponent = shapeComponent
    ? {
      ...shapeComponent,
      layout: {
        ...shapeComponent.layout,
        offsetX: previewOffset.x,
        offsetY: previewOffset.y,
      },
    }
    : component
  const previewTheme = getPreviewTheme(theme, previewComponent)
  const presentation = createPreviewPresentation(previewComponent, previewTheme)
  const slide = presentation.slides[0]
  if (!slide) throw new Error('组件预览页面无法生成。')
  const shapeEditorOverlay = shapeComponent
    && onSelectShape
    && onShapeChange
    ? (
      <ShapeComponentInteractionLayer
        component={shapeComponent}
        previewOffset={previewOffset}
        selectedShapeId={selectedShapeId ?? shapeComponent.shapes[0]?.id ?? ''}
        previewText="在内容中应用此形状组合"
        onSelectShape={onSelectShape}
        onMovePreview={(deltaX, deltaY) => {
          setPreviewDragOffset((current) => {
            const currentOffset = current?.componentId === shapeComponent.id
              ? current
              : { x: 0, y: 0 }
            const movedOffset = moveShapePreviewOffset(
              { x: shapeComponent.layout.offsetX, y: shapeComponent.layout.offsetY },
              currentOffset.x + deltaX,
              currentOffset.y + deltaY,
            )
            return {
              componentId: shapeComponent.id,
              x: movedOffset.x - shapeComponent.layout.offsetX,
              y: movedOffset.y - shapeComponent.layout.offsetY,
            }
          })
        }}
        onUpdateShape={(shape) => onShapeChange({
          ...shapeComponent,
          shapes: shapeComponent.shapes.map((item) => item.id === shape.id ? shape : item),
        })}
      />
    )
    : null

  return (
    <section className="component-editor-canvas" aria-label="组件预览画布">
      <div className="component-canvas-heading">
        <span>{component.type === 'shape' ? '形状组合预览' : '样式预览'}</span>
        <small>{component.type === 'shape' ? '拖动形状调整预览位置；此偏移不会应用到正文' : '示例内容仅用于预览'}</small>
      </div>
      <div className="component-preview-sheet">
        <SlideView
          slide={slide}
          presentation={presentation}
          theme={previewTheme}
          components={[previewComponent]}
          listFontSizeMode="component"
          shapeEditorComponentId={previewComponent.type === 'shape' ? previewComponent.id : undefined}
          shapeEditorOverlay={shapeEditorOverlay}
        />
      </div>
    </section>
  )
}
