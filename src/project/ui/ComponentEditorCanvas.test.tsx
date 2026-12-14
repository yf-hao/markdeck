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
        onAddShape={() => {}}
      />,
    )

    expect(markup).toContain('形状组合预览')
    expect(markup).toContain('data:image/svg+xml')
    expect(markup).toContain('aria-label="形状预览编辑画布"')
    expect(markup).toContain('class="shape-component-canvas-preview-text"')
    expect(markup).toContain('touch-action:none')
    expect(markup).toContain('aria-label="拖动调整预览偏移"')
    expect(markup).toContain('aria-label="添加形状到预览画布"')
    expect(markup).toContain('style="left:0%;top:0%;width:50%;height:50%;pointer-events:auto"')
    expect(markup).toContain('在内容中应用此形状组合')
    expect(markup).toContain('使用工具菜单添加形状；拖动形状或右上角把手调整整体预览；按住 Option/Alt 拖动形状移动当前形状')
    expect(markup).not.toContain('layout-resize-handle')
    expect(markup).not.toContain('aria-label="调整矩形大小：左上"')
    expect(markup).toContain('left:0%;top:0%;width:100%;height:100%')
  })

  it('positions preview text with the rectangle at the body-region edge', () => {
    const component = createDefaultReusableComponent('shape', 'moved-preview', '移动预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const firstShape = component.shapes[0]
    if (!firstShape || firstShape.type !== 'rectangle') throw new Error('Expected a base rectangle.')
    component.shapes[0] = { ...firstShape, y: 100 }

    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={firstShape.id}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toContain('style="left:0%;top:100%;width:50%;height:50%;pointer-events:auto"')
  })

  it('uses the body region as the origin for 100-percent rectangle positions', () => {
    const component = createDefaultReusableComponent('shape', 'edge-position', '边界位置')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const firstShape = component.shapes[0]
    if (!firstShape || firstShape.type !== 'rectangle') throw new Error('Expected a base rectangle.')
    component.shapes[0] = { ...firstShape, x: 100, y: 100 }

    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={firstShape.id}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toContain('<rect x="100" y="100" width="50" height="50"')
    expect(markup).toContain('style="left:100%;top:100%;width:50%;height:50%;pointer-events:auto"')
  })

  it('moves the rendered background and its interaction overlay with the preview offset', () => {
    const component = createDefaultReusableComponent('shape', 'offset-preview', '偏移预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        previewOffset={{ x: 14, y: 100 }}
        selectedShapeId={component.shapes[0]?.id ?? ''}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toMatch(
      /class="shape-component-preview-offset" style="position:absolute;left:14%;top:100%;width:100%;height:100%"><div class="layout-element-content">[\s\S]*class="shape-component-interaction-layer"/,
    )
  })

  it('omits shape controls when the current selection is cleared', () => {
    const component = createDefaultReusableComponent('shape', 'blank-selection', '空白取消选择')
    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={null}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).not.toContain('layout-resize-handle')
    expect(markup).not.toContain('class="shape-component-operation-box')
  })

  it('keeps overflow shapes visible without scaling the original artboard', () => {
    const component = createDefaultReusableComponent('shape', 'overflow-preview', '溢出预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const baseShape = component.shapes[0]
    if (!baseShape || baseShape.type !== 'rectangle') throw new Error('Expected a base rectangle.')
    component.shapes.push({
      ...baseShape,
      id: 'outside',
      x: 100,
      y: 100,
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

    expect(markup).toContain('viewBox="0 0 200 200"')
    expect(markup).toContain('left:0%;top:0%;width:200%;height:200%')
    expect(markup).toContain('left:100%;top:100%;width:30%;height:40%')
    expect(markup).toContain('overflow:visible')
  })

  it('shows preview text inside the explicitly selected rectangle, independent of shape selection', () => {
    const component = createDefaultReusableComponent('shape', 'text-host-preview', '文字承载预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const firstShape = component.shapes[0]
    if (!firstShape || firstShape.type !== 'rectangle') throw new Error('Expected a rectangle.')
    const textShape = { ...firstShape, id: 'text-shape', x: 50, y: 50 }
    component.shapes.push(textShape)
    component.textShapeId = textShape.id

    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={firstShape.id}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).toContain(
      'class="shape-component-canvas-preview-text" style="left:50%;top:50%;width:max-content;height:auto;max-width:none;',
    )
  })

  it('omits preview text when no rectangle is selected to display it', () => {
    const component = createDefaultReusableComponent('shape', 'no-text-preview', '无文字预览')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.textShapeId = null

    const markup = renderToStaticMarkup(
      <ComponentEditorCanvas
        component={component}
        theme={defaultTheme}
        selectedShapeId={component.shapes[0]?.id ?? null}
        onSelectShape={() => {}}
        onShapeChange={() => {}}
      />,
    )

    expect(markup).not.toContain('shape-component-canvas-preview-text')
  })
})
