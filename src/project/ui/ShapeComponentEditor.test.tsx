import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { ShapeComponentEditor } from './ShapeComponentEditor'

describe('ShapeComponentEditor', () => {
  it('does not expose rectangle left or top controls', () => {
    const component = createDefaultReusableComponent('shape', 'edge-position', '边界位置')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const shape = component.shapes[0]
    if (shape?.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes[0] = { ...shape, x: 100, y: 100 }

    const markup = renderToStaticMarkup(
      <ShapeComponentEditor
        component={component}
        defaultTextColor="#1a2437"
        selectedShapeId={shape.id}
        previewOffset={{ x: 12, y: -8 }}
        onSelectShape={() => {}}
        onPreviewOffsetChange={() => {}}
        onChange={() => {}}
      />,
    )

    expect(markup).not.toContain('>左侧<')
    expect(markup).not.toContain('>顶部<')
    expect(markup).not.toContain('描边颜色')
    expect(markup).not.toContain('描边宽度')
    expect(markup).toContain('水平偏移')
    expect(markup).toContain('垂直偏移')
    expect(markup).toContain('value="12"')
    expect(markup).toContain('value="-8"')
    expect(markup).toContain('不会保存到组件或影响正文')
    expect(markup).toContain('组件文字颜色')
    expect(markup).toContain('显示组件文字')
    expect(markup).toContain('宽高自动适配组件全部文字（100%）')
    expect(markup).toContain('type="checkbox" checked=""')
    expect(markup).not.toContain('aria-label="添加形状"')
    expect(markup).not.toContain('shape-component-shape-actions')
  })

  it('leaves the selected rectangle text checkbox clear when the component has no text host', () => {
    const component = createDefaultReusableComponent('shape', 'no-text-host', '不显示文字')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const shape = component.shapes[0]
    if (!shape || shape.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.textShapeId = null

    const markup = renderToStaticMarkup(
      <ShapeComponentEditor
        component={component}
        defaultTextColor="#1a2437"
        selectedShapeId={shape.id}
        previewOffset={{ x: 0, y: 0 }}
        onSelectShape={() => {}}
        onPreviewOffsetChange={() => {}}
        onChange={() => {}}
      />,
    )

    expect(markup).toContain('type="checkbox"')
    expect(markup).not.toContain('type="checkbox" checked=""')
  })

  it('shows no shape properties after selection is cleared', () => {
    const component = createDefaultReusableComponent('shape', 'deselected-shape', '取消选择')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const markup = renderToStaticMarkup(
      <ShapeComponentEditor
        component={component}
        defaultTextColor="#1a2437"
        selectedShapeId={null}
        previewOffset={{ x: 0, y: 0 }}
        onSelectShape={() => {}}
        onPreviewOffsetChange={() => {}}
        onChange={() => {}}
      />,
    )

    expect(markup).toContain('选择一个形状以编辑属性，或点击画布空白取消选择。')
    expect(markup).not.toContain('填充颜色')
  })
})
