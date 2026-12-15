import { z } from 'zod'

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 6 位十六进制颜色。')
const componentBackgroundColorSchema = z.union([hexColorSchema, z.literal('transparent')])
  .default('transparent')
const markerImageDataUrlSchema = z
  .string()
  .max(7_000_000)
  .regex(/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/)

export const shapeComponentCoordinateMin = 0
export const shapeComponentCoordinateMax = 100
export const shapeComponentRenderMax = shapeComponentCoordinateMax * 2
export const shapeComponentMaxShapes = 24

export const reusableComponentIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,80}$/, '组件 ID 格式无效。')

export const reusableComponentNameSchema = z
  .string()
  .trim()
  .min(1, '组件名称不能为空。')
  .max(64, '组件名称不能超过 64 个字符。')

export const listItemStyleSchema = z.object({
  marker: z.enum(['disc', 'circle', 'square', 'decimal', 'lower-alpha', 'custom-image']).default('disc'),
  markerImageDataUrl: markerImageDataUrlSchema.optional(),
  markerOverlay: z.enum(['none', 'decimal', 'lower-alpha']).default('none'),
  markerOverlaySize: z.number().int().min(1).max(100).default(60),
  markerOverlayColor: hexColorSchema.optional(),
  markerOverlayOpacity: z.number().int().min(0).max(100).default(100),
  markerColor: hexColorSchema.default('#2874e8'),
  markerOpacity: z.number().int().min(0).max(100).default(100),
  textColor: hexColorSchema.default('#1a2437'),
  backgroundColor: componentBackgroundColorSchema,
  borderColor: hexColorSchema.default('#ccd4df'),
  borderWidth: z.number().min(0).max(4).default(0),
  fontSize: z.number().min(8).max(96).default(18),
  fontWeight: z.enum(['normal', 'medium', 'bold']).default('normal'),
  indent: z.number().int().min(0).default(24),
  markerSize: z.number().int().min(1).max(96).default(8),
  markerSpacing: z.number().int().min(0).default(8),
  markerOffsetX: z.number().int().min(-24).max(24).default(0),
  markerOffsetY: z.number().int().min(-24).max(24).default(0),
  itemSpacing: z.number().int().min(0).max(96).default(12),
}).superRefine((style, context) => {
  if (style.marker === 'custom-image' && !style.markerImageDataUrl) {
    context.addIssue({
      code: 'custom',
      message: '自定义项目符号必须包含有效的图片数据。',
      path: ['markerImageDataUrl'],
    })
  }
  const supportsMarkerOverlay = style.marker === 'custom-image'
    || style.marker === 'disc'
    || style.marker === 'circle'
    || style.marker === 'square'
  if (style.markerOverlay !== 'none' && !supportsMarkerOverlay) {
    context.addIssue({
      code: 'custom',
      message: '叠加数字或字母仅适用于图形符号。',
      path: ['markerOverlay'],
    })
  }
})

export const tableRowStyleSchema = z.object({
  backgroundColor: componentBackgroundColorSchema,
  textColor: hexColorSchema.default('#1a2437'),
  borderColor: hexColorSchema.default('#ccd4df'),
  fontSize: z.number().min(8).max(96).default(16),
  fontWeight: z.enum(['normal', 'medium', 'bold']).default('normal'),
  paddingX: z.number().int().min(0).max(48).default(10),
  paddingY: z.number().int().min(0).max(32).default(8),
})

const componentBaseSchema = {
  schemaVersion: z.literal(1).default(1),
  id: reusableComponentIdSchema,
  name: reusableComponentNameSchema,
}

const listComponentSchema = z.object({
  ...componentBaseSchema,
  type: z.literal('list'),
  itemStyle: listItemStyleSchema.prefault({}),
  alternateItemStyles: z.array(listItemStyleSchema).max(1).default([]),
})

