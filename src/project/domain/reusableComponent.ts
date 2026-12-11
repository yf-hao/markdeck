import { z } from 'zod'

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 6 位十六进制颜色。')
const componentBackgroundColorSchema = z.union([hexColorSchema, z.literal('transparent')])
  .default('transparent')
const markerImageDataUrlSchema = z
  .string()
  .max(7_000_000)
  .regex(/^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/)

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
  markerColor: hexColorSchema.default('#2874e8'),
  textColor: hexColorSchema.default('#1a2437'),
  backgroundColor: componentBackgroundColorSchema,
  borderColor: hexColorSchema.default('#ccd4df'),
  borderWidth: z.number().min(0).max(4).default(0),
  fontSize: z.number().min(8).max(96).default(18),
  fontWeight: z.enum(['normal', 'medium', 'bold']).default('normal'),
  indent: z.number().int().min(0).max(96).default(24),
  markerSize: z.number().int().min(1).max(96).default(8),
  markerSpacing: z.number().int().min(0).max(96).default(8),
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
  if (style.markerOverlay !== 'none' && style.marker !== 'custom-image') {
    context.addIssue({
      code: 'custom',
      message: '叠加数字或字母仅适用于自定义图片符号。',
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

export const reusableComponentSchema = z.discriminatedUnion('type', [
  listComponentSchema,
  tableComponentSchema,
])

export type ListItemStyle = z.infer<typeof listItemStyleSchema>
export type TableRowStyle = z.infer<typeof tableRowStyleSchema>
export type ListComponent = z.infer<typeof listComponentSchema>
export type TableComponent = z.infer<typeof tableComponentSchema>
export type ReusableComponent = z.infer<typeof reusableComponentSchema>
export type ReusableComponentType = ReusableComponent['type']

export function createDefaultReusableComponent(
  type: ReusableComponentType,
  id: string,
  name: string,
): ReusableComponent {
  return reusableComponentSchema.parse({ type, id, name })
}

export function updateListComponentItemStyle(
  component: ListComponent,
  update: Partial<ListItemStyle>,
): ListComponent {
  const itemStyle = { ...component.itemStyle, ...update }
  return {
    ...component,
    itemStyle,
    alternateItemStyles: component.alternateItemStyles.map((style) => ({
      ...itemStyle,
      backgroundColor: style.backgroundColor,
    })),
  }
}
