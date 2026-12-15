import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { z } from 'zod'

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色必须是 6 位十六进制颜色。')
const fontFamilySchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\w\s,"'-]+$/, '字体名称包含不支持的字符。')
const assetPathSchema = z
  .string()
  .regex(/^assets\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/i, '图片必须是 assets 目录中的 PNG、JPEG 或 WebP 文件。')

export const themeBindingValues = [
  'literal',
  'presentation.title',
  'presentation.subtitle',
  'presentation.author',
  'presentation.department',
  'slide.heading1',
  'slide.heading2',
  'slide.heading3',
  'slide.body',
  'toc.items',
] as const

const legacyThemeBindingValues = ['slide.title'] as const

export const backgroundFitValues = ['cover', 'contain', 'horizontal', 'vertical', 'stretch', 'original', 'custom'] as const
export const lineDirectionValues = ['horizontal', 'vertical', 'falling', 'rising'] as const

const shapeElementSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().min(1).max(64),
  locked: z.boolean().default(false),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(1).max(100),
  height: z.number().min(1).max(100),
  type: z.literal('shape').default('shape'),
  binding: z.enum([...themeBindingValues, ...legacyThemeBindingValues]),
  text: z.string().max(500).default(''),
  backgroundColor: hexColorSchema.default('#000000'),
  backgroundOpacity: z.number().min(0).max(100).optional(),
  borderColor: hexColorSchema.default('#ffffff'),
  borderOpacity: z.number().min(0).max(100).optional(),
  backgroundImage: assetPathSchema.optional(),
  backgroundFit: z.enum(backgroundFitValues).optional(),
  backgroundPositionX: z.number().min(0).max(100).optional(),
  backgroundPositionY: z.number().min(0).max(100).optional(),
  backgroundScale: z.number().min(10).max(500).optional(),
  color: hexColorSchema.default('#ffffff'),
  colorOpacity: z.number().min(0).max(100).optional(),
  fontSize: z.number().min(8).max(96).nullable().default(32),
  fontFamily: fontFamilySchema.optional(),
  align: z.enum(['left', 'center', 'right', 'justify']).default('left'),
  fontWeight: z.enum(['normal', 'medium', 'bold']).default('normal'),
  componentIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)).max(20).default([]),
  decorationComponentIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)).max(20).default([]),
  zIndex: z.number().int().default(0),
}).superRefine((element, context) => {
  if (element.x + element.width > 100) {
    context.addIssue({ code: 'custom', path: ['width'], message: '矩形不能超出画布右边界。' })
  }
  if (element.y + element.height > 100) {
    context.addIssue({ code: 'custom', path: ['height'], message: '矩形不能超出画布下边界。' })
  }
  if (element.componentIds.length > 0 && element.binding !== 'slide.body') {
    context.addIssue({
      code: 'custom',
      path: ['componentIds'],
      message: '可复用组件只能应用于正文内容区域。',
    })
  }
  if (new Set(element.componentIds).size !== element.componentIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['componentIds'],
      message: '同一正文区域不能重复引用组件。',
    })
  }
  if (element.decorationComponentIds.length > 0 && element.binding !== 'literal') {
    context.addIssue({
      code: 'custom',
      path: ['decorationComponentIds'],
      message: '外部装饰组件只能添加到独立形状上。',
    })
  }
  if (new Set(element.decorationComponentIds).size !== element.decorationComponentIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['decorationComponentIds'],
      message: '同一形状不能重复引用外部装饰组件。',
    })
  }
  if (element.fontSize === null && element.binding !== 'slide.body') {
    context.addIssue({
      code: 'custom',
      path: ['fontSize'],
      message: '只有正文区域可以留空字号。',
    })
  }
})

const lineElementSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().min(1).max(64),
  locked: z.boolean().default(false),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(0).max(100),
  height: z.number().min(0).max(100),
  type: z.literal('line'),
  lineDirection: z.enum(lineDirectionValues).default('horizontal'),
  lineReversed: z.boolean().default(false),
  borderColor: hexColorSchema.default('#000000'),
  borderOpacity: z.number().min(0).max(100).optional(),
  borderWidth: z.number().min(0.1).max(10).default(1).optional(),
  zIndex: z.number().int().default(0),
}).superRefine((element, context) => {
  if (element.width === 0 && element.height === 0) {
    context.addIssue({ code: 'custom', path: ['width'], message: '线段长度必须大于 0。' })
  }
  if (element.x + element.width > 100) {
    context.addIssue({ code: 'custom', path: ['width'], message: '线段不能超出画布右边界。' })
  }
  if (element.y + element.height > 100) {
    context.addIssue({ code: 'custom', path: ['height'], message: '线段不能超出画布下边界。' })
  }
})

const chapterProgressElementSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().min(1).max(64),
  locked: z.boolean().default(false),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(1).max(100),
  height: z.number().min(0.1).max(100),
  type: z.literal('chapterProgress'),
  completedColor: hexColorSchema.default('#b81d2e'),
  completedOpacity: z.number().min(0).max(100).default(100),
  remainingColor: hexColorSchema.default('#a0a0a0'),
  remainingOpacity: z.number().min(0).max(100).default(100),
  showSeparators: z.boolean().default(true),
  separatorColor: hexColorSchema.default('#ffffff'),
  separatorOpacity: z.number().min(0).max(100).default(100),
  separatorWidth: z.number().min(0).max(24).default(4),
  zIndex: z.number().int().default(0),
}).superRefine((element, context) => {
  if (element.x + element.width > 100) {
    context.addIssue({ code: 'custom', path: ['width'], message: '章节进度条不能超出画布右边界。' })
  }
  if (element.y + element.height > 100) {
    context.addIssue({ code: 'custom', path: ['height'], message: '章节进度条不能超出画布下边界。' })
  }
})

export const themeElementSchema = z.discriminatedUnion('type', [
  shapeElementSchema,
  lineElementSchema,
  chapterProgressElementSchema,
])
export type LineDirection = (typeof lineDirectionValues)[number]

export const themeLayoutSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().min(1).max(64),
  pageType: z.enum(['cover', 'toc', 'title', 'content', 'custom']),
  elements: z.array(themeElementSchema).max(50),
})

const defaultLayouts = {
  cover: {
    id: 'cover',
    name: '封面 1',
    pageType: 'cover' as const,
    elements: [
      {
        id: 'cover-band',
        name: '封面背景',
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        binding: 'literal' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#ffffff',
        fontSize: 32,
        align: 'left' as const,
        fontWeight: 'normal' as const,
      },
      {
        id: 'cover-label',
        name: '封面提示',
        x: 6,
        y: 8,
        width: 88,
        height: 7,
        binding: 'literal' as const,
        text: '教学演示',
        backgroundColor: '#ffffff',
        borderColor: '#b81d2e',
        color: '#1a2437',
        fontSize: 16,
        align: 'center' as const,
        fontWeight: 'medium' as const,
      },
      {
        id: 'course-title',
        name: '课程标题',
        x: 5,
        y: 28,
        width: 90,
        height: 22,
        binding: 'presentation.title' as const,
        text: '',
        backgroundColor: '#b81d2e',
        borderColor: '#b81d2e',
        color: '#ffffff',
        fontSize: 44,
        align: 'center' as const,
        fontWeight: 'bold' as const,
      },
      {
        id: 'chapter-subtitle',
        name: '章节副标题',
        x: 22,
        y: 55,
        width: 56,
        height: 11,
        binding: 'presentation.subtitle' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#b81d2e',
        color: '#1a2437',
        fontSize: 24,
        align: 'center' as const,
        fontWeight: 'bold' as const,
      },
      {
        id: 'course-author',
        name: '教师与院系',
        x: 28,
        y: 82,
        width: 44,
        height: 8,
        binding: 'presentation.author' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#b81d2e',
        color: '#1a2437',
        fontSize: 18,
        align: 'center' as const,
        fontWeight: 'normal' as const,
      },
      {
        id: 'course-department',
        name: '院系',
        x: 28,
        y: 91,
        width: 44,
        height: 6,
        binding: 'presentation.department' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#b81d2e',
        color: '#667085',
        fontSize: 14,
        align: 'center' as const,
        fontWeight: 'normal' as const,
      },
    ],
  },
  toc: {
    id: 'toc',
    name: '目录 1',
    pageType: 'toc' as const,
    elements: [
      {
        id: 'toc-title',
        name: '目录标题',
        x: 6,
        y: 6,
        width: 88,
        height: 14,
        binding: 'literal' as const,
        text: '目录',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#1a2437',
        fontSize: 36,
        align: 'left' as const,
        fontWeight: 'bold' as const,
      },
      {
        id: 'toc-items',
        name: '目录内容',
        x: 8,
        y: 24,
        width: 84,
        height: 68,
        binding: 'toc.items' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#1a2437',
        fontSize: 22,
        align: 'left' as const,
        fontWeight: 'normal' as const,
      },
    ],
  },
  title: {
    id: 'title',
    name: '标题页 1',
    pageType: 'title' as const,
    elements: [
      {
        id: 'title-heading',
        name: '页面标题',
        x: 8,
        y: 36,
        width: 84,
        height: 22,
        binding: 'slide.heading1' as const,
        text: '',
        backgroundColor: '#a70d13',
        borderColor: '#a70d13',
        color: '#ffffff',
        fontSize: 42,
        align: 'left' as const,
        fontWeight: 'bold' as const,
      },
    ],
  },
  content: {
    id: 'content',
    name: '正文 1',
    pageType: 'content' as const,
    elements: [
      {
        id: 'content-heading1',
        name: '一级标题',
        x: 6,
        y: 2,
        width: 88,
        height: 7,
        binding: 'slide.heading1' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#667085',
        fontSize: 16,
        align: 'left' as const,
        fontWeight: 'medium' as const,
      },
      {
        id: 'content-heading2',
        name: '二级标题',
        x: 6,
        y: 10,
        width: 88,
        height: 13,
        binding: 'slide.heading2' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#1a2437',
        fontSize: 30,
        align: 'left' as const,
        fontWeight: 'bold' as const,
      },
      {
        id: 'content-heading3',
        name: '三级标题',
        x: 7,
        y: 24,
        width: 86,
        height: 9,
        binding: 'slide.heading3' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#1a2437',
        fontSize: 20,
        align: 'left' as const,
        fontWeight: 'medium' as const,
      },
      {
        id: 'content-body',
        name: '正文内容',
        x: 7,
        y: 35,
        width: 86,
        height: 58,
        binding: 'slide.body' as const,
        text: '',
        backgroundColor: '#ffffff',
        borderColor: '#ffffff',
        color: '#1a2437',
        fontSize: 21,
        align: 'left' as const,
        fontWeight: 'normal' as const,
      },
    ],
  },
} satisfies Record<string, z.input<typeof themeLayoutSchema>>