const tableComponentSchema = z.object({
  ...componentBaseSchema,
  type: z.literal('table'),
  headerStyle: tableRowStyleSchema.prefault({ fontWeight: 'bold' }),
  bodyRowStyles: z.union([
    z.tuple([tableRowStyleSchema]),
    z.tuple([tableRowStyleSchema, tableRowStyleSchema]),
  ]).prefault([{}]),
})

const shapeLayoutSchema = z.object({
  offsetX: z.number().min(-100).max(100).default(0),
  offsetY: z.number().min(-100).max(100).default(0),
  widthPercent: z.number().min(10).max(200).default(100),
  minHeightPercent: z.number().min(0).max(100).default(0),
  paddingEm: z.number().min(0).max(4).default(0.5),
}).strict()

const shapeElementBaseSchema = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
  opacity: z.number().int().min(0).max(100).default(100),
}

const shapeRectangleSchema = z.object({
  ...shapeElementBaseSchema,
  type: z.literal('rectangle'),
  x: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(0),
  y: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(0),
  width: z.number().min(1).max(shapeComponentCoordinateMax - shapeComponentCoordinateMin).default(50),
  height: z.number().min(1).max(shapeComponentCoordinateMax - shapeComponentCoordinateMin).default(50),
  fillColor: hexColorSchema.default('#2563c9'),
  fillOpacity: z.number().int().min(0).max(100).default(16),
  strokeColor: hexColorSchema.default('#2563c9'),
  strokeOpacity: z.number().int().min(0).max(100).default(100),
  strokeWidth: z.number().min(0).max(10).default(0),
  radius: z.number().min(0).max(50).default(2),
}).strict().superRefine((rectangle, context) => {
  if (rectangle.x + rectangle.width > shapeComponentRenderMax) {
    context.addIssue({
      code: 'custom',
      path: ['width'],
      message: '矩形不能超出形状组合的最大范围。',
    })
  }
  if (rectangle.y + rectangle.height > shapeComponentRenderMax) {
    context.addIssue({
      code: 'custom',
      path: ['height'],
      message: '矩形不能超出形状组合的最大范围。',
    })
  }
})

const shapeLineSchema = z.object({
  ...shapeElementBaseSchema,
  type: z.literal('line'),
  x1: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(0),
  y1: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(0),
  x2: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(100),
  y2: z.number().min(shapeComponentCoordinateMin).max(shapeComponentCoordinateMax).default(100),
  strokeColor: hexColorSchema.default('#2563c9'),
  strokeWidth: z.number().min(0).max(10).default(2),
}).strict()

export const shapeElementSchema = z.discriminatedUnion('type', [
  shapeRectangleSchema,
  shapeLineSchema,
])

const shapeComponentSchema = z.object({
  ...componentBaseSchema,
  type: z.literal('shape'),
  textColor: hexColorSchema.optional(),
  textShapeId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).nullable().optional(),
  layout: shapeLayoutSchema.prefault({}),
  shapes: z.array(shapeElementSchema).min(1).max(shapeComponentMaxShapes).prefault([{
    id: 'shape-1',
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 50,
    height: 50,
  }]).superRefine((shapes, context) => {
    const ids = new Set<string>()
    for (const [index, shape] of shapes.entries()) {
      if (ids.has(shape.id)) {
        context.addIssue({
          code: 'custom',
          message: '形状 ID 不能重复。',
          path: [index, 'id'],
        })
      }
      ids.add(shape.id)
    }
  }),
}).superRefine((component, context) => {
  if (component.textShapeId === undefined || component.textShapeId === null) return
  const textShape = component.shapes.find((shape) => shape.id === component.textShapeId)
  if (!textShape || textShape.type !== 'rectangle') {
    context.addIssue({
      code: 'custom',
      message: '组件文字只能关联到形状组合中的矩形。',
      path: ['textShapeId'],
    })
  }
})

export const reusableComponentSchema = z.discriminatedUnion('type', [
  listComponentSchema,
  tableComponentSchema,
  shapeComponentSchema,
])

