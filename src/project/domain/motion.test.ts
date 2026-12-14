import { describe, expect, it } from 'vitest'
import {
  createEmptyMotionDocument,
  hasContentBlockMotionTarget,
  moveContentBlockPosition,
  motionDocumentSchema,
  parseMotionDocument,
  serializeMotionDocument,
} from './motion'

const targetId = 'a4d3e825-2af0-42bc-bec1-a76295a550d1'
const stepId = '47d855f2-d0b4-4a34-86af-1f938a2df5bf'

function step(overrides: Record<string, unknown> = {}) {
  return {
    id: stepId,
    targets: [{ kind: 'content-block', id: targetId }],
    effect: 'slide-in',
    ...overrides,
  }
}

describe('motion document', () => {
  it('moves content positions by slide-relative percentages and clamps their range', () => {
    expect(moveContentBlockPosition({ offsetX: 2, offsetY: -3 }, 12, 8)).toEqual({
      offsetX: 14,
      offsetY: 5,
    })
    expect(moveContentBlockPosition({ offsetX: 95, offsetY: -95 }, 20, -20)).toEqual({
      offsetX: 100,
      offsetY: -100,
    })
  })

  it('detects whether any step still depends on a content block anchor', () => {
    const document = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: { 'slide-1': { steps: [step()] } },
    })

    expect(hasContentBlockMotionTarget(document, targetId)).toBe(true)
    expect(hasContentBlockMotionTarget(document, 'e3857d5e-a71d-4c12-96ba-1db9172ad989')).toBe(false)
    expect(hasContentBlockMotionTarget(createEmptyMotionDocument(), targetId)).toBe(false)
  })

  it('creates and round-trips an empty or populated versioned document', () => {
    const empty = createEmptyMotionDocument()
    expect(motionDocumentSchema.parse(empty)).toEqual(empty)

    const document = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [step()],
          decorations: {
            [targetId]: {
              type: 'rectangle-background',
              colorToken: 'accent',
              opacity: 16,
              offsetX: 0,
              offsetY: 0,
              widthPercent: 100,
              minHeightPercent: 0,
              paddingEm: 0.5,
            },
          },
        },
      },
      contentPositions: {
        'slide-1': {
          'source-219': { offsetX: 8, offsetY: -4 },
        },
      },
    })
    const source = serializeMotionDocument(document)
    expect(parseMotionDocument(source)).toEqual({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [{
            id: stepId,
            targets: [{ kind: 'content-block', id: targetId }],
            trigger: 'click',
            effect: 'slide-in',
            direction: 'up',
            durationMs: 450,
            delayMs: 0,
            easing: 'ease-out',
          }],
          decorations: {
            [targetId]: {
              type: 'rectangle-background',
              colorToken: 'accent',
              opacity: 16,
              offsetX: 0,
              offsetY: 0,
              widthPercent: 100,
              minHeightPercent: 0,
              paddingEm: 0.5,
            },
          },
        },
      },
      contentPositions: {
        'slide-1': {
          'source-219': { offsetX: 8, offsetY: -4 },
        },
      },
    })
  })

  it('validates decoration targets and theme color tokens', () => {
    const validDecoration = {
      type: 'rectangle-background',
      colorToken: 'surface',
      opacity: 24,
    }
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          decorations: { [targetId]: validDecoration },
        },
      },
    }).success).toBe(true)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          decorations: { 'not-a-uuid': validDecoration },
        },
      },
    }).success).toBe(false)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          decorations: {
            [targetId]: { ...validDecoration, colorToken: 'custom-selector' },
          },
        },
      },
    }).success).toBe(false)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          decorations: {
            [targetId]: { ...validDecoration, customColor: '#aabbcc', widthPercent: 150 },
          },
        },
      },
    }).success).toBe(true)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          decorations: {
            [targetId]: { ...validDecoration, customColor: 'red' },
          },
        },
      },
    }).success).toBe(false)
  })

  it('defaults decorations for existing slides without the new field', () => {
    const document = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: { 'slide-1': { steps: [] } },
    })
    expect(document.slides['slide-1']?.decorations).toEqual({})
  })

  it('rejects unknown versions and unrecognized fields instead of silently dropping data', () => {
    expect(motionDocumentSchema.safeParse({ schemaVersion: 2, slides: {} }).success).toBe(false)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {},
      customScript: 'unexpected',
    }).success).toBe(false)
    expect(() => parseMotionDocument('schemaVersion: [not valid')).toThrow()
  })

  it('rejects invalid targets, duplicate targets, and out-of-range values', () => {
    const invalidTarget = step({
      targets: [{ kind: 'content-block', id: 'source-12' }],
    })
    const duplicateTarget = step({
      targets: [
        { kind: 'content-block', id: targetId },
        { kind: 'content-block', id: targetId },
      ],
    })
    const outOfRangeDuration = step({ durationMs: 10_001 })

    for (const candidate of [invalidTarget, duplicateTarget, outOfRangeDuration]) {
      expect(motionDocumentSchema.safeParse({
        schemaVersion: 1,
        slides: { 'slide-1': { steps: [candidate] } },
      }).success).toBe(false)
    }
  })

  it('requires unique step IDs across the document', () => {
    const result = motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': { steps: [step()] },
        'slide-2': { steps: [step()] },
      },
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('必须在文档中唯一')
    }
  })

  it('accepts a whitelisted layout binding as a future target type', () => {
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [step({
            targets: [{ kind: 'layout-binding', id: 'slide.heading1' }],
            effect: 'fade-in',
          })],
        },
      },
    }).success).toBe(true)
    expect(motionDocumentSchema.safeParse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [step({
            targets: [{ kind: 'layout-binding', id: 'custom-selector' }],
            effect: 'fade-in',
          })],
        },
      },
    }).success).toBe(false)
  })
})
