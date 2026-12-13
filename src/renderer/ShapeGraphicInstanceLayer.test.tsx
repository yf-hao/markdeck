import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createDefaultReusableComponent } from '../project/domain/reusableComponent'
import { ShapeGraphicInstanceLayer } from './ShapeGraphicInstanceLayer'

const shape = createDefaultReusableComponent('shape', 'shared-shape', '共享形状')

describe('shape graphic instance layer', () => {
  it('renders shared shape definitions at instance-local bounds with page-owned text', () => {
    if (shape.type !== 'shape') throw new Error('Expected shape component')
    const shapeWithLegacyStroke = {
      ...shape,
      textColor: '#ff5500',
      shapes: shape.shapes.map((item) => (
        item.type === 'rectangle'
          ? { ...item, strokeColor: '#ff5500', strokeWidth: 10 }
          : item
      )),
    }
    const markup = renderToStaticMarkup(
      <ShapeGraphicInstanceLayer
        slideId="stable-slide-id"
        components={[shapeWithLegacyStroke]}
        instances={[{
          id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
          componentId: shape.id,
          x: 10,
          y: 20,
          width: 40,
          height: 30,
          zIndex: 0,
          textBindings: [{ shapeId: shape.shapes[0]!.id, text: '独立文字' }],
        }]}
        textColor="#ffffff"
        fontFamily="sans-serif"
      />,
    )
    expect(markup).toContain('data-slide-id="stable-slide-id"')
    expect(markup).toContain('left:10%;top:20%;width:40%;height:30%')
    expect(markup).toContain('left:0%;top:0%;width:50%;height:50%')
    expect(markup).toContain('独立文字')
    expect(markup).toContain('color:#ff5500')
    const renderedRectangle = markup.match(/<rect[^>]*>/)?.[0]
    expect(renderedRectangle).toBeDefined()
    expect(renderedRectangle).not.toContain('stroke=')
  })

  it('keeps page text anchored to its rectangle when shared geometry moves', () => {
    if (shape.type !== 'shape') throw new Error('Expected shape component')
    const movedShape = {
      ...shape,
      shapes: shape.shapes.map((item) => (
        item.type === 'rectangle' ? { ...item, x: 100, y: 100 } : item
      )),
    }
    const markup = renderToStaticMarkup(
      <ShapeGraphicInstanceLayer
        slideId="stable-slide-id"
        components={[movedShape]}
        instances={[{
          id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
          componentId: movedShape.id,
          x: 10,
          y: 20,
          width: 40,
          height: 30,
          zIndex: 0,
          textBindings: [{ shapeId: shape.shapes[0]!.id, text: '随形状移动' }],
        }]}
        textColor="#ffffff"
        fontFamily="sans-serif"
      />,
    )

    expect(markup).toContain('left:100%;top:100%;width:50%;height:50%')
    expect(markup).toContain('viewBox="0 0 200 200"')
    expect(markup).toContain('随形状移动')
  })

  it('skips missing or non-shape definitions instead of rendering invalid instances', () => {
    const listComponent = createDefaultReusableComponent('list', 'not-a-shape', '列表')
    const markup = renderToStaticMarkup(
      <ShapeGraphicInstanceLayer
        slideId="stable-slide-id"
        components={[listComponent]}
        instances={[{
          id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
          componentId: listComponent.id,
          x: 10,
          y: 20,
          width: 40,
          height: 30,
          zIndex: 0,
          textBindings: [],
        }]}
        textColor="#ffffff"
        fontFamily="sans-serif"
      />,
    )
    expect(markup).not.toContain('aria-label="形状组件')
  })
})