export type ListItemStyle = z.infer<typeof listItemStyleSchema>
export type TableRowStyle = z.infer<typeof tableRowStyleSchema>
export type ShapeElement = z.infer<typeof shapeElementSchema>
export type ShapeRectangle = z.infer<typeof shapeRectangleSchema>
export type ShapeLine = z.infer<typeof shapeLineSchema>
export type ShapeComponent = z.infer<typeof shapeComponentSchema>
export type ListComponent = z.infer<typeof listComponentSchema>
export type TableComponent = z.infer<typeof tableComponentSchema>
export type ReusableComponent = z.infer<typeof reusableComponentSchema>
export type ReusableComponentType = ReusableComponent['type']

export function getDefaultListMarkerOverlayColor(
  marker: ListItemStyle['marker'],
  markerColor: string,
): string {
  return marker === 'disc' || marker === 'square' ? '#ffffff' : markerColor
}

export function getShapeComponentTextShapeId(component: ShapeComponent): string | null {
  if (component.textShapeId !== undefined) return component.textShapeId
  return component.shapes.find((shape) => shape.type === 'rectangle')?.id ?? null
}

export function createDefaultShapeElement(
  type: ShapeElement['type'],
  id: string,
): ShapeElement {
  return shapeElementSchema.parse(type === 'rectangle'
    ? { id, type, x: 0, y: 0, width: 50, height: 50 }
    : { id, type, x1: 25, y1: 50, x2: 75, y2: 50 })
}

export interface ShapeComponentBounds {
  x: number
  y: number
  width: number
  height: number
}

export function getShapeComponentBounds(shapes: readonly ShapeElement[]): ShapeComponentBounds {
  let minX = shapeComponentCoordinateMin
  let minY = shapeComponentCoordinateMin
  let maxX = shapeComponentCoordinateMax
  let maxY = shapeComponentCoordinateMax
  for (const shape of shapes) {
    if (shape.type === 'rectangle') {
      minX = Math.min(minX, shape.x)
      minY = Math.min(minY, shape.y)
      maxX = Math.max(maxX, shape.x + shape.width)
      maxY = Math.max(maxY, shape.y + shape.height)
    } else {
      minX = Math.min(minX, shape.x1, shape.x2)
      minY = Math.min(minY, shape.y1, shape.y2)
      maxX = Math.max(maxX, shape.x1, shape.x2)
      maxY = Math.max(maxY, shape.y1, shape.y2)
    }
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

export function shapeComponentHasOverflow(component: ShapeComponent): boolean {
  const bounds = getShapeComponentBounds(component.shapes)
  return bounds.x < shapeComponentCoordinateMin
    || bounds.y < shapeComponentCoordinateMin
    || bounds.x + bounds.width > shapeComponentCoordinateMax
    || bounds.y + bounds.height > shapeComponentCoordinateMax
}

export function createDefaultReusableComponent(
  type: ReusableComponentType,
  id: string,
  name: string,
): ReusableComponent {
  return reusableComponentSchema.parse(type === 'shape'
    ? {
      type,
      id,
      name,
      textShapeId: 'shape-1',
      shapes: [createDefaultShapeElement('rectangle', 'shape-1')],
    }
    : { type, id, name })
}

export function updateListComponentItemStyle(
  component: ListComponent,
  update: Partial<ListItemStyle>,
): ListComponent {
  const spacingDelta = update.markerSpacing === undefined
    ? 0
    : update.markerSpacing - component.itemStyle.markerSpacing
  const itemStyle = {
    ...component.itemStyle,
    ...update,
    indent: update.indent ?? Math.max(0, component.itemStyle.indent + spacingDelta),
  }
  return {
    ...component,
    itemStyle,
    alternateItemStyles: component.alternateItemStyles.map((style) => ({
      ...itemStyle,
      backgroundColor: style.backgroundColor,
    })),
  }
}
