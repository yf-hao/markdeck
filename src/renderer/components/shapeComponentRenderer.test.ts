import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../../project/domain/reusableComponent'
import {
  renderShapeComponent,
  renderShapeComponentDecoration,
  renderShapeComponentInline,
} from './shapeComponentRenderer'

describe('shape component renderer', () => {
  it('inherits the surrounding text color when no component color is configured', () => {
    const component = createDefaultReusableComponent('shape', 'inherited-color', '继承文字颜色')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')

    expect(renderShapeComponent(component, '.inherited-color')).not.toMatch(/(?:^|[;{])color:/m)
    expect(renderShapeComponentInline(component, '.inherited-color')).not.toMatch(/(?:^|[;{])color:/m)
  })

  it('renders grouped rectangles and lines as a scoped SVG background without content offsets', () => {
    const component = createDefaultReusableComponent('shape', 'shape-group', '形状组合')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.textColor = '#ff5500'
    component.layout = { ...component.layout, offsetX: 4, offsetY: 2, paddingEm: 1 }
    const rectangle = component.shapes[0]
    if (!rectangle || rectangle.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes[0] = { ...rectangle, strokeColor: '#ff5500', strokeWidth: 10 }
    component.shapes.push({
      id: 'line-1',
      type: 'line',
      x1: 0,
      y1: 100,
      x2: 100,
      y2: 0,
      strokeColor: '#112233',
      strokeWidth: 3,
      opacity: 60,
    })
    component.textShapeId = null

    const styles = renderShapeComponent(component, '.shape-instance')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]

    expect(styles).toContain('.shape-instance{position:relative')
    expect(styles).toContain('color:#ff5500;')
    expect(styles).not.toContain('left:4%;')
    expect(styles).not.toContain('top:2%;')
    expect(image).toBeDefined()
    const svg = decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))
    expect(svg).toContain('<rect')
    const renderedRectangle = svg.match(/<rect[^>]*\/>/)?.[0]
    expect(renderedRectangle).toBeDefined()
    expect(renderedRectangle).not.toContain('stroke=')
    expect(svg).toContain('<line')
    expect(svg).toContain('stroke="#112233"')
  })

  it('renders decorations without changing the host element geometry', () => {
    const component = createDefaultReusableComponent('shape', 'shape-decoration', '外部装饰')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const styles = renderShapeComponentDecoration(component, '.decoration')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]
    const hostRule = styles.match(/\.decoration\{([^}]*)\}/)?.[1] ?? ''

    expect(styles).toContain('.decoration::after')
    expect(styles).toContain('pointer-events:none')
    expect(hostRule).not.toContain('left:')
    expect(hostRule).not.toContain('width:')
    expect(styles).toContain('left:0%;top:0%;width:200%;height:200%')
    expect(image).toBeDefined()
    expect(decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))).toContain('<rect')
  })

  it('positions block component text inside the selected rectangle', () => {
    const component = createDefaultReusableComponent('shape', 'text-region', '文字区域')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const baseShape = component.shapes[0]
    if (!baseShape || baseShape.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes.push({
      ...baseShape,
      id: 'text-box',
      x: 20,
      y: 30,
      width: 40,
      height: 20,
    })
    component.textShapeId = 'text-box'

    const styles = renderShapeComponent(component, '.text-region')

    expect(styles).toContain('min-height:100%;padding:0')
    expect(styles).toContain(
      '.text-region>.reusable-component-text{position:absolute;left:20%;top:30%;width:max-content;max-width:40%;height:auto;box-sizing:border-box;overflow-wrap:anywhere;padding:0.5em;',
    )
    expect(styles).not.toContain('.text-region>.reusable-component-text{display:none}')
  })

  it('hides block component text when no rectangle is selected to display it', () => {
    const component = createDefaultReusableComponent('shape', 'hidden-text', '隐藏文字')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.textShapeId = null

    const styles = renderShapeComponent(component, '.hidden-text')

    expect(styles).toContain('min-height:100%')
    expect(styles).toContain('.hidden-text>.reusable-component-text{display:none}')
  })

  it('keeps inline text naturally wrapped while reserving its configured canvas offset', () => {
    const component = createDefaultReusableComponent('shape', 'inline-shape', '行内形状')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    const textShape = component.shapes[0]
    if (!textShape || textShape.type !== 'rectangle') throw new Error('Expected a rectangle.')
    component.shapes = [
      { ...textShape, id: 'text-box', x: 20, y: 80 },
      { ...textShape, id: 'decoration', x: 0, y: 70, width: 40, height: 10 },
    ]
    component.textShapeId = 'text-box'
    component.textColor = '#123456'

    const styles = renderShapeComponentInline(component, '.inline-shape')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]
    const svg = decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))

    expect(styles).toContain(
      '.inline-shape{position:relative;isolation:isolate;display:inline-block;box-sizing:border-box;max-width:100%;color:#123456;overflow:visible;padding:10cqh 0 0 20cqw;',
    )
    expect(styles).toContain('color:#123456;')
    expect(styles).toContain('overflow:visible')
    expect(styles).not.toContain('min-width:')
    expect(styles).not.toContain('min-height:')
    expect(styles).toContain('.inline-shape::before{content:"";position:absolute;left:0cqw;top:0cqh;width:40cqw;height:11cqh')
    expect(styles).toContain(
      '.inline-shape::after{content:"";position:absolute;left:0cqw;top:0cqh;width:40cqw;height:11cqh;z-index:2;pointer-events:none;outline:2px solid var(--theme-accent,#2874e8);outline-offset:3px;opacity:0}',
    )
    expect(styles).toContain(
      '.inline-shape>.reusable-component-text{position:relative;display:block;z-index:1;width:fit-content;max-width:100%;height:auto;',
    )
    expect(styles).not.toContain('>.reusable-component-text{position:relative;left:')
    expect(styles).not.toContain('vertical-align:-')
    expect(styles).not.toContain('max-width:50cqw')
    expect(styles).not.toContain('overflow-wrap:anywhere')
    expect(svg).toContain('viewBox="0 70 40 11"')
    expect(svg).toContain('<rect x="0" y="70" width="40" height="10"')
    expect(svg).not.toContain('<rect x="20" y="80"')
  })

  it('keeps the inline shape background while hiding text when no rectangle is selected', () => {
    const component = createDefaultReusableComponent('shape', 'inline-hidden-text', '行内隐藏文字')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.textShapeId = null

    const styles = renderShapeComponentInline(component, '.inline-hidden-text')

    expect(styles).toContain('color:transparent;')
    expect(styles).toContain('.inline-hidden-text::before{content:"";position:absolute;')
    expect(styles).toContain('background-image:url("data:image/svg+xml,')
  })

  it('renders shapes within the component artboard scale', () => {
    const component = createDefaultReusableComponent('shape', 'overflow-group', '溢出形状')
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

    const styles = renderShapeComponent(component, '.overflow-group')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]
    const svg = decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))

    expect(svg).toContain('viewBox="0 0 200 200"')
    expect(svg).toContain('<rect x="100" y="100"')
    expect(styles).toContain('left:0%;top:0%;width:200%;height:200%')
  })
})
