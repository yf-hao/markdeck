import type { ShapeComponent, ReusableComponent } from '../domain/reusableComponent'
import {
  shapeGraphicDocumentSchema,
  shapeGraphicInstanceSchema,
  type ShapeGraphicDocument,
  type ShapeGraphicInstance,
} from '../domain/shapeGraphic'

function assertTextBindingsReferenceRectangles(
  instance: ShapeGraphicInstance,
  components: readonly ReusableComponent[],
): void {
  const component = components.find((item) => item.id === instance.componentId)
  if (!component) throw new Error(`找不到形状组件“${instance.componentId}”。`)
  if (component.type !== 'shape') throw new Error('页面图形实例必须引用形状组合。')

  for (const binding of instance.textBindings) {
    const shape = component.shapes.find((item) => item.id === binding.shapeId)
    if (!shape) throw new Error(`文字绑定的形状“${binding.shapeId}”不存在。`)
    if (shape.type !== 'rectangle') throw new Error('只有矩形形状可以绑定文字。')
  }
}

export function createShapeGraphicInstance(
  document: ShapeGraphicDocument,
  slideId: string,
  component: ShapeComponent,
  createId: () => string = () => crypto.randomUUID(),
): ShapeGraphicDocument {
  const slide = document.slides[slideId] ?? { instances: [] }
  const instance = shapeGraphicInstanceSchema.parse({
    id: createId(),
    componentId: component.id,
    x: Math.min(60, 30 + (slide.instances.length % 7) * 4),
    y: Math.min(60, 30 + (slide.instances.length % 7) * 4),
    width: 40,
    height: 40,
    zIndex: slide.instances.length,
    textBindings: [],
  })
  return shapeGraphicDocumentSchema.parse({
    ...document,
    slides: {
      ...document.slides,
      [slideId]: { instances: [...slide.instances, instance] },
    },
  })
}

export function updateShapeGraphicInstance(
  document: ShapeGraphicDocument,
  slideId: string,
  updated: ShapeGraphicInstance,
  components: readonly ReusableComponent[],
): ShapeGraphicDocument {
  assertTextBindingsReferenceRectangles(updated, components)
  const slide = document.slides[slideId]
  if (!slide?.instances.some((instance) => instance.id === updated.id)) {
    throw new Error('要更新的页面图形实例不存在。')
  }
  return shapeGraphicDocumentSchema.parse({
    ...document,
    slides: {
      ...document.slides,
      [slideId]: {
        instances: slide.instances.map((instance) => (
          instance.id === updated.id ? updated : instance
        )),
      },
    },
  })
}

export function removeShapeGraphicInstance(
  document: ShapeGraphicDocument,
  slideId: string,
  instanceId: string,
): ShapeGraphicDocument {
  const slide = document.slides[slideId]
  if (!slide?.instances.some((instance) => instance.id === instanceId)) {
    throw new Error('要删除的页面图形实例不存在。')
  }
  const instances = slide.instances.filter((instance) => instance.id !== instanceId)
  const slides = { ...document.slides }
  if (instances.length === 0) delete slides[slideId]
  else slides[slideId] = { instances }
  return shapeGraphicDocumentSchema.parse({ ...document, slides })
}
