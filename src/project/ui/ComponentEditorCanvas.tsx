import type { Presentation } from '../../core/model'
import { SlideView } from '../../renderer/SlideView'
import { defaultTheme, type PresentationTheme } from '../domain/theme'
import type { ReusableComponent } from '../domain/reusableComponent'

function getSampleHtml(component: ReusableComponent): string {
  if (component.type === 'list') {
    return '<ul><li><p>第一条示例内容</p></li><li><p>第二条示例内容</p></li><li><p>第三条示例内容</p></li></ul>'
  }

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
  const title = component.type === 'list' ? '列表样式预览' : '表格样式预览'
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
}: {
  component: ReusableComponent | null
  theme: PresentationTheme
}) {
  if (!component) {
    return (
      <section className="component-editor-canvas is-empty" aria-label="组件预览画布">
        <div>
          <strong>创建一个可复用组件</strong>
          <span>列表或表格模板会根据 Markdown 数据自动重复样式。</span>
        </div>
      </section>
    )
  }

  const previewTheme = getPreviewTheme(theme, component)
  const presentation = createPreviewPresentation(component, previewTheme)
  const slide = presentation.slides[0]
  if (!slide) throw new Error('组件预览页面无法生成。')

  return (
    <section className="component-editor-canvas" aria-label="组件预览画布">
      <div className="component-canvas-heading">
        <span>样式预览</span>
        <small>示例内容仅用于预览</small>
      </div>
      <div className="component-preview-sheet">
        <SlideView
          slide={slide}
          presentation={presentation}
          theme={previewTheme}
          components={[component]}
          listFontSizeMode="component"
        />
      </div>
    </section>
  )
}
