import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../../project/domain/reusableComponent'
import { renderShapeComponent, renderShapeComponentDecoration } from './shapeComponentRenderer'

describe('shape component renderer', () => {
  it('renders grouped rectangles and lines as a scoped SVG background', () => {
    const component = createDefaultReusableComponent('shape', 'shape-group', '形状组合')
    if (component.type !== 'shape') throw new Error('Expected a shape component.')
    component.layout = { ...component.layout, offsetX: 4, paddingEm: 1 }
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

    const styles = renderShapeComponent(component, '.shape-instance')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]

    expect(styles).toContain('.shape-instance{position:relative')
    expect(styles).toContain('left:4%;')
    expect(image).toBeDefined()
    const svg = decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))
    expect(svg).toContain('<rect')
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
    expect(styles).toContain('left:-100%;top:-100%;width:300%;height:300%')
    expect(image).toBeDefined()
    expect(decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))).toContain('<rect')
  })

  it('keeps the original artboard scale when shapes extend beyond it', () => {
    const component = createDefaultReusableComponent('shape', 'overflow-group', '溢出形状')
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

    const styles = renderShapeComponent(component, '.overflow-group')
    const image = styles.match(/background-image:url\("(data:image\/svg\+xml,[^"]+)"\)/)?.[1]
    const svg = decodeURIComponent((image ?? '').replace('data:image/svg+xml,', ''))

    expect(svg).toContain('viewBox="-100 -100 300 300"')
    expect(svg).toContain('<rect x="120" y="-20"')
    expect(styles).toContain('left:-100%;top:-100%;width:300%;height:300%')
  })
})
