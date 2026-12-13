import { Minus, Square } from 'lucide-react'
import type { Presentation } from '../../core/model'
import { SlideView } from '../../renderer/SlideView'
import { defaultTheme, type PresentationTheme } from '../domain/theme'
import {
  shapeComponentMaxShapes,
  type ReusableComponent,
  type ShapeComponent,
  type ShapeElement,
} from '../domain/reusableComponent'
import { AddElementMenu } from './AddElementMenu'
import { ShapeComponentInteractionLayer } from './ShapeComponentInteractionLayer'
import { moveShapePreviewOffset, type ShapePreviewOffset } from './shapeComponentGeometry'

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
  previewOffset = { x: 0, y: 0 },
  onSelectShape,
  onPreviewOffsetChange,
  onShapeChange,
  onAddShape,
}: {
  component: ReusableComponent | null
  theme: PresentationTheme
  selectedShapeId?: string | null
  previewOffset?: ShapePreviewOffset
  onSelectShape?: (id: string | null) => void
  onPreviewOffsetChange?: (offset: ShapePreviewOffset) => void
  onShapeChange?: (component: ShapeComponent) => void
  onAddShape?: (type: ShapeElement['type']) => void
}) {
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

  const shapeComponent = component.type === 'shape' ? component : null
  const previewTheme = getPreviewTheme(theme, component)
  const presentation = createPreviewPresentation(component, previewTheme)
  const slide = presentation.slides[0]
  if (!slide) throw new Error('组件预览页面无法生成。')
  const shapeEditorOverlay = shapeComponent
    && onSelectShape
    && onShapeChange
    ? (
      <ShapeComponentInteractionLayer
        component={shapeComponent}
        selectedShapeId={selectedShapeId === undefined
          ? shapeComponent.shapes[0]?.id ?? null
          : selectedShapeId}
        previewText="在内容中应用此形状组合"
        onSelectShape={onSelectShape}
        onMovePreview={(deltaX, deltaY) => onPreviewOffsetChange?.(
          moveShapePreviewOffset(previewOffset, deltaX, deltaY),
        )}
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
        <div className="component-canvas-heading-actions">
          <small>
            {component.type === 'shape'
              ? '使用工具菜单添加形状；拖动形状或右上角把手调整整体预览；按住 Option/Alt 拖动形状移动当前形状'
              : '示例内容仅用于预览'}
          </small>
          {shapeComponent && onAddShape && (
            <AddElementMenu ariaLabel="添加形状到预览画布" icon={<Square size={14} />}>
              {(closeMenu) => (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={shapeComponent.shapes.length >= shapeComponentMaxShapes}
                    onClick={() => {
                      onAddShape('rectangle')
                      closeMenu()
                    }}
                  >
                    <Square size={14} />矩形
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={shapeComponent.shapes.length >= shapeComponentMaxShapes}
                    onClick={() => {
                      onAddShape('line')
                      closeMenu()
                    }}
                  >
                    <Minus size={14} />线段
                  </button>
                </>
              )}
            </AddElementMenu>
          )}
        </div>
      </div>
      <div
        className="component-preview-sheet"
        onPointerDownCapture={(event) => {
          if (!shapeComponent || !onSelectShape) return
          if (
            event.target instanceof Element
            && event.target.closest('.shape-component-interaction-layer')
          ) return
          onSelectShape(null)
        }}
      >
        <SlideView
          slide={slide}
          presentation={presentation}
          theme={previewTheme}
          components={[component]}
          listFontSizeMode="component"
          shapeEditorComponentId={component.type === 'shape' ? component.id : undefined}
          shapeEditorPreviewOffset={shapeEditorOverlay ? previewOffset : undefined}
          shapeEditorOverlay={shapeEditorOverlay}
        />
      </div>
    </section>
  )
}