const defaultLayoutDefaults = {
  cover: 'cover',
  toc: 'toc',
  title: 'title',
  content: 'content',
}

const defaultThemeInput = {
  schemaVersion: 1 as const,
  name: 'classroom',
  colors: {
    background: '#ffffff',
    foreground: '#1a2437',
    accent: '#2563c9',
    surface: '#f4f7fb',
    muted: '#667085',
    border: '#ccd4df',
    codeBackground: '#f3f5f8',
  },
  colorOpacities: {
    background: 100,
    foreground: 100,
    accent: 100,
    surface: 100,
    muted: 100,
    border: 100,
    codeBackground: 100,
  },
  typography: {
    headingFont: 'Inter, "Noto Sans SC", system-ui, sans-serif',
    bodyFont: 'Inter, "Noto Sans SC", system-ui, sans-serif',
    codeFontSize: 28,
    codeLineHeight: 1.5,
  },
  pageTransition: {
    effect: 'none' as const,
    durationMs: 400,
  },
  layouts: defaultLayouts,
  layoutDefaults: defaultLayoutDefaults,
}

export const themeSchema = z.object({
  schemaVersion: z.literal(1),
  name: z.string().trim().min(1).max(64).default(defaultThemeInput.name),
  colors: z.object({
    background: hexColorSchema.default(defaultThemeInput.colors.background),
    foreground: hexColorSchema.default(defaultThemeInput.colors.foreground),
    accent: hexColorSchema.default(defaultThemeInput.colors.accent),
    surface: hexColorSchema.default(defaultThemeInput.colors.surface),
    muted: hexColorSchema.default(defaultThemeInput.colors.muted),
    border: hexColorSchema.default(defaultThemeInput.colors.border),
    codeBackground: hexColorSchema.default(defaultThemeInput.colors.codeBackground),
  }).default(defaultThemeInput.colors),
  colorOpacities: z.object({
    background: z.number().min(0).max(100).default(100),
    foreground: z.number().min(0).max(100).default(100),
    accent: z.number().min(0).max(100).default(100),
    surface: z.number().min(0).max(100).default(100),
    muted: z.number().min(0).max(100).default(100),
    border: z.number().min(0).max(100).default(100),
    codeBackground: z.number().min(0).max(100).default(100),
  }).default(defaultThemeInput.colorOpacities),
  typography: z.object({
    headingFont: fontFamilySchema.default(defaultThemeInput.typography.headingFont),
    bodyFont: fontFamilySchema.default(defaultThemeInput.typography.bodyFont),
    codeFontSize: z.number().min(8).max(48).default(defaultThemeInput.typography.codeFontSize),
    codeLineHeight: z.number().min(1).max(3).default(defaultThemeInput.typography.codeLineHeight),
  }).default(defaultThemeInput.typography),
  pageTransition: z.object({
    effect: z.enum(['none', 'fade', 'slide', 'zoom']).default(defaultThemeInput.pageTransition.effect),
    durationMs: z.number().min(100).max(1500).default(defaultThemeInput.pageTransition.durationMs),
  }).default(defaultThemeInput.pageTransition),
  layouts: z.record(z.string(), themeLayoutSchema).prefault(defaultThemeInput.layouts),
  layoutDefaults: z.object({
    cover: z.string().default(defaultLayoutDefaults.cover),
    toc: z.string().default(defaultLayoutDefaults.toc),
    title: z.string().default(defaultLayoutDefaults.title),
    content: z.string().default(defaultLayoutDefaults.content),
  }).default(defaultLayoutDefaults),
}).superRefine((theme, context) => {
  for (const [layoutKey, layout] of Object.entries(theme.layouts)) {
    if (layoutKey !== layout.id) {
      context.addIssue({
        code: 'custom',
        path: ['layouts', layoutKey, 'id'],
        message: '布局 ID 必须与主题中的布局键一致。',
      })
    }
    const elementIds = new Set<string>()
    for (const [index, element] of layout.elements.entries()) {
      if (elementIds.has(element.id)) {
        context.addIssue({
          code: 'custom',
          path: ['layouts', layoutKey, 'elements', index, 'id'],
          message: '同一布局中的组件 ID 不能重复。',
        })
      }
      elementIds.add(element.id)
    }
  }
  for (const [pageType, layoutId] of Object.entries(theme.layoutDefaults)) {
    if (theme.layouts[layoutId]?.pageType !== pageType) {
      context.addIssue({
        code: 'custom',
        path: ['layoutDefaults', pageType],
        message: `默认布局“${layoutId}”必须是 ${pageType} 类型。`,
      })
    }
  }
})

