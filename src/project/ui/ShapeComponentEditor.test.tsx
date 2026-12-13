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
        selectedShapeId={shape.id}
        onSelectShape={() => {}}
        onChange={() => {}}
      />,
    )

    expect(markup).not.toContain('>左侧<')
    expect(markup).not.toContain('>顶部<')
    expect(markup).toContain('正文水平偏移')
    expect(markup).toContain('正文垂直偏移')
  })
})
