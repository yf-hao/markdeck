import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { z } from 'zod'
import {
  reusableComponentIdSchema,
  type ReusableComponent,
} from './reusableComponent'

const slideIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/)
const shapeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)

export const shapeGraphicTextBindingSchema = z.object({
  shapeId: shapeIdSchema,
  text: z.string().max(500),
}).strict()

export const shapeGraphicInstanceSchema = z.object({
  id: z.string().uuid(),
  componentId: reusableComponentIdSchema,
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(1).max(100),
  height: z.number().min(1).max(100),
  zIndex: z.number().int().min(-1000).max(1000).default(0),
  textBindings: z.array(shapeGraphicTextBindingSchema).max(24).default([]),
}).strict().superRefine((instance, context) => {
  if (instance.x + instance.width > 100) {
    context.addIssue({
      code: 'custom',
      path: ['width'],
      message: '形状组件实例不能超出幻灯片右边界。',
    })
  }
  if (instance.y + instance.height > 100) {
    context.addIssue({
      code: 'custom',
      path: ['height'],
      message: '形状组件实例不能超出幻灯片下边界。',
    })
  }
  const shapeIds = new Set<string>()
  for (const [index, binding] of instance.textBindings.entries()) {
    if (shapeIds.has(binding.shapeId)) {
      context.addIssue({
        code: 'custom',
        path: ['textBindings', index, 'shapeId'],
        message: '同一形状不能重复绑定文字。',
      })
    }
    shapeIds.add(binding.shapeId)
  }
})

const shapeGraphicSlideSchema = z.object({
  instances: z.array(shapeGraphicInstanceSchema).max(100).default([]),
}).strict()

export const shapeGraphicDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  slides: z.record(slideIdSchema, shapeGraphicSlideSchema).default({}),
}).strict().superRefine((document, context) => {
  const ids = new Set<string>()
  for (const [slideId, slide] of Object.entries(document.slides)) {
    for (const [index, instance] of slide.instances.entries()) {
      if (ids.has(instance.id)) {
        context.addIssue({
          code: 'custom',
          path: ['slides', slideId, 'instances', index, 'id'],
          message: '形状组件实例 ID 必须在文档中唯一。',
        })
      }
      ids.add(instance.id)
    }
  }
  if (Object.keys(document.slides).length > 500) {
    context.addIssue({
      code: 'custom',
      path: ['slides'],
      message: '形状组件文档不能包含超过 500 张幻灯片。',
    })
  }
})

export type ShapeGraphicTextBinding = z.infer<typeof shapeGraphicTextBindingSchema>
export type ShapeGraphicInstance = z.infer<typeof shapeGraphicInstanceSchema>
export type ShapeGraphicDocument = z.infer<typeof shapeGraphicDocumentSchema>

export function createEmptyShapeGraphicDocument(): ShapeGraphicDocument {
  return { schemaVersion: 1, slides: {} }
}

export function parseShapeGraphicDocument(source: string): ShapeGraphicDocument {
  return shapeGraphicDocumentSchema.parse(parseYaml(source))
}

export function serializeShapeGraphicDocument(document: ShapeGraphicDocument): string {
  return stringifyYaml(shapeGraphicDocumentSchema.parse(document))
}

export function isShapeComponentReferenced(
  document: ShapeGraphicDocument,
  componentId: string,
): boolean {
  return Object.values(document.slides).some((slide) => (
    slide.instances.some((instance) => instance.componentId === componentId)
  ))
}

export function getShapeGraphicIssues(
  document: ShapeGraphicDocument,
  components: readonly ReusableComponent[],
): string[] {
  const issues: string[] = []
  for (const [slideId, slide] of Object.entries(document.slides)) {
    for (const instance of slide.instances) {
      const component = components.find((item) => item.id === instance.componentId)
      if (!component) {
        issues.push(`页面“${slideId}”引用的形状组件“${instance.componentId}”不存在。`)
        continue
      }
      if (component.type !== 'shape') {
        issues.push(`页面“${slideId}”引用的组件“${component.name}”不是形状组合。`)
        continue
      }
      for (const binding of instance.textBindings) {
        const shape = component.shapes.find((item) => item.id === binding.shapeId)
        if (!shape) {
          issues.push(`组件“${component.name}”中找不到文字绑定形状“${binding.shapeId}”。`)
        } else if (shape.type !== 'rectangle') {
          issues.push('只有矩形形状可以绑定文字。')
        }
      }
    }
  }
  return issues
}
