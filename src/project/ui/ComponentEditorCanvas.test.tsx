import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { defaultTheme, themeSchema } from '../domain/theme'
import { ComponentEditorCanvas } from './ComponentEditorCanvas'

describe('ComponentEditorCanvas', () => {
  it('uses the list template font size independently of the theme body font size', () => {
    const createdComponent = createDefaultReusableComponent('list', 'preview-list', '预览列表')
    if (createdComponent.type !== 'list') throw new Error('Expected a list component.')
    const component = {
      ...createdComponent,
      itemStyle: { ...createdComponent.itemStyle, fontSize: 32 },
    }
    const bodyElement = defaultTheme.layouts.content.elements.find(
      (element) => element.type === 'shape' && element.binding === 'slide.body',
    )
    if (!bodyElement || bodyElement.type !== 'shape') throw new Error('Expected a body region.')

    const inheritingTheme = themeSchema.parse({
      ...defaultTheme,
      layouts: {
        ...defaultTheme.layouts,
        content: {
          ...defaultTheme.layouts.content,
          elements: defaultTheme.layouts.content.elements.map((element) => (
            element.id === bodyElement.id ? { ...element, fontSize: null } : element
          )),
        },
      },
    })
    const inheritedBodyMarkup = renderToStaticMarkup(
      <ComponentEditorCanvas component={component} theme={inheritingTheme} />,
    )
    const sizedBodyMarkup = renderToStaticMarkup(
      <ComponentEditorCanvas component={component} theme={defaultTheme} />,
    )

    expect(inheritedBodyMarkup).toContain('font-size:2.5cqw')
    expect(sizedBodyMarkup).toContain('font-size:2.5cqw')
    expect(sizedBodyMarkup).toContain('font-size:1.640625cqw')
    expect(sizedBodyMarkup).toContain('line-height:1.55')
    expect(sizedBodyMarkup).toContain('margin:0;line-height:1.55')
  })

  it('renders table examples with the shared canvas-relative table styles', () => {
    const component = createDefaultReusableComponent('table', 'preview-table', '预览表格')
    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas component={component} theme={defaultTheme} />,
    )

    expect(markup).toContain('font-size:1.25cqw')
    expect(markup).toContain('padding:0.625cqw 0.78125cqw')
  })

  it('previews grouped shapes on representative content', () => {
    const component = createDefaultReusableComponent('shape', 'preview-shapes', '预览形状')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={component.shapes[0]?.id ?? ''}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toContain('形状组合预览')
    expect(markup).toContain('data:image/svg+xml')
    expect(markup).toContain('aria-label="形状预览编辑画布"')
    expect(markup).toContain('拖动形状移动、控点缩放；可移出原画布作装饰')
    expect(markup.match(/layout-resize-handle/g)).toHaveLength(8)
    expect(markup).toContain('aria-label="调整矩形大小：左上"')
  })

  it('keeps overflow shapes visible without scaling the original artboard', () => {
    const component = createDefaultReusableComponent('shape', 'overflow-preview', '溢出预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const baseShape = component.shapes[0]
    if (!baseShape || baseShape.type !== 'rectangle') throw new Error('Expected a base rectangle.')
    component.shapes.push({
      ...baseShape,
      id: 'outside',
      x: 120,
      y: -20,
      width: 30,
      height: 40,
    })

    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId="outside"
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toContain('viewBox="0 0 100 100"')
    expect(markup).toContain('left:120%;top:-20%;width:30%;height:40%')
    expect(markup).toContain('overflow:visible')
  })
})
