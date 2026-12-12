import { describe, expect, it } from 'vitest'
import {
  createEmptyMotionDocument,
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
  it('creates and round-trips an empty or populated versioned document', () => {
    const empty = createEmptyMotionDocument()
    expect(motionDocumentSchema.parse(empty)).toEqual(empty)

    const document = motionDocumentSchema.parse({
      schemaVersion: 1,
      slides: {
        'slide-1': {
          steps: [step()],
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
        },
      },
    })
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
