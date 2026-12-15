import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { z } from 'zod'

export const motionEffectIds = ['fade-in', 'rise-in', 'slide-in', 'emphasis'] as const
export const motionEasingValues = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] as const
export const motionSlideInDirections = ['left', 'right', 'up', 'down'] as const
export const motionDecorationColorTokens = ['accent', 'surface', 'codeBackground'] as const
export const motionTriggerValues = ['auto', 'sync', 'click'] as const

function defaultMotionTrigger(index: number): MotionTrigger {
  return index === 0 ? 'auto' : 'click'
}

const slideIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/)
const contentBlockIdSchema = z.string().uuid()
const motionDecorationSchema = z.object({
  type: z.literal('rectangle-background'),
  colorToken: z.enum(motionDecorationColorTokens).default('accent'),
  customColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  opacity: z.number().int().min(0).max(100).default(16),
  offsetX: z.number().min(-100).max(100).default(0),
  offsetY: z.number().min(-100).max(100).default(0),
  widthPercent: z.number().min(10).max(200).default(100),
  minHeightPercent: z.number().min(0).max(100).default(0),
  paddingEm: z.number().min(0).max(4).default(0.5),
}).strict()
const layoutBindingIdSchema = z.enum([
  'presentation.title',
  'presentation.subtitle',
  'presentation.author',
  'presentation.department',
  'slide.title',
  'slide.heading1',
  'slide.heading2',
  'slide.heading3',
  'slide.body',
  'toc.items',
])

export const motionTargetSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('content-block'),
    id: contentBlockIdSchema,
  }).strict(),
  z.object({
    kind: z.literal('layout-binding'),
    id: layoutBindingIdSchema,
  }).strict(),
])

const motionTargetsSchema = z.array(motionTargetSchema).min(1).max(32)
  .superRefine((targets, context) => {
    const seen = new Set<string>()
    for (const [index, target] of targets.entries()) {
      const key = `${target.kind}:${target.id}`
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index],
          message: '同一步中不能重复添加同一目标。',
        })
      }
      seen.add(key)
    }
  })

const motionStepCommonSchema = {
  id: z.string().uuid(),
  targets: motionTargetsSchema,
  trigger: z.enum(motionTriggerValues).optional(),
  durationMs: z.number().int().min(0).max(10_000).default(450),
  delayMs: z.number().int().min(0).max(10_000).default(0),
  easing: z.enum(motionEasingValues).default('ease-out'),
}

const motionStepInputSchema = z.discriminatedUnion('effect', [
  z.object({
    ...motionStepCommonSchema,
    effect: z.literal('fade-in'),
  }).strict(),
  z.object({
    ...motionStepCommonSchema,
    effect: z.literal('rise-in'),
  }).strict(),
  z.object({
    ...motionStepCommonSchema,
    effect: z.literal('slide-in'),
    direction: z.enum(motionSlideInDirections).default('up'),
  }).strict(),
  z.object({
    ...motionStepCommonSchema,
    effect: z.literal('emphasis'),
  }).strict(),
])

export const motionStepSchema = motionStepInputSchema.transform((step) => ({
  ...step,
  trigger: step.trigger ?? 'click',
}))

const motionSlideSchema = z.object({
  steps: z.array(motionStepInputSchema).max(100).default([])
    .transform((steps) => steps.map((step, index) => ({
      ...step,
      trigger: step.trigger ?? defaultMotionTrigger(index),
    }))),
  decorations: z.record(contentBlockIdSchema, motionDecorationSchema).default({}),
}).strict()

const contentBlockPositionSchema = z.object({
  offsetX: z.number().min(-100).max(100).default(0),
  offsetY: z.number().min(-100).max(100).default(0),
  heightPercent: z.number().min(5).max(100).optional(),
}).strict()
const contentPositionBlockIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/)

const motionDocumentInputSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  slides: z.record(slideIdSchema, motionSlideSchema).default({}),
  contentPositions: z.record(
    slideIdSchema,
    z.record(contentPositionBlockIdSchema, contentBlockPositionSchema),
  ).default({}),
}).strict()

export const motionDocumentSchema = motionDocumentInputSchema.transform((document) => ({
  schemaVersion: 2 as const,
  slides: document.schemaVersion === 1
    ? Object.fromEntries(Object.entries(document.slides).map(([slideId, slide]) => [
      slideId,
      {
        ...slide,
        steps: slide.steps.map((step, index) => ({
          ...step,
          trigger: defaultMotionTrigger(index),
        })),
      },
    ]))
    : document.slides,
  contentPositions: document.contentPositions,
})).superRefine((document, context) => {
  const slideIds = Object.keys(document.slides)
  if (slideIds.length > 500) {
    context.addIssue({
      code: 'custom',
      path: ['slides'],
      message: '动效文档不能包含超过 500 张幻灯片。',
    })
  }

  const stepIds = new Set<string>()
  for (const [slideId, slide] of Object.entries(document.slides)) {
    if (slide.steps[0]?.trigger === 'sync') {
      context.addIssue({
        code: 'custom',
        path: ['slides', slideId, 'steps', 0, 'trigger'],
        message: '第一步没有可同步的前序步骤。',
      })
    }
    for (const [index, step] of slide.steps.entries()) {
      if (stepIds.has(step.id)) {
        context.addIssue({
          code: 'custom',
          path: ['slides', slideId, 'steps', index, 'id'],
          message: '动效步骤 ID 必须在文档中唯一。',
        })
      }
      stepIds.add(step.id)
    }
  }
})

export type MotionEffectId = (typeof motionEffectIds)[number]
export type MotionEasing = (typeof motionEasingValues)[number]
export type MotionSlideInDirection = (typeof motionSlideInDirections)[number]
export type MotionTrigger = (typeof motionTriggerValues)[number]
export type MotionDecoration = z.infer<typeof motionDecorationSchema>
export type MotionTarget = z.infer<typeof motionTargetSchema>
export type MotionStep = z.infer<typeof motionStepSchema>
export type MotionSlide = z.infer<typeof motionSlideSchema>
export type ContentBlockPosition = z.infer<typeof contentBlockPositionSchema>
export type MotionDocument = z.infer<typeof motionDocumentSchema>

export function hasContentBlockMotionTarget(
  document: MotionDocument,
  contentBlockId: string,
): boolean {
  return Object.values(document.slides).some((slide) => (
    slide.steps.some((step) => step.targets.some(
      (target) => target.kind === 'content-block' && target.id === contentBlockId,
    ))
  ))
}

export function createEmptyMotionDocument(): MotionDocument {
  return { schemaVersion: 2, slides: {}, contentPositions: {} }
}

export function moveContentBlockPosition(
  position: ContentBlockPosition,
  deltaXPercent: number,
  deltaYPercent: number,
): ContentBlockPosition {
  const clamp = (value: number) => Math.max(-100, Math.min(100, value))
  return {
    ...position,
    offsetX: clamp(position.offsetX + deltaXPercent),
    offsetY: clamp(position.offsetY + deltaYPercent),
  }
}

export function resizeCodeBlockPosition(
  position: ContentBlockPosition,
  heightPercent: number,
): ContentBlockPosition {
  return {
    ...position,
    heightPercent: Math.max(5, Math.min(100, heightPercent)),
  }
}

export function parseMotionDocument(source: string): MotionDocument {
  const parsed: unknown = parseYaml(source)
  return motionDocumentSchema.parse(parsed)
}

export function serializeMotionDocument(document: MotionDocument): string {
  return stringifyYaml(motionDocumentSchema.parse(document))
}
