import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../domain/reusableComponent'
import { ShapeComponentEditor } from './ShapeComponentEditor'

describe('ShapeComponentEditor', () => {
  it('allows rectangle positions at the body-region edge regardless of size', () => {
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

    const leftField = markup.match(/<label class="component-style-row shape-percent-field"><span>左侧<\/span><span><input[^>]+>/)?.[0]
    const topField = markup.match(/<label class="component-style-row shape-percent-field"><span>顶部<\/span><span><input[^>]+>/)?.[0]
    expect(leftField).toContain('max="100"')
    expect(leftField).toContain('value="100"')
    expect(topField).toContain('max="100"')
    expect(topField).toContain('value="100"')
  })
})