export const defaultTheme = themeSchema.parse(defaultThemeInput)

export type PresentationTheme = z.infer<typeof themeSchema>
export type ThemeElement = z.infer<typeof themeElementSchema>
export type ThemeLayout = z.infer<typeof themeLayoutSchema>

function normalizeLegacyThemeBindings(theme: PresentationTheme): PresentationTheme {
  for (const layout of Object.values(theme.layouts)) {
    layout.elements = layout.elements.map((element) => (
      element.type === 'shape' && element.binding === 'slide.title'
        ? { ...element, binding: 'slide.heading1' }
        : element
    ))
  }
  return theme
}

export function copyThemeLayout(
  source: ThemeLayout,
  id: string,
  name: string,
  pageType: ThemeLayout['pageType'] = source.pageType,
): ThemeLayout {
  return {
    ...source,
    id,
    name,
    pageType,
    elements: source.elements.map((element, index) => ({
      ...element,
      id: `${id}-element-${index + 1}`,
      ...(element.type === 'shape' ? {
        componentIds: [...element.componentIds],
        decorationComponentIds: [...element.decorationComponentIds],
      } : {}),
    })),
  }
}

export function parseTheme(source: string): PresentationTheme {
  const parsed: unknown = parseYaml(source)
  return normalizeLegacyThemeBindings(themeSchema.parse(parsed))
}

export function serializeTheme(theme: PresentationTheme): string {
  return stringifyYaml(normalizeLegacyThemeBindings(themeSchema.parse(theme)))
}

export function getThemeStyle(theme: PresentationTheme): Record<string, string> {
  const withOpacity = (color: string, opacity: number) => {
    if (opacity >= 100) return color
    const channels = color.match(/[0-9a-f]{2}/gi)?.map((channel) => Number.parseInt(channel, 16))
    return channels?.length === 3
      ? `rgb(${channels[0]} ${channels[1]} ${channels[2]} / ${opacity}%)`
      : color
  }
  return {
    '--slide-background': withOpacity(theme.colors.background, theme.colorOpacities.background),
    '--slide-foreground': withOpacity(theme.colors.foreground, theme.colorOpacities.foreground),
    '--slide-accent': withOpacity(theme.colors.accent, theme.colorOpacities.accent),
    '--slide-surface': withOpacity(theme.colors.surface, theme.colorOpacities.surface),
    '--slide-muted': withOpacity(theme.colors.muted, theme.colorOpacities.muted),
    '--slide-border': withOpacity(theme.colors.border, theme.colorOpacities.border),
    '--slide-code-background': withOpacity(theme.colors.codeBackground, theme.colorOpacities.codeBackground),
    '--slide-heading-font': theme.typography.headingFont,
    '--slide-body-font': theme.typography.bodyFont,
    '--slide-code-font-size': `${Number((theme.typography.codeFontSize / 1280 * 100).toFixed(6))}cqw`,
    '--slide-code-line-height': String(theme.typography.codeLineHeight ?? 1.5),
  }
}

export function getThemeCss(theme: PresentationTheme): string {
  const declarations = Object.entries(getThemeStyle(theme))
    .map(([property, value]) => `${property}:${value}`)
    .join(';')
  return `.slide{${declarations}}`
}

function luminance(hex: string): number {
  const channels = hex.slice(1).match(/.{2}/g)?.map((channel) => Number.parseInt(channel, 16) / 255) ?? []
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  )
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0)
}

export function getContrastRatio(first: string, second: string): number {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return ((values[0] ?? 0) + 0.05) / ((values[1] ?? 0) + 0.05)
}
