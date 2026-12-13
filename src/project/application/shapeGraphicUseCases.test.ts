import { describe, expect, it } from 'vitest'
import {
  createDefaultReusableComponent,
  shapeElementSchema,
  type ShapeComponent,
} from '../domain/reusableComponent'
import { createEmptyShapeGraphicDocument } from '../domain/shapeGraphic'
import {
  createShapeGraphicInstance,
  removeShapeGraphicInstance,
  updateShapeGraphicInstance,
} from './shapeGraphicUseCases'

function shapeComponent(): ShapeComponent {
  const component = createDefaultReusableComponent('shape', 'shape-group', '形状组合')
  if (component.type !== 'shape') throw new Error('Expected shape component')
  return component
}

describe('shape graphic use cases', () => {
  it('creates a page-owned reference to a shared shape definition', () => {
    const document = createShapeGraphicInstance(
      createEmptyShapeGraphicDocument(),
      'stable-slide-id',
      shapeComponent(),
      () => 'eb77668e-8e95-47fb-a688-f5916f91a82b',
    )

    expect(document.slides['stable-slide-id']?.instances).toEqual([{
      id: 'eb77668e-8e95-47fb-a688-f5916f91a82b',
      componentId: 'shape-group',
      x: 30,
      y: 30,
      width: 40,
      height: 40,
      zIndex: 0,
      textBindings: [],
    }])
  })

  it('validates text anchors and removes instances without touching shared definitions', () => {
    const component = shapeComponent()
    const document = createShapeGraphicInstance(
      createEmptyShapeGraphicDocument(),
      'stable-slide-id',
      component,
      () => 'eb77668e-8e95-47fb-a688-f5916f91a82b',
    )
    const instance = document.slides['stable-slide-id']?.instances[0]
    if (!instance) throw new Error('Expected created instance')
    const withText = updateShapeGraphicInstance(document, 'stable-slide-id', {
      ...instance,
      textBindings: [{ shapeId: component.shapes[0]!.id, text: '独立页面文字' }],
    }, [component])
    expect(withText.slides['stable-slide-id']?.instances[0]?.textBindings).toEqual([
      { shapeId: component.shapes[0]!.id, text: '独立页面文字' },
    ])
    expect(removeShapeGraphicInstance(withText, 'stable-slide-id', instance.id).slides).toEqual({})
  })

  it('rejects binding text to a missing shape or a line', () => {
    const component = shapeComponent()
    const document = createShapeGraphicInstance(
      createEmptyShapeGraphicDocument(),
      'stable-slide-id',
      component,
      () => 'eb77668e-8e95-47fb-a688-f5916f91a82b',
    )
    const instance = document.slides['stable-slide-id']?.instances[0]
    if (!instance) throw new Error('Expected created instance')
    expect(() => updateShapeGraphicInstance(document, 'stable-slide-id', {
      ...instance,
      textBindings: [{ shapeId: 'missing-shape', text: 'invalid' }],
    }, [component])).toThrow('不存在')
    expect(() => updateShapeGraphicInstance(document, 'stable-slide-id', {
      ...instance,
      textBindings: [{ shapeId: 'line-shape', text: 'invalid' }],
    }, [{
      ...component,
      shapes: [shapeElementSchema.parse({ id: 'line-shape', type: 'line' })],
    }])).toThrow('只有矩形')
  })
})
